import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import { getUserId, UserDoc } from "@/lib/auth";
import { findTask } from "@/lib/queries";
import { isAvailable, periodStart } from "@/lib/tasks";
import { dayKey, yesterdayKey } from "@/lib/draw";
import { DECK_BONUS, XP_PER_POINT, addStats, applyXp, coinsFor, lifetimeXp, statTotal } from "@/lib/stats";

export async function POST(req: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const { key } = await req.json().catch(() => ({}));
  if (typeof key !== "string") return NextResponse.json({ error: "Missing task." }, { status: 400 });

  const db = await getDb();
  const users = db.collection<UserDoc>("users");
  const user = await users.findOne({ _id: new ObjectId(userId) });
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const task = await findTask(userId, key);
  if (!task) return NextResponse.json({ error: "That task no longer exists." }, { status: 404 });
  if (task.levelUnlocked > user.level) {
    return NextResponse.json({ error: "This task is still locked." }, { status: 403 });
  }

  const last = await db
    .collection("completions")
    .find({ userId, taskKey: key })
    .sort({ completedAt: -1 })
    .limit(1)
    .toArray();

  if (!isAvailable(task.repeat, last[0]?.completedAt ?? null)) {
    return NextResponse.json({ error: "Already done for this period." }, { status: 409 });
  }

  const today = dayKey();
  const points = statTotal(task.stats);
  let xp = points * XP_PER_POINT;
  let coins = coinsFor(points);

  // Clearing every card in today's draw pays a bonus, once.
  let bonus: { xp: number; coins: number } | null = null;
  const draw = user.draw;
  if (draw && draw.day === today && !draw.bonus && draw.keys.includes(key)) {
    const others = draw.keys.filter((k) => k !== key);
    const doneOthers = others.length
      ? await db
          .collection("completions")
          .distinct("taskKey", { userId, taskKey: { $in: others }, completedAt: { $gte: periodStart("daily")! } })
      : [];
    if (doneOthers.length === others.length) {
      bonus = DECK_BONUS;
      xp += bonus.xp;
      coins += bonus.coins;
    }
  }

  const { level, xp: newXp, levelsGained } = applyXp(user.level, user.xp, xp);

  let streak = user.streak;
  if (user.lastCompletedOn !== today) {
    streak = user.lastCompletedOn === yesterdayKey() ? user.streak + 1 : 1;
  }

  await Promise.all([
    db.collection("completions").insertOne({
      userId,
      taskKey: key,
      title: task.title,
      category: task.category,
      // Stored so the friend log can show achievements and skip repeating chores.
      repeat: task.repeat,
      stats: task.stats,
      points,
      xp,
      coins,
      completedAt: new Date(),
    }),
    users.updateOne(
      { _id: user._id },
      {
        $set: {
          stats: addStats(user.stats, task.stats),
          level,
          xp: newXp,
          streak,
          lastCompletedOn: today,
          ...(bonus ? { "draw.bonus": true } : {}),
        },
        $inc: { coins },
      }
    ),
  ]);

  return NextResponse.json({
    title: task.title,
    icon: task.icon,
    stats: task.stats,
    xp,
    coins,
    level,
    levelsGained,
    streak,
    bonus,
    totalXp: lifetimeXp(level, newXp),
  });
}
