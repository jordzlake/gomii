import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/db";
import { getUserId } from "@/lib/auth";
import { rememberBooks, slugKey } from "@/lib/books";
import { MEALS, MEAL_TAGS, TRACKERS, WORKOUTS, type BookStatus, type MealName, type TrackerKind } from "@/lib/trackers";

const no = (error: string, status = 400) => NextResponse.json({ error }, { status });
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const num = (v: unknown, max: number, dp = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(Math.min(max, Math.max(0, n)) * 10 ** dp) / 10 ** dp : 0;
};
const STATUS: BookStatus[] = ["want", "reading", "done"];

function read(kind: TrackerKind, b: Record<string, unknown>) {
  if (kind === "meals") {
    const meal = b.meal as MealName;
    const text = str(b.text, 160);
    if (!MEALS.includes(meal)) return "Pick a meal.";
    if (!text) return "Say what you had.";
    const ids = MEAL_TAGS.map((t) => t.id);
    return { meal, text, tags: (Array.isArray(b.tags) ? b.tags : []).filter((t) => ids.includes(t)).slice(0, 5) };
  }
  if (kind === "workouts") {
    if (!WORKOUTS.some((w) => w.id === b.type)) return "Pick a kind of workout.";
    const minutes = num(b.minutes, 600);
    if (!minutes) return "How many minutes was it?";
    const moves = (Array.isArray(b.moves) ? b.moves : [])
      .map((m: Record<string, unknown>) => ({ name: str(m?.name, 40), sets: num(m?.sets, 50), reps: num(m?.reps, 999), weight: num(m?.weight, 999, 1) }))
      .filter((m) => m.name)
      .slice(0, 20);
    return { type: b.type, minutes, effort: num(b.effort, 2), km: num(b.km, 500, 1), moves };
  }
  const title = str(b.title, 120);
  if (!title) return "Which book is it?";
  const pages = num(b.pages, 5000);
  const status = STATUS.includes(b.status as BookStatus) ? (b.status as BookStatus) : "want";
  const cover = str(b.cover, 200);
  return {
    title,
    author: str(b.author, 80),
    bookKey: /^b_(?:ol|pg)_[\w-]+$/.test(str(b.bookKey, 90)) ? str(b.bookKey, 90) : slugKey(title),
    cover: /^https:\/\/(?:covers\.openlibrary\.org|www\.gutenberg\.org)\//.test(cover) ? cover : null,
    status,
    pages,
    page: status === "done" && pages ? pages : Math.min(num(b.page, 5000), pages || 5000),
    rating: num(b.rating, 5),
  };
}

/** Adds an entry, or with { tracker, on } shows or hides a tracker. */
export async function POST(req: Request) {
  const userId = await getUserId();
  if (!userId) return no("Sign in first.", 401);
  const b = await req.json().catch(() => ({}));
  const db = await getDb();

  if (b.tracker !== undefined) {
    if (!TRACKERS.some((t) => t.kind === b.tracker)) return no("Unknown tracker.");
    await db.collection("users").updateOne({ _id: new ObjectId(userId) }, { $set: { [`trackers.${b.tracker}`]: b.on === true } });
    return NextResponse.json({ ok: true });
  }

  const kind = b.kind as TrackerKind;
  if (!TRACKERS.some((t) => t.kind === kind)) return no("Unknown tracker.");
  const fields = read(kind, b);
  if (typeof fields === "string") return no(fields);

  if (kind === "books") {
    const f = fields as { bookKey: string; title: string; author: string; cover: string | null; pages: number };
    if (await db.collection("logs").findOne({ userId, kind, bookKey: f.bookKey })) return no("That book is already on your shelf.", 409);
    // Typed-in books go on file too, so finishing one can count as a quest.
    if (f.bookKey.startsWith("b_my_")) await rememberBooks([{ key: f.bookKey, title: f.title, author: f.author, cover: f.cover, pages: f.pages }]).catch(() => undefined);
  }
  const doc = { userId, kind, at: new Date(), ...fields };
  const r = await db.collection("logs").insertOne(doc);
  return NextResponse.json({ ok: true, id: r.insertedId.toString() });
}

/** Changes an entry: the whole of it, as sent. */
export async function PATCH(req: Request) {
  const userId = await getUserId();
  if (!userId) return no("Sign in first.", 401);
  const b = await req.json().catch(() => ({}));
  if (!ObjectId.isValid(String(b.id))) return no("Unknown entry.");
  const db = await getDb();
  const _id = new ObjectId(String(b.id));
  const old = await db.collection("logs").findOne({ _id, userId });
  if (!old) return no("Unknown entry.", 404);
  const fields = read(old.kind as TrackerKind, { ...old, ...b });
  if (typeof fields === "string") return no(fields);
  await db.collection("logs").updateOne({ _id, userId }, { $set: old.kind === "books" ? { ...fields, at: new Date() } : fields });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const userId = await getUserId();
  if (!userId) return no("Sign in first.", 401);
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!ObjectId.isValid(id)) return no("Unknown entry.");
  const db = await getDb();
  await db.collection("logs").deleteOne({ _id: new ObjectId(id), userId });
  return NextResponse.json({ ok: true });
}
