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

/**
 * Listens for one phrase. Calls `onHeard` with every reading the browser
 * offers, best first, or `onEnd` with why there was none. Returns a stop function.
 */
export function listenOnce(o: {
  onInterim: (text: string) => void;
  onHeard: (alternatives: string[], confidence: number) => void;
  onEnd: (why: SpeechEnd) => void;
}): () => void {
  const Rec = engine();
  if (!Rec) {
    o.onEnd("blocked");
    return () => undefined;
  }
  pauseWake();
  const rec = new Rec();
  const lang = navigator.language?.startsWith("en") ? navigator.language : "en-US";
  let why: SpeechEnd = "silent";
  let dead = false;
  let heard: { alts: string[]; confidence: number } | null = null;
  let partial = "";

  rec.lang = lang;
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 4;

  rec.onresult = (e) => {
    let text = "";
    for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
    partial = text.trim();
    o.onInterim(partial);
    const last = e.results[e.results.length - 1];
    if (last.isFinal) {
      const alts = e.results.length === 1 ? Array.from({ length: last.length }, (_, i) => last[i].transcript.trim()) : [partial];
      // Some browsers always report 0, which means "unknown", not "unsure".
      heard = { alts: Array.from(new Set(alts.filter(Boolean))), confidence: last[0].confidence || 1 };
    }
  };
  rec.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") why = "blocked";
    else if (e.error === "network" || e.error === "language-not-supported") why = "offline";
  };
  rec.onend = () => {
    if (dead) return;
    dead = true;
    clearTimeout(limit);
    // Safari sometimes stops without marking the last words as final.
    if (!heard && partial && why === "silent") heard = { alts: [partial], confidence: 1 };
    resumeWake();
    if (heard?.alts.length) o.onHeard(heard.alts, heard.confidence);
    else o.onEnd(why);
  };

  const limit = setTimeout(() => rec.stop(), 12_000);
  const begin = () => {
    if (dead) return;
    try {
      rec.start();
    } catch {
      dead = true;
      clearTimeout(limit);
      resumeWake();
      o.onEnd("blocked");
    }
  };

  // Newer Chrome can recognise speech on the device. Use that when it's installed.
  if (Rec.available && "processLocally" in rec) {
    Rec.available({ langs: [lang], processLocally: true })
      .then((s) => {
        if (s === "available") rec.processLocally = true;
      })
      .catch(() => undefined)
      .finally(begin);
  } else begin();

  return () => {
    if (dead) return;
    dead = true;
    clearTimeout(limit);
    try {
      rec.abort();
    } catch {
      /* never started */
    }
    resumeWake();
    o.onEnd("stopped");
  };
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
      else settle = setTimeout(() => fire(rest), rest ? 1800 : 1100);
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
