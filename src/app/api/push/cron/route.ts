import { NextResponse } from "next/server";
import { runReminders } from "@/lib/reminders";

// Call this every hour (or more often; each reminder is sent once per local day).
// Protect it with CRON_SECRET: Vercel Cron sends it as a Bearer token, and other
// schedulers can pass ?key=CRON_SECRET.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const url = new URL(req.url);
  const auth = req.headers.get("authorization");
  if (!secret || (auth !== `Bearer ${secret}` && url.searchParams.get("key") !== secret)) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }
  return NextResponse.json(await runReminders());
}
