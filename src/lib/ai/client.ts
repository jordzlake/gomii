"use client";

// The app's one way to ask the AI anything. Uses the on-device model when it is
// loaded and falls back to the built-in classifier instantly otherwise, so every
// feature works from the first second, offline, with the model or without.

import { useEffect, useState } from "react";
import { PRESET_TASKS } from "@/lib/tasks";
import type { Task } from "@/lib/taskMeta";
import { aggregate, type Allocation, type Neighbour } from "./allocate";
import { allocateLexical, lexicalNeighbours, lexicalSearch, lexiconHints, tokens } from "./lexical";

export type { Allocation } from "./allocate";

export type AiStatus = "off" | "idle" | "loading" | "ready" | "basic";
type Progress = { stage?: string; pct?: number };

const KEY = "gomii-ai";
let status: AiStatus = "idle";
let progress: Progress = {};
let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();
const listeners = new Set<() => void>();

function set(s: AiStatus, p: Progress = {}) {
  status = s;
  progress = p;
  listeners.forEach((l) => l());
}

export function aiEnabled() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setAiEnabled(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
  if (!on) {
    worker?.terminate();
    worker = null;
    set("off");
  } else {
    set("idle");
    startAi();
  }
}

const poolText = (t: Task) => `${t.title} (${t.category})`;
const byKey = new Map(PRESET_TASKS.map((t) => [t.key, t]));

/** Loads the model in the background, once, when the browser is idle. */
export function startAi() {
  if (typeof window === "undefined" || worker || status === "ready") return;
  if (!aiEnabled()) {
    set("off");
    return;
  }
  // Save data on slow or metered connections: the built-in classifier covers it.
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) {
    set("basic");
    return;
  }
  try {
    // A plain file in /public, so the AI library never goes through the app bundler.
    worker = new Worker("/ai-worker.js", { type: "module" });
  } catch {
    set("basic");
    return;
  }
  set("loading", { stage: "start" });
  worker.onmessage = (e: MessageEvent) => {
    const m = e.data;
    if (m.type === "progress") set("loading", { stage: m.stage, pct: m.pct });
    else if (m.type === "ready") set("ready");
    else if (m.type === "result") {
      waiting.get(m.id)?.resolve(m);
      waiting.delete(m.id);
    } else if (m.type === "error") {
      if (m.id != null) {
        waiting.get(m.id)?.reject(new Error(m.message));
        waiting.delete(m.id);
      } else {
        worker?.terminate();
        worker = null;
        set("basic");
      }
    }
  };
  worker.onerror = () => {
    worker?.terminate();
    worker = null;
    set("basic");
  };
  const pool = PRESET_TASKS.map((t) => ({ key: t.key, text: poolText(t) }));
  worker.postMessage({ type: "init", pool, poolHash: `v1:${pool.length}:${pool[0]?.key}:${pool[pool.length - 1]?.key}` });
}

function ask<T>(msg: Record<string, unknown>, timeout = 2500): Promise<T> {
  if (!worker || status !== "ready") return Promise.reject(new Error("not ready"));
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve: resolve as (v: unknown) => void, reject });
    worker!.postMessage({ ...msg, id });
    setTimeout(() => {
      if (waiting.delete(id)) reject(new Error("timeout"));
    }, timeout);
  });
}

/** Status for the UI, kept up to date. */
export function useAiStatus() {
  const [s, setS] = useState<{ status: AiStatus; progress: Progress }>({ status, progress });
  useEffect(() => {
    const l = () => setS({ status, progress });
    listeners.add(l);
    l();
    return () => {
      listeners.delete(l);
    };
  }, []);
  return s;
}

/** Built-in tasks most like `text`. */
export async function similarTasks(text: string, k = 8, pool?: Task[]): Promise<Neighbour[]> {
  if (tokens(text).length === 0) return [];
  if (status === "ready") {
    try {
      const r = await ask<{ hits: { key: string; sim: number }[] }>({ type: "nearest", text, k, keys: pool?.map((t) => t.key) });
      return r.hits.map((h) => ({ task: byKey.get(h.key)!, sim: h.sim })).filter((n) => n.task);
    } catch {
      /* fall through */
    }
  }
  return lexicalNeighbours(text, k, pool);
}

/** Which stats a task raises, how hard it is, how often, its category and icon. */
export async function allocate(text: string): Promise<Allocation | null> {
  if (text.trim().length < 3) return null;
  if (status === "ready") {
    try {
      const near = await similarTasks(text, 8);
      // The model's similarities run lower than keyword overlap; lift them onto the same scale.
      const lifted = near.map((n) => ({ ...n, sim: Math.max(0, (n.sim - 0.15) * 1.4) }));
      const a = aggregate(text, lifted, lexiconHints(text), "model");
      if (a) return a;
    } catch {
      /* fall through */
    }
  }
  return allocateLexical(text);
}

type Rankable = { key: string; title: string; category: string; tip?: string };

/** Scores items by how well they match a search, 0..1. Missing keys don't match. */
export async function searchTasks(query: string, items: Rankable[]): Promise<Map<string, number>> {
  const lexical = lexicalSearch(query, items);
  if (status !== "ready" || query.trim().length < 3) return lexical;
  try {
    const r = await ask<{ scores: Record<string, number> }>({
      type: "rank",
      queries: [query],
      items: items.map((t) => ({ key: t.key, text: `${t.title} (${t.category})` })),
    }, 4000);
    const out = new Map<string, number>();
    for (const t of items) {
      const sem = r.scores[t.key] ?? 0;
      // Meaning carries the search; matching words still give a boost.
      const score = Math.max(0, (sem - 0.22) * 1.6) + (lexical.get(t.key) ?? 0) * 0.5;
      if (score > 0.12) out.set(t.key, score);
    }
    return out;
  } catch {
    return lexical;
  }
}

/** Orders items by how close they are to what the player already enjoys. */
export async function rankByInterest(items: Rankable[], interests: string[]): Promise<Map<string, number>> {
  if (interests.length === 0 || items.length === 0) return new Map();
  if (status === "ready") {
    try {
      const r = await ask<{ scores: Record<string, number> }>({
        type: "rank",
        queries: interests,
        items: items.map((t) => ({ key: t.key, text: `${t.title} (${t.category})` })),
      }, 4000);
      return new Map(Object.entries(r.scores));
    } catch {
      /* fall through */
    }
  }
  // Basic mode: shared words with the player's recent tasks.
  const words = new Set(interests.flatMap((t) => tokens(t)));
  const out = new Map<string, number>();
  for (const t of items) {
    const ws = tokens(`${t.title} ${t.category}`);
    out.set(t.key, ws.filter((w) => words.has(w)).length / (ws.length || 1));
  }
  return out;
}
