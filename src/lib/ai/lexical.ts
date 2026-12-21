// The built-in classifier. Works everywhere, instantly, with no download: it
// compares a task's words with the 465 hand-labelled built-in tasks (TF-IDF
// nearest neighbours) plus a small lexicon, and borrows their stats,
// difficulty, repeat and icon. The on-device model (see ./client.ts) does the
// same job with real understanding of meaning when it is available; both feed
// the same aggregate() so their suggestions look alike.

import { PRESET_TASKS } from "@/lib/tasks";
import type { Task } from "@/lib/taskMeta";
import { STAT_KEYS, StatKey } from "@/lib/stats";
import type { IconName } from "@/data/emoji";
import { aggregate, type Neighbour, type Allocation } from "./allocate";

const STOP = new Set(
  "a an and are as at be by do for from have how i in into is it its me my of on or our so that the their them then this to up was we what when with you your one some more most any all each every day days week weeks time times minute minutes min mins hour hours get make go try".split(
    " "
  )
);

/** Folds related words together so "jogging", "jogs" and "run" meet. */
const SYNONYMS: Record<string, string> = {
  jog: "run", jogging: "run", running: "run", sprint: "run", marathon: "run", "5k": "run", "10k": "run",
  gym: "workout", lift: "workout", lifting: "workout", weights: "workout", exercise: "workout", training: "workout", train: "workout",
  pushup: "push", pushups: "push", situp: "plank", crunch: "plank", abs: "plank", core: "plank",
  stretching: "stretch", mobility: "stretch", flexibility: "stretch", pilates: "yoga",
  bike: "cycle", biking: "cycle", cycling: "cycle", bicycle: "cycle",
  swim: "swim", swimming: "swim",
  bake: "cook", baking: "cook", cooking: "cook", recipe: "cook", meal: "cook", dinner: "cook", lunch: "cook", breakfast: "cook", chef: "cook",
  meditate: "meditate", meditation: "meditate", mindfulness: "meditate", breathe: "breath", breathing: "breath",
  sleep: "bed", nap: "bed", bedtime: "bed",
  water: "water", hydrate: "water", drink: "water",
  study: "learn", studying: "learn", course: "learn", lesson: "learn", class: "learn", practise: "practice", practicing: "practice", practising: "practice",
  duolingo: "language", spanish: "language", french: "language", german: "language", japanese: "language", italian: "language", chinese: "language", korean: "language", vocabulary: "language",
  coding: "code", programming: "code", python: "code", javascript: "code", developer: "code",
  guitar: "instrument", piano: "instrument", ukulele: "instrument", violin: "instrument", drums: "instrument", keyboard: "instrument",
  draw: "draw", drawing: "draw", sketch: "draw", paint: "draw", painting: "draw",
  write: "write", writing: "write", journal: "write", journaling: "write", diary: "write", blog: "write", poem: "write",
  book: "read", books: "read", reading: "read", novel: "read", audiobook: "read",
  save: "save", saving: "save", savings: "save", budget: "budget", budgeting: "budget", invest: "invest", investing: "invest", stocks: "invest",
  spend: "spend", spending: "spend", expenses: "spend", debt: "debt", loan: "debt", money: "money", cash: "money",
  friend: "friend", friends: "friend", family: "family", mum: "family", mom: "family", dad: "family", parents: "family", call: "call", text: "message", message: "message",
  date: "social", party: "social", meetup: "social", networking: "social", volunteer: "volunteer", volunteering: "volunteer",
  clean: "clean", cleaning: "clean", tidy: "clean", declutter: "clean", laundry: "laundry", vacuum: "clean", dishes: "clean",
  skincare: "skin", moisturise: "skin", moisturize: "skin", sunscreen: "skin", haircut: "hair", groom: "groom", grooming: "groom", outfit: "outfit", clothes: "outfit", style: "outfit", posture: "posture",
  museum: "museum", gallery: "museum", concert: "music", album: "music", song: "music", film: "film", movie: "film", documentary: "film",
  travel: "travel", trip: "travel", hike: "hike", hiking: "hike", walk: "walk", walking: "walk", steps: "walk", outdoors: "outside", outside: "outside", nature: "outside", park: "outside",
  focus: "focus", pomodoro: "focus", productivity: "focus", plan: "plan", planning: "plan", schedule: "plan", todo: "plan", inbox: "inbox", email: "inbox",
  cv: "career", resume: "career", interview: "career", job: "career", promotion: "career", work: "career",
  sew: "sew", sewing: "sew", knit: "sew", knitting: "sew", fix: "fix", repair: "fix", diy: "fix",
  // Idea words people search with.
  strong: "workout", stronger: "workout", strength: "workout", muscle: "workout", muscles: "workout", fit: "workout", fitter: "workout", fitness: "workout", tone: "workout",
  calm: "meditate", calmer: "meditate", relax: "meditate", relaxing: "meditate", stress: "meditate", stressed: "meditate", anxious: "meditate", anxiety: "meditate", peace: "meditate",
  rich: "money", wealth: "money", wealthy: "money", afford: "money", broke: "money", finance: "money", finances: "money",
  lonely: "friend", connect: "friend", people: "friend", confident: "posture", confidence: "posture", charisma: "friend",
  smart: "learn", smarter: "learn", knowledge: "learn", brain: "learn", skill: "learn", skills: "learn",
  tired: "bed", energy: "bed", rest: "bed", rested: "bed",
  healthy: "health", health: "health", diet: "health", nutrition: "health", eat: "health", eating: "health",
  creative: "draw", art: "draw", artist: "draw",
  organised: "clean", organized: "clean", organise: "clean", organize: "clean", messy: "clean",
  productive: "focus", procrastinate: "focus", procrastination: "focus", discipline: "focus", motivated: "focus",
  culture: "museum", cultured: "museum", history: "museum",
};

