import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { coachFor } from "@/lib/coach";

/** Miimii's suggestions for right now. */
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { tips, interests } = await coachFor(user);
  return NextResponse.json({ tips: JSON.parse(JSON.stringify(tips)), interests, name: user.username });
}
