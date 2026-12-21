"use client";

// Miimii's voice. Uses the voices built into the device, pitched up so it
// sounds small and bright. Only used while you're talking to Miimii.

import { soundEnabled } from "./sound";

const KEY = "gomii-voice";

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

const synth = () => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null);

// Light, young-sounding voices first; whatever English voice there is last.
const LIKED = [/\bAna\b/i, /Google UK English Female/i, /Samantha/i, /Jenny|Aria|Sonia|Libby|Maisie/i, /Karen|Moira|Tessa|Fiona/i, /Google US English/i, /Zira|Hazel|Susan/i, /female/i];

function choose() {
  const all = (synth()?.getVoices() ?? []).filter((v) => /^en/i.test(v.lang));
  for (const re of LIKED) {
    const v = all.find((x) => re.test(x.name));
    if (v) return v;
  }
  return all[0] ?? null;
}

/** Call from a tap, so phones allow speech later on. Also loads the voice list. */
export function wakeVoice() {
  const s = synth();
  if (!s) return;
  s.getVoices();
  if (!s.speaking && voiceOn() && soundEnabled()) {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    s.speak(u);
  }
}

let current = 0;

/** Stops talking straight away. */
export function hush() {
  current++;
  synth()?.cancel();
}

/** Says a line, then resolves. Resolves at once when the voice is off. */
export function speak(text: string): Promise<void> {
  const s = synth();
  hush();
  if (!s || !voiceOn() || !soundEnabled()) return Promise.resolve();
  const mine = current;
  return new Promise((resolve) => {
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      clearTimeout(limit);
      resolve();
    };
    const u = new SpeechSynthesisUtterance(text.replace(/[“”"✓✦+]/g, "").trim());
    const v = choose();
    if (v) u.voice = v;
    u.lang = v?.lang ?? "en-US";
    u.pitch = 1.65;
    u.rate = 1.08;
    u.volume = 0.9;
    u.onend = end;
    u.onerror = end;
    // Some browsers never report the end, so don't wait forever.
    const limit = setTimeout(end, 1500 + text.length * 90);
    // Speaking right after a cancel is dropped by some browsers.
    setTimeout(() => (mine === current ? s.speak(u) : end()), 40);
  });
}
