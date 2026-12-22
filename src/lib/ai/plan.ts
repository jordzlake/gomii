// Builds a personal task list from what someone says they want.
//
// Every aim ("learn Spanish", "run a 10k") is matched to a blueprint: a set of
// habits, weekly pushes and milestones that fit that kind of aim. The blueprint
// is filled in with the person's own subject, sized to their time and pace, and
// scored by the same classifier as any other task. Aims with no blueprint get a
// general one. Interests add a few close matches from the built-in quests.
// It also keeps a taste score, so the daily draw leans towards the same things.

import { PRESET_TASKS } from "@/lib/tasks";
import type { Repeat, Task } from "@/lib/taskMeta";
import type { Difficulty, StatKey } from "@/lib/stats";
import type { IconName } from "@/data/emoji";
import { allocateLexical, lexicalSearch, tokens } from "./lexical";

export type Pace = "gentle" | "steady" | "push";
export type Profile = {
  aims: string[];
  interests: string[];
  minutes: 10 | 20 | 45;
  pace: Pace;
  updatedAt?: Date | string;
};

export type PlannedTask = {
  title: string;
  repeat: Repeat;
  difficulty: Difficulty;
  statKeys: StatKey[];
  icon: IconName;
  category: string;
  /** Which aim or interest it serves. */
  why: string;
};

export const INTERESTS: { id: string; label: string; icon: IconName; categories: string[]; words: string }[] = [
  { id: "fitness", label: "Working out", icon: "dumbbell", categories: ["Fitness"], words: "workout exercise" },
  { id: "eating", label: "Eating well", icon: "salad", categories: ["Wellbeing", "Kitchen"], words: "eat healthy vegetables water" },
  { id: "reading", label: "Reading", icon: "books", categories: ["Books", "Learning"], words: "read book" },
  { id: "food", label: "Cooking", icon: "cooking", categories: ["Kitchen"], words: "cook meal recipe" },
  { id: "learning", label: "Learning things", icon: "brain", categories: ["Learning", "Books"], words: "learn read" },
  { id: "creative", label: "Making things", icon: "palette", categories: ["Creative"], words: "draw write music" },
  { id: "people", label: "People", icon: "people", categories: ["Social"], words: "friend call talk" },
  { id: "money", label: "Money", icon: "coin", categories: ["Money"], words: "budget save" },
  { id: "calm", label: "Feeling calm", icon: "lotus", categories: ["Wellbeing", "Mind"], words: "meditate breathe rest" },
  { id: "home", label: "A tidy home", icon: "broom", categories: ["Home", "Life skills"], words: "clean tidy fix" },
  { id: "style", label: "Looking good", icon: "scissors", categories: ["Style & care"], words: "outfit skincare" },
  { id: "work", label: "Work and focus", icon: "target", categories: ["Career", "Focus"], words: "focus plan career" },
  { id: "outdoors", label: "Outdoors", icon: "mountain", categories: ["Outdoors"], words: "walk nature" },
  { id: "culture", label: "Film, art, music", icon: "film", categories: ["Culture"], words: "film museum music" },
];

export const AIM_IDEAS = ["Learn Spanish", "Run a 10k", "Sleep better", "Save for a trip", "Play the guitar", "Meet new people", "Get stronger", "Read more", "Find a new job", "Cook at home"];

type Row = [title: string, repeat: Repeat, size: 1 | 2 | 3 | 4];
type Blueprint = { test: RegExp; name?: string; icon: IconName; category: string; stats: StatKey[]; rows: Row[]; subject?: RegExp };

