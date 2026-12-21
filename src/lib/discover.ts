import { createHash } from "node:crypto";
import { getDb } from "./db";
import { topBooks } from "./books";
import { allocateLexical } from "./ai/lexical";
import { STAT_KEYS, StatBlock, emptyStats, statTotal, difficultyFromPoints } from "./stats";
import type { Task } from "./taskMeta";
import type { IconName } from "@/data/emoji";

// Culturally relevant tasks, refreshed daily from open sources:
//   - Wikipedia's featured article of the day and "on this day" history
//     (https://en.wikipedia.org/api/rest_v1/), and
//   - this week's most-read books on Open Library.
// Anything touching violence, death, disasters or adult themes is skipped.
// Each discovery is stored, so it can still be completed after the day ends.

export type Discovery = {
  key: string;
  title: string;
  category: string;
  icon: IconName;
  stats: StatBlock;
  tip: string;
  url?: string;
  byline: string;
  day: string;
};

const BLOCK =
  /\b(death|dead|dies|died|kill|killed|killing|murder|shoot|shooting|shot|war|wars|attack|bomb|terror|massacre|rape|sex|sexual|porn|suicide|abuse|crash|disaster|genocide|execut|assassin|nazi|hitler|holocaust|earthquake|hurricane|flood|famine|plague|epidemic|pandemic|slave|slavery|riot|coup|torture|drug|cocaine|heroin|weapon|gun|missile|nuclear|invasion|battle|siege|crime|criminal|prison|hanged|beheaded|kidnap|hostage|explosion|fire kills|sank|sinking)\b/i;

const key = (s: string) => `d_${createHash("sha1").update(s).digest("hex").slice(0, 16)}`;

function dayParts(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return { y: d.getFullYear(), m: p(d.getMonth() + 1), d: p(d.getDate()), day: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` };
}

/** Base stats for a discovery, plus whatever the classifier reads into its subject. */
function statsFor(text: string, base: Partial<StatBlock>): StatBlock {
  const out = { ...emptyStats(), ...base };
  const a = allocateLexical(text);
  const extra = a?.stats.find((k) => !(base[k] ?? 0) && k !== "STR");
  if (extra) out[extra] += 1;
  return out;
}

async function getJson(url: string) {
  const res = await fetch(url, {
    next: { revalidate: 60 * 60 * 6 },
    signal: AbortSignal.timeout(6000),
    headers: { "User-Agent": "gomii/2 (self-improvement app)", "Api-User-Agent": "gomii/2 (self-improvement app)" },
  });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

async function fromWikipedia(): Promise<Discovery[]> {
  const { y, m, d, day } = dayParts();
  const data = await getJson(`https://en.wikipedia.org/api/rest_v1/feed/featured/${y}/${m}/${d}`);
  const out: Discovery[] = [];

  const tfa = data?.tfa;
  const tfaTitle: string | undefined = tfa?.normalizedtitle ?? tfa?.titles?.normalized;
  if (tfaTitle && !BLOCK.test(`${tfaTitle} ${tfa?.extract ?? ""}`)) {
    out.push({
      key: key(`tfa:${day}:${tfaTitle}`),
      title: `Read today's featured article: “${tfaTitle}”`,
      category: "Culture",
      icon: "globe",
      stats: statsFor(`${tfaTitle} ${tfa?.description ?? ""}`, { CUL: 1, SKI: 1 }),
      tip: "Wikipedia picks one outstanding article each day. Give it 15 minutes and note one thing that surprised you.",
      url: tfa?.content_urls?.desktop?.page,
      byline: "Today on Wikipedia",
      day,
    });
  }

  const events: { text?: string; year?: number; pages?: { titles?: { normalized?: string }; description?: string; content_urls?: { desktop?: { page?: string } } }[] }[] =
    data?.onthisday ?? [];
  for (const ev of events) {
    if (out.length >= 3) break;
    const page = ev.pages?.[0];
    const name = page?.titles?.normalized;
    if (!name || !ev.year || BLOCK.test(`${ev.text ?? ""} ${name} ${page?.description ?? ""}`)) continue;
    out.push({
      key: key(`otd:${day}:${name}`),
      title: `Learn the story of ${name}`,
      category: "Culture",
      icon: "hourglass",
      stats: statsFor(`${name} ${page?.description ?? ""}`, { CUL: 1, SKI: 1 }),
      tip: `It happened on this day in ${ev.year}. Read the summary, then tell someone one thing you learned.`,
      url: page?.content_urls?.desktop?.page,
      byline: `On this day in ${ev.year}`,
      day,
    });
  }
  return out;
}

async function fromBooks(): Promise<Discovery[]> {
  const { day } = dayParts();
  const books = (await topBooks()).filter((b) => b.source === "Open Library" && !BLOCK.test(b.title)).slice(0, 2);
  return books.map((b) => ({
    key: key(`talk:${b.key}`),
    title: `Talk about “${b.title}” with someone`,
    category: "Social",
    icon: "chat",
    stats: { ...emptyStats(), CHA: 1, CUL: 1 },
    tip: `${b.author}'s book is among the most-read on Open Library this week. Ask a friend if they've read it, or what they're reading instead.`,
    url: b.url,
    byline: "Trending this week",
    day,
  }));
}

let memo: { day: string; items: Discovery[] } | null = null;

/** Today's culture picks. Never throws: missing sources just mean fewer picks. */
export async function todaysDiscoveries(): Promise<Discovery[]> {
  const { day } = dayParts();
  if (memo?.day === day) return memo.items;
  const [wiki, books] = await Promise.all([fromWikipedia().catch(() => []), fromBooks().catch(() => [])]);
  const items = [...wiki, ...books];
  try {
    if (items.length) {
      const db = await getDb();
      await db.collection("discoveries").bulkWrite(
        items.map((d) => ({ updateOne: { filter: { key: d.key }, update: { $set: d }, upsert: true } })),
        { ordered: false }
      );
    }
  } catch {
    /* still usable for today */
  }
  memo = { day, items };
  return items;
}

export async function findDiscovery(k: string): Promise<Discovery | null> {
  if (memo) {
    const hit = memo.items.find((d) => d.key === k);
    if (hit) return hit;
  }
  try {
    const db = await getDb();
    return (await db.collection<Discovery>("discoveries").findOne({ key: k }, { projection: { _id: 0 } })) as Discovery | null;
  } catch {
    return null;
  }
}

export function discoveryTask(d: Discovery): Task {
  const stats = { ...emptyStats(), ...d.stats };
  for (const k of STAT_KEYS) stats[k] = Math.max(0, stats[k] ?? 0);
  const points = statTotal(stats);
  return {
    key: d.key,
    title: d.title,
    category: d.category,
    icon: d.icon,
    levelUnlocked: 1,
    repeat: "once",
    difficulty: difficultyFromPoints(points),
    stats,
    points,
    custom: false,
    tip: d.tip,
    url: d.url,
    byline: d.byline,
  };
}
