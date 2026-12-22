// Understands what someone says to Miimii: add a task, check one off, ask what's
// left, or answer a question. Plain rules, no network, so it works anywhere.

import { tokens } from "@/lib/ai/lexical";
import type { ClientTask, Repeat } from "@/lib/taskMeta";
import type { Difficulty } from "@/lib/stats";

export type Change = { title?: string; repeat?: Repeat; difficulty?: Difficulty | "easier" | "harder" };

export type Heard =
  | { kind: "cancel" }
  | { kind: "undo" }
  | { kind: "list" }
  /** "Make me a list": opens the personal planner. */
  | { kind: "plan" }
  /** `sure` is false for "finish the report": it could be a new task or a tick. */
  | { kind: "done"; what: string; sure: boolean; whole: string }
  /** `bare` means there was no "add": it could also be the name of an open task. */
  | { kind: "add"; title: string; repeat: Repeat | null; bare: boolean }
  | { kind: "remove"; what: string; whole: string }
  | { kind: "change"; what: string; to: Change; whole: string }
  /** "Edit the laundry": what to change wasn't said. */
  | { kind: "edit"; what: string; whole: string }
  /** A command with nothing after it: ask for the rest. */
  | { kind: "start"; what: "add" | "edit" | "remove" | "done" }
  | { kind: "nothing" };

const DAY = "(?:mon|tues|wednes|thurs|fri|satur|sun)day";

