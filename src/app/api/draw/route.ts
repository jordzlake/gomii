import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import { getUserId, UserDoc } from "@/lib/auth";
import { lastCompletions } from "@/lib/queries";
import { tasteOf } from "@/lib/taste";
import { topBooks } from "@/lib/books";
import { dayKey, deal, doneToday, resolveCards } from "@/lib/draw";
import { FREE_SWAPS, SWAP_COST, emptyStats } from "@/lib/stats";

/** Swap one card, or reshuffle every card not finished yet. */
export async function POST(req: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const action = body.action === "shuffle" ? "shuffle" : "swap";
  const key = String(body.key ?? "");

  const db = await getDb();
  const users = db.collection<UserDoc>("users");
  const user = await users.findOne({ _id: new ObjectId(userId) });
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const today = dayKey();
  const draw = user.draw;
  if (!draw || draw.day !== today) {
    return NextResponse.json({ error: "A new day started. Refresh to see today's cards." }, { status: 409 });
  }

  const paid = draw.swaps >= FREE_SWAPS;
  if (paid && (user.coins ?? 0) < SWAP_COST) {
    return NextResponse.json(
      { error: `Out of free swaps. Another costs ${SWAP_COST} coins.` },
      { status: 402 }
    );
  }

  const [last, books, taste] = await Promise.all([
    lastCompletions(userId),
    topBooks(),
    tasteOf({ id: userId, profile: user.profile, hiddenTasks: user.hiddenTasks }),
  ]);
  const ctx = {
    userId,
    level: user.level,
    stats: { ...emptyStats(), ...user.stats },
    last,
    hidden: new Set(user.hiddenTasks ?? []),
    books,
    taste,
  };

  const current = await resolveCards(draw.keys, books);
  const exclude = new Set(draw.keys);
  const seed = `${userId}:${today}:${action}:${draw.swaps}`;
  let keys: string[];

  if (action === "swap") {
    const index = draw.keys.indexOf(key);
    if (index < 0) return NextResponse.json({ error: "That card is not in today's hand." }, { status: 400 });
    if (doneToday(key, last)) return NextResponse.json({ error: "You already finished that one." }, { status: 409 });
    const keep = current.filter((t) => t.key !== key);
    const [next] = deal(ctx, seed, 1, keep, exclude);
    if (!next) return NextResponse.json({ error: "No other cards to swap in yet. Level up to unlock more." }, { status: 409 });
    keys = [...draw.keys];
    keys[index] = next.key;
  } else {
    const keep = current.filter((t) => doneToday(t.key, last));
    if (keep.length === current.length) {
      return NextResponse.json({ error: "Every card is already done today." }, { status: 409 });
    }
    const fresh = deal(ctx, seed, draw.keys.length - keep.length, keep, exclude);
    let f = 0;
    keys = draw.keys.map((k) => (keep.some((t) => t.key === k) ? k : fresh[f++]?.key ?? k));
  }

  await users.updateOne(
    { _id: user._id },
    {
      $set: { draw: { ...draw, keys, swaps: draw.swaps + 1 } },
      ...(paid ? { $inc: { coins: -SWAP_COST } } : {}),
    }
  );

  return NextResponse.json({ ok: true, keys, swaps: draw.swaps + 1, spent: paid ? SWAP_COST : 0 });
}
