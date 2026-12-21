// Turns "tasks that look like this one" into a concrete allocation: which stats
// it raises, how hard it is, how often it repeats, its category and icon.
// Used by both the built-in classifier and the on-device model.

import type { Task, Repeat } from "@/lib/taskMeta";
import { DIFFICULTY, Difficulty, STAT_KEYS, StatKey } from "@/lib/stats";
import type { IconName } from "@/data/emoji";
import { PRESET_TASKS } from "@/lib/tasks";

/** Wisp picks at most this many stats; the player can add more, up to MAX_STATS. */
export const AI_STATS = 2;
export const MAX_STATS = 4;

// Some stats appear on far more preset tasks than others (Skill is on ~200,
// Strength on ~55). Without correcting for that, "tasks like this one" would
// keep voting for the common stats and Aura or Success would rarely win.
let fairness: Record<StatKey, number> | null = null;
function fair(): Record<StatKey, number> {
  if (fairness) return fairness;
  const count = Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Record<StatKey, number>;
  for (const t of PRESET_TASKS) for (const k of STAT_KEYS) if ((t.stats[k] ?? 0) > 0) count[k]++;
  const mean = STAT_KEYS.reduce((a, k) => a + count[k], 0) / STAT_KEYS.length;
  fairness = Object.fromEntries(STAT_KEYS.map((k) => [k, Math.pow(mean / Math.max(1, count[k]), 0.75)])) as Record<StatKey, number>;
  return fairness;
}

export type Neighbour = { task: Task; sim: number };

export type Allocation = {
  stats: StatKey[];
  /** Relative pull towards each stat, 0..1. */
  weights: Partial<Record<StatKey, number>>;
  difficulty: Difficulty;
  repeat: Repeat;
  category: string;
  icon: IconName;
  /** The built-in tasks it was based on, for "because it's like…". */
  basedOn: string[];
  /** 0..1: how sure it is. Low means the words were unfamiliar. */
  confidence: number;
  source: "model" | "basic";
};

const DIFFS: Difficulty[] = ["easy", "medium", "hard", "veryhard"];

/** Repeat words in the text win over anything the neighbours suggest. */
export function repeatFromText(text: string): Repeat | null {
  const t = text.toLowerCase();
  if (/\b(daily|every ?day|each day|every morning|every night|nightly|each morning)\b/.test(t)) return "daily";
  if (/\b(weekly|every week|each week|once a week|every (mon|tues|wednes|thurs|fri|satur|sun)day)\b/.test(t)) return "weekly";
  if (/\b(monthly|every month|each month|once a month)\b/.test(t)) return "monthly";
  if (/\b(yearly|annually|every year|once a year)\b/.test(t)) return "yearly";
  if (/\b(once|for the first time|one time)\b/.test(t)) return "once";
  return null;
}

/** Bigger numbers make a task harder; "quick" and small numbers make it easier. */
export function effortShift(text: string): number {
  const t = text.toLowerCase();
  let shift = 0;
  const mins = t.match(/(\d+)\s*(min|minute)/);
  const hours = t.match(/(\d+(?:\.\d+)?)\s*(h|hr|hour)/);
  const km = t.match(/(\d+(?:\.\d+)?)\s*(km|k\b|kilomet|mile)/);
  const reps = t.match(/(\d+)\s*(reps?|push|squat|pull|sit|lunge|burpee)/);
  const days = t.match(/(\d+)\s*(day|week)s?\s*(in a row|straight|streak)/);
  if (mins) shift += +mins[1] >= 60 ? 1 : +mins[1] <= 10 ? -1 : 0;
  if (hours) shift += +hours[1] >= 2 ? 2 : 1;
  if (km) shift += +km[1] >= 10 ? 2 : +km[1] >= 5 ? 1 : 0;
  if (reps) shift += +reps[1] >= 50 ? 1 : +reps[1] <= 10 ? -1 : 0;
  if (days) shift += 1;
  if (/\b(marathon|half marathon|master|fluent|from scratch|whole|entire|complete a|finish a)\b/.test(t)) shift += 1;
  if (/\b(quick|small|tiny|short|easy|simple|little|light)\b/.test(t)) shift -= 1;
  return Math.max(-1, Math.min(2, shift));
}

