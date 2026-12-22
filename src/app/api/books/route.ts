import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { topByGenre } from "@/lib/books";
import { GENRES, type Genre } from "@/lib/trackers";

export const dynamic = "force-dynamic";

/** GET ?genre=Fantasy: the most-read books of a genre. */
export async function GET(req: Request) {
  if (!(await getUserId())) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const genre = new URL(req.url).searchParams.get("genre") as Genre;
  if (!GENRES.includes(genre)) return NextResponse.json({ error: "Unknown genre." }, { status: 400 });
  return NextResponse.json({ books: await topByGenre(genre) });
}
