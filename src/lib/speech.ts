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
  patience?: number;
  pause?: number;
}): Listening {
  const Rec = engine();
  if (!Rec) {
    o.onEnd("blocked");
    return { cancel: () => undefined, finish: () => undefined };
  }
  pauseWake();
  const patience = o.patience ?? 12_000;
  const pause = o.pause ?? 2_600;
  const started = Date.now();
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
      // The browser gave up early. Keep going until it's really quiet.
      setTimeout(() => round(local), 120);
    };
    try {
      r.start();
    } catch {
      why = "blocked";
      close(true);
    }
  };

  // Newer Chrome can recognise speech on the device. Use that when it's installed.
  if (Rec.available && "processLocally" in Rec.prototype) {
    Rec.available({ langs: [lang], processLocally: true })
      .then((s) => round(s === "available"))
      .catch(() => round(false));
  } else round(false);

  return { cancel: () => close(false), finish: () => close(true) };
}

// ------------------------------------------------------------- "Hey Miimii"
// Listens for the name while gomii is open and on screen. Off until the player
// turns it on. Browsers allow one listener at a time, so it steps aside
// whenever the panel is listening.

const WAKE_KEY = "gomii-wake";
let wakeRec: Rec | null = null;
let wakeCb: ((rest: string) => void) | null = null;
let holds = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
let wait = 300;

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
  if (on) runWake();
  else stopWake();
}

/** Calls `cb` with whatever followed the name ("" if nothing did). */
export function onWake(cb: (rest: string) => void) {
  wakeCb = cb;
  const vis = () => (document.hidden ? stopWake() : runWake());
  document.addEventListener("visibilitychange", vis);
  runWake();
  return () => {
    wakeCb = null;
    document.removeEventListener("visibilitychange", vis);
    stopWake();
  };
}

function pauseWake() {
  holds++;
  stopWake();
}

function resumeWake() {
  holds = Math.max(0, holds - 1);
  clearTimeout(retry);
  retry = setTimeout(runWake, 600);
}

function stopWake() {
  clearTimeout(retry);
  const r = wakeRec;
  wakeRec = null;
  try {
    r?.abort();
  } catch {
    /* already stopped */
  }
}

function runWake() {
  const Rec = engine();
  if (!Rec || wakeRec || holds > 0 || !wakeCb || !wakeEnabled() || document.hidden) return;
  const rec = new Rec();
  wakeRec = rec;
  let fired = false;
  rec.lang = navigator.language?.startsWith("en") ? navigator.language : "en-US";
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 3;

  const fire = (rest: string) => {
    if (fired) return;
    fired = true;
    stopWake();
    wakeCb?.(rest);
    // If the panel has nothing to ask, go back to waiting for the name.
    retry = setTimeout(runWake, 1500);
  };

  let settle: ReturnType<typeof setTimeout> | undefined;
  rec.onresult = (e) => {
    wait = 300;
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
    if (e.error === "not-allowed" || e.error === "service-not-allowed") setWakeEnabled(false);
    else if (e.error === "network") wait = Math.min(60_000, wait * 4);
  };
  rec.onend = () => {
    if (wakeRec !== rec) return;
    wakeRec = null;
    clearTimeout(settle);
    if (!fired) retry = setTimeout(runWake, wait);
  };
  try {
    rec.start();
  } catch {
    wakeRec = null;
  }
}