// {m} minutes for a session, {x} the subject, {km} a distance, {n} a count.
const BLUEPRINTS: Blueprint[] = [
  {
    test: /\b(spanish|french|german|italian|japanese|chinese|mandarin|korean|portuguese|arabic|russian|hindi|turkish|dutch|greek|polish|swedish|english|quechua|aymara|sign language|a (?:new )?language|languages?)\b/i,
    subject: /\b(spanish|french|german|italian|japanese|chinese|mandarin|korean|portuguese|arabic|russian|hindi|turkish|dutch|greek|polish|swedish|english|quechua|aymara|sign language)\b/i,
    name: "your new language", icon: "chat", category: "Learning", stats: ["CUL", "SKI"],
    rows: [
      ["Practise {x} for {m} minutes", "daily", 2],
      ["Learn {n} new words in {x}", "daily", 1],
      ["Say three things about your day in {x}, out loud", "daily", 1],
      ["Watch one episode in {x}", "weekly", 2],
      ["Have a 5-minute chat in {x}", "weekly", 3],
      ["Write a short diary page in {x}", "weekly", 2],
      ["Record yourself speaking {x} and compare with last month", "monthly", 2],
      ["Introduce yourself in {x} without notes", "once", 2],
      ["Order food or ask for directions in {x}", "once", 3],
    ],
  },
  {
    test: /\b(run|running|jog\w*|marathon|\d+\s*k\b|\d+\s*km|5k|10k)\b/i, name: "running", icon: "shoe", category: "Fitness", stats: ["STR", "VIT"],
    rows: [
      ["Stretch your legs for 5 minutes", "daily", 1],
      ["Go for an easy {m}-minute run or run-walk", "weekly", 2],
      ["Do one longer, slower run", "weekly", 3],
      ["Do 15 squats and 10 lunges on each leg", "weekly", 1],
      ["Time yourself over the same route", "monthly", 2],
      ["Run {km} km without stopping", "once", 3],
      ["Pick a race or a date to aim for", "once", 1],
    ],
  },
  {
    test: /\b(strong\w*|strength|muscles?|gym|fit|fitness|fitter|in shape|toned?|push-?ups?|pull-?ups?|work ?out|exercis\w+|weights?)\b/i, name: "getting stronger", icon: "dumbbell", category: "Fitness", stats: ["STR", "VIT"],
    rows: [
      ["Do {n} push-ups, on your knees if you need to", "daily", 1],
      ["Move your body for {m} minutes", "daily", 2],
      ["Do a full-body workout", "weekly", 3],
      ["Take a rest day and stretch properly", "weekly", 1],
      ["Write down what you lifted or how many you did", "weekly", 1],
      ["Repeat your first workout and see what changed", "monthly", 2],
      ["Learn good form for squats, hinges and presses", "once", 2],
    ],
  },
  {
    test: /\b(lose (?:some )?weight|diet|eat (?:better|well|health\w*)|healthy|healthier|nutrition|vegetables)\b/i, name: "feeling healthier", icon: "salad", category: "Wellbeing", stats: ["VIT"],
    rows: [
      ["Eat a vegetable or fruit with every meal", "daily", 1],
      ["Drink water with each meal", "daily", 1],
      ["Take a {m}-minute walk", "daily", 1],
      ["Cook a balanced meal from scratch", "weekly", 2],
      ["Plan the week's meals before you shop", "weekly", 1],
      ["Try a vegetable you've never cooked", "monthly", 2],
    ],
  },
  {
    test: /\b(sleep|insomnia|wake up|early|mornings?|rest(?:ed)?|tired|energy)\b/i, name: "better sleep", icon: "sleep", category: "Wellbeing", stats: ["VIT"],
    rows: [
      ["Put your phone away 30 minutes before bed", "daily", 1],
      ["Go to bed at the same time as yesterday", "daily", 2],
      ["Get {m} minutes of daylight before noon", "daily", 1],
      ["Skip caffeine after 2 pm", "daily", 1],
      ["Change your sheets and air the bedroom", "weekly", 1],
      ["Look back at how you slept and change one thing", "weekly", 1],
      ["Make your bedroom darker and cooler", "once", 2],
    ],
  },
  {
    test: /\b(sav(?:e|ing|ings)|money|budget\w*|debts?|invest\w*|afford|financ\w+|emergency fund)\b/i, name: "your money", icon: "piggybank", category: "Money", stats: ["FIN", "SUC"],
    rows: [
      ["Write down everything you spent today", "daily", 1],
      ["Have a no-spend day", "weekly", 2],
      ["Move a set amount towards your savings", "weekly", 2],
      ["Check your balance and upcoming bills", "weekly", 1],
      ["Compare this month's spending with last month's", "monthly", 2],
      ["Cancel one subscription you don't use", "once", 1],
      ["Write a simple monthly budget", "once", 2],
      ["Name your savings target and the date you want it by", "once", 1],
    ],
  },
  {
    test: /\b(guitar|piano|ukulele|violin|drums?|bass|cello|flute|saxophone|charango|keyboard|instrument|sing(?:ing)?)\b/i,
    subject: /\b(guitar|piano|ukulele|violin|drums?|bass|cello|flute|saxophone|charango|keyboard|singing|sing)\b/i,
    name: "your instrument", icon: "music", category: "Creative", stats: ["SKI", "CUL"],
    rows: [
      ["Practise {x} for {m} minutes", "daily", 2],
      ["Warm up on {x} for 5 minutes", "daily", 1],
      ["Work on the hardest bar of a song, slowly", "weekly", 2],
      ["Record yourself on {x} and listen back", "weekly", 2],
      ["Finish learning one whole song", "monthly", 3],
      ["Play a song for someone", "once", 3],
    ],
  },
  {
    test: /\b(read(?:ing)?|books?|novels?)\b/i, name: "reading", icon: "book", category: "Books", stats: ["CUL", "SKI"],
    rows: [
      ["Read for {m} minutes", "daily", 1],
      ["Read before you pick up your phone", "daily", 1],
      ["Tell someone about what you're reading", "weekly", 1],
      ["Spend an hour reading somewhere nice", "weekly", 2],
      ["Finish a book", "monthly", 3],
      ["Make a list of five books you're curious about", "once", 1],
    ],
  },
  {
    test: /\b(writ(?:e|ing|er)|novel|blog|poetry|poems?|journal\w*|stories|story)\b/i, name: "writing", icon: "pencil", category: "Creative", stats: ["SKI", "CUL"],
    rows: [
      ["Write for {m} minutes without editing", "daily", 2],
      ["Note one thing worth writing about", "daily", 1],
      ["Edit one page you wrote this week", "weekly", 2],
      ["Show something you wrote to someone", "monthly", 3],
      ["Finish one short piece", "monthly", 3],
      ["Outline the thing you want to write", "once", 2],
    ],
  },
  {
    test: /\b(cod(?:e|ing)|program\w*|developer|python|javascript|apps?|websites?|software|games? dev\w*)\b/i, name: "coding", icon: "laptop", category: "Learning", stats: ["SKI", "SUC"],
    rows: [
      ["Code for {m} minutes", "daily", 2],
      ["Solve one small coding puzzle", "daily", 2],
      ["Add one feature to a project of your own", "weekly", 3],
      ["Read someone else's code and explain it to yourself", "weekly", 2],
      ["Share something you built", "monthly", 3],
      ["Build something tiny that works", "once", 2],
    ],
  },
  {
    test: /\b(draw(?:ing)?|paint(?:ing)?|art|sketch\w*|illustrat\w*|design|photograph\w*|photos|film ?making|crafts?|knit\w*|sew\w*|potter\w*)\b/i, name: "your art", icon: "palette", category: "Creative", stats: ["SKI", "CUL"],
    rows: [
      ["Spend {m} minutes on {x}", "daily", 2],
      ["Look closely at one piece you admire and note why", "weekly", 1],
      ["Copy a master for practice", "weekly", 2],
      ["Finish one piece, even if it's not perfect", "monthly", 3],
      ["Set up a small corner for {x}", "once", 1],
      ["Show a finished piece to someone", "once", 2],
    ],
  },
  {
    test: /\b(cook\w*|bak(?:e|ing)|recipes?|meals?|kitchen|chef)\b/i, name: "cooking", icon: "cooking", category: "Kitchen", stats: ["SKI", "VIT"],
    rows: [
      ["Cook one meal at home", "daily", 2],
      ["Try a recipe you've never made", "weekly", 2],
      ["Cook once and eat twice", "weekly", 1],
      ["Practise one technique, like chopping an onion", "weekly", 1],
      ["Cook dinner for someone", "monthly", 3],
      ["Write down ten dishes you want to be able to make", "once", 1],
    ],
  },
  {
    test: /\b(friends?|people|social|shy\w*|confiden\w*|dat(?:e|ing)|relationships?|famil(?:y|ies)|network\w*|public speaking|speak(?:ing)?|conversations?)\b/i, name: "people", icon: "people", category: "Social", stats: ["CHA", "AUR"],
    rows: [
      ["Start one small conversation", "daily", 2],
      ["Send a kind message to someone", "daily", 1],
      ["Call someone instead of texting", "weekly", 1],
      ["Invite someone to do something", "weekly", 2],
      ["Go to a class, club or event where you know nobody", "monthly", 3],
      ["Ask a question in a group", "weekly", 2],
    ],
  },
  {
    test: /\b(stress\w*|anxi\w+|calm\w*|meditat\w*|mindful\w*|relax\w*|overthink\w*|happ(?:y|ier|iness)|mental health|peace)\b/i, name: "feeling calmer", icon: "lotus", category: "Mind", stats: ["VIT", "AUR"],
    rows: [
      ["Breathe slowly for 5 minutes", "daily", 1],
      ["Write down three good things from today", "daily", 1],
      ["Take a {m}-minute walk without your phone", "daily", 1],
      ["Spend an evening doing something just for fun", "weekly", 1],
      ["Tell someone you trust how your week really was", "weekly", 2],
      ["Take half a day fully off", "monthly", 2],
    ],
  },
  {
    test: /\b(job|career|promot\w*|cv|resume|interview\w*|work|business|startup|freelanc\w*|side hustle)\b/i, name: "your work", icon: "briefcase", category: "Career", stats: ["SUC", "FIN"],
    rows: [
      ["Do the most important work thing first", "daily", 2],
      ["Spend {m} minutes on your next move", "daily", 2],
      ["Write down one win from work", "weekly", 1],
      ["Reach out to one person in your field", "weekly", 2],
      ["Update your CV or portfolio", "monthly", 2],
      ["Practise answering three interview questions", "once", 2],
      ["Describe the job or business you want in five lines", "once", 1],
    ],
  },
  {
    test: /\b(stud(?:y|ying|ies)|exams?|school|university|degree|grades?|maths?|science|history|chemistry|physics|biology|homework)\b/i, name: "your studies", icon: "graduation", category: "Learning", stats: ["SKI", "SUC"],
    rows: [
      ["Study for {m} minutes with your phone in another room", "daily", 2],
      ["Test yourself on yesterday's notes", "daily", 2],
      ["Explain one idea as if to a friend", "weekly", 2],
      ["Plan next week's study sessions", "weekly", 1],
      ["Do a full practice paper", "monthly", 3],
      ["List every topic and mark the weak ones", "once", 2],
    ],
  },
  {
    test: /\b(tidy|clean\w*|declutter\w*|organi[sz]\w*|house|home|apartment|minimal\w*)\b/i, name: "your home", icon: "broom", category: "Home", stats: ["SUC", "VIT"],
    rows: [
      ["Tidy for 10 minutes with music on", "daily", 1],
      ["Clear one surface completely", "daily", 1],
      ["Clean one room properly", "weekly", 2],
      ["Give away or bin five things", "weekly", 1],
      ["Sort one drawer or cupboard", "monthly", 2],
      ["Give everything on your desk a home", "once", 2],
    ],
  },
  {
    test: /\b(focus\w*|procrastinat\w*|productiv\w*|disciplin\w*|time management|phone|screen ?time|social media|scroll\w*|habits?)\b/i, name: "focus", icon: "target", category: "Focus", stats: ["SUC", "SKI"],
    rows: [
      ["Do one {m}-minute block with no phone", "daily", 2],
      ["Choose tomorrow's one important thing", "daily", 1],
      ["Keep your phone out of the bedroom at night", "daily", 1],
      ["Finish something you've been putting off", "weekly", 2],
      ["Check your screen time and set a limit", "weekly", 1],
      ["Turn off notifications you don't need", "once", 1],
    ],
  },
  {
    test: /\b(style|look(?:s|ing)? (?:good|better|sharp)|cloth\w*|fashion|skin\w*|groom\w*|hair|posture|attractive|appearance)\b/i, name: "your look", icon: "scissors", category: "Style & care", stats: ["AUR", "CHA"],
    rows: [
      ["Do a simple skincare routine, morning or night", "daily", 1],
      ["Stand tall: check your posture three times", "daily", 1],
      ["Wear something you feel great in", "weekly", 1],
      ["Plan three outfits from clothes you own", "weekly", 2],
      ["Get a haircut or tidy yours up", "monthly", 2],
      ["Let go of clothes that don't fit you any more", "once", 2],
    ],
  },
  {
    test: /\b(travel\w*|trips?|abroad|explor\w*|adventures?|hik(?:e|ing)|camp\w*|nature|outdoors?|climb\w*|garden\w*|plants?)\b/i, name: "getting out more", icon: "mountain", category: "Outdoors", stats: ["CUL", "VIT"],
    rows: [
      ["Spend {m} minutes outside", "daily", 1],
      ["Notice one thing in nature you usually miss", "daily", 1],
      ["Walk a route you don't know, in daylight", "weekly", 2],
      ["Look into one place you'd love to visit", "weekly", 1],
      ["Take a day trip", "monthly", 3],
      ["Write a rough plan and cost for your next trip", "once", 2],
    ],
  },
];