function majority<T>(items: [T, number][]): T | undefined {
  const m = new Map<T, number>();
  for (const [v, w] of items) m.set(v, (m.get(v) ?? 0) + w);
  let best: T | undefined;
  let bw = -1;
  m.forEach((w, v) => {
    if (w > bw) {
      bw = w;
      best = v;
    }
  });
  return best;
}

export function aggregate(
  text: string,
  neighbours: Neighbour[],
  hints: { stats: Partial<Record<StatKey, number>>; icon?: IconName },
  source: Allocation["source"]
): Allocation | null {
  const weights: Record<StatKey, number> = Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Record<StatKey, number>;
  const f = fair();
  // Close neighbours count far more than distant ones.
  const top = neighbours.slice(0, 7);
  const sims = top.map((n) => Math.pow(Math.max(0, n.sim), 2));
  top.forEach((n, i) => {
    const total = STAT_KEYS.reduce((s, k) => s + (n.task.stats[k] ?? 0), 0) || 1;
    for (const k of STAT_KEYS) weights[k] += (sims[i] * f[k] * (n.task.stats[k] ?? 0)) / total;
  });
  const simSum = sims.reduce((a, b) => a + b, 0);
  const hintSum = STAT_KEYS.reduce((s, k) => s + (hints.stats[k] ?? 0), 0);
  if (hintSum > 0) {
    // Words like "posture" or "deadline" always get a real say (about a third),
    // and take over when no similar task is close.
    const hw = Math.max(0.3, 0.5 * simSum, 0.9 - simSum);
    for (const k of STAT_KEYS) weights[k] += (hw * (hints.stats[k] ?? 0)) / hintSum;
  }

  const max = Math.max(...STAT_KEYS.map((k) => weights[k]));
  if (max <= 0) return null;
  const stats = STAT_KEYS.filter((k) => weights[k] >= max * 0.5)
    .sort((a, b) => weights[b] - weights[a])
    .slice(0, AI_STATS);
  const rel = Object.fromEntries(STAT_KEYS.filter((k) => weights[k] > 0).map((k) => [k, +(weights[k] / max).toFixed(2)]));

  // Difficulty: what similar tasks pay per stat, nudged by the numbers in the text.
  let perStat = 1.5;
  if (simSum > 0) {
    perStat =
      top.reduce((s, n, i) => {
        const vals = STAT_KEYS.map((k) => n.task.stats[k] ?? 0).filter((v) => v > 0);
        const avg = vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
        // A task worth 3 points over three stats is still a 1-per-stat task.
        return s + sims[i] * (avg + (n.task.points >= 4 ? 0.6 : n.task.points >= 3 ? 0.3 : 0));
      }, 0) / simSum;
  }
  const idx = Math.max(0, Math.min(3, Math.round(perStat - 1) + effortShift(text)));
  const difficulty = DIFFS[idx];

  const repeat =
    repeatFromText(text) ?? majority<Repeat>(top.map((n, i) => [n.task.repeat, sims[i]])) ?? "once";
  const category = majority<string>(top.map((n, i) => [n.task.category, sims[i]])) ?? "Custom";
  const icon = (top[0] && top[0].sim > 0.5 ? top[0].task.icon : hints.icon) ?? top[0]?.task.icon ?? "sparkles";
  const confidence = Math.max(0, Math.min(1, (top[0]?.sim ?? 0) * 1.4 + (hintSum > 0 ? 0.25 : 0)));

  return {
    stats,
    weights: rel,
    difficulty,
    repeat,
    category,
    icon,
    basedOn: top.slice(0, 3).map((n) => n.task.title),
    confidence,
    source,
  };
}

/** Points per stat for a difficulty, for showing "+2 SKI" next to a suggestion. */
export function pointsFor(d: Difficulty) {
  return DIFFICULTY[d].points;
}
