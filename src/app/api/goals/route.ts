import { MAX_STATS } from "@/lib/ai/allocate";
import { NextResponse } from "next/server";
import { Db, ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import { getUserId, UserDoc } from "@/lib/auth";
import {
  GOAL_POINTS_PER_STAT,
  STAT_KEYS,
  StatBlock,
  StatKey,
  XP_PER_POINT,
  addStats,
  applyXp,
  coinsFor,
  emptyStats,
  lifetimeXp,
  statTotal,
} from "@/lib/stats";
import { IconName, isIcon } from "@/data/emoji";
import { GoalDoc, GoalStep } from "@/lib/queries";

const MAX_STEPS = 40;

function cleanTitles(input: unknown): string[] {
  const list = Array.isArray(input) ? input : typeof input === "string" ? input.split("\n") : [];
  return list
    .map((t) => String(t).trim().replace(/^[-*•\d.)\s]+/, "").slice(0, 120))
    .filter((t) => t.length >= 2);
}

function newStep(title: string): GoalStep {
  return { id: new ObjectId().toString(), title, done: false, doneAt: null };
}

export async function POST(req: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const body = await req.json();
  const title = String(body.title ?? "").trim();
  const detail = String(body.detail ?? "").trim();
  const icon = (isIcon(body.icon) ? body.icon : "mountain") as IconName;
  const statKeys: StatKey[] = (Array.isArray(body.statKeys) ? body.statKeys : []).filter(
    (k: string): k is StatKey => (STAT_KEYS as string[]).includes(k)
  );
  const steps = cleanTitles(body.steps).slice(0, MAX_STEPS).map(newStep);

  if (title.length < 2) return NextResponse.json({ error: "Give the goal a name." }, { status: 400 });
  if (statKeys.length === 0) return NextResponse.json({ error: "Pick at least one stat." }, { status: 400 });
  if (new Set(statKeys).size > MAX_STATS) return NextResponse.json({ error: `A goal can pay into up to ${MAX_STATS} stats.` }, { status: 400 });

  const db = await getDb();
  await db.collection("goals").insertOne({
    userId,
    title,
    detail,
    icon,
    statKeys,
    steps,
    completed: false,
    completedAt: null,
    createdAt: new Date(),
  });

  return NextResponse.json({ ok: true });
}

/** Completing a goal pays 10 points into every stat it was tagged with. */
async function completeGoal(db: Db, userId: string, goal: GoalDoc) {
  const stats: StatBlock = emptyStats();
  for (const k of goal.statKeys as StatKey[]) stats[k] = GOAL_POINTS_PER_STAT;

  const users = db.collection<UserDoc>("users");
  const user = await users.findOne({ _id: new ObjectId(userId) });
  if (!user) return null;

  // Claim it first so a double tap can never pay twice.
  const claim = await db
    .collection("goals")
    .updateOne({ _id: goal._id, completed: false }, { $set: { completed: true, completedAt: new Date() } });
  if (claim.modifiedCount === 0) return null;

  const points = statTotal(stats);
  const xp = points * XP_PER_POINT;
  const coins = coinsFor(points);
  const { level, xp: newXp, levelsGained } = applyXp(user.level, user.xp, xp);

  await Promise.all([
    users.updateOne({ _id: user._id }, { $set: { stats: addStats(user.stats, stats), level, xp: newXp }, $inc: { coins } }),
    db.collection("completions").insertOne({
      userId,
      taskKey: `g_${goal._id.toString()}`,
      title: goal.title,
      category: "Long term goal",
      repeat: "once",
      stats,
      points,
      xp,
      coins,
      completedAt: new Date(),
    }),
  ]);

  return { title: goal.title, stats, xp, coins, level, levelsGained, streak: user.streak, totalXp: lifetimeXp(level, newXp) };
}

/**
 * Actions on a goal:
 *   { id }                           claim a goal that has no steps
 *   { id, action: "addSteps", titles }  append tasks (array, or one per line)
 *   { id, action: "toggleStep", stepId } tick or untick a task; the last tick completes the goal
 *   { id, action: "removeStep", stepId }
 */
export async function PATCH(req: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const id = String(body.id ?? "");
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Unknown goal." }, { status: 400 });

  const db = await getDb();
  const goals = db.collection<GoalDoc>("goals");
  const goal = await goals.findOne({ _id: new ObjectId(id), userId });
  if (!goal) return NextResponse.json({ error: "Unknown goal." }, { status: 404 });
  if (goal.completed) return NextResponse.json({ error: "That goal is already achieved." }, { status: 409 });

  const steps = goal.steps ?? [];

  switch (body.action) {
    case "addSteps": {
      const add = cleanTitles(body.titles).map(newStep);
      if (add.length === 0) return NextResponse.json({ error: "Write a task first." }, { status: 400 });
      if (steps.length + add.length > MAX_STEPS) {
        return NextResponse.json({ error: `A goal can hold up to ${MAX_STEPS} tasks.` }, { status: 400 });
      }
      const next = [...steps, ...add];
      await goals.updateOne({ _id: goal._id }, { $set: { steps: next } });
      return NextResponse.json({ ok: true, steps: next });
    }

    case "removeStep": {
      const next = steps.filter((s) => s.id !== body.stepId);
      await goals.updateOne({ _id: goal._id }, { $set: { steps: next } });
      // Removing the last open task can finish the goal.
      if (next.length > 0 && next.every((s) => s.done)) {
        const reward = await completeGoal(db, userId, { ...goal, steps: next });
        return NextResponse.json({ ok: true, steps: next, completed: Boolean(reward), reward });
      }
      return NextResponse.json({ ok: true, steps: next });
    }

    case "toggleStep": {
      const target = steps.find((s) => s.id === body.stepId);
      if (!target) return NextResponse.json({ error: "Unknown task." }, { status: 404 });
      const next = steps.map((s) =>
        s.id === target.id ? { ...s, done: !s.done, doneAt: s.done ? null : new Date() } : s
      );
      await goals.updateOne({ _id: goal._id }, { $set: { steps: next } });
      if (next.every((s) => s.done)) {
        const reward = await completeGoal(db, userId, { ...goal, steps: next });
        return NextResponse.json({ ok: true, steps: next, completed: Boolean(reward), reward });
      }
      return NextResponse.json({ ok: true, steps: next, done: !target.done });
    }

    default: {
      if (steps.length > 0 && !steps.every((s) => s.done)) {
        return NextResponse.json({ error: "Finish its tasks first. The goal completes with the last one." }, { status: 409 });
      }
      const reward = await completeGoal(db, userId, goal);
      if (!reward) return NextResponse.json({ error: "Already claimed." }, { status: 409 });
      return NextResponse.json(reward);
    }
  }
}

export async function DELETE(req: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "Unknown goal." }, { status: 400 });

  const db = await getDb();
  await db.collection("goals").deleteOne({ _id: new ObjectId(id), userId });
  return NextResponse.json({ ok: true });
}