/** Words whose meaning is clear even when no built-in task uses them. */
const LEXICON: Record<string, { stats: Partial<Record<StatKey, number>>; icon?: IconName }> = {
  run: { stats: { STR: 2, VIT: 1 }, icon: "shoe" },
  workout: { stats: { STR: 2 }, icon: "dumbbell" },
  push: { stats: { STR: 2 }, icon: "dumbbell" },
  plank: { stats: { STR: 2 } },
  yoga: { stats: { VIT: 1, STR: 1, AUR: 1 }, icon: "lotus" },
  stretch: { stats: { VIT: 1, STR: 1 } },
  cycle: { stats: { STR: 1, VIT: 1 }, icon: "bicycle" },
  swim: { stats: { STR: 2, VIT: 1 }, icon: "water" },
  walk: { stats: { VIT: 1, STR: 1 }, icon: "shoe" },
  hike: { stats: { STR: 1, VIT: 1, CUL: 1 }, icon: "mountain" },
  cook: { stats: { SKI: 1, VIT: 1, CUL: 1 }, icon: "cooking" },
  meditate: { stats: { VIT: 2, SUC: 1 }, icon: "lotus" },
  breath: { stats: { VIT: 1 }, icon: "leaf" },
  bed: { stats: { VIT: 2 }, icon: "sleep" },
  water: { stats: { VIT: 1 }, icon: "water" },
  learn: { stats: { SKI: 2 }, icon: "graduation" },
  practice: { stats: { SKI: 1 } },
  language: { stats: { SKI: 1, CUL: 1 }, icon: "globe" },
  code: { stats: { SKI: 2 }, icon: "code" },
  instrument: { stats: { CUL: 1, SKI: 1 }, icon: "guitar" },
  draw: { stats: { CUL: 1, SKI: 1 }, icon: "palette" },
  write: { stats: { CUL: 1, SKI: 1 }, icon: "pencil" },
  read: { stats: { SKI: 1, CUL: 1 }, icon: "books" },
  save: { stats: { FIN: 2 }, icon: "coin" },
  budget: { stats: { FIN: 2, SUC: 1 }, icon: "chart" },
  invest: { stats: { FIN: 2, SKI: 1 }, icon: "chart" },
  spend: { stats: { FIN: 1 }, icon: "cart" },
  debt: { stats: { FIN: 2 }, icon: "scales" },
  money: { stats: { FIN: 1 }, icon: "coin" },
  friend: { stats: { CHA: 2 }, icon: "people" },
  family: { stats: { CHA: 1, VIT: 1 }, icon: "heart" },
  call: { stats: { CHA: 1 }, icon: "chat" },
  message: { stats: { CHA: 1 }, icon: "chat" },
  social: { stats: { CHA: 2 }, icon: "people" },
  volunteer: { stats: { CHA: 2, SUC: 1 }, icon: "kindness" },
  clean: { stats: { SUC: 1, VIT: 1 }, icon: "broom" },
  laundry: { stats: { SKI: 1, AUR: 1 }, icon: "socks" },
  skin: { stats: { AUR: 1, VIT: 1 }, icon: "sparkles" },
  hair: { stats: { AUR: 2 }, icon: "scissors" },
  groom: { stats: { AUR: 1 }, icon: "lipstick" },
  outfit: { stats: { AUR: 1, CUL: 1 }, icon: "cool" },
  posture: { stats: { AUR: 1, STR: 1 } },
  museum: { stats: { CUL: 2 }, icon: "theatre" },
  music: { stats: { CUL: 1 }, icon: "music" },
  film: { stats: { CUL: 1 }, icon: "film" },
  travel: { stats: { CUL: 2 }, icon: "plane" },
  outside: { stats: { VIT: 1 }, icon: "tree" },
  focus: { stats: { SUC: 2 }, icon: "target" },
  plan: { stats: { SUC: 1 }, icon: "checklist" },
  inbox: { stats: { SUC: 1 }, icon: "letter" },
  career: { stats: { SUC: 1, FIN: 1 }, icon: "briefcase" },
  sew: { stats: { SKI: 1, AUR: 1 }, icon: "scissors" },
  health: { stats: { VIT: 2 }, icon: "apple" },
  fix: { stats: { SKI: 2 }, icon: "tools" },
};

