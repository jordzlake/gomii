"use client";

// A small wrapper around the browser's speech recognition.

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

export type Listening = {
  /** Stop and drop whatever was said. */
  cancel: () => void;
  /** Stop and use what was said so far. */
  finish: () => void;
};

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Adds newly heard words. Some phones repeat everything so far each time. */
function join(before: string, next: string) {
  const a = norm(before);
  const b = norm(next);
  if (!b || a.endsWith(b)) return before;
  if (!a || b.startsWith(a)) return next.trim();
  return `${before} ${next.trim()}`;
}

/**
 * Listens until the person has finished. Waits `patience` ms for the first
 * word, then until there has been `pause` ms of quiet, so there's time to think
 * mid-sentence. Calls `onHeard` with every reading the browser offers, best
 * first, or `onEnd` with why there was none.
 */
export function listenOnce(o: {
  onInterim: (text: string) => void;
  onHeard: (alternatives: string[], confidence: number) => void;
  onEnd: (why: SpeechEnd) => void;
  /** The microphone is really open now. */
  onOpen?: () => void;
  patience?: number;
  pause?: number;
}): Listening {
  const Rec = engine();
  if (!Rec) {
    o.onEnd("blocked");
    return { cancel: () => undefined, finish: () => undefined };
  }
  const clearing = pauseWake();
  const patience = o.patience ?? 12_000;
  const pause = o.pause ?? 2_600;
  let started = Date.now();
  let opened = false;
  let reopens = 0;
  const lang = navigator.language?.startsWith("en") ? navigator.language : "en-US";
  let rec: Rec | null = null;
  let over = false;
  let why: SpeechEnd = "silent";
  let done = ""; // finished sentences, from this and earlier rounds
  let partial = "";
  let alts: string[] = [];
  let confidence = 1;
  let lastHeard = 0;

  const text = () => join(done, partial).trim();

  const close = (use: boolean) => {
    if (over) return;
    over = true;
    clearInterval(clock);
    const r = rec;
    rec = null;
    try {
      r?.abort();
    } catch {
      /* already stopped */
    }
    resumeWake();
    const t = text();
    if (use && t) o.onHeard(Array.from(new Set([t, ...(norm(alts[0] ?? "") === norm(t) ? alts.slice(1) : [])])), confidence);
    else o.onEnd(use ? why : "stopped");
  };

  const clock = setInterval(() => {
    const now = Date.now();
    if (lastHeard ? now - lastHeard > pause : now - started > patience) close(true);
    else if (now - started > 60_000) close(true);
  }, 150);

  const round = (local: boolean) => {
    if (over) return;
    const r = new Rec();
    rec = r;
    r.lang = lang;
    r.interimResults = true;
    r.continuous = true;
    r.maxAlternatives = 4;
    if (local) r.processLocally = true;
    const base = done;
    const from = Date.now();
    r.onstart = () => {
      if (over || rec !== r || opened) return;
      opened = true;
      started = Date.now(); // thinking time counts from when it can hear
      o.onOpen?.();
    };
    r.onresult = (e) => {
      if (over || rec !== r) return;
      lastHeard = Date.now();
      let fixed = base;
      let live = "";
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) {
          fixed = join(fixed, res[0].transcript);
          // Some browsers always report 0, which means "unknown", not "unsure".
          confidence = res[0].confidence || 1;
          alts = Array.from({ length: res.length }, (_, k) => res[k].transcript.trim()).filter(Boolean);
        } else live = join(live, res[0].transcript);
      }
      done = fixed;
      partial = live;
      o.onInterim(text());
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") why = "blocked";
      else if (e.error === "network" || e.error === "language-not-supported") why = "offline";
    };
    r.onend = () => {
      if (over || rec !== r) return;
      done = text();
      partial = "";
      if (why === "blocked" || why === "offline") return close(true);
      // The browser closed the microphone early. Phones chime every time it
      // opens, so there it's used as is. Computers get two quiet retries.
      const heard = Boolean(text());
      const again = isPhone() ? !heard && reopens < 1 && Date.now() - from < 400 : reopens < 2;
      if (!again) return close(true);
      reopens++;
      setTimeout(() => round(local), 350);
    };
    try {
      r.start();
    } catch {
      why = "blocked";
      close(true);
    }
  };

  // Newer Chrome can recognise speech on the device. Use that when it's installed.
  const begin = () => {
    if (Rec.available && "processLocally" in Rec.prototype) {
      Rec.available({ langs: [lang], processLocally: true })
        .then((s) => round(s === "available"))
        .catch(() => round(false));
    } else round(false);
  };
  // Let the "Hey Miimii" listener let go first, or the two fight over the microphone.
  if (clearing) setTimeout(begin, 350);
  else begin();

  return { cancel: () => close(false), finish: () => close(true) };
}

