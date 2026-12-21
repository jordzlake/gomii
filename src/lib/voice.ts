// Understands what someone says to Miimii: add a task, check one off, ask what's
// left, or answer a question. Plain rules, no network, so it works anywhere.

import { tokens } from "@/lib/ai/lexical";
import type { ClientTask, Repeat } from "@/lib/taskMeta";
import type { Difficulty } from "@/lib/stats";

export type Heard =
  | { kind: "cancel" }
  | { kind: "undo" }
  | { kind: "list" }
  /** "Make me a list": opens the personal planner. */
  | { kind: "plan" }
  /** `sure` is false for "finish the report": it could be a new task or a tick. */
  | { kind: "done"; what: string; sure: boolean; whole: string }
  /** `bare` means there was no "add": it could also be the name of an open task. */
  | { kind: "add"; title: string; repeat: Repeat | null; odd: boolean; bare: boolean }
  | { kind: "nothing" };

const DAY = "(?:mon|tues|wednes|thurs|fri|satur|sun)day";

/** Rhythms gomii doesn't have. Worth asking about rather than guessing. */
const ODD =
  /\b(?:every (?:other|second|third|\d+|two|three|four|few) (?:days?|weeks?|months?)|(?:twice|two times|three times|four times|five times|\d+ times|\d+x) (?:a|per|every) (?:day|week|month|year)|every weekday|on weekdays|fortnightly|bi-?weekly|quarterly)\b/i;

