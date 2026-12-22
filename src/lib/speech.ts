"use client";

// Listening. gomii's own ears (ear.ts) do it whenever they've loaded: one
// microphone that stays open for as long as you talk. Until then, or where they
// can't run, it's the browser's speech recognition, with these rules to keep the
// microphone calm:
//   - only one recogniser exists at a time, and a new one waits for the old to let go;
//   - a conversation is one long session, not one per sentence;
//   - phones chime whenever it opens, so there it reopens only after you have
//     actually said something, or tapped.

import { canTalk, earPossible, expectWords, hearName, hearTalk, isPhone, loadEar, type Context } from "./ear";
import { afterWake } from "./voice";

type Alt = { transcript: string; confidence: number };
type Result = { isFinal: boolean; length: number; [i: number]: Alt };
type Rec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  onresult: ((e: { results: { length: number; [i: number]: Result } }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecClass = {
  new (): Rec;
  prototype: object;
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>;
};

function engine(): RecClass | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecClass; webkitSpeechRecognition?: RecClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechSupported() {
  return engine() !== null || earPossible();
}

export type SpeechEnd = "done" | "silent" | "blocked" | "offline" | "stopped";

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Adds newly heard words. Some phones repeat everything so far each time. */
function join(before: string, next: string) {
  const a = norm(before);
  const b = norm(next);
  if (!b || a === b) return before;
  if (!a || b.startsWith(`${a} `)) return next.trim();
  if (a.endsWith(` ${b}`)) return before;
  return `${before} ${next.trim()}`;
}

const language = () => (navigator.language?.startsWith("en") ? navigator.language : "en-US");

// --------------------------------------------------------------- One session

type Why = "ended" | "blocked" | "offline";
type Session = { stop: () => void };

/** Resolves when no recogniser is holding the microphone. */
let free: Promise<void> = Promise.resolve();
let local: Promise<boolean> | null = null;

/** Newer Chrome can recognise speech on the device. Use that when it's installed. */
function onDevice(Rec: RecClass) {
  if (!Rec.available || !("processLocally" in Rec.prototype)) return Promise.resolve(false);
  local ??= Rec.available({ langs: [language()], processLocally: true })
    .then((s) => s === "available")
    .catch(() => false);
  return local;
}

function session(h: {
  onOpen: () => void;
  onResult: (results: { length: number; [i: number]: Result }) => void;
  /** Ended by itself. Never called after stop(). */
  onEnd: (why: Why, lived: number) => void;
}): Session {
  let stopped = false;
  let rec: Rec | null = null;
  let why: Why = "ended";
  let release: () => void = () => undefined;
  const before = free;
  free = new Promise<void>((r) => (release = r));

  (async () => {
    const Rec = engine();
    // Never wait for long: talking to Miimii matters more than a tidy handover.
    const [, onThisDevice] = await Promise.all([Promise.race([before, sleep(2500)]), Rec ? onDevice(Rec) : false]);
    if (stopped || !Rec) return release();
    const r = new Rec();
    const from = Date.now();
    rec = r;
    r.lang = language();
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 4;
    if (onThisDevice) r.processLocally = true;
    r.onstart = () => {
      if (stopped) return;
      steady();
      h.onOpen();
    };
    r.onresult = (e) => {
      if (!stopped) h.onResult(e.results);
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") why = "blocked";
      else if (e.error === "network" || e.error === "language-not-supported") why = "offline";
    };
    r.onend = () => {
      // Give the device a moment to really let go before anything else opens it.
      setTimeout(release, 250);
      if (stopped) return;
      stopped = true;
      h.onEnd(why, Date.now() - from);
    };
    try {
      r.start();
    } catch {
      release();
      if (!stopped) {
        stopped = true;
        h.onEnd("blocked", 0);
      }
    }
  })();

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      if (!rec) return; // never opened: released when its turn comes
      try {
        rec.abort();
      } catch {
        /* already stopped */
      }
      setTimeout(release, 1500); // in case the browser never reports the end
    },
  };
}

// Desktop Chrome ends a quiet session every so often. Holding the microphone
// ourselves keeps its indicator steady instead of blinking each time. Phones
// can't share the microphone like this, so they skip it.
let mic: MediaStream | null = null;
let micAsked = false;
let talking = 0; // conversations in progress

