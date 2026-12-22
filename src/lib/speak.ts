"use client";

// Miimii's voice: short recorded lines, all in one small sound file, so it
// sounds the same on every device and works offline. Only used while you're
// talking to Miimii.

import { LINES, type LineId } from "@/data/miimiiLines";
import { isPhone, selfSpeaking } from "./ear";
import { audioContext, soundEnabled } from "./sound";

export type { LineId };

const KEY = "gomii-voice";
const FILE = "/voice/miimii.mp3?v=2";

export function voiceOn() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setVoiceOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
  if (!on) hush();
}

let clip: Promise<AudioBuffer | null> | null = null;
let playing: { src: AudioBufferSourceNode; gain: GainNode; end: () => void } | null = null;
let turn = 0;
const last: Partial<Record<LineId, number>> = {};

/** Fetches the lines ahead of time. Call from a tap, so phones allow sound. */
export function wakeVoice() {
  const a = audioContext();
  if (!a) return Promise.resolve(null);
  clip ??= fetch(FILE)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("no voice file"))))
    .then((b) => a.decodeAudioData(b))
    .catch(() => {
      clip = null; // try again next time
      return null;
    });
  return clip;
}

/** Stops talking straight away, without a click. */
export function hush() {
  turn++;
  const p = playing;
  playing = null;
  if (!p) return;
  const now = p.gain.context.currentTime;
  p.gain.gain.setTargetAtTime(0, now, 0.02);
  try {
    p.src.stop(now + 0.1);
  } catch {
    /* already over */
  }
  p.end();
}

/** Picks one way of saying it, never the same twice running. */
export function pickLine(id: LineId): { text: string; at: number; long: number } {
  const all = LINES[id] as [string, number, number][];
  let i = Math.floor(Math.random() * all.length);
  if (all.length > 1 && i === last[id]) i = (i + 1) % all.length;
  last[id] = i;
  const [text, at, long] = all[i];
  return { text, at, long };
}

/** Says a line, then resolves. Resolves at once when the voice is off. */
export async function speak(line: LineId | ReturnType<typeof pickLine>): Promise<void> {
  hush();
  const mine = turn;
  if (!voiceOn() || !soundEnabled()) return;
  const l = typeof line === "string" ? pickLine(line) : line;
  // On a slow connection, answer in writing rather than keep people waiting.
  const buf = await Promise.race([wakeVoice(), new Promise<null>((r) => setTimeout(() => r(null), 900))]);
  const a = audioContext();
  if (!buf || !a || mine !== turn) return;
  return new Promise((resolve) => {
    const src = a.createBufferSource();
    const gain = a.createGain();
    src.buffer = buf;
    src.connect(gain).connect(a.destination);
    let over = false;
    const late = ((a.outputLatency || (isPhone() ? 0.2 : 0.05)) + (a.baseLatency || 0)) * 1000;
    const end = () => {
      if (over) return;
      over = true;
      clearTimeout(limit);
      selfSpeaking(false, late);
      if (playing?.src === src) playing = null;
      resolve();
    };
    const limit = setTimeout(end, l.long * 1000 + 800);
    src.onended = end;
    playing = { src, gain, end };
    selfSpeaking(true);
    src.start(0, l.at, l.long);
  });
}
