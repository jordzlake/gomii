"use client";

import type { Difficulty, StatKey } from "./stats";
import { STATS } from "./stats";
import type { ClientTask, Repeat } from "./taskMeta";
import type { IconName } from "@/data/emoji";

// Changing and removing tasks, for both the player and Miimii. Built-in tasks
// belong to everyone, so changing one makes your own version and tucks the
// original away; removing one hides it.

export type TaskPatch = { title: string; category: string; difficulty: Difficulty; repeat: Repeat; icon: IconName; statKeys: StatKey[]; penalty: boolean };
export type Outcome = { ok: boolean; error?: string; key?: string; undo?: () => Promise<unknown> };

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  const data = await res?.json().catch(() => ({}));
  return { ok: Boolean(res?.ok), data: data ?? {} };
}

export function fieldsOf(t: ClientTask): TaskPatch {
  return {
    title: t.title,
    category: t.category,
    difficulty: t.difficulty,
    repeat: t.repeat,
    icon: t.icon,
    statKeys: STATS.map((s) => s.key).filter((k) => (t.stats[k] ?? 0) > 0).slice(0, 3),
    penalty: t.penalty === true,
  };
}

const hide = (key: string, hidden: boolean) => call("/api/tasks/hidden", "PATCH", { key, hidden });

export async function changeTask(t: ClientTask, patch: Partial<TaskPatch>): Promise<Outcome> {
  const next = { ...fieldsOf(t), ...patch };
  if (t.custom) {
    const r = await call("/api/tasks", "PATCH", { key: t.key, ...next });
    return { ok: r.ok, error: r.data.error, key: t.key, undo: () => call("/api/tasks", "PATCH", { key: t.key, ...fieldsOf(t) }) };
  }
  const r = await call("/api/tasks", "POST", next);
  if (!r.ok) return { ok: false, error: r.data.error };
  await hide(t.key, true);
  return {
    ok: true,
    key: r.data.key,
    undo: () => Promise.all([call(`/api/tasks?key=${encodeURIComponent(r.data.key)}`, "DELETE"), hide(t.key, false)]),
  };
}

export async function removeTask(t: ClientTask): Promise<Outcome> {
  if (t.custom) {
    const r = await call(`/api/tasks?key=${encodeURIComponent(t.key)}`, "DELETE");
    return { ok: r.ok, error: r.data.error, undo: () => call("/api/tasks", "POST", { restore: t.key }) };
  }
  const r = await hide(t.key, true);
  return { ok: r.ok, error: r.data.error, undo: () => hide(t.key, false) };
}