function steady() {
  if (mic || micAsked || isPhone() || !/Chrome\//.test(navigator.userAgent)) return;
  micAsked = true;
  navigator.mediaDevices
    ?.getUserMedia({ audio: true })
    .then((m) => {
      if (talking > 0 || (wanted() && !document.hidden)) mic = m;
      else m.getTracks().forEach((t) => t.stop());
    })
    .catch(() => undefined)
    .finally(() => {
      micAsked = false;
    });
}

function dropMic() {
  if (talking > 0) return;
  mic?.getTracks().forEach((t) => t.stop());
  mic = null;
}

// ------------------------------------------------------------- Conversations

/** Takes out Miimii's own words, when the microphone picks them up. */
export function withoutEcho(heard: string, spoken: string) {
  const line = norm(spoken).split(" ");
  const pairs = new Set(line.slice(1).map((w, i) => `${line[i]} ${w}`));
  const raw = heard.trim().split(/\s+/);
  const ws = raw.map(norm);
  let cut = 0;
  for (let i = 1; i < ws.length; i++) if (pairs.has(`${ws[i - 1]} ${ws[i]}`)) cut = i + 1;
  const rest = raw.slice(cut);
  // Mostly her words, just misheard here and there.
  const known = new Set(line);
  if (rest.length && rest.every((w) => known.has(norm(w)))) return "";
  return rest.join(" ");
}

export type Conversation = {
  /** Opens the microphone, or does nothing if it's open already. Call from a tap. */
  open: () => void;
  /** Use what's been said so far, without waiting for the pause. */
  flush: () => void;
  /** Miimii is saying this for `ms` (null when finished), so don't mistake it for you. */
  speaking: (line: string | null, ms?: number) => void;
  /** Quiet time that ends a sentence. */
  pause: (ms: number) => void;
  /** What Miimii just asked, and the names of your tasks: helps with guessing right. */
  expect: (c: Context) => void;
  isOpen: () => boolean;
  end: () => void;
};

type Hears = {
  onState: (s: "opening" | "open" | "closed") => void;
  onInterim: (text: string) => void;
  /** A finished sentence: every reading on offer, best first. */
  onHeard: (alternatives: string[]) => void;
  onBlocked: (why: "blocked" | "offline") => void;
};

const TALKED = "gomii-talked";
const CALL = /^\W*(?:(?:hey|hi|hay|hello|ey|okay|ok|a)\W+)?(?:mii?mii?|mimmy|mimmie|mi mi|me me|mee ?mee|meme)\b[\s,.!?]*/i;

/** Starts a conversation with whichever ears are ready. */
export function converse(o: Hears): Conversation {
  try {
    localStorage.setItem(TALKED, "1");
  } catch {
    /* private mode */
  }
  void loadEar("talk");
  return canTalk() || !engine() ? ownConverse(o) : browserConverse(o);
}

const FILLER = /^(?:you|the|a|i|it|and|uh+|um+|hm+|mm+|oh|ah|so|but|is|in|to|of|huh|thank)$/i;

/** "ask" and "add", "rest" and "list": near enough to be the same word misheard. */
function alike(x: string, y: string) {
  if (Math.min(x.length, y.length) < 3) return false;
  let row = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) next[j] = Math.min(row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1), row[j] + 1, next[j - 1] + 1);
    row = next;
  }
  return 1 - row[y.length] / Math.max(x.length, y.length) > 0.3;
}

/** Unmistakable enough to act on, even said over Miimii. */
const CLEAR =
  /^(?:(?:add|edit|remove|delete|finish) (?:a |another |my )?(?:new )?tasks?\b.*|(?:make it |do it )?(?:every|once|twice|\w+ times)(?: a| per| single| other)* (?:days?|weeks?|months?|years?|nights?|mornings?|evenings?|weekdays?|weekends?|\w+days?)|(?:make it )?(?:daily|weekly|monthly|yearly)|(?:just )?once|no|nope|no i said .+|undo|scrap (?:it|that)|stop|cancel|never mind)$/i;

