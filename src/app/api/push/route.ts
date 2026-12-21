import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import { getUserId } from "@/lib/auth";
import { pushConfigured, sendPush, userById } from "@/lib/reminders";

/** Whether server push is set up, and how many devices this player has subscribed. */
export async function GET() {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const user = await userById(userId);
  return NextResponse.json({ configured: pushConfigured(), devices: user?.pushSubs?.length ?? 0 });
}

/** Saves this device's subscription and time zone, then sends a hello. */
export async function POST(req: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { subscription, tz } = await req.json().catch(() => ({}));
  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    return NextResponse.json({ error: "That subscription is incomplete." }, { status: 400 });
  }
  const db = await getDb();
  const _id = new ObjectId(userId);
  const sub = { endpoint: String(subscription.endpoint), keys: { p256dh: String(subscription.keys.p256dh), auth: String(subscription.keys.auth) } };
  await db.collection("users").updateOne({ _id }, { $pull: { pushSubs: { endpoint: sub.endpoint } } } as never);
  await db.collection("users").updateOne({ _id }, { $push: { pushSubs: sub }, $set: { tz: typeof tz === "string" ? tz.slice(0, 64) : "UTC" } } as never);

  const user = await userById(userId);
  if (user) {
    await sendPush(
      { ...user, pushSubs: [sub] },
      { title: "Reminders are on", body: "gomii will nudge you at 9:00, 13:00, 19:00 and 21:00 when something needs you.", url: "/today", tag: "gomii-hello" }
    );
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { endpoint } = await req.json().catch(() => ({}));
  const db = await getDb();
  await db
    .collection("users")
    .updateOne({ _id: new ObjectId(userId) }, endpoint ? ({ $pull: { pushSubs: { endpoint } } } as never) : { $set: { pushSubs: [] } });
  return NextResponse.json({ ok: true });
}
