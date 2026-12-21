import webpush from "web-push";
import { ObjectId } from "mongodb";
import { getDb } from "./db";
import type { PushSub, UserDoc } from "./auth";
import type { CustomTaskDoc } from "./queries";
import { PRESET_TASKS, periodStart } from "./tasks";
import { findBook } from "./books";
import { DECK_BONUS, STATS, emptyStats, missCost } from "./stats";
import { dayKey, weakestStats } from "./draw";

// Reminders through the day, about the tasks that matter right now:
//   09:00 today's hand, 13:00 cards left, 19:00 routines at risk or the deck bonus,
//   21:00 last call for routines the player chose to lose points on.
// Times are the player's local time.

export const SLOTS = [
  { id: "morning", hour: 9 },
  { id: "midday", hour: 13 },
  { id: "evening", hour: 19 },
  { id: "lastcall", hour: 21 },
] as const;
export type SlotId = (typeof SLOTS)[number]["id"];

export type Reminder = { title: string; body: string; url: string; tag: string };

export function pushConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

let vapidSet = false;
function setupVapid() {
  if (vapidSet || !pushConfigured()) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:hello@example.com",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!
  );
  vapidSet = true;
}

/** Local hour and calendar day in a time zone. */
export function localClock(tz: string | undefined, now = new Date()) {
  const zone = tz || "UTC";
  try {
    const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", hourCycle: "h23" }).format(now));
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short" }).format(now);
    return { hour, day, weekday };
  } catch {
    return localClock("UTC", now);
  }
}

async function titleOf(key: string) {
  const preset = PRESET_TASKS.find((t) => t.key === key);
  if (preset) return preset.title;
  if (key.startsWith("b_")) {
    const b = await findBook(key);
    return b ? `Read “${b.title}”` : "a book pick";
  }
  return "a task";
}

/** The reminder for one slot, or null when there is nothing worth saying. */
export async function buildReminder(user: UserDoc, slot: SlotId, weekday = "Mon"): Promise<Reminder | null> {
  const db = await getDb();
  const userId = user._id.toString();
  const startOfDay = periodStart("daily")!;

  // Cards left in today's hand.
  const dealt = user.draw && user.draw.day === dayKey() ? user.draw.keys : [];
  const doneCards = dealt.length
    ? await db.collection("completions").distinct("taskKey", { userId, taskKey: { $in: dealt }, completedAt: { $gte: startOfDay } })
    : [];
  const open = dealt.filter((k) => !doneCards.includes(k));

  // Routines still open. Only the ones with the penalty switched on cost anything.
  const hidden = new Set(user.hiddenTasks ?? []);
  const routines = await db
    .collection<CustomTaskDoc>("tasks")
    .find({ userId, repeat: weekday === "Sun" ? { $in: ["daily", "weekly"] } : "daily" })
    .toArray();
  const atRisk: { title: string; xp: number }[] = [];
  const waiting: string[] = [];
  for (const r of routines) {
    const key = `c_${r._id.toString()}`;
    if (hidden.has(key)) continue;
    const since = periodStart(r.repeat as "daily" | "weekly")!;
    const done = await db.collection("completions").findOne({ userId, taskKey: key, completedAt: { $gte: since } });
    if (done) continue;
    waiting.push(r.title);
    if (r.penalty === true) atRisk.push({ title: r.title, xp: missCost({ ...emptyStats(), ...r.stats }).xp });
  }
  const riskXp = atRisk.reduce((n, r) => n + r.xp, 0);
  const riskNames = atRisk.slice(0, 2).map((r) => r.title).join(" and ") + (atRisk.length > 2 ? ` and ${atRisk.length - 2} more` : "");

  switch (slot) {
    case "morning": {
      const weak = STATS.find((s) => s.key === weakestStats({ ...emptyStats(), ...user.stats })[0])!;
      if (open.length === 0 && dealt.length === 0) {
        return { title: "A fresh hand is waiting", body: `Five new cards today, with a boost for your ${weak.name}.`, url: "/today", tag: "gomii-morning" };
      }
      if (open.length === 0) return null;
      return {
        title: "Today's hand is dealt",
        body: `Start with: ${await titleOf(open[0])}${open.length > 1 ? `, plus ${open.length - 1} more` : ""}.`,
        url: "/today",
        tag: "gomii-morning",
      };
    }
    case "midday": {
      if (open.length === 0) return null;
      return {
        title: `${open.length} ${open.length === 1 ? "card" : "cards"} left today`,
        body: `Next up: ${await titleOf(open[0])}.`,
        url: "/today",
        tag: "gomii-midday",
      };
    }
    case "evening": {
      if (atRisk.length) {
        return { title: `Don't lose ${riskXp} XP`, body: `${riskNames} ${atRisk.length === 1 ? "is" : "are"} still open today.`, url: "/today", tag: "gomii-evening" };
      }
      if (waiting.length) {
        return {
          title: waiting.length === 1 ? "One routine still open" : `${waiting.length} routines still open`,
          body: `There's still time for ${waiting.slice(0, 2).join(" and ")}${waiting.length > 2 ? ` and ${waiting.length - 2} more` : ""}.`,
          url: "/today",
          tag: "gomii-evening",
        };
      }
      if (open.length && user.draw && !user.draw.bonus) {
        return { title: `Clear the deck for +${DECK_BONUS.xp} XP`, body: `${open.length} to go. Try ${await titleOf(open[0])}.`, url: "/today", tag: "gomii-evening" };
      }
      return null;
    }
    case "lastcall": {
      if (!atRisk.length) return null;
      return {
        title: `Last call: ${atRisk[0].title}`,
        body: `Miss ${atRisk.length === 1 ? "it" : "them"} and lose ${riskXp} XP and some stat points when the day resets. Your level is safe.`,
        url: "/today",
        tag: "gomii-lastcall",
      };
    }
  }
}

/** Sends to every device; drops subscriptions the push service says are gone. */
export async function sendPush(user: UserDoc, payload: Reminder) {
  setupVapid();
  if (!vapidSet) return { sent: 0 };
  const db = await getDb();
  const dead: string[] = [];
  let sent = 0;
  for (const sub of user.pushSubs ?? []) {
    try {
      await webpush.sendNotification(sub as webpush.PushSubscription, JSON.stringify(payload), { TTL: 60 * 60 * 3 });
      sent++;
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) dead.push(sub.endpoint);
    }
  }
  if (dead.length) {
    await db.collection("users").updateOne({ _id: user._id }, { $pull: { pushSubs: { endpoint: { $in: dead } } } } as never);
  }
  return { sent };
}

/** Runs from the cron route: sends each due slot once per local day. */
export async function runReminders(now = new Date()) {
  const db = await getDb();
  const users = await db
    .collection<UserDoc>("users")
    .find({ "pushSubs.0": { $exists: true } })
    .toArray();
  let sent = 0;
  for (const user of users) {
    const clock = localClock(user.tz, now);
    const slot = SLOTS.find((s) => s.hour === clock.hour);
    if (!slot || user.notified?.[slot.id] === clock.day) continue;
    await db.collection("users").updateOne({ _id: user._id }, { $set: { [`notified.${slot.id}`]: clock.day } });
    const msg = await buildReminder(user, slot.id, clock.weekday);
    if (msg) sent += (await sendPush(user, msg)).sent;
  }
  return { users: users.length, sent };
}

export async function userById(id: string) {
  const db = await getDb();
  return db.collection<UserDoc>("users").findOne({ _id: new ObjectId(id) });
}

export type { PushSub };