/** Cuts Miimii's line off the front, even where it was misheard or she was interrupted. */
export function afterLine(heard: string, spoken: string) {
  const raw = heard.trim().split(/\s+/);
  const a = raw.map(norm);
  const b = norm(spoken).split(" ");
  // Best way to line up the start of what was heard with the start of her line.
  let row = b.map((_, j) => -0.7 * (j + 1));
  row.unshift(0);
  let best = 0.8;
  let cut = 0;
  for (let i = 1; i <= a.length; i++) {
    const next = [-0.7 * i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.max(row[j - 1] + (a[i - 1] === b[j - 1] ? 1 : alike(a[i - 1], b[j - 1]) ? -0.4 : -0.9), row[j] - 0.7, next[j - 1] - 0.7);
      const score = next[j] + (j === b.length ? 1 : 0);
      if (score > best && next[j] > 0) {
        best = score;
        cut = i;
      }
    }
    row = next;
  }
  return raw.slice(cut).join(" ");
}

function afterEnding(heard: string, spoken: string) {
  const end = norm(spoken).split(" ").slice(-2);
  if (end.length < 2) return heard;
  const raw = heard.trim().split(/\s+/);
  for (let i = raw.length - 1; i > 0; i--) if (norm(raw[i - 1]) === end[0] && norm(raw[i]) === end[1]) return raw.slice(i + 1).join(" ");
  return heard;
}

/** With gomii's own ears. Never closes by itself, however long the silence. */
function ownConverse(o: Hears): Conversation {
  let ears: ReturnType<typeof hearTalk> | null = null;
  let isOpen = false;
  let over = false;
  let wait = 2600;
  let line = "";
  let before = "";
  let lineEnd = 0;
  let shown = "";

  const clean = (text: string, began: number, ended: number, called: boolean) => {
    const now = Date.now();
    let t = text.replace(CALL, "");
    // Her name came out as something else ("Hey Mindy"): drop it all the same.
    if (called && t === text) t = t.split(/\s+/).length < 3 ? "" : t.replace(/^\W*(?:hey|hi|hay|hello|ey)\s+\S+\s*/i, "");
    // Her voice is already silenced (ear.ts). This is for speakers that play it late, such as Bluetooth.
    if (line && now - began < lineEnd + 900) {
      const all = t;
      t = afterLine(all, line);
      if (t === all && before) t = afterLine(all, before);
      for (const l of [before, line]) t = afterEnding(t, l);
      // One word in common is chance: "okay" can be yours.
      if (all.split(/\s+/).length - (t ? t.split(/\s+/).length : 0) < 2) t = all;
      // A stray word right at the end of her line is hers, misheard.
      else if (now - ended < lineEnd + 900 && t.split(/\s+/).length < 2 && !CLEAR.test(t)) t = "";
    }
    // "No, I said..." begun while she was still talking.
    t = t.trim().replace(/^(?:i )?said (?=\w)/i, "I said ");
    // A leftover word before a clear command.
    t = t.trim().replace(/^\S+ (?=(?:add|edit|remove|delete|finish) (?:a |another )?task\b)/i, "");
    // Breaths and clicks that came out as a tiny word.
    return FILLER.test(t.trim()) ? "" : t.trim();
  };
  const start = async () => {
    if (ears || over) return;
    o.onState("opening");
    if (!(await loadEar("talk"))) return over ? undefined : o.onBlocked("offline");
    if (over || ears) return;
    ears = hearTalk({
      onOpen: () => {
        isOpen = true;
        o.onState("open");
      },
      onBlocked: () => {
        isOpen = false;
        o.onState("closed");
        o.onBlocked("blocked");
      },
      onOver: (texts) => {
        if (!line) return;
        for (const x of texts) {
          const t = afterLine(x, line).trim();
          const hers = norm(line).split(" ");
          const all = norm(x).split(" ");
          const yours = norm(t).split(" ").filter(Boolean);
          const own = all.length - yours.length;
          // Either she wasn't picked up at all, or her last word was, in full:
          // then whatever follows really is yours.
          const without = own === 0 && yours.filter((w) => hers.includes(w)).length <= yours.length / 4;
          if (!without && all[own - 1] !== hers[hers.length - 1]) continue;
          if (CLEAR.test(yours.join(" ")) || yours.length >= (without ? 2 : 3)) return o.onHeard([t]);
        }
      },
      onText: (final, texts, began, ended, called) => {
        const t = Array.from(new Set(texts.map((x) => clean(x, began, ended, called)).filter((x) => x.length > 1)));
        if (!final) {
          if (t[0] && t[0] !== shown) o.onInterim((shown = t[0]));
          return;
        }
        shown = "";
        // "Add a task" and "edit a task" sound alike. When it could be either, it's nearly always "add".
        const add = t.findIndex((x) => /^add (?:a )?task$/i.test(x));
        if (add > 0 && /^edit (?:a )?task$/i.test(t[0])) t.unshift(...t.splice(add, 1));
        if (t.length) o.onHeard(t);
      },
    });
    ears.pause(wait * 0.55);
  };

  return {
    open: () => void start(),
    flush: () => ears?.flush(),
    speaking: (said, _ms) => {
      if (said) {
        before = Date.now() - lineEnd < 4000 || lineEnd === Infinity ? line : "";
        line = said;
        lineEnd = Infinity;
      } else if (lineEnd === Infinity) lineEnd = Date.now();
    },
    pause: (ms) => {
      wait = ms;
      // The browser's pauses include the time it takes to think. This doesn't.
      ears?.pause(ms * 0.55);
    },
    expect: expectWords,
    isOpen: () => isOpen,
    end: () => {
      if (over) return;
      over = true;
      isOpen = false;
      ears?.end();
    },
  };
}

