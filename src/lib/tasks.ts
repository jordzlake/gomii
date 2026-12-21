import { TASK_ROWS } from "@/data/tasks";
import { CATEGORY_ICONS } from "@/data/emoji";
import { STAT_KEYS, StatBlock, StatKey, difficultyFromPoints, emptyStats, statTotal } from "./stats";
import type { Repeat, Task } from "./taskMeta";

export * from "./taskMeta";


const REPEAT_CODE: Record<string, Repeat> = { o: "once", d: "daily", w: "weekly", m: "monthly", y: "yearly" };

export function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

function parseStats(spec: string): StatBlock {
  const stats = emptyStats();
  for (const part of spec.split(/\s+/).filter(Boolean)) {
    const k = part.slice(0, 3) as StatKey;
    const v = Number(part.slice(3)) || 1;
    if ((STAT_KEYS as string[]).includes(k)) stats[k] += v;
  }
  return stats;
}

export const PRESET_TASKS: Task[] = TASK_ROWS.map(([title, category, level, rep, stats, tip, icon]) => {
  const block = parseStats(stats);
  const points = statTotal(block);
  return {
    key: `q_${slug(title)}`,
    title,
    category,
    icon: icon ?? CATEGORY_ICONS[category] ?? "checklist",
    levelUnlocked: level,
    repeat: REPEAT_CODE[rep],
    difficulty: difficultyFromPoints(points),
    stats: block,
    points,
    custom: false,
    tip,
  };
});

export const PRESET_CATEGORIES = Array.from(new Set(PRESET_TASKS.map((t) => t.category))).sort();

/** The stat a task mostly pays into. */
export function primaryStat(stats: Partial<StatBlock>): StatKey {
  let best: StatKey = "SKI";
  let n = -1;
  for (const k of STAT_KEYS) {
    if ((stats[k] ?? 0) > n) {
      n = stats[k] ?? 0;
      best = k;
    }
  }
  return best;
}

/** Start of the current period for a repeat rule. */
export function periodStart(repeat: Repeat, now = new Date()): Date | null {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  switch (repeat) {
    case "once":
      return null;
    case "daily":
      return d;
    case "weekly": {
      const day = (d.getDay() + 6) % 7; // Monday first
      d.setDate(d.getDate() - day);
      return d;
    }
    case "monthly":
      d.setDate(1);
      return d;
    case "yearly":
      d.setMonth(0, 1);
      return d;
  }
}

export function isAvailable(repeat: Repeat, lastCompletedAt?: string | Date | null) {
  if (!lastCompletedAt) return true;
  const last = new Date(lastCompletedAt);
  if (repeat === "once") return false;
  const start = periodStart(repeat);
  return start ? last < start : true;
}

