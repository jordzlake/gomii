import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import { getUserId, UserDoc } from "@/lib/auth";
import { customTasks, lastCompletions } from "@/lib/queries";
import { MAX_STATS } from "@/lib/ai/allocate";
import { normaliseProfile, planFor } from "@/lib/ai/plan";
import { dayKey, doneToday, weakestStats } from "@/lib/draw";
import { DIFFICULTY, Difficulty, STAT_KEYS, StatKey, emptyStats } from "@/lib/stats";
import { isIcon } from "@/data/emoji";
import type { Repeat } from "@/lib/taskMeta";

const REPEATS: Repeat[] = ["once", "daily", "weekly", "monthly", "yearly"];
const MAX_ADD = 20;

/**
 * { action: "make", profile, seed } saves what the player said and returns a list for them.
 * { action: "add", tasks }          adds the ones they kept.
 */
export async function POST(req: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const db = await getDb();
  const users = db.collection<UserDoc>("users");
  const _id = new ObjectId(userId);

  if (body.action === "make") {
    const user = await users.findOne({ _id });
    if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
    const profile = normaliseProfile(body.profile ?? {});
    if (!profile.aims.length && !profile.interests.length) {
      return NextResponse.json({ error: "Tell Miimii at least one thing you'd like to do." }, { status: 400 });
    }
    const [mine, last] = await Promise.all([customTasks(userId), lastCompletions(userId)]);

    // Today's hand is dealt again to match, unless it's already under way.
    const draw = user.draw;
    const started = draw?.day === dayKey() && draw.keys.some((k) => doneToday(k, last));
    const changed = JSON.stringify({ ...user.profile, updatedAt: 0 }) !== JSON.stringify({ ...profile, updatedAt: 0 });
    await users.updateOne(
      { _id },
      { $set: { profile: { ...profile, updatedAt: new Date() }, ...(changed && !started && !draw?.swaps ? { draw: null } : {}) } }
    );

    const tasks = planFor(profile, {
      have: mine.map((t) => t.title),
      skip: new Set([...(user.hiddenTasks ?? []), ...Object.keys(last)]),
      level: user.level,
      seed: `${userId}:${String(body.seed ?? 1).slice(0, 12)}`,
      weakest: weakestStats({ ...emptyStats(), ...user.stats }),
    });
    return NextResponse.json({ profile, tasks });
  }

  if (body.action === "add") {
    const have = new Set((await customTasks(userId)).map((t) => t.title.toLowerCase()));
    const docs = (Array.isArray(body.tasks) ? body.tasks : []).slice(0, MAX_ADD).flatMap((t: Record<string, unknown>) => {
      const title = String(t?.title ?? "").trim().slice(0, 140);
      const difficulty = t?.difficulty as Difficulty;
      const repeat = t?.repeat as Repeat;
      const keys = Array.from(
        new Set((Array.isArray(t?.statKeys) ? t.statKeys : []).filter((k): k is StatKey => (STAT_KEYS as unknown[]).includes(k)))
      ).slice(0, MAX_STATS);
      if (title.length < 2 || have.has(title.toLowerCase()) || !Object.keys(DIFFICULTY).includes(difficulty) || !REPEATS.includes(repeat) || !keys.length) return [];
      have.add(title.toLowerCase());
      const stats = emptyStats();
      for (const k of keys) stats[k] = DIFFICULTY[difficulty].points;
      return [
        {
          userId,
          title,
          category: String(t.category ?? "Custom").slice(0, 40),
          icon: typeof t.icon === "string" && isIcon(t.icon) ? t.icon : "sparkles",
          difficulty,
          repeat,
          stats,
          penalty: false,
          createdAt: new Date(),
        },
      ];
    });
    if (docs.length) await db.collection("tasks").insertMany(docs);
    return NextResponse.json({ ok: true, added: docs.length });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