/**
 * One long conversation. The microphone stays open across sentences, and while
 * Miimii talks, so you can answer, interrupt or say something new at any time.
 */
function browserConverse(o: Hears): Conversation {
  const phone = isPhone();
  let live: Session | null = null;
  let open = false;
  let over = false;
  let want = false;
  /** Phones: reopenings earned by actually hearing something. */
  let credit = 0;
  let quick = 0; // sessions in a row that died at once
  let nextAt = 0;

  let results: { length: number; [i: number]: Result } | null = null;
  let mark = 0; // results before this one are dealt with
  let tail = ""; // the part of results[mark] already dealt with
  let carry = ""; // said before the browser restarted
  let previous = ""; // last sentence delivered
  let said = "";
  let lastHeard = 0;
  let quiet = 2600;
  let echo = "";
  let echoUntil = 0;
  let openAt = 0;

  talking++;
  const waking = holdWake();

  /** Drops as many words as were already dealt with. The browser may have reworded them since. */
  const after = (text: string, dealt: string) => text.trim().split(/\s+/).slice(dealt.trim().split(/\s+/).length).join(" ");

  const read = () => {
    let text = "";
    if (results)
      for (let i = mark; i < results.length; i++) {
        let t = results[i][0].transcript;
        if (i === mark && tail) t = after(t, tail);
        // Some Android phones repeat the last sentence at the start of the next.
        else if (phone && previous && norm(t).startsWith(`${norm(previous)} `)) t = after(t, previous);
        text = join(text, t);
      }
    text = join(carry, text).trim();
    return echo ? withoutEcho(text, echo) : text;
  };

  const settle = () => {
    if (results?.length) {
      mark = results.length - 1;
      tail = results[mark][0].transcript;
    }
    carry = "";
    said = "";
    lastHeard = 0;
    if (Date.now() > echoUntil) echo = "";
  };

  const deliver = () => {
    const text = said;
    let alts: string[] = [];
    if (results && !carry && !echo && !tail && results.length - mark === 1) alts = Array.from({ length: results[mark].length }, (_, k) => results![mark][k].transcript.trim());
    settle();
    if (!text) return;
    previous = text;
    credit = 1;
    o.onHeard(Array.from(new Set([text, ...alts.filter(Boolean)])));
  };

  const start = () => {
    if (over || live) return;
    want = false;
    results = null;
    mark = 0;
    tail = "";
    o.onState("opening");
    live = session({
      onOpen: () => {
        open = true;
        o.onState("open");
      },
      onResult: (r) => {
        results = r;
        const now = read();
        if (now === said) return;
        said = now;
        if (!said) return;
        lastHeard = Date.now();
        o.onInterim(said);
      },
      onEnd: (why, lived) => {
        live = null;
        open = false;
        if (over) return;
        if (why !== "ended") {
          o.onState("closed");
          return o.onBlocked(why);
        }
        if (phone) {
          // The phone decided the sentence is over.
          if (said) deliver();
          results = null;
          if (credit > 0) {
            credit = 0;
            want = true;
            nextAt = Date.now() + 200;
          } else o.onState("closed");
          return;
        }
        carry = said;
        results = null;
        quick = lived < 1500 ? quick + 1 : 0;
        if (quick >= 3) return o.onState("closed");
        want = true;
        nextAt = Date.now() + 300 * (quick + 1);
      },
    });
  };

  const clock = setInterval(() => {
    const now = Date.now();
    if (echo && now > echoUntil && !said) settle();
    if (said && lastHeard && now - lastHeard > quiet) deliver();
    // On phones the opening chime would talk over Miimii, so start just as she finishes.
    if (want && !live && now >= nextAt && !(phone && now < openAt)) start();
  }, 120);

  return {
    open: () => {
      if (over) return;
      quick = 0;
      if (!live) start();
    },
    flush: () => {
      if (said) deliver();
    },
    speaking: (line, ms = 0) => {
      if (line) {
        echo = line;
        echoUntil = Infinity;
        openAt = Date.now() + Math.max(0, ms - 450);
      } else {
        echoUntil = Date.now() + 700;
        openAt = 0;
      }
    },
    pause: (ms) => {
      quiet = ms;
    },
    expect: () => undefined,
    isOpen: () => open,
    end: () => {
      if (over) return;
      over = true;
      clearInterval(clock);
      live?.stop();
      live = null;
      talking--;
      if (!wakeEnabled()) dropMic();
      waking();
    },
  };
}

