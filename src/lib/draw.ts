import { ObjectId } from "mongodb";
import { getDb } from "./db";
import type { DrawState, SessionUser, UserDoc } from "./auth";
import { lastCompletions } from "./queries";
import { Book, bookTask, findBook } from "./books";
import { PRESET_TASKS, Task, isAvailable, periodStart, primaryStat } from "./tasks";
import { STAT_KEYS, StatBlock, StatKey, emptyStats } from "./stats";
import { tasteOf } from "./taste";

// The daily draw: five cards dealt fresh every morning.
//
// - Two cards always target the player's two weakest stats, so every stat
//   keeps growing instead of only the ones they already like.
// - The rest are weighted by how much they pay into weak stats, with a
//   penalty for repeating a category, so the hand stays varied.
// - About one day in three, one card is a book pulled from Open Library or
//   Project Gutenberg.
// - Dealing is seeded by player + day, so reloading never reshuffles; swaps
//   use their own seed.

export const DRAW_SIZE = 5;
const BOOK_CHANCE = 0.35;

/** Local calendar day, e.g. 2026-12-20. Shared by the draw and the streak. */
export function dayKey(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function yesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return dayKey(d);
}

function hash(s: string) {
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

function rngFrom(seed: string) {
  let a = hash(seed);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 0..1 per stat: 1 for the weakest, close to 0 for the strongest. */
export function statNeed(stats: Partial<StatBlock>): Record<StatKey, number> {
  const values = STAT_KEYS.map((k) => stats[k] ?? 0);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = Math.max(1, max - min);
  return Object.fromEntries(
    STAT_KEYS.map((k) => [k, 0.15 + 0.85 * ((max - (stats[k] ?? 0)) / span) ** 1.3])
  ) as Record<StatKey, number>;
}

/** Stats from weakest to strongest. Ties are broken by the day so the focus rotates. */
export function weakestStats(stats: Partial<StatBlock>, day = dayKey()): StatKey[] {
  const rng = rngFrom(`order:${day}`);
  const jitter = Object.fromEntries(STAT_KEYS.map((k) => [k, rng() * 0.5]));
  return [...STAT_KEYS].sort((a, b) => (stats[a] ?? 0) + jitter[a] - ((stats[b] ?? 0) + jitter[b]));
}

type Context = {
  userId: string;
  level: number;
  stats: StatBlock;
  last: Record<string, Date>;
  hidden: Set<string>;
  books: Book[];
  /** How well each built-in task suits this player, 0 to 1. */
  taste?: Map<string, number>;
};

function eligible(ctx: Context, exclude: Set<string>) {
  return PRESET_TASKS.filter(
    (t) =>
      t.levelUnlocked <= ctx.level &&
      !ctx.hidden.has(t.key) &&
      !exclude.has(t.key) &&
      isAvailable(t.repeat, ctx.last[t.key] ?? null)
  );
}

function pickWeighted<T>(items: T[], weight: (t: T) => number, rng: () => number): T | null {
  const ws = items.map((t) => Math.max(0, weight(t)));
  const total = ws.reduce((a, b) => a + b, 0);
  if (total <= 0) return items[0] ?? null;
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= ws[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1] ?? null;
}

/**
 * Deal `count` new cards. `keep` are cards that stay in the hand (their
 * categories count against repeats); `exclude` can never be dealt.
 */
export function deal(ctx: Context, seed: string, count: number, keep: Task[] = [], exclude = new Set<string>()) {
  const rng = rngFrom(seed);
  const need = statNeed(ctx.stats);
  const weakest = weakestStats(ctx.stats);
  const usedCats = new Map<string, number>();
  for (const t of keep) usedCats.set(t.category, (usedCats.get(t.category) ?? 0) + 1);

  const taken = new Set<string>([...exclude, ...keep.map((t) => t.key)]);
  const out: Task[] = [];

  const score = (t: Task) => {
    const pay = STAT_KEYS.reduce((n, k) => n + (t.stats[k] ?? 0) * need[k], 0);
    const repeatPenalty = 0.2 ** (usedCats.get(t.category) ?? 0);
    // One-off skills are the fun part; give them a little lift.
    const novelty = t.repeat === "once" ? 1.35 : 1;
    // Fresh unlocks feel like a reward for levelling.
    const fresh = ctx.level - t.levelUnlocked < 5 ? 1.25 : 1;
    // What they told Miimii they want, and what they keep choosing.
    const suits = 0.7 + 2.3 * (ctx.taste?.get(t.key) ?? 0);
    return pay * repeatPenalty * novelty * fresh * suits * (0.6 + rng());
  };

  const take = (t: Task | null) => {
    if (!t) return;
    out.push(t);
    taken.add(t.key);
    usedCats.set(t.category, (usedCats.get(t.category) ?? 0) + 1);
  };

  // A book, some days. Decided first so it keeps its slot.
  const hasBook = keep.some((t) => t.key.startsWith("b_"));
  let bookSlot = false;
  if (!hasBook && count > 0 && rng() < BOOK_CHANCE) {
    const unread = ctx.books.filter((b) => !ctx.last[b.key] && !ctx.hidden.has(b.key) && !taken.has(b.key));
    if (unread.length) {
      const book = unread[Math.floor(rng() * Math.min(unread.length, 12))];
      bookSlot = true;
      taken.add(book.key);
      out.push(bookTask(book));
    }
  }

  // Focus cards for the weakest stats.
  const focusSlots = Math.min(2, count - out.length);
  for (let i = 0; i < focusSlots; i++) {
    const target = weakest[i];
    if (keep.some((t) => primaryStat(t.stats) === target)) continue;
    const pool = eligible(ctx, taken).filter((t) => (t.stats[target] ?? 0) > 0);
    take(pickWeighted(pool, (t) => score(t) * (1 + (t.stats[target] ?? 0)), rng));
  }

  // Everything else.
  while (out.length < count) {
    const pool = eligible(ctx, taken);
    if (pool.length === 0) break;
    take(pickWeighted(pool, score, rng));
  }

  // Keep the book at the end of the hand.
  if (bookSlot) out.push(out.shift()!);
  return out;
}

/** Turns stored keys back into tasks. */
export async function resolveCards(keys: string[], books: Book[]): Promise<Task[]> {
  const byKey = new Map(PRESET_TASKS.map((t) => [t.key, t]));
  const bookBy = new Map(books.map((b) => [b.key, b]));
  const out: Task[] = [];
  for (const k of keys) {
    if (k.startsWith("b_")) {
      const b = bookBy.get(k) ?? (await findBook(k));
      if (b) out.push(bookTask(b));
    } else {
      const t = byKey.get(k);
      if (t) out.push(t);
    }
  }
  return out;
}

async function save(userId: string, draw: DrawState) {
  const db = await getDb();
  await db.collection("users").updateOne({ _id: new ObjectId(userId) }, { $set: { draw } });
}

/** Today's hand, dealt on the first visit of the day. */
export async function ensureDraw(user: SessionUser, ctx: Omit<Context, "userId">) {
  const today = dayKey();
  const current = user.draw;
  if (current && current.day === today && current.keys.length > 0) {
    const cards = await resolveCards(current.keys, ctx.books);
    if (cards.length === current.keys.length) return { draw: current, cards };
  }

  const taste = ctx.taste ?? (await tasteOf(user));
  const cards = deal({ ...ctx, taste, userId: user.id }, `${user.id}:${today}:deal`, DRAW_SIZE);
  const draw: DrawState = { day: today, keys: cards.map((c) => c.key), swaps: 0, bonus: false };
  await save(user.id, draw);
  return { draw, cards };
}

export function doneToday(key: string, last: Record<string, Date>) {
  const at = last[key];
  return Boolean(at && at >= periodStart("daily")!);
}

/** Swaps one card of today's hand for a new one, free of charge. */
export async function replaceCard(userId: string, key: string) {
  const db = await getDb();
  const user = await db.collection<UserDoc>("users").findOne({ _id: new ObjectId(userId) });
  const draw = user?.draw;
  if (!user || !draw || draw.day !== dayKey() || !draw.keys.includes(key)) return;
  const last = await lastCompletions(userId);
  if (doneToday(key, last)) return;
  const keep = (await resolveCards(draw.keys, [])).filter((t) => t.key !== key);
  const [next] = deal(
    {
      userId,
      level: user.level,
      stats: { ...emptyStats(), ...user.stats },
      last,
      hidden: new Set(user.hiddenTasks ?? []),
      books: [],
      taste: await tasteOf({ id: userId, profile: user.profile, hiddenTasks: user.hiddenTasks }),
    },
    `${userId}:${draw.day}:replace:${key}`,
    1,
    keep,
    new Set(draw.keys)
  );
  if (next) await save(userId, { ...draw, keys: draw.keys.map((k) => (k === key ? next.key : k)) });
}
