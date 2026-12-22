"use client";

// Listening, on top of the browser's speech recognition.
//
// Rules that keep the microphone calm:
//   - only one recogniser exists at a time, and a new one waits for the old to let go;
//   - a conversation is one long session, not one per sentence;
//   - phones chime whenever it opens, so there it reopens only after you have
//     actually said something, or tapped.

import { hearName, loadHey } from "./hey";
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
  return engine() !== null;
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

export function isPhone() {
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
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
  isOpen: () => boolean;
  end: () => void;
};

/**
 * One long conversation. The microphone stays open across sentences, and while
 * Miimii talks, so you can answer, interrupt or say something new at any time.
 */
export function converse(o: {
  onState: (s: "opening" | "open" | "closed") => void;
  onInterim: (text: string) => void;
  /** A finished sentence: every reading the browser offers, best first. */
  onHeard: (alternatives: string[]) => void;
  onBlocked: (why: "blocked" | "offline") => void;
}): Conversation {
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
// silently. It steps aside during a conversation and comes back straight after.
// The listening happens on the device (hey.ts); browsers that can't do that use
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

const wanted = () => Boolean(engine() && wakeCb && wakeEnabled());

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
  const vis = () => {
    if (document.hidden) {
      stopWake();
      dropMic();
    } else {
      tries = 0;
      plan(own ? 300 : 1200);
    }
  };
  document.addEventListener("visibilitychange", vis);
  plan(0);
  return () => {
    wakeCb = null;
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
    tries = 0;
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
let tries = 0;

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
  own ??= await loadHey();
  if (gone()) return;
  if (!own) return runBrowserWake();

  await free; // the browser's recogniser may still be letting go
  if (gone()) return;
  if (asked && (await wouldAsk())) return gone() ? undefined : setEar("resting");
  asked = true;
  // Without echo cancelling, phones keep their normal volume while listening.
  const stream = await navigator.mediaDevices
    .getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } })
    .catch((e: Error) => e);
  if (gone()) return stream instanceof Error ? undefined : stream.getTracks().forEach((t) => t.stop());
  if (stream instanceof Error) {
    if (stream.name === "NotAllowedError") return setWakeEnabled(false);
    return again();
  }
  // One at a time: a conversation waits until this has let the microphone go.
  let release: () => void = () => undefined;
  free = new Promise<void>((r) => (release = r));
  let quit: () => void;
  try {
    quit = hearName(stream, {
    onListening: () => {
      tries = 0;
      setEar("on");
    },
    onName: () => {
      if (gone()) return;
      stopWake();
      wakeCb?.("");
    },
    onLost: () => {
      setTimeout(release, 250);
      if (gone()) return;
      wake = null;
      again();
    },
    });
  } catch {
    stream.getTracks().forEach((t) => t.stop());
    release();
    return again();
  }
  wake = {
    stop: () => {
      quit();
      setTimeout(release, 250);
    },
  };
  dropMic();
}

/** Something else has the microphone, such as a call. Keeps trying, less and less often. */
function again() {
  setEar("warming");
  plan(Math.min(30_000, 1500 * 2 ** tries++));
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
