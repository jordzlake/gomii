import { getDb } from "./db";
import { emptyStats } from "./stats";
import type { Task } from "./tasks";
import type { Genre, GenreBook } from "./trackers";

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

// -------------------------------------------------------------- Top by genre

const SUBJECT: Record<Genre, string> = {
  Fiction: "fiction", Fantasy: "fantasy", "Science fiction": "science_fiction", Mystery: "mystery", Romance: "romance", "Self-improvement": "self-help",
  History: "history", Biography: "biography", Business: "business", Science: "popular_science", Health: "health", Classics: "classics",
};

/** Well-loved books for when Open Library can't be reached. */
const SHELF: Record<Genre, [string, string][]> = {
  Fiction: [["To Kill a Mockingbird", "Harper Lee"], ["The Great Gatsby", "F. Scott Fitzgerald"], ["One Hundred Years of Solitude", "Gabriel García Márquez"], ["The Kite Runner", "Khaled Hosseini"], ["Beloved", "Toni Morrison"], ["The Alchemist", "Paulo Coelho"], ["Life of Pi", "Yann Martel"], ["Never Let Me Go", "Kazuo Ishiguro"]],
  Fantasy: [["The Hobbit", "J.R.R. Tolkien"], ["A Wizard of Earthsea", "Ursula K. Le Guin"], ["The Name of the Wind", "Patrick Rothfuss"], ["The Final Empire", "Brandon Sanderson"], ["A Game of Thrones", "George R.R. Martin"], ["Good Omens", "Terry Pratchett and Neil Gaiman"], ["The Fifth Season", "N.K. Jemisin"], ["Howl's Moving Castle", "Diana Wynne Jones"]],
  "Science fiction": [["Dune", "Frank Herbert"], ["Neuromancer", "William Gibson"], ["The Left Hand of Darkness", "Ursula K. Le Guin"], ["Foundation", "Isaac Asimov"], ["Kindred", "Octavia E. Butler"], ["The Martian", "Andy Weir"], ["The Hitchhiker's Guide to the Galaxy", "Douglas Adams"], ["The Three-Body Problem", "Liu Cixin"]],
  Mystery: [["And Then There Were None", "Agatha Christie"], ["The Hound of the Baskervilles", "Arthur Conan Doyle"], ["Gone Girl", "Gillian Flynn"], ["The Girl with the Dragon Tattoo", "Stieg Larsson"], ["In the Woods", "Tana French"], ["The Big Sleep", "Raymond Chandler"], ["The Name of the Rose", "Umberto Eco"], ["Rebecca", "Daphne du Maurier"]],
  Romance: [["Pride and Prejudice", "Jane Austen"], ["Jane Eyre", "Charlotte Brontë"], ["Outlander", "Diana Gabaldon"], ["The Notebook", "Nicholas Sparks"], ["Me Before You", "Jojo Moyes"], ["The Rosie Project", "Graeme Simsion"], ["The Hating Game", "Sally Thorne"], ["Persuasion", "Jane Austen"]],
  "Self-improvement": [["Atomic Habits", "James Clear"], ["The 7 Habits of Highly Effective People", "Stephen R. Covey"], ["Mindset", "Carol S. Dweck"], ["Deep Work", "Cal Newport"], ["Man's Search for Meaning", "Viktor E. Frankl"], ["How to Win Friends and Influence People", "Dale Carnegie"], ["The Power of Habit", "Charles Duhigg"], ["Quiet", "Susan Cain"]],
  History: [["Sapiens", "Yuval Noah Harari"], ["Guns, Germs, and Steel", "Jared Diamond"], ["The Silk Roads", "Peter Frankopan"], ["SPQR", "Mary Beard"], ["Open Veins of Latin America", "Eduardo Galeano"], ["1491", "Charles C. Mann"], ["The Guns of August", "Barbara W. Tuchman"], ["A Short History of Nearly Everything", "Bill Bryson"]],
  Biography: [["Long Walk to Freedom", "Nelson Mandela"], ["The Diary of a Young Girl", "Anne Frank"], ["Steve Jobs", "Walter Isaacson"], ["Becoming", "Michelle Obama"], ["I Know Why the Caged Bird Sings", "Maya Angelou"], ["Educated", "Tara Westover"], ["Born a Crime", "Trevor Noah"], ["Alexander Hamilton", "Ron Chernow"]],
  Business: [["The Psychology of Money", "Morgan Housel"], ["The Lean Startup", "Eric Ries"], ["Good to Great", "Jim Collins"], ["Thinking, Fast and Slow", "Daniel Kahneman"], ["Zero to One", "Peter Thiel"], ["Shoe Dog", "Phil Knight"], ["Never Split the Difference", "Chris Voss"], ["The Intelligent Investor", "Benjamin Graham"]],
  Science: [["Cosmos", "Carl Sagan"], ["A Brief History of Time", "Stephen Hawking"], ["The Selfish Gene", "Richard Dawkins"], ["Silent Spring", "Rachel Carson"], ["The Immortal Life of Henrietta Lacks", "Rebecca Skloot"], ["Surely You're Joking, Mr. Feynman!", "Richard P. Feynman"], ["The Gene", "Siddhartha Mukherjee"], ["Entangled Life", "Merlin Sheldrake"]],
  Health: [["Why We Sleep", "Matthew Walker"], ["The Body Keeps the Score", "Bessel van der Kolk"], ["Being Mortal", "Atul Gawande"], ["Born to Run", "Christopher McDougall"], ["Breath", "James Nestor"], ["The Body", "Bill Bryson"], ["Spark", "John J. Ratey"], ["In Defense of Food", "Michael Pollan"]],
  Classics: [["Don Quixote", "Miguel de Cervantes"], ["Crime and Punishment", "Fyodor Dostoevsky"], ["Frankenstein", "Mary Shelley"], ["The Odyssey", "Homer"], ["Wuthering Heights", "Emily Brontë"], ["Meditations", "Marcus Aurelius"], ["The Picture of Dorian Gray", "Oscar Wilde"], ["Middlemarch", "George Eliot"]],
};

