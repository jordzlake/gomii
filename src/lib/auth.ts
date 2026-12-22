import { cache } from "react";
import { cookies } from "next/headers";
import { settleMissed } from "./penalty";
import type { Profile } from "./ai/plan";
import { SignJWT, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { getDb } from "./db";
import { emptyStats, StatBlock } from "./stats";

const COOKIE = "gomii_session";
const secret = new TextEncoder().encode(process.env.AUTH_SECRET || "dev-only-secret-change-me");

export type UserDoc = {
  _id: ObjectId;
  email: string;
  username: string;
  passwordHash: string;
  avatarId: string;
  level: number;
  xp: number;
  coins: number;
  stats: StatBlock;
  streak: number;
  lastCompletedOn: string | null;
  trackFriends: boolean;
  hiddenTasks: string[];
  cheersReceived: number;
  friendsSeenAt: Date | null;
  /** Today's dealt cards. Rebuilt the first time the player opens the app each day. */
  draw?: DrawState | null;
  /** Web Push subscriptions, one per device that turned reminders on. */
  pushSubs?: PushSub[];
  /** The player's IANA time zone, so reminders arrive at local times. */
  tz?: string;
  /** Last local day each reminder slot was sent, e.g. { morning: "2026-12-21" }. */
  notified?: Record<string, string>;
  /** Trackers switched on or off by hand; otherwise the profile decides. */
  trackers?: Partial<Record<"meals" | "workouts" | "books", boolean>>;
  /** What the player told Miimii about themselves. */
  profile?: Profile | null;
  createdAt: Date;
};

export type PushSub = { endpoint: string; keys: { p256dh: string; auth: string }; expirationTime?: number | null };

export type DrawState = {
  day: string;
  keys: string[];
  swaps: number;
  bonus: boolean;
};

export type SessionUser = Omit<UserDoc, "passwordHash" | "_id"> & { id: string };

export function newUserDefaults(avatarId: string) {
  return {
    avatarId,
    level: 1,
    xp: 0,
    coins: 0,
    stats: emptyStats(),
    streak: 0,
    lastCompletedOn: null as string | null,
    trackFriends: true,
    hiddenTasks: [] as string[],
    cheersReceived: 0,
    friendsSeenAt: null as Date | null,
    draw: null as DrawState | null,
    createdAt: new Date(),
  };
}

export async function createSession(userId: string) {
  const token = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(secret);
  cookies().set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function destroySession() {
  cookies().delete(COOKIE);
}

export async function getUserId(): Promise<string | null> {
  const token = cookies().get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret);
    return (payload.sub as string) ?? null;
  } catch {
    return null;
  }
}

export function toSessionUser(doc: UserDoc): SessionUser {
  const { _id, passwordHash, ...rest } = doc;
  return { id: _id.toString(), ...rest };
}

/** The signed-in player. Shared by the layout and the page, so it is looked up once per request. */
export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const id = await getUserId();
  if (!id) return null;
  // Charge any missed routines before anything reads the player's stats.
  await settleMissed(id).catch(() => undefined);
  const db = await getDb();
  const doc = await db.collection<UserDoc>("users").findOne({ _id: new ObjectId(id) });
  return doc ? toSessionUser(doc) : null;
});
