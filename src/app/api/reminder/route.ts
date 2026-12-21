import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { SLOTS, SlotId, buildReminder, userById } from "@/lib/reminders";

/** In-app reminders (used when server push isn't set up): the message for one slot. */
export async function GET(req: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const url = new URL(req.url);
  const slot = url.searchParams.get("slot") as SlotId;
  if (!SLOTS.some((s) => s.id === slot)) return NextResponse.json({ error: "Unknown slot." }, { status: 400 });
  const user = await userById(userId);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const reminder = await buildReminder(user, slot, url.searchParams.get("weekday") ?? "Mon");
  return NextResponse.json({ reminder });
}