export function slugKey(title: string) {
  const slug = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  // Titles in other alphabets have no Latin letters to use.
  const code = Array.from(title).reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)!) >>> 0, 7).toString(36);
  return `b_my_${slug.length > 2 ? slug : code}`;
}

/** Keeps a book on file, so finishing it later still counts as a quest. */
export async function rememberBooks(list: GenreBook[]) {
  if (!list.length) return;
  const db = await getDb();
  await db.collection<Book & { seenAt: Date }>("books").bulkWrite(
    list.map((b) => ({
      updateOne: {
        filter: { key: b.key },
        update: { $setOnInsert: { key: b.key, title: b.title, author: b.author, cover: b.cover, url: b.key.startsWith("b_ol_") ? `https://openlibrary.org/works/${b.key.slice(5)}` : `https://openlibrary.org/search?q=${encodeURIComponent(`${b.title} ${b.author}`)}`, source: "Open Library" as const, free: false, seenAt: new Date() } }, // never rewrites a book already on file
        upsert: true,
      },
    })),
    { ordered: false }
  );
}

const genreMemo = new Map<Genre, { at: number; books: GenreBook[] }>();

/** The most-read books of a genre on Open Library, refreshed once a day. */
export async function topByGenre(genre: Genre): Promise<GenreBook[]> {
  const hit = genreMemo.get(genre);
  if (hit && Date.now() - hit.at < DAY * 1000) return hit.books;
  let list: GenreBook[] = [];
  try {
    const q = new URLSearchParams({ q: `subject:${SUBJECT[genre]} language:eng`, sort: "readinglog", limit: "24", fields: "key,title,author_name,cover_i,number_of_pages_median" });
    const data = await getJson(`https://openlibrary.org/search.json?${q}`);
    const seen = new Set<string>();
    list = ((data?.docs ?? []) as Array<Record<string, unknown>>)
      .filter((d) => d.title && Array.isArray(d.author_name) && d.cover_i)
      .map((d) => ({
        key: `b_ol_${String(d.key).replace("/works/", "")}`,
        title: clean(String(d.title)),
        author: clean((d.author_name as string[])[0]),
        cover: `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`,
        pages: Number(d.number_of_pages_median) || 0,
      }))
      .filter((b) => b.title.length < 90 && !seen.has(b.title.toLowerCase()) && Boolean(seen.add(b.title.toLowerCase())))
      .slice(0, 12);
  } catch {
    /* the built-in shelf covers it */
  }
  if (list.length < 6) return SHELF[genre].map(([title, author]) => ({ key: slugKey(title), title, author, cover: null, pages: 0 }));
  await rememberBooks(list).catch(() => undefined);
  genreMemo.set(genre, { at: Date.now(), books: list });
  return list;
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