export type Listening = {
  /** Stop and drop whatever was said. */
  cancel: () => void;
  /** Stop and use what was said so far. */
  finish: () => void;
};

/** Listens for a single sentence, for filling in a text box. */
export function listenOnce(o: { onInterim: (text: string) => void; onHeard: (alternatives: string[]) => void; onEnd: (why: SpeechEnd) => void }): Listening {
  let over = false;
  let some = false;
  const close = (f: () => void) => {
    if (over) return;
    over = true;
    clearTimeout(limit);
    c.end();
    f();
  };
  const c = converse({
    onState: (s) => s === "closed" && close(() => o.onEnd("silent")),
    onInterim: (t) => {
      some = true;
      o.onInterim(t);
    },
    onHeard: (a) => close(() => o.onHeard(a)),
    onBlocked: (why) => close(() => o.onEnd(why)),
  });
  const limit = setTimeout(() => !some && close(() => o.onEnd("silent")), 15_000);
  c.pause(3000);
  c.open();
  return {
    cancel: () => close(() => o.onEnd("stopped")),
    finish: () => {
      c.flush();
      close(() => o.onEnd("silent"));
    },
  };
}

// ------------------------------------------------------------- "Hey Miimii"
// Listens for the name while gomii is open and on screen. Off until the player
// turns it on. The microphone opens a few seconds after the app has loaded, and
// silently, and the same one carries on into the conversation and back.
// The listening happens on the device (ear.ts); browsers that can't do that use
// their own speech recognition instead.

const WAKE_KEY = "gomii-wake";
/** Time for the app to load and settle before the microphone opens. */
const WARM_UP = 4000;

/** off, getting ready, listening, or resting because this phone won't hold the microphone open. */
export type EarState = "off" | "warming" | "on" | "resting";

let wake: Session | null = null;
let wakeCb: ((rest: string) => void) | null = null;
let holds = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let gap = 1000;
let ear: EarState = "off";
let warmAt = 0;

export function earState() {
  return ear;
}

function setEar(s: EarState) {
  if (ear === s) return;
  ear = s;
  window.dispatchEvent(new Event("gomii:ear"));
}

export function wakeEnabled() {
  try {
    return localStorage.getItem(WAKE_KEY) === "on";
  } catch {
    return false;
  }
}