function isPhone() {
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

// ------------------------------------------------------------- "Hey Miimii"
// Listens for the name while gomii is open and on screen. Off until the player
// turns it on. The microphone opens once, a few seconds after the app has
// loaded, and stays open. Browsers allow one listener at a time, so this one
// steps aside while Miimii's screen is listening.

const WAKE_KEY = "gomii-wake";
/** Time for the app to load and settle before the microphone opens. */
const WARM_UP = 4000;

/** off, getting ready, listening, or resting because this phone won't hold the microphone open. */
export type EarState = "off" | "warming" | "on" | "resting";

let wakeRec: Rec | null = null;
let wakeCb: ((rest: string) => void) | null = null;
let holds = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let gap = 1000;
let ear: EarState = "off";
let warmAt = 0;
let mic: MediaStream | null = null;
let micAsked = false;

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
  if (!wanted()) return;
  if (!wakeRec) setEar("warming");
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
    } else plan(1200);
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

/** Returns true if the listener was running and needs a moment to let go. */
function pauseWake() {
  holds++;
  const live = wakeRec !== null;
  stopWake();
  return live;
}

/** Keeps "Hey Miimii" quiet for as long as the talking screen is open. */
export function holdWake() {
  const live = pauseWake();
  let held = true;
  return { live, release: () => { if (held) resumeWake(); held = false; } };
}

function resumeWake() {
  holds = Math.max(0, holds - 1);
  if (!holds) plan(1500);
}

function stopWake() {
  clearTimeout(timer);
  const r = wakeRec;
  wakeRec = null;
  try {
    r?.abort();
  } catch {
    /* already stopped */
  }
}

/**
 * Desktop Chrome ends a quiet listener every so often. Holding the microphone
 * open ourselves keeps its indicator steady instead of blinking each time.
 * Phones can't share the microphone like this, so they skip it.
 */
function holdMic() {
  if (mic || micAsked || isPhone() || !/Chrome\//.test(navigator.userAgent)) return;
  micAsked = true;
  navigator.mediaDevices
    ?.getUserMedia({ audio: true })
    .then((m) => {
      if (wanted() && !document.hidden) mic = m;
      else m.getTracks().forEach((t) => t.stop());
    })
    .catch(() => undefined)
    .finally(() => {
      micAsked = false;
    });
}

function dropMic() {
  mic?.getTracks().forEach((t) => t.stop());
  mic = null;
}

function runWake() {
  const Rec = engine();
  if (!Rec || wakeRec || holds > 0 || !wanted() || document.hidden) return;
  const rec = new Rec();
  wakeRec = rec;
  const from = Date.now();
  let fired = false;
  let refused = false;
  rec.lang = navigator.language?.startsWith("en") ? navigator.language : "en-US";
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 3;

  const fire = (rest: string) => {
    if (fired || wakeRec !== rec) return;
    fired = true;
    stopWake();
    wakeCb?.(rest);
    // If Miimii has nothing to ask, go back to waiting for the name.
    plan(3000);
  };

  let settle: ReturnType<typeof setTimeout> | undefined;
  rec.onstart = () => {
    if (wakeRec !== rec) return;
    setEar("on");
    holdMic();
  };
  rec.onresult = (e) => {
    const last = e.results[e.results.length - 1];
    for (let i = 0; i < last.length; i++) {
      const rest = afterWake(last[i].transcript);
      if (rest === null) continue;
      clearTimeout(settle);
      // Let them finish the sentence; if they stop, go with what was said.
      if (last.isFinal) fire(rest);
      else settle = setTimeout(() => fire(rest), rest ? 2600 : 1300);
      return;
    }
  };
  rec.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") refused = true;
  };
  rec.onend = () => {
    if (wakeRec !== rec) return;
    wakeRec = null;
    clearTimeout(settle);
    if (refused) return setWakeEnabled(false);
    const lived = Date.now() - from;
    if (isPhone() && lived < 30_000) {
      // Opening it again would chime over and over. Rest until the player comes
      // back to the app or talks to Miimii.
      setEar("resting");
      return;
    }
    // A listener that dies straight away waits longer each time.
    gap = lived > 5000 ? 1000 : Math.min(60_000, gap * 3);
    timer = setTimeout(runWake, gap);
  };
  try {
    rec.start();
  } catch {
    wakeRec = null;
    setEar("resting");
  }
}