// More words for the stats that are easy to miss. Only fills gaps, never overrides.
const MORE: typeof LEXICON = {
  confident: { stats: { AUR: 2, CHA: 1 } },
  confidence: { stats: { AUR: 2, CHA: 1 } },
  style: { stats: { AUR: 2 }, icon: "cool" },
  dress: { stats: { AUR: 2 }, icon: "cool" },
  wardrobe: { stats: { AUR: 2 }, icon: "socks" },
  iron: { stats: { AUR: 1, SKI: 1 } },
  shave: { stats: { AUR: 2 }, icon: "scissors" },
  haircut: { stats: { AUR: 2 }, icon: "scissors" },
  nail: { stats: { AUR: 1 } },
  fragrance: { stats: { AUR: 1 } },
  appearance: { stats: { AUR: 2 } },
  presence: { stats: { AUR: 2, CHA: 1 } },
  smile: { stats: { AUR: 1, CHA: 1 } },
  teeth: { stats: { AUR: 1, VIT: 1 } },
  goal: { stats: { SUC: 2 }, icon: "target" },
  deadline: { stats: { SUC: 2 }, icon: "target" },
  milestone: { stats: { SUC: 2 }, icon: "trophy" },
  achieve: { stats: { SUC: 2 }, icon: "trophy" },
  finish: { stats: { SUC: 1 } },
  project: { stats: { SUC: 1, SKI: 1 } },
  habit: { stats: { SUC: 1, VIT: 1 } },
  discipline: { stats: { SUC: 2 } },
  promotion: { stats: { SUC: 2, FIN: 1 }, icon: "briefcase" },
  schedule: { stats: { SUC: 1 }, icon: "checklist" },
  organise: { stats: { SUC: 1 }, icon: "checklist" },
  early: { stats: { SUC: 1, VIT: 1 } },
  wake: { stats: { SUC: 1, VIT: 1 } },
  procrastinate: { stats: { SUC: 2 } },
  // stemmed forms ("achieved" → "achiev", "smiling" → "smil", "styles" → "styl")
  achiev: { stats: { SUC: 2 }, icon: "trophy" },
  smil: { stats: { AUR: 1, CHA: 1 } },
  styl: { stats: { AUR: 2 }, icon: "cool" },
};
for (const [w, v] of Object.entries(MORE)) if (!LEXICON[w]) LEXICON[w] = v;


function stem(w: string) {
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith("es")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w)) // numbers are read by effortShift instead
    .map((w) => SYNONYMS[w] ?? SYNONYMS[stem(w)] ?? stem(w));
}

type Vec = Map<string, number>;

function norm(v: Vec) {
  let s = 0;
  v.forEach((x) => (s += x * x));
  return Math.sqrt(s) || 1;
}

function cosine(a: Vec, b: Vec, na: number, nb: number) {
  let dot = 0;
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  small.forEach((x, k) => {
    const y = big.get(k);
    if (y) dot += x * y;
  });
  return dot / (na * nb);
}

type Index = { idf: Map<string, number>; docs: { task: Task; vec: Vec; n: number }[] };
let index: Index | null = null;

function docText(t: Task) {
  // The title counts double: it says what the task is.
  return `${t.title} ${t.title} ${t.category} ${t.tip ?? ""}`;
}

function build(): Index {
  const df = new Map<string, number>();
  const raw = PRESET_TASKS.map((t) => {
    const tf = new Map<string, number>();
    for (const w of tokens(docText(t))) tf.set(w, (tf.get(w) ?? 0) + 1);
    tf.forEach((_, w) => df.set(w, (df.get(w) ?? 0) + 1));
    return { task: t, tf };
  });
  const N = raw.length;
  const idf = new Map<string, number>();
  df.forEach((d, w) => idf.set(w, Math.log(1 + N / d)));
  const docs = raw.map(({ task, tf }) => {
    const vec: Vec = new Map();
    tf.forEach((c, w) => vec.set(w, (1 + Math.log(c)) * (idf.get(w) ?? 0)));
    return { task, vec, n: norm(vec) };
  });
  return { idf, docs };
}

