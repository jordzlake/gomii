import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import { getUserId } from "@/lib/auth";
import { emptyStats } from "@/lib/stats";

/**
 * { action: "tasks" }   deletes every task this player created.
 * { action: "account" } also wipes progress: stats, level, XP, coins, streak,
 *                       history, goals, categories and cheers. Sign-in, name,
 *                       character, friends and settings are kept.
 */
export async function POST(req: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const { action } = await req.json().catch(() => ({}));
  if (action !== "tasks" && action !== "account") {
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  }

  const db = await getDb();
  const _id = new ObjectId(userId);
  const custom = await db.collection("tasks").find({ userId }).toArray();
  const customKeys = custom.map((t) => `c_${t._id.toString()}`);

  await db.collection("tasks").deleteMany({ userId });
  await db.collection("trash").deleteMany({ userId });
  await db.collection("penalties").deleteMany({ userId, taskKey: { $in: customKeys } });

  if (action === "tasks") {
    await db.collection("users").updateOne({ _id }, { $pull: { hiddenTasks: { $in: customKeys } } } as never);
    return NextResponse.json({ ok: true, removed: custom.length });
  }

  const mine = await db.collection("completions").find({ userId }).project({ _id: 1 }).toArray();
  const ids = mine.map((c) => c._id.toString());

  await Promise.all([
    db.collection("logs").deleteMany({ userId }),
    db.collection("completions").deleteMany({ userId }),
    db.collection("goals").deleteMany({ userId }),
    db.collection("categories").deleteMany({ userId }),
    db.collection("penalties").deleteMany({ userId }),
    db.collection("cheers").deleteMany({ $or: [{ toUserId: userId }, { fromUserId: userId }, { completionId: { $in: ids } }] }),
    db.collection("users").updateOne(
      { _id },
      {
        $set: {
          stats: emptyStats(),
          level: 1,
          xp: 0,
          coins: 0,
          streak: 0,
          lastCompletedOn: null,
          hiddenTasks: [],
          cheersReceived: 0,
          draw: null,
          profile: null,
          trackers: {},
          notified: {},
        },
      }
    ),
  ]);

  return NextResponse.json({ ok: true, removed: custom.length });
}
