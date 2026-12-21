"use client";

// Miimii's suggestions, fetched once and shared by the strip on Today and the
// speech bubble.

import { useEffect, useState } from "react";
import { rankByInterest } from "./ai/client";
import type { CoachTip } from "./coach";

const DISMISS_KEY = "gomii-gem-dismissed";
const FRESH = 90_000;
let tips: CoachTip[] = [];
let at = 0;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());

function dismissed(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(DISMISS_KEY) ?? "{}");
  } catch {
    return {};
  }
}

export function refreshTips(force = false) {
  if (loading) return loading;
  if (!force && Date.now() - at < FRESH) return Promise.resolve();
  loading = (async () => {
    const res = await fetch("/api/coach").catch(() => null);
    const data = res?.ok ? await res.json().catch(() => null) : null;
    if (!data) return;
    const off = dismissed();
    let list = (data.tips as CoachTip[]).filter((t) => !(off[t.id] > Date.now()));
    // Nudge suggestions towards what the player already enjoys.
    const some = list.filter((t) => t.task && ["ladder", "neglect", "unlock", "culture"].includes(t.kind));
    if (some.length > 1 && data.interests?.length) {
      const fit = await rankByInterest(some.map((t) => ({ key: t.task!.key, title: t.task!.title, category: t.task!.category })), data.interests).catch(() => new Map<string, number>());
      list = list
        .map((t) => (t.task && fit.has(t.task.key) ? { ...t, score: t.score + 0.18 * (fit.get(t.task.key) ?? 0) } : t))
        .sort((a, b) => b.score - a.score);
    }
    tips = list;
    at = Date.now();
    tell();
  })().finally(() => {
    loading = null;
  });
  return loading;
}

/** Quiet for three days. */
export function dismissTip(id: string) {
  const d = dismissed();
  d[id] = Date.now() + 3 * 86_400_000;
  try {
    localStorage.setItem(DISMISS_KEY, JSON.stringify(d));
  } catch {
    /* private mode */
  }
  tips = tips.filter((t) => t.id !== id);
  tell();
}

export function useTips() {
  const [list, setList] = useState(tips);
  useEffect(() => {
    const on = () => setList(tips);
    subs.add(on);
    on();
    const again = () => refreshTips(true);
    window.addEventListener("gomii:coach", again);
    const t = setTimeout(() => refreshTips(), 700); // after the page itself
    return () => {
      subs.delete(on);
      clearTimeout(t);
      window.removeEventListener("gomii:coach", again);
    };
  }, []);
  return list;
}
