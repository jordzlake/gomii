import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { customTasks, decorate, lastCompletions } from "@/lib/queries";
import { topBooks } from "@/lib/books";
import { resolveCards } from "@/lib/draw";
import { PRESET_TASKS, isAvailable, type ClientTask } from "@/lib/tasks";
import { dayKey } from "@/lib/draw";

export const dynamic = "force-dynamic";

/** Everything the player could check off by saying its name. */
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const hidden = new Set(user.hiddenTasks ?? []);
  const [custom, last] = await Promise.all([customTasks(user.id), lastCompletions(user.id)]);
  const keys = user.draw && user.draw.day === dayKey() ? user.draw.keys : [];
  const books = keys.some((k) => k.startsWith("b_")) ? await topBooks() : [];
  const cards = await resolveCards(keys, books);

  const mine = decorate(custom, user.level, last, hidden).filter((t) => !t.hidden);
  const hand: ClientTask[] = cards.map((t) => ({
    ...t,
    unlocked: true,
    hidden: false,
    inDraw: true,
    available: isAvailable(t.repeat, last[t.key] ?? null),
  }));
  const dealt = new Set(keys);
  const pool = decorate(PRESET_TASKS, user.level, last, hidden).filter((t) => t.unlocked && !t.hidden && !dealt.has(t.key));

  return NextResponse.json({ tasks: [...mine, ...hand, ...pool] });
}