type Rule = [RegExp, Repeat, string | ((m: RegExpMatchArray) => string)];
const RULES: Rule[] = [
  [new RegExp(`\\b(?:every|each) (${DAY})s?(?: (morning|afternoon|evening|night))?\\b`, "i"), "weekly", (m) => `on ${cap(m[1])}s`],
  [new RegExp(`\\bon (${DAY})s\\b`, "i"), "weekly", (m) => `on ${cap(m[1])}s`],
  [/\b(?:every|each) weekend\b/i, "weekly", "at the weekend"],
  [/\b(?:every|each) (morning|afternoon|evening)\b/i, "daily", (m) => `in the ${m[1].toLowerCase()}`],
  [/\b(?:every|each) night\b|\bnightly\b/i, "daily", "at night"],
  [/\b(?:repeat(?:ing|s)?(?: it)? )?(?:every ?(?:single )?day|each day|daily|once a day|day to day)\b/i, "daily", ""],
  [/\b(?:repeat(?:ing|s)?(?: it)? )?(?:every (?:single )?week|each week|weekly|once a week)\b/i, "weekly", ""],
  [/\b(?:repeat(?:ing|s)?(?: it)? )?(?:every (?:single )?month|each month|monthly|once a month)\b/i, "monthly", ""],
  [/\b(?:repeat(?:ing|s)?(?: it)? )?(?:every (?:single )?year|each year|yearly|annually|once a year)\b/i, "yearly", ""],
  [/\b(?:just|only) (?:the )?(?:once|one time|this time)\b|\bone[- ]?(?:off|time)\b|\bonce only\b|\bno repeats?\b|\bdo(?:es)?(?:n't| not) repeat\b|\bonce$/i, "once", ""],
];
/** These mean "once" but belong in the name. */
const ONCE_KEEP = /\b(?:today|tonight|tomorrow|this (?:week|weekend|month|morning|afternoon|evening)|next (?:week|month))\b/i;

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

function tidy(s: string) {
  return s
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .replace(/^[\s,.:;!?-]+|[\s,.:;!?-]+$/g, "")
    .replace(/\s+(?:and|on|for|as|to be|which is|that's|it's)$/i, "")
    .trim();
}

function sentence(s: string) {
  const t = tidy(s);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Pulls "every Monday" and friends out of a phrase. */
export function takeRepeat(text: string): { rest: string; repeat: Repeat | null; odd: boolean } {
  if (ODD.test(text)) return { rest: tidy(text.replace(ODD, " ")), repeat: null, odd: true };
  for (const [re, repeat, put] of RULES) {
    const m = text.match(re);
    if (!m) continue;
    const word = typeof put === "string" ? put : put(m);
    return { rest: tidy(text.replace(re, ` ${word} `)), repeat, odd: false };
  }
  if (ONCE_KEEP.test(text)) return { rest: tidy(text), repeat: "once", odd: false };
  return { rest: tidy(text), repeat: null, odd: false };
}

const HELLO = /^(?:(?:hey|hi|ok|okay|hello|um+|uh+|so|well)[,\s]+)*(?:(?:wisp|mii?mii?|mimi|me ?me|mimmy|meemee)[,\s]+)?(?:(?:can|could|would) you\s+)?(?:please\s+)?/i;
const WISH = /^i(?:'d| would)? ?(?:also )?(?:want|need|like|love|have|should|must|plan|gotta|got|wanna)\b(?: to)?\s*/i;
const ADD =
  /^(?:(?:add|create|make|set(?: up)?|start|put(?: in)?)\s+(?:me\s+)?(?:an?\s+|the\s+)?(?:new\s+)?(?:(daily|weekly|monthly|yearly|one[- ]?off|one[- ]time)\s+)?(?:task|reminder|habit|routine|quest)\b\s*(?:called|named|to|for|that says)?|add|new\s+(?:task|habit|routine)\b\s*(?:called|named|to|for)?|remind me to|let'?s)[\s:,]+/i;
const TO_LIST = /\s+(?:to|on|in) (?:my |the )?(?:to-?do ?)?(?:list|tasks|board|routines|quests)$/i;

const DONE_SURE = [
  /^(?:check|tick|cross|mark|knock)(?:ed)? off\s+(.+)$/i,
  /^(?:check|tick|cross|mark)\s+(.+?)\s+(?:off|(?:as |is )?(?:done|complete|completed|finished))$/i,
  /^(?:i(?:'ve| have)?\s+(?:just |already |finally )?)(?:did|done|finished|completed|checked off|ticked off)(?: with)?\s+(.+)$/i,
  /^(?:just |already )?(?:did|finished|completed|done with|done)\s+(.+)$/i,
  /^(.+?)\s+(?:is |are )?(?:all )?(?:done|completed|finished|complete)$/i,
];
const DONE_MAYBE = /^(?:check|tick|mark|complete|finish)\s+(.+)$/i;
/** "I ran 5 km": something already done. */
const DONE_PAST = /^i(?:'ve| have)?\s+(?:just |already |finally )?(?!want|need|like|love|have|should|must|will|can|am|plan|gotta|got to|wanna|would|think|don't|do\b)(\w+.*)$/i;

/** Reads one utterance. */
export function understand(raw: string): Heard {
  const text = tidy(raw.replace(HELLO, "").replace(/[“”"]/g, ""));
  if (text.length < 2 || /^(?:add|new|create|make|do|done|check|finish)(?: (?:a |an )?(?:new )?task)?$/i.test(text)) return { kind: "nothing" };
  if (/^(?:cancel|never ?mind|stop|forget it|close|quit|exit|nothing|go away)$/i.test(text)) return { kind: "cancel" };
  if (/^(?:undo|undo that|remove that|delete that|take that back)$/i.test(text)) return { kind: "undo" };
  if (/\b(?:make|build|create|generate|give|plan|suggest)\b.*\b(?:me|my|new)\b.*\b(?:list|plan|tasks|routine for me|ideas)\b|^(?:suggest|recommend) (?:some )?(?:tasks|something)/i.test(text)) return { kind: "plan" };
  if (/^(?:what|show|list|read|which|how many)\b.*\b(?:left|to ?do|tasks?|today|remaining|open|due|next)\b/i.test(text)) return { kind: "list" };

  const add = text.match(ADD);
  const wish = add ? null : text.match(WISH);
  if (add || wish) {
    const said = add?.[1];
    const body = text.slice((add ?? wish)![0].length).replace(TO_LIST, "");
    const r = takeRepeat(body);
    const repeat = r.repeat ?? (said ? takeRepeat(said).repeat : null);
    if (r.rest.length < 2) return { kind: "nothing" };
    return { kind: "add", title: sentence(r.rest), repeat, odd: r.odd && !said, bare: false };
  }

  for (const re of DONE_SURE) {
    const m = text.match(re);
    if (m) return { kind: "done", what: tidy(m[1]), sure: true, whole: sentence(text) };
  }
  const past = text.match(DONE_PAST);
  if (past) return { kind: "done", what: tidy(past[1]), sure: true, whole: sentence(past[1]) };

  const r = takeRepeat(text);
  const maybe = text.match(DONE_MAYBE);
  // "Finish the report every week" has a rhythm, so it's a new task.
  if (maybe && !r.repeat && !r.odd) return { kind: "done", what: tidy(maybe[1]), sure: false, whole: sentence(text) };
  if (r.rest.length < 2) return { kind: "nothing" };
  return { kind: "add", title: sentence(r.rest), repeat: r.repeat, odd: r.odd, bare: !r.repeat && !r.odd };
}

/** The answer to "how often?". */
export function readRepeat(raw: string): Repeat | "odd" | null {
  const r = takeRepeat(raw);
  if (r.odd) return "odd";
  if (r.repeat) return r.repeat;
  const t = raw.toLowerCase();
  if (/\b(?:days?|mornings?|nights?)\b/.test(t)) return "daily";
  if (new RegExp(`\\bweeks?\\b|\\b${DAY}s?\\b`).test(t)) return "weekly";
  if (/\bmonths?\b/.test(t)) return "monthly";
  if (/\byears?\b/.test(t)) return "yearly";
  if (/\b(?:once|one|never|no|nope|not|doesn't|don't|single)\b/.test(t)) return "once";
  return null;
}

/** The answer to "how hard?". */
export function readDifficulty(raw: string): Difficulty | "you" | null {
  const t = raw.toLowerCase();
  if (/\b(?:you (?:decide|choose|pick)|up to you|not sure|don't know|dunno|whatever|skip|any)\b/.test(t)) return "you";
  if (/\b(?:very|really|super|extremely|so) (?:hard|tough|difficult)\b|\bspecial\b|\bhuge\b|\bimpossible\b/.test(t)) return "veryhard";
  if (/\b(?:not (?:too |that |very )?(?:hard|tough|difficult|bad)|normal|medium|middle|okay|ok|average|fine|moderate|so-so)\b/.test(t)) return "medium";
  if (/\b(?:easy|simple|light|quick|small|piece of cake)\b/.test(t)) return "easy";
  if (/\b(?:hard|tough|difficult|challenging|big)\b/.test(t)) return "hard";
  return null;
}

export function readYesNo(raw: string): boolean | null {
  if (/^(?:yes|yeah|yep|yup|sure|correct|right|ok|okay|please|do it|that's (?:it|right))\b/i.test(raw.trim())) return true;
  if (/^(?:no|nope|nah|wrong|not that)\b/i.test(raw.trim())) return false;
  return null;
}

// "I ran" should find "Go for a run".
const PAST: Record<string, string> = {
  ran: "run", went: "go", ate: "eat", drank: "drink", slept: "sleep", wrote: "write", bought: "buy", made: "make", took: "take",
  swam: "swim", rode: "ride", sang: "sing", spoke: "speak", taught: "teach", paid: "pay", sent: "send", met: "meet", built: "build",
  drew: "draw", woke: "wake", rang: "ring", said: "say", gave: "give", held: "hold", kept: "keep", learnt: "learn", got: "get", did: "do",
};

export function words(text: string) {
  return new Set(tokens(text.toLowerCase().replace(/[a-z]+/g, (w) => PAST[w] ?? w)));
}

const FILLER = new Set("a an the my some for of to and in on at with go do did went made make got get was have had it this that today just now minutes minute mins min hour hours time times".split(" "));

const NUMBERS: Record<string, string> = { one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", fifteen: "15", twenty: "20", thirty: "30", forty: "40", fifty: "50", sixty: "60", hundred: "100" };

/** The words as spoken, without swapping in look-alikes ("ukulele" stays "ukulele"). */
function spoken(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w))
    .map((w) => (NUMBERS[w] ?? PAST[w] ?? w).replace(/(?:ing|ed|es|s|e)$/, "").replace(/c$/, "s"))
    .filter(Boolean);
}

export type Match = { task: ClientTask; score: number };

const same = (a: string, b: string) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a)));
/** "Practise" and "20" say little about which task it is. */
const weight = (w: string) => (/^\d+$|^(?:practis|task|thing|som|daily|session|work)$/.test(w) ? 0.3 : 1);
const sum = (ws: string[]) => ws.reduce((n, w) => n + weight(w), 0);

/** The tasks someone probably means, best first. Scores run 0 to 1. */
export function matchTasks(said: string, tasks: ClientTask[]): Match[] {
  const ideas = words(said);
  const exact = spoken(said);
  if (!ideas.size && !exact.length) return [];
  return tasks
    .map((task) => {
      // The words they used.
      const has = spoken(task.title);
      const hit = sum(exact.filter((w) => has.some((t) => same(w, t))));
      const all = sum(exact) || 1;
      const dice = (2 * hit) / (all + (sum(has) || 1));
      const cover = hit / all;
      // Every word they said is in the title: people shorten names.
      let score = cover > 0.99 ? 0.55 + 0.45 * dice : dice * 0.95 * Math.sqrt(cover);
      // A similar idea in other words is worth asking about, never acting on.
      const b = words(task.title);
      let shared = 0;
      ideas.forEach((w) => b.has(w) && shared++);
      if (shared) score = Math.max(score, Math.min(0.55, (2 * shared) / (ideas.size + b.size)));
      // Your own tasks and today's cards win ties against the wider pool.
      if (!task.custom && !task.inDraw) score *= 0.85;
      return { task, score: Math.min(1, score) };
    })
    .filter((m) => m.score >= 0.3)
    .sort((x, y) => y.score - x.score);
}

const NAME = "(?:mii ?mii|mi ?mi|mee ?mee|me ?me|mimmy|mimmi|mimi|mini|me ?mi|mi ?me|meme|mimie|memi|wisp)";
const WAKE = new RegExp(`\\b(?:hey|hay|hi|hello|ok|okay|yo)[,.!]?\\s+${NAME}\\b[,.!?]*\\s*(.*)$`, "i");

/** Looks for "Hey Miimii". Returns what came after it, or null. */
export function afterWake(text: string): string | null {
  const m = text.match(WAKE);
  return m ? m[1].trim() : null;
}