/** Rhythms gomii doesn't have: the nearest one is assumed, and the words stay in the name. */
const NEAREST: [RegExp, Repeat][] = [
  [/\b(?:(?:once|twice|two times|three times|\d+ times|\d+x|a few times|several times) (?:a|per|every|each) day|every weekday|(?:on )?weekdays|every (?:other|second|two|2|three|3|few|couple of) days?|every few days|every hour|hourly)\b/i, "daily"],
  [/\b(?:(?:twice|two times|three times|four times|five times|\d+ times|\d+x|a few times|a couple of times|several times) (?:a|per|every|each) week|every (?:four|five|six|4|5|6) days|every (?:other|second|two|2|three|3|few) weeks?|fortnightly|every fortnight|bi-?weekly)\b/i, "weekly"],
  [/\b(?:(?:twice|two times|three times|\d+ times|a few times) (?:a|per|every|each) month|every (?:other|second|two|2|three|3|six|6|few) months?|quarterly)\b/i, "monthly"],
  [/\b(?:(?:twice|two times|\d+ times|a few times) (?:a|per|every|each) year|every (?:other|second|two|2) years?)\b/i, "yearly"],
];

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
  const t = tidy(s).replace(/^to (?=\w)/i, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Pulls "every Monday" and friends out of a phrase. */
export function takeRepeat(text: string): { rest: string; repeat: Repeat | null } {
  for (const [re, repeat] of NEAREST) if (re.test(text)) return { rest: tidy(text), repeat };
  for (const [re, repeat, put] of RULES) {
    const m = text.match(re);
    if (!m) continue;
    const word = typeof put === "string" ? put : put(m);
    return { rest: tidy(text.replace(re, ` ${word} `)), repeat };
  }
  if (ONCE_KEEP.test(text)) return { rest: tidy(text), repeat: "once" };
  return { rest: tidy(text), repeat: null };
}

const HELLO =
  /^(?:(?:hey|hi|ok|okay|hello|um+|uh+|er+|hmm+|so|well|like|yeah|yes|alright|right|oh|and|now|actually|maybe|perhaps|just)[,\s]+)*(?:(?:wisp|mii?mii?|mimi|me ?me|mimmy|meemee)[,\s]+)?(?:(?:can|could|would|will) (?:you|we|i)\s+)?(?:please\s+)?(?:(?:maybe|just|also)\s+)?/i;
/** All the ways people wind up to a task. Peeled off one after another. */
const WISH = new RegExp(
  "^(?:" +
    [
      "i (?:think|guess|feel like|suppose|reckon|was wondering if)(?: that)?(?= (?:i|we)\\b)",
      "(?:i|we)(?:'m| am|'re| are| was| were|'ve| have)? ?(?:been )?thinking(?: of| about| that)?",
      "(?:i|we)(?:'d| would|'m| am|'re| are|'ve| have)? ?(?:really |also |probably |maybe |just |still )*(?:want(?:ed)?|need(?:ed)?|like|love|have|has|had|should|could|might|must|plan(?:ning)?|gotta|got(?= to\\b)|wanna|gonna|going|trying|try|hoping|hope|wish|supposed|better)(?= )(?: to\\b)?",
      "help me|remember to|remember|don't (?:let me )?forget(?: to)?|do not forget(?: to)?|make sure(?: (?:to|that i|i))?|let me",
      "it would be (?:nice|good|great) to|(?:my|the) (?:new )?(?:task|goal|plan) is(?: to)?|note down|schedule|put down",
      "probably|maybe|just|also|start by|(?:start|begin|get back to|get into)(?= \\w+ing\\b)",
    ].join("|") +
    ")\\s+",
  "i"
);
const THANKS = /[\s,]+(?:please|thanks|thank you|for me|okay|ok|if you can|or something|i guess|i think)$/i;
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
// Speech recognition loves turning "Add a task" into "Adidas". What people say to
// Miimii nearly always starts with a command, so look-alikes at the front are
// read as the command. The same words later in a sentence are left alone.
const TASKISH = "(?:tasks?|tasked|tests?|tusks?|tax|taxes|toss|tossed|dusk|flask|tas|tass|tosk)";
const FRONT: [RegExp, string][] = [
  [/^(?:a+d+[iey]+[dt]*[aeiu]s+|ad+[iy]e?[dt]?t?[aeiou]s|ad+ias|adi+ ?das|a ?di ?das|ada?dis|edi+das|eddie ?das|at ?ea?se? ?das|adderas|audi ?das)(?:'s|')?\b/i, "Add a task"],
  [new RegExp(`^(?:edit(?:ed|ing|s|or)?|edith|eddie?t?|eddy|credit|audit|at it|it it|added it|add it)(?: (?:a|an|the|my|to|uh|um))* ${TASKISH}\\b`, "i"), "Edit a task"],
  [new RegExp(`^(?:adds?|ads?|added|adding|adam|atom|add in|add on)(?: (?:a|an|the|my|to|in|uh|um|new|another|one))* ${TASKISH}\\b`, "i"), "Add a task"],
  [new RegExp(`^(?:at|had|and|hat|odd|ed|out|i'd|had to|add to|that|not|need|head|headed|i add|i had)(?: (?:a|an|the|new|another))+ (?:tasks?|tasked|tusks?|toss)\\b`, "i"), "Add a task"],
  [/^(?:a|the|new|another|one|a new) tasks?\b/i, "Add a task"],
  [/^(?:add|had|at|ad) (?:it|this|that)(?: to)? (?:my |the )?(?:tasks?|list)\b/i, "Add a task"],
  [/^(?:edited|edith|edits|editing)\b(?= \w)/i, "Edit"],
  [/^(?:ad|adds|ads|adding)\b(?= \w)/i, "Add"],
];

/** Fixes a command that was misheard at the start. Safe to run on half-finished speech. */
export function fixFront(raw: string): string {
  return frontOnly(raw)
    // Sound-alikes: "by bread", "add a task called the dentist".
    .replace(/^((?:(?:no|i said|i meant|add|add a task|to|hey miimii)[\s,]+)*)by(?= \w)/i, (_, lead: string) => `${lead}${lead ? "buy" : "Buy"}`)
    .replace(/^(add a task )called(?= (?:the|my|mum|mom|dad|grandma|grandpa|back)\b)/i, "$1call");
}

function frontOnly(raw: string): string {
  const hello = raw.match(HELLO)?.[0] ?? "";
  // "At" and "and" can be part of the greeting pattern, so look at the bare text first.
  for (const start of hello ? ["", hello] : [""]) {
    const rest = raw.slice(start.length);
    for (const [re, put] of FRONT) {
      if (!re.test(rest)) continue;
      const fixed = rest.replace(re, put);
      if (put !== "Add a task") return fixed;
      // Said twice, or "Adidas, no, add a task": keep one.
      const more = fixed.slice(put.length).replace(/^[\s,.!]+/, "");
      const again: string = more ? frontOnly(more) : "";
      return /^add a task\b/i.test(again) ? again : fixed;
    }
  }
  return raw;
}

/**
 * "No", "no, I said call mum", "that's wrong": the unfinished thing is wrong.
 * Returns what they meant instead ("" when they didn't say), or null.
 */
export function readCorrection(raw: string): string | null {
  const t = tidy(raw.replace(/[“”"]/g, ""));
  const m =
    t.match(/^(?:oh |um |uh )?(?:no+|nope|nah|wrong|not that(?: one)?|scratch that|scrap (?:that|it)|forget (?:that|it)|delete (?:that|it)|remove (?:that|it)|start (?:over|again)|(?:that's|that is|it's) (?:wrong|not (?:it|right|what i said|that)))\b[\s,.!]*(?:no+\b[\s,.!]*)*(?:(?:that's|that is|it's) (?:wrong|not (?:it|right|what i said|that))\b[\s,.!]*)?(?:not \w+[\s,.!]+)?(?:(?:i (?:said|meant|mean|wanted?)(?: to)?|it's|it should be|it was|actually|instead|rather)\b[\s,.!]*)?(.*)$/i) ??
    t.match(/^(?:actually[, ]+)?i (?:said|meant|mean)\b[\s,.!]*(.+)$/i);
  if (!m) return null;
  const rest = tidy(m[1] ?? "");
  return /^(?:thanks?|thank you|please|sorry|that|it|one|way)$/i.test(rest) ? "" : rest;
}

/** `literal` skips "remove" and "change", for when they turned out to be part of a task. */
export function understand(raw: string, literal = false): Heard {
  let text = tidy(fixFront(raw.replace(/[“”"]/g, "")).replace(HELLO, ""));
  text = tidy(fixFront(text));
  for (let i = 0; i < 2; i++) text = tidy(text.replace(THANKS, ""));
  // The bare commands: "Add a task", "Edit", "Remove a task".
  const bare = text.match(/^(add|new|create|make|edit|change|update|rename|remove|delete|check off|tick off|complete|finish|done)(?: (?:a|an|another|one|my|the))?(?: new)?(?: (?:tasks?|one|reminder|habit))?$/i);
  if (bare) {
    const v = bare[1].toLowerCase();
    return { kind: "start", what: /^(?:add|new|create|make)$/.test(v) ? "add" : /^(?:edit|change|update|rename)$/.test(v) ? "edit" : /^(?:remove|delete)$/.test(v) ? "remove" : "done" };
  }
  // "Edit a task, guitar, to weekly" is "edit guitar to weekly".
  text = tidy(text.replace(/^(edit|change|update|rename|remove|delete|check off|tick off|complete|finish) (?:a|the|my) (?:tasks?|habit|reminder)\b[\s,:]*(?:called |named |to |for )?/i, "$1 "));
  if (text.length < 2) return { kind: "nothing" };
  if (/^(?:cancel|never ?mind|stop|forget (?:it|that)|close|quit|exit|nothing(?: else)?|go away|no|nope|nah|no thanks?|no thank you|(?:good ?)?bye(?: bye)?|see you|that's (?:all|it|everything)|that is (?:all|it)|i'm (?:done|good|finished)|we're done|all done)$/i.test(text)) return { kind: "cancel" };
  if (/^(?:undo|undo that|remove that|delete that|take that back)$/i.test(text)) return { kind: "undo" };
  if (/\b(?:make|build|create|generate|give|plan|suggest)\b.*\b(?:me|my|new)\b.*\b(?:list|plan|tasks|routine for me|ideas)\b|^(?:suggest|recommend) (?:some )?(?:tasks|something)/i.test(text)) return { kind: "plan" };
  if (/^(?:what|show|list|read|which|how many)\b.*\b(?:left|to ?do|tasks?|today|remaining|open|due|next)\b/i.test(text)) return { kind: "list" };

  if (!literal) {
    const gone = text.match(/^(?:delete|remove|get rid of|erase|cancel|scrap|forget about|i don't (?:want|need)(?: to do)?(?: the)?)\s+(?:the |my |that )?(.+?)(?:\s+(?:task|habit|routine|quest|one))?(?:\s+(?:any ?more|from (?:my |the )?(?:list|tasks|board)))?$/i);
    if (gone) return { kind: "remove", what: tidy(gone[1]), whole: text };

    const what = "(?:the |my )?(.+?)(?: task| habit| routine)?";
    const to =
      text.match(new RegExp(`^(?:rename|change|edit|update|switch|move|set|turn|call|replace)\\s+${what}\\s+(?:to be |to|into|with|as)\\s+(.+)$`, "i")) ??
      text.match(new RegExp(`^(?:make|set|turn|do)\\s+${what}\\s+(?:a )?((?:daily|weekly|monthly|yearly|once|just once|a one[- ]?off|every \\w+(?: \\w+)?|(?:much |a (?:bit|little) )?(?:easier|harder)|easy|normal|medium|hard|very hard|special))$`, "i"));
    if (to) {
      const c = readChange(to[2]);
      if (c) return { kind: "change", what: tidy(to[1]), to: c, whole: text };
    }
    const edit = text.match(new RegExp(`^(?:edit|change|update|rename|modify|fix)\\s+${what}$`, "i"));
    if (edit) {
      // "Edit reading every day" says both which one and what to change.
      const t = takeRepeat(edit[1]);
      if (t.repeat && t.rest.length > 1 && !ONCE_KEEP.test(edit[1])) return { kind: "change", what: t.rest.replace(/ (?:on \w+days|in the \w+|at night|at the weekend)$/i, ""), to: { repeat: t.repeat }, whole: text };
    }
    if (edit) return { kind: "edit", what: tidy(edit[1]), whole: text };
  }

  const add = text.match(ADD);
  let body = add ? text.slice(add[0].length) : text;
  let wished = false;
  for (let i = 0; i < 6 && !(DONE_SURE.some((re) => re.test(body)) && !wished); i++) {
    const w = body.match(WISH);
    if (!w || w[0].length >= body.length) break;
    body = body.slice(w[0].length);
    wished = true;
  }
  if (add || wished) {
    const said = add?.[1];
    const r = takeRepeat(body.replace(TO_LIST, ""));
    const repeat = r.repeat ?? (said ? takeRepeat(said).repeat : null);
    if (r.rest.length < 3 || /^(?:to|do|the|a|it)$/i.test(r.rest)) return { kind: "nothing" };
    return { kind: "add", title: sentence(r.rest), repeat, bare: false };
  }

  for (const re of DONE_SURE) {
    const m = text.match(re);
    if (m) return { kind: "done", what: tidy(m[1]), sure: true, whole: sentence(m[1].replace(/^(?:my|the)\s+/i, "")) };
  }
  const past = text.match(DONE_PAST);
  // "I read every night" is a plan, not something finished.
  if (past && takeRepeat(past[1]).repeat && !ONCE_KEEP.test(past[1])) {
    const p = takeRepeat(past[1]);
    return { kind: "add", title: sentence(p.rest), repeat: p.repeat, bare: false };
  }
  if (past) return { kind: "done", what: tidy(past[1]), sure: true, whole: sentence(past[1].replace(/^\w+/, (w) => PAST[w.toLowerCase()] ?? w)) };

  const r = takeRepeat(text);
  const maybe = text.match(DONE_MAYBE);
  // "Finish the report every week" has a rhythm, so it's a new task.
  if (maybe && !r.repeat) return { kind: "done", what: tidy(maybe[1]), sure: false, whole: sentence(text) };
  if (r.rest.length < 2) return { kind: "nothing" };
  return { kind: "add", title: sentence(r.rest), repeat: r.repeat, bare: !r.repeat };
}

/** The answer to "how often?". */
export function readRepeat(raw: string): Repeat | null {
  const r = takeRepeat(raw);
  if (r.repeat) return r.repeat;
  const t = raw.toLowerCase();
  if (/\b(?:know|sure|idea|you (?:pick|choose|decide)|whatever|whenever)\b/.test(t)) return null;
  if (/\b(?:days?|mornings?|nights?)\b/.test(t)) return "daily";
  if (new RegExp(`\\bweeks?\\b|\\b${DAY}s?\\b`).test(t)) return "weekly";
  if (/\bmonths?\b/.test(t)) return "monthly";
  if (/\byears?\b/.test(t)) return "yearly";
  if (/\b(?:once|one|1|never|doesn't repeat|single|time)\b/.test(t)) return "once";
  return null;
}

const SMALL_TALK = new Set(
  "like maybe let's lets let us say do it that this i i'd i'm think should be would want to just about probably make for please the a an on at once twice time times try every each and um uh yeah yes no nope number is was we can could will with of or so in few couple other second third one two three four five six seven eight nine ten day days week weeks weekend weekends month months year years daily weekly monthly yearly morning mornings evening evenings night nights afternoon afternoons weekday weekdays monday tuesday wednesday thursday friday saturday sunday mondays tuesdays wednesdays thursdays fridays saturdays sundays only single never repeat repeating repeats hmm oh okay ok sure me my hourly hour hours fortnightly annually nightly".split(" ")
);

export type Answer = { kind: "often"; repeat: Repeat } | { kind: "you" } | { kind: "no"; instead: string } | { kind: "other" } | { kind: "unclear" };

/**
 * What someone said after "how often?". It might be the answer, "you choose",
 * or something else entirely, like the next task.
 */
export function readAnswer(raw: string): Answer {
  const t = raw.toLowerCase().trim();
  // "No, every week" answers the question; "no" or "no, call mum" throws the task away.
  const c = readCorrection(raw);
  if (c !== null) {
    if (c && readAnswer(c).kind === "often") return readAnswer(c);
    return { kind: "no", instead: c };
  }
  const h = understand(raw);
  if (h.kind === "change" && h.to.repeat && !h.to.title && /^(?:it|that|this)$/i.test(h.what)) return { kind: "often", repeat: h.to.repeat };
  if (h.kind === "cancel" || h.kind === "start") return { kind: "other" };
  if (["undo", "list", "plan", "remove", "edit"].includes(h.kind)) return { kind: "other" };
  if (/\b(?:you (?:pick|choose|decide)|don't (?:know|mind|care)|not sure|no idea|whatever|whenever|up to you|surprise me)\b/.test(t)) return { kind: "you" };
  const left = t.replace(/[^a-z0-9' ]/g, " ").split(/\s+/).filter((w) => w && !SMALL_TALK.has(w) && !/^\d+x?$/.test(w));
  const repeat = readRepeat(raw);
  // "Every day after dinner" is still an answer; "water the plants every day" isn't.
  const aside = /\b(?:after|before|when|during|until|if|unless|around|between)\b/.test(t);
  if (repeat && (left.length < 2 || aside)) return { kind: "often", repeat };
  if (left.length >= 2 || (h.kind === "done" && h.sure)) return { kind: "other" };
  if (/^(?:add|new task|remind me|also|and)\b/.test(t) && left.length) return { kind: "other" };
  return { kind: "unclear" };
}

/** What "to weekly", "to harder" or "to read 20 pages" changes. */
export function readChange(raw: string): Change | null {
  const t = tidy(raw);
  if (/\b(easier|harder)\b/i.test(t)) return { difficulty: /easier/i.test(t) ? "easier" : "harder" };
  const d = /^(?:be )?(?:an? )?(?:easy|normal|medium|hard|very hard|special)(?: task)?$/i.test(t) ? readDifficulty(t) : null;
  if (d && d !== "you") return { difficulty: d };
  for (const [re, repeat] of NEAREST) if (!tidy(t.replace(re, ""))) return { repeat };
  const r = takeRepeat(t);
  const only = /^(?:be )?(?:an? )?(?:on \w+days?|at the weekend|in the \w+|at night)?$/i.test(r.rest);
  if (r.repeat && only) return { repeat: r.repeat };
  if (r.rest.length < 2) return null;
  return { title: sentence(r.rest), ...(r.repeat ? { repeat: r.repeat } : {}) };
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
const weight = (w: string) => (/^\d+$|^(?:practis|learn|play|start|task|thing|som|daily|session|work)$/.test(w) ? 0.3 : 1);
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