function query(text: string): Vec {
  index ??= build();
  const vec: Vec = new Map();
  for (const w of tokens(text)) vec.set(w, (vec.get(w) ?? 0) + (index.idf.get(w) ?? Math.log(1 + index.docs.length)));
  return vec;
}

/** The built-in tasks closest in wording to `text`, best first. */
export function lexicalNeighbours(text: string, k = 8, pool?: Task[]): Neighbour[] {
  index ??= build();
  const q = query(text);
  if (q.size === 0) return [];
  const nq = norm(q);
  const allowed = pool ? new Set(pool.map((t) => t.key)) : null;
  return index.docs
    .filter((d) => !allowed || allowed.has(d.task.key))
    .map((d) => ({ task: d.task, sim: cosine(q, d.vec, nq, d.n) }))
    .filter((n) => n.sim > 0.04)
    .sort((a, b) => b.sim - a.sim)
    .slice(0, k);
}

/** Direct hints from the lexicon, for words the built-in tasks don't use. */
const GENERIC = new Set(["learn", "practice", "plan", "message", "call", "read", "money"]);

export function lexiconHints(text: string) {
  const stats: Partial<Record<StatKey, number>> = {};
  let icon: IconName | undefined;
  let fallbackIcon: IconName | undefined;
  for (const w of tokens(text)) {
    const hit = LEXICON[w];
    if (!hit) continue;
    for (const k of STAT_KEYS) if (hit.stats[k]) stats[k] = (stats[k] ?? 0) + hit.stats[k]!;
    // Specific words ("guitar", "tap") pick the icon before general ones ("learn").
    if (GENERIC.has(w)) fallbackIcon ??= hit.icon;
    else icon ??= hit.icon;
  }
  return { stats, icon: icon ?? fallbackIcon };
}

/** Stats, difficulty, repeat, category and icon for a task, from its wording alone. */
export function allocateLexical(text: string): Allocation | null {
  if (tokens(text).length === 0) return null;
  return aggregate(text, lexicalNeighbours(text), lexiconHints(text), "basic");
}

/** Search any set of tasks by words and related ideas, best match first (0..1). */
/** Share of the words in `text` that appear anywhere in the built-in tasks or word lists. */
export function familiar(text: string): number {
  index ??= build();
  const ws = tokens(text);
  if (!ws.length) return 0;
  return ws.filter((w) => index!.idf.has(w) || LEXICON[w]).length / ws.length;
}

export function lexicalSearch(text: string, tasks: { key: string; title: string; category: string; tip?: string }[]) {
  const q = new Set(tokens(text));
  if (q.size === 0) return new Map<string, number>();
  const out = new Map<string, number>();
  // Shared (folded) words with the task itself.
  for (const t of tasks) {
    const words = new Set(tokens(`${t.title} ${t.category} ${t.tip ?? ""}`));
    let hit = 0;
    q.forEach((w) => words.has(w) && hit++);
    if (hit > 0) out.set(t.key, hit / q.size);
  }
  // Plus the built-in tasks that sit closest to the query, which brings in
  // related ideas ("stronger" → workouts) and stats the lexicon knows about.
  const keys = new Set(tasks.map((t) => t.key));
  for (const n of lexicalNeighbours(text, 30)) {
    if (keys.has(n.task.key)) out.set(n.task.key, Math.max(out.get(n.task.key) ?? 0, n.sim * 1.2));
  }
  const hint = lexiconHints(text).stats;
  const hinted = STAT_KEYS.filter((k) => (hint[k] ?? 0) > 0);
  if (hinted.length && out.size < 12) {
    const byKey = new Map(PRESET_TASKS.map((t) => [t.key, t]));
    for (const t of tasks) {
      const p = byKey.get(t.key);
      if (!p || out.has(t.key)) continue;
      const fit = hinted.reduce((s, k) => s + (p.stats[k] ?? 0) * (hint[k] ?? 0), 0);
      if (fit >= 2) out.set(t.key, 0.15 + fit * 0.03);
    }
  }
  // Keep it focused: drop faint matches and cap the list.
  const ranked = [...out.entries()].filter(([, v]) => v >= 0.12).sort((a, b) => b[1] - a[1]).slice(0, 40);
  return new Map(ranked);
}
