import { ObjectId } from "mongodb";
import { getDb } from "./db";
import type { UserDoc } from "./auth";
import type { CustomTaskDoc } from "./queries";
import { periodStart } from "./tasks";
import type { Repeat } from "./taskMeta";
import { STAT_KEYS, StatBlock, emptyStats, missCost } from "./stats";

export { MISS_RATE, missCost } from "./stats";

// Missed routines. Off by default: a task only costs anything when its owner
// switched on "Lose points if I skip it" for that task (`penalty: true`). Then
// each full day, week, month or year that passes without it costs half its
// reward in XP and stat points. Level never drops; XP stops at the start of the
// level and stats stop at zero. One-off, hidden and built-in tasks never cost.

/** At most this many missed periods are charged per task in one go (e.g. after a holiday). */
export const MAX_MISSES = 7;

export type PenaltyDoc = {
  _id: ObjectId;
  userId: string;
  taskKey: string;
  title: string;
  repeat: Repeat;
  missed: number;
  stats: StatBlock;
  xp: number;
  createdAt: Date;
  seen: boolean;
};

export function nextPeriod(repeat: Repeat, d: Date) {
  const n = new Date(d);
  if (repeat === "daily") n.setDate(n.getDate() + 1);
  else if (repeat === "weekly") n.setDate(n.getDate() + 7);
  else if (repeat === "monthly") n.setMonth(n.getMonth() + 1);
  else if (repeat === "yearly") n.setFullYear(n.getFullYear() + 1);
  return n;
}

/** Where counting starts when the option is switched on: the next full period. */
export function penaltyStart(repeat: Repeat) {
  const start = periodStart(repeat);
  return start ? nextPeriod(repeat, start) : null;
}

const lastRun = new Map<string, number>();

/**
 * Charges every missed period since the last check. Safe to call on every
 * request: each task is claimed atomically, so two requests at once can never
 * charge the same miss twice.
 */
export async function settleMissed(userId: string) {
  const now = Date.now();
  if (now - (lastRun.get(userId) ?? 0) < 60_000) return;
  lastRun.set(userId, now);

  const db = await getDb();
  const user = await db.collection<UserDoc>("users").findOne({ _id: new ObjectId(userId) });
  if (!user) return;
  const hidden = new Set(user.hiddenTasks ?? []);

  const tasks = await db
    .collection<CustomTaskDoc & { settledThrough?: Date | null }>("tasks")
    .find({ userId, penalty: true, repeat: { $ne: "once" } })
    .toArray();

  const lost = emptyStats();
  let lostXp = 0;
  const logs: Omit<PenaltyDoc, "_id">[] = [];

  for (const t of tasks) {
    const key = `c_${t._id.toString()}`;
    const repeat = t.repeat as Repeat;
    const current = periodStart(repeat)!;
    const from = t.settledThrough ? new Date(t.settledThrough) : nextPeriod(repeat, periodStart(repeat, new Date(t.createdAt))!);
    if (from >= current) continue;

    // Claim this stretch first, so a parallel request skips it.
    const claim = await db
      .collection("tasks")
      .updateOne({ _id: t._id, settledThrough: t.settledThrough ?? null }, { $set: { settledThrough: current } });
    if (claim.modifiedCount === 0) continue;
    if (hidden.has(key)) continue;

    const periods: Date[] = [];
    for (let p = from; p < current && periods.length < 400; p = nextPeriod(repeat, p)) periods.push(p);

    const done = await db
      .collection("completions")
      .find({ userId, taskKey: key, completedAt: { $gte: from, $lt: current } })
      .toArray();
    const times = done.map((c) => new Date(c.completedAt).getTime());

    const missed = periods.filter((p) => {
      const end = nextPeriod(repeat, p).getTime();
      return !times.some((x) => x >= p.getTime() && x < end);
    });
    const charged = Math.min(missed.length, MAX_MISSES);
    if (charged === 0) continue;

    const cost = missCost(t.stats);
    const stats = emptyStats();
    for (const k of STAT_KEYS) {
      stats[k] = cost.stats[k] * charged;
      lost[k] += stats[k];
    }
    const xp = cost.xp * charged;
    lostXp += xp;
    logs.push({ userId, taskKey: key, title: t.title, repeat, missed: charged, stats, xp, createdAt: new Date(), seen: false });
  }

  if (logs.length === 0) return;

  const fresh = await db.collection<UserDoc>("users").findOne({ _id: user._id });
  if (!fresh) return;
  const nextStats = { ...emptyStats(), ...fresh.stats };
  for (const k of STAT_KEYS) nextStats[k] = Math.max(0, nextStats[k] - lost[k]);

  await Promise.all([
    db.collection("users").updateOne({ _id: user._id }, { $set: { stats: nextStats, xp: Math.max(0, fresh.xp - lostXp) } }),
    db.collection("penalties").insertMany(logs),
  ]);
}

export async function unseenPenalties(userId: string) {
  const db = await getDb();
  return db.collection<PenaltyDoc>("penalties").find({ userId, seen: false }).sort({ createdAt: -1 }).limit(20).toArray();
}
