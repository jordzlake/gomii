import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getUserId } from "@/lib/auth";

/** Marks the missed-routine notices as read. */
export async function PATCH() {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const db = await getDb();
  await db.collection("penalties").updateMany({ userId, seen: false }, { $set: { seen: true } });
  return NextResponse.json({ ok: true });
}