const GENERAL: Row[] = [
  ["Spend {m} minutes on {x}", "daily", 2],
  ["Do the smallest next step for {x}", "daily", 1],
  ["Learn one new thing about {x}", "weekly", 1],
  ["Have a longer session for {x}", "weekly", 3],
  ["Look back at your progress with {x}", "monthly", 1],
  ["Write down what success with {x} looks like", "once", 1],
  ["Ask someone who's good at {x} for one tip", "once", 2],
];

const DIFFS: Difficulty[] = ["easy", "medium", "hard", "veryhard"];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function cleanAim(raw: string) {
  return raw
    .replace(/[“”"<>]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^\s*(?:and |also )?(?:i(?:'d| would)? ?(?:really )?(?:want|like|love|need|hope|wish|plan)(?: to)?|my goal is(?: to)?|to|be able to)\s+/i, "")
    .replace(/[\s.,;!]+$/, "")
    .trim()
    .slice(0, 80);
}

/** "learn spanish, run a 10k and save money" becomes three aims. */
export function splitAims(raw: string): string[] {
  const parts = raw
    .split(/[\n,;.]+|\s+and (?=(?:to |i |learn|get|run|be|start|stop|find|read|write|save|make|play|cook|sleep|eat|meet|build|improve|lose|quit)\b)/i)
    .map(cleanAim)
    .filter((s) => s.length > 2);
  return Array.from(new Map(parts.map((p) => [p.toLowerCase(), p.charAt(0).toUpperCase() + p.slice(1)])).values()).slice(0, 6);
}

/** "Get better at chess" is about "chess". */
function subjectOf(aim: string) {
  const role = aim.match(/^(?:become|be) (an? .+)$/i);
  if (role) return `becoming ${role[1]}`;
  const s = aim
    .replace(/^(?:learn|study|practi[sc]e|master|improve|start|try|do|play|get (?:much |a lot )?(?:better|good) (?:at|with)|be(?:come)? (?:better|good) at|get into|work on|take up|become an?|be an?)\s+(?:(?:how )?to\s+|my\s+|the\s+|more\s+|some\s+|doing\s+)?/i, "")
    .trim();
  const x = s || aim;
  // Keep proper nouns, lower the rest.
  return /^[A-Z][a-z]+$/.test(x) && x !== aim ? x : x.charAt(0).toLowerCase() + x.slice(1);
}

function blueprintFor(aim: string) {
  return BLUEPRINTS.find((b) => b.test.test(aim)) ?? null;
}

export function normaliseProfile(raw: Record<string, unknown>): Profile {
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const ids = new Set(INTERESTS.map((i) => i.id));
  const minutes = Number(raw.minutes);
  return {
    aims: splitAims(list(raw.aims).join("\n")),
    interests: list(raw.interests).filter((i) => ids.has(i)),
    minutes: minutes === 10 || minutes === 45 ? minutes : 20,
    pace: raw.pace === "gentle" || raw.pace === "push" ? raw.pace : "steady",
  };
}

type History = {
  /** Titles this person already has or was offered before. */
  have?: string[];
  /** Built-in tasks they can't or don't want to see. */
  skip?: Set<string>;
  level?: number;
  /** Change it to get a different list. */
  seed?: string;
  /** Stats that need the most help, weakest first. */
  weakest?: StatKey[];
};

/** A list of about a dozen tasks made for one person. */
export function planFor(profile: Profile, h: History = {}): PlannedTask[] {
  const seed = h.seed ?? "1";
  const have = new Set((h.have ?? []).map((t) => t.toLowerCase()));
  const session = profile.minutes === 10 ? 10 : profile.minutes === 20 ? 15 : 30;
  const m = Math.max(5, Math.round((session * (profile.pace === "gentle" ? 0.7 : profile.pace === "push" ? 1.3 : 1)) / 5) * 5);
  const step = profile.pace === "gentle" ? 0 : profile.pace === "push" ? 2 : 1;
  const fill = (t: string, x: string) =>
    t
      .replace(/\{m\}/g, String(m))
      .replace(/\{n\}/g, String([5, 10, 20][step]))
      .replace(/\{km\}/g, String([2, 3, 5][step]))
      .replace(/\{x\}/g, x);
  const shift = profile.pace === "push" ? 1 : 0;
  // Dailies add up, so only as many as the time allows.
  let dailies = profile.minutes === 10 ? 2 : profile.minutes === 20 ? 3 : 5;
  const out: PlannedTask[] = [];

  const push = (p: PlannedTask) => {
    const k = p.title.toLowerCase();
    if (have.has(k)) return false;
    if (p.repeat === "daily") {
      if (dailies <= 0) return false;
      dailies--;
    }
    have.add(k);
    out.push(p);
    return true;
  };

  const perAim = profile.aims.length >= 5 ? 2 : profile.aims.length >= 3 ? 3 : profile.aims.length === 2 ? 5 : 7;
  const queues = profile.aims.map((aim) => {
    const b = blueprintFor(aim);
    const named = b?.subject ? aim.match(b.subject)?.[0] : null;
    const x = named
      ? /language|sign|guitar|piano|ukulele|violin|drums?|bass|cello|flute|saxophone|charango|keyboard|sing/i.test(named)
        ? named.toLowerCase().replace(/^sing$/, "singing")
        : named.charAt(0).toUpperCase() + named.slice(1).toLowerCase()
      : b?.subject ? b.name! : subjectOf(aim);
    // Shuffle inside each rhythm, then take turns: habit, weekly, one-off, monthly.
    const rows = [...(b?.rows ?? GENERAL)].sort((p, q) => hash(seed + aim + p[0]) - hash(seed + aim + q[0]));
    const by = (r: Repeat) => rows.filter((row) => row[1] === r);
    const lanes = [by("daily"), by("weekly"), by("once"), by("monthly")];
    const order: Row[] = [];
    for (let i = 0; lanes.some((l) => l[i]); i++) lanes.forEach((l) => l[i] && order.push(l[i]));
    const own = b ? b.stats : allocateLexical(x)?.stats.slice(0, 2) ?? (["SKI"] as StatKey[]);
    const icon = allocateLexical(x)?.icon ?? ("target" as IconName);
    return { aim, b, x, order, own, icon };
  });
  // Take one from each aim in turn so none of them crowds out the others.
  for (let round = 0; round < perAim; round++) {
    for (const q of queues) {
      while (q.order.length) {
        const [t, repeat, size] = q.order.shift()!;
        const title = fill(t, q.x);
        const a = allocateLexical(title);
        if (
          push({
            title,
            repeat,
            difficulty: DIFFS[Math.min(3, size - 1 + (size > 1 ? shift : 0))],
            statKeys: (size >= 3 ? Array.from(new Set([...q.own, "SUC" as StatKey])) : q.own).slice(0, 3),
            icon: q.b?.icon ?? q.icon,
            category: q.b?.category ?? a?.category ?? "Custom",
            why: q.aim,
          })
        )
          break;
      }
    }
  }

  // Interests: the best-fitting built-in quests, leaning towards weak stats.
  const usable = PRESET_TASKS.filter((t) => t.levelUnlocked <= (h.level ?? 1) + 2 && !h.skip?.has(t.key));
  const chosen = profile.interests.length ? INTERESTS.filter((i) => profile.interests.includes(i.id)) : out.length >= 9 ? [] : INTERESTS;
  const weak = new Set((h.weakest ?? []).slice(0, 3));
  const want = Math.max(4, 12 - out.length);
  const piles = chosen.map((i) => ({
    i,
    tasks: usable
      .filter((t) => i.categories.includes(t.category))
      .sort((a, b) => {
        const s = (t: Task) => (hash(seed + t.key) % 1000) / 1000 + (Object.entries(t.stats).some(([k, v]) => v > 0 && weak.has(k as StatKey)) ? 0.35 : 0);
        return s(b) - s(a);
      }),
  }));
  for (let n = 0, guard = 0; n < want && piles.length && guard < 200; guard++) {
    const p = piles[guard % piles.length];
    const t = p.tasks.shift();
    if (!t) {
      if (piles.every((x) => !x.tasks.length)) break;
      continue;
    }
    const statKeys = (Object.keys(t.stats) as StatKey[]).filter((k) => t.stats[k] > 0).sort((a, b) => t.stats[b] - t.stats[a]).slice(0, 3);
    if (push({ title: t.title, repeat: t.repeat, difficulty: t.difficulty, statKeys, icon: t.icon, category: t.category, why: p.i.label })) n++;
  }
  return out.slice(0, 16);
}

/**
 * How much someone is likely to enjoy each built-in task, 0 to 1. Uses what they
 * told us, then keeps learning from what they finish and what they hide.
 */
export function tasteFor(profile: Profile | null | undefined, done: { title: string; category: string }[], hidden: Set<string>): Map<string, number> {
  const out = new Map<string, number>();
  const add = (k: string, v: number) => out.set(k, Math.min(1, (out.get(k) ?? 0) + v));

  for (const aim of profile?.aims ?? []) {
    const b = blueprintFor(aim);
    for (const [k, v] of lexicalSearch(aim, PRESET_TASKS)) if (v > 0.3) add(k, Math.min(0.7, v * 0.8));
    if (b) for (const t of PRESET_TASKS) if (t.category === b.category) add(t.key, 0.25);
  }
  const liked = new Set(INTERESTS.filter((i) => profile?.interests.includes(i.id)).flatMap((i) => i.categories));
  const count = new Map<string, number>();
  for (const c of done) count.set(c.category, (count.get(c.category) ?? 0) + 1);
  const most = Math.max(1, ...Array.from(count.values()));
  const words = new Set(done.slice(0, 30).flatMap((c) => tokens(c.title)));
  const off = new Map<string, number>();
  for (const t of PRESET_TASKS) if (hidden.has(t.key)) off.set(t.category, (off.get(t.category) ?? 0) + 1);

  for (const t of PRESET_TASKS) {
    if (liked.has(t.category)) add(t.key, 0.4);
    if (done.length >= 5) {
      add(t.key, 0.3 * ((count.get(t.category) ?? 0) / most));
      const ws = tokens(t.title);
      if (ws.length) add(t.key, 0.15 * (ws.filter((w) => words.has(w)).length / ws.length));
    }
    const no = off.get(t.category) ?? 0;
    if (no) out.set(t.key, Math.max(0, (out.get(t.key) ?? 0) - Math.min(0.4, no * 0.1)));
  }
  return out;
}
