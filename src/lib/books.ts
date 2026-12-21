import { getDb } from "./db";
import { emptyStats } from "./stats";
import type { Task } from "./tasks";

// Book recommendations come from two open sources:
//   Open Library trending  https://openlibrary.org/developers/api
//   Project Gutenberg's most downloaded, through Gutendex  https://gutendex.com
// Both are cached for a day. Every book that is shown is also written to the
// `books` collection, so finishing one later never depends on the API being up.

export type Book = {
  key: string;
  title: string;
  author: string;
  cover: string | null;
  url: string;
  source: "Open Library" | "Project Gutenberg";
  free: boolean;
};

const DAY = 60 * 60 * 24;

/** Used when both APIs are unreachable. All free on Project Gutenberg. */
const FALLBACK: Book[] = [
  [2680, "Meditations", "Marcus Aurelius"],
  [1342, "Pride and Prejudice", "Jane Austen"],
  [84, "Frankenstein", "Mary Shelley"],
  [132, "The Art of War", "Sun Tzu"],
  [205, "Walden", "Henry David Thoreau"],
  [1661, "The Adventures of Sherlock Holmes", "Arthur Conan Doyle"],
  [11, "Alice's Adventures in Wonderland", "Lewis Carroll"],
  [2701, "Moby Dick", "Herman Melville"],
  [120, "Treasure Island", "Robert Louis Stevenson"],
  [345, "Dracula", "Bram Stoker"],
  [1260, "Jane Eyre", "Charlotte Brontë"],
  [1232, "The Prince", "Niccolò Machiavelli"],
].map(([id, title, author]) => ({
  key: `b_pg_${id}`,
  title: title as string,
  author: author as string,
  cover: `https://www.gutenberg.org/cache/epub/${id}/pg${id}.cover.medium.jpg`,
  url: `https://www.gutenberg.org/ebooks/${id}`,
  source: "Project Gutenberg" as const,
  free: true,
}));

function clean(s: string) {
  return s.replace(/\s+/g, " ").trim();
}

/** "Austen, Jane" -> "Jane Austen" */
function flipName(name: string) {
  const parts = name.split(",").map((p) => p.trim());
  return parts.length === 2 ? `${parts[1]} ${parts[0]}` : name;
}

async function getJson(url: string) {
  const res = await fetch(url, {
    next: { revalidate: DAY },
    signal: AbortSignal.timeout(6000),
    headers: { "User-Agent": "gomii/2.0 (self-improvement app)" },
  });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json();
}

async function openLibraryTrending(): Promise<Book[]> {
  const data = await getJson("https://openlibrary.org/trending/weekly.json?limit=40");
  const works: Array<Record<string, unknown>> = data?.works ?? [];
  return works
    .filter((w) => w.title && Array.isArray(w.author_name) && (w.author_name as string[]).length > 0)
    .map((w) => {
      const id = String(w.key ?? "").replace("/works/", "");
      return {
        key: `b_ol_${id}`,
        title: clean(String(w.title)),
        author: clean((w.author_name as string[])[0]),
        cover: w.cover_i ? `https://covers.openlibrary.org/b/id/${w.cover_i}-M.jpg` : null,
        url: `https://openlibrary.org${w.key}`,
        source: "Open Library" as const,
        free: Boolean(w.ebook_access === "public"),
      };
    })
    .filter((b) => b.key.length > 5 && b.title.length < 90);
}

async function gutenbergPopular(): Promise<Book[]> {
  const data = await getJson("https://gutendex.com/books/?sort=popular&languages=en");
  const results: Array<Record<string, unknown>> = data?.results ?? [];
  return results
    .filter((b) => Array.isArray(b.authors) && (b.authors as unknown[]).length > 0)
    .map((b) => {
      const formats = (b.formats ?? {}) as Record<string, string>;
      return {
        key: `b_pg_${b.id}`,
        title: clean(String(b.title).split(";")[0]),
        author: flipName(clean((b.authors as { name: string }[])[0].name)),
        cover: formats["image/jpeg"] ?? null,
        url: `https://www.gutenberg.org/ebooks/${b.id}`,
        source: "Project Gutenberg" as const,
        free: true,
      };
    })
    .filter((b) => b.title.length < 90);
}

let memo: { at: number; books: Book[] } | null = null;
let loading: Promise<Book[]> | null = null;

/** Trending and classic books. A slow book site never holds a page up: a built-in list covers it. */
export async function topBooks(): Promise<Book[]> {
  if (memo && Date.now() - memo.at < DAY * 1000) return memo.books;
  loading ??= loadBooks().finally(() => {
    loading = null;
  });
  if (memo) return memo.books; // yesterday's list, while today's loads
  const late = new Promise<Book[]>((r) => setTimeout(() => r(FALLBACK), 500));
  return Promise.race([loading.catch(() => FALLBACK), late]);
}

/** Interleaves both sources so each shows up. */
async function loadBooks(): Promise<Book[]> {
  const [ol, pg] = await Promise.all([
    openLibraryTrending().catch(() => [] as Book[]),
    gutenbergPopular().catch(() => [] as Book[]),
  ]);

  const merged: Book[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < Math.max(ol.length, pg.length); i++) {
    for (const b of [ol[i], pg[i]]) {
      if (!b) continue;
      const id = b.title.toLowerCase();
      if (seen.has(id)) continue;
      seen.add(id);
      merged.push(b);
    }
  }

  const books = merged.length >= 6 ? merged : [...merged, ...FALLBACK.filter((f) => !seen.has(f.title.toLowerCase()))];

  // Remember them, so a recommendation can still be completed next month.
  try {
    const db = await getDb();
    if (books.length) {
      await db.collection<Book & { seenAt: Date }>("books").bulkWrite(
        books.map((b) => ({
          updateOne: { filter: { key: b.key }, update: { $set: { ...b, seenAt: new Date() } }, upsert: true },
        })),
        { ordered: false }
      );
    }
  } catch {
    /* the list still works without the cache */
  }

  memo = { at: Date.now(), books };
  return books;
}

export async function findBook(key: string): Promise<Book | null> {
  const fallback = FALLBACK.find((b) => b.key === key);
  try {
    const db = await getDb();
    const doc = await db.collection<Book>("books").findOne({ key }, { projection: { _id: 0 } });
    return (doc as Book | null) ?? fallback ?? null;
  } catch {
    return fallback ?? null;
  }
}

export function bookTask(b: Book): Task {
  const stats = { ...emptyStats(), SKI: 2, CUL: 2, SUC: 1 };
  return {
    key: b.key,
    title: `Read “${b.title}”`,
    byline: `${b.author} · ${b.source}${b.free ? " · free to read" : ""}`,
    category: "Books",
    icon: "books",
    levelUnlocked: 1,
    repeat: "once",
    difficulty: "hard",
    stats,
    points: 5,
    custom: false,
    tip:
      b.source === "Project Gutenberg"
        ? "A classic that is free to read online or download as an e-book."
        : "Trending on Open Library this week. Check your library app for a free loan.",
    url: b.url,
    cover: b.cover ?? undefined,
  };
}