export function setWakeEnabled(on: boolean) {
  try {
    localStorage.setItem(WAKE_KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event("gomii:wake"));
  if (on) plan(600);
  else {
    stopWake();
    dropMic();
    setEar("off");
  }
}

const wanted = () => Boolean(speechSupported() && wakeCb && wakeEnabled());

/** The only way the listener ever starts: one timer, so requests can't pile up. */
function plan(ms: number) {
  clearTimeout(timer);
  if (!wanted() || holds > 0) return;
  if (!wake) setEar("warming");
  timer = setTimeout(runWake, Math.max(ms, warmAt - Date.now()));
}

/** Calls `cb` with whatever followed the name ("" if nothing did). */
export function onWake(cb: (rest: string) => void) {
  wakeCb = cb;
  warmAt ||= Date.now() + WARM_UP;
  // Anyone who talks to Miimii gets the better ears, fetched once the app has settled.
  const fetchEars = setTimeout(() => {
    const thrifty = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    let talked = false;
    try {
      talked = localStorage.getItem(TALKED) === "1";
    } catch {
      /* private mode */
    }
    if (!thrifty && (talked || wakeEnabled())) void loadEar("talk");
  }, WARM_UP + 2000);
  const vis = () => {
    if (document.hidden) {
      stopWake();
      dropMic();
    } else {
      plan(own ? 300 : 1200);
    }
  };
  document.addEventListener("visibilitychange", vis);
  plan(0);
  return () => {
    wakeCb = null;
    clearTimeout(fetchEars);
    document.removeEventListener("visibilitychange", vis);
    stopWake();
    dropMic();
  };
}

/** Keeps "Hey Miimii" quiet during a conversation. Returns a function that ends that. */
function holdWake() {
  holds++;
  stopWake();
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    holds--;
    if (holds || !wanted()) return;
    // Without the on-device listener, phones chime on every opening, so there it rests.
    if (own === false && isPhone()) setEar("resting");
    else plan(own ? 300 : 1500);
  };
}

function stopWake() {
  clearTimeout(timer);
  round++;
  wake?.stop();
  wake = null;
}

/** Whether this device can hear the name by itself. Null until that's been tried. */
let own: boolean | null = null;
/** Goes up whenever listening stops, so a start that was still under way gives up. */
let round = 0;

/** Asking again could show the permission question after every conversation (some iPhones). */
async function wouldAsk() {
  const p = await navigator.permissions?.query({ name: "microphone" as PermissionName }).catch(() => null);
  return p?.state === "prompt";
}
let asked = false;

async function runWake() {
  if (wake || holds > 0 || !wanted() || document.hidden) return;
  const mine = ++round;
  const gone = () => mine !== round;
  own ??= await loadEar("name");
  if (gone()) return;
  if (!own) return engine() ? runBrowserWake() : setEar("off");

  await Promise.race([free, sleep(2500)]); // the browser's recogniser may still be letting go
  if (gone()) return;
  if (asked && (await wouldAsk())) return gone() ? undefined : setEar("resting");
  asked = true;
  // One at a time: the browser's recogniser waits until this has let the microphone go.
  let release: () => void = () => undefined;
  free = new Promise<void>((r) => (release = r));
  const quit = hearName({
    onOn: () => setEar("on"),
    // Keeps the microphone: the conversation carries straight on from here.
    onName: () => wakeCb?.(""),
    onBlocked: () => !gone() && setWakeEnabled(false),
  });
  wake = {
    stop: () => {
      quit();
      setTimeout(release, 250);
    },
  };
  dropMic();
}

/** For browsers that can't run the on-device listener. */
function runBrowserWake() {
  if (wake || holds > 0 || !wanted() || document.hidden) return;
  let settle: ReturnType<typeof setTimeout> | undefined;

  const fire = (rest: string) => {
    if (wake !== mine) return;
    clearTimeout(settle);
    stopWake();
    wakeCb?.(rest);
  };

  const mine = session({
    onOpen: () => setEar("on"),
    onResult: (results) => {
      const last = results[results.length - 1];
      for (let i = 0; i < last.length; i++) {
        const rest = afterWake(last[i].transcript);
        if (rest === null) continue;
        clearTimeout(settle);
        // Let them finish the sentence; if they stop, go with what was said.
        if (last.isFinal) fire(rest);
        else settle = setTimeout(() => fire(rest), rest ? 2600 : 900);
        return;
      }
    },
    onEnd: (why, lived) => {
      clearTimeout(settle);
      wake = null;
      if (why === "blocked") return setWakeEnabled(false);
      if (isPhone() && lived < 30_000) return setEar("resting");
      // A listener that dies straight away waits longer each time.
      gap = lived > 5000 ? 1000 : Math.min(60_000, gap * 3);
      plan(gap);
    },
  });
  wake = mine;
}
