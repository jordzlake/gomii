"use client";

// Synthesised interface sounds. No samples: simple waveforms, pitch drops and
// a sub thump underneath so every action feels like it has weight.
// Everything is pitched an octave down (-12 semitones), as signed off.

const PITCH = 0.5;
const KEY = "gomii-sound";

type Ctx = { a: AudioContext; master: GainNode; verb: GainNode };
let ctx: Ctx | null = null;
let selectStep = 0;
let lastHover = 0;

export function soundEnabled() {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
  if (ctx) ctx.master.gain.value = on ? 0.55 : 0;
}

function audio(): Ctx | null {
  if (typeof window === "undefined") return null;
  if (ctx) {
    if (ctx.a.state !== "running") ctx.a.resume().catch(() => undefined);
    return ctx;
  }
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const a = new AC();
  const comp = a.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.2;
  comp.connect(a.destination);

  const master = a.createGain();
  master.gain.value = soundEnabled() ? 0.55 : 0;
  master.connect(comp);

  // A synthetic room: decaying noise as the impulse.
  const len = Math.floor(a.sampleRate * 1.6);
  const ir = a.createBuffer(2, len, a.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  const conv = a.createConvolver();
  conv.buffer = ir;
  const verb = a.createGain();
  verb.gain.value = 0.22;
  verb.connect(conv);
  conv.connect(comp);

  ctx = { a, master, verb };
  return ctx;
}

/** The shared audio output, woken up if the browser had paused it. */
export function audioContext(): AudioContext | null {
  return audio()?.a ?? null;
}

/** Call from the first user gesture so the browser lets audio play. */
export function unlockAudio() {
  audio();
}

const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

type Tone = {
  type?: OscillatorType;
  f: number;
  to?: number;
  glide?: number;
  dur?: number;
  v?: number;
  a?: number;
  at?: number;
  det?: number;
  lp?: number;
  lpTo?: number;
  q?: number;
  vib?: number;
  rev?: boolean;
};

function tone(c: Ctx, o: Tone) {
  const { a, master, verb } = c;
  const t = a.currentTime + (o.at ?? 0);
  const d = o.dur ?? 0.2;
  const g = a.createGain();
  const os = a.createOscillator();
  os.type = o.type ?? "sine";
  os.frequency.setValueAtTime(o.f * PITCH, t);
  if (o.to) os.frequency.exponentialRampToValueAtTime(o.to * PITCH, t + (o.glide ?? d));
  if (o.det) os.detune.value = o.det;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(o.v ?? 0.2, t + (o.a ?? 0.004));
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);

  let out: AudioNode = g;
  if (o.lp) {
    const fl = a.createBiquadFilter();
    fl.type = "lowpass";
    fl.frequency.setValueAtTime(o.lp, t);
    if (o.lpTo) fl.frequency.exponentialRampToValueAtTime(o.lpTo, t + d);
    fl.Q.value = o.q ?? 1;
    g.connect(fl);
    out = fl;
  }
  if (o.vib) {
    const lfo = a.createOscillator();
    const lg = a.createGain();
    lfo.frequency.value = 5.5;
    lg.gain.value = o.vib;
    lfo.connect(lg);
    lg.connect(os.detune);
    lfo.start(t);
    lfo.stop(t + d);
  }
  os.connect(g);
  out.connect(master);
  if (o.rev) out.connect(verb);
  os.start(t);
  os.stop(t + d + 0.05);
}

function sub(c: Ctx, f: number, to: number, dur: number, v: number, at = 0) {
  tone(c, { type: "sine", f, to, dur, v, at, a: 0.002, glide: dur * 0.7 });
}

/** A saturated falling boom: the weight under big moments. */
function boom(c: Ctx, at: number, dur: number) {
  const { a, master } = c;
  const t = a.currentTime + at;
  const os = a.createOscillator();
  const ws = a.createWaveShaper();
  const g = a.createGain();
  const curve = new Float32Array(256);
  for (let i = 0; i < 256; i++) curve[i] = Math.tanh((i / 128 - 1) * 3);
  ws.curve = curve;
  os.frequency.setValueAtTime(130 * PITCH, t);
  os.frequency.exponentialRampToValueAtTime(34 * PITCH, t + dur * 0.6);
  g.gain.setValueAtTime(0.55, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  os.connect(ws);
  ws.connect(g);
  g.connect(master);
  os.start(t);
  os.stop(t + dur);
}

const SOUNDS = {
  tap(c: Ctx) {
    tone(c, { type: "square", f: 660, to: 420, dur: 0.06, v: 0.07, lp: 2600 });
    sub(c, 170, 60, 0.12, 0.45);
  },
  hover(c: Ctx) {
    tone(c, { type: "sine", f: 1760, to: 1600, dur: 0.05, v: 0.03 });
  },
  /** Miimii speaking up: two quick rising notes. */
  chirp(c: Ctx) {
    tone(c, { type: "sine", f: 880, to: 1320, dur: 0.1, v: 0.08, glide: 0.07 });
    tone(c, { type: "sine", f: 1175, to: 1760, dur: 0.14, v: 0.07, glide: 0.09, at: 0.09, rev: true });
  },
  /** Miimii being poked: a soft, squishy drop. */
  boop(c: Ctx) {
    tone(c, { type: "sine", f: 740, to: 370, dur: 0.12, v: 0.1, glide: 0.1 });
    sub(c, 120, 60, 0.1, 0.25);
  },
  select(c: Ctx) {
    const scale = [60, 62, 64, 67, 69, 72, 74, 76];
    const m = scale[selectStep++ % scale.length];
    tone(c, { type: "triangle", f: midi(m + 12), dur: 0.16, v: 0.16 });
    tone(c, { type: "sine", f: midi(m), dur: 0.2, v: 0.12 });
    sub(c, 140, 70, 0.1, 0.3);
  },
  open(c: Ctx) {
    tone(c, { type: "triangle", f: 220, to: 660, dur: 0.22, glide: 0.16, v: 0.12, rev: true });
    tone(c, { type: "sine", f: 440, to: 1320, dur: 0.18, v: 0.05 });
    sub(c, 95, 50, 0.18, 0.5);
  },
  close(c: Ctx) {
    tone(c, { type: "triangle", f: 660, to: 220, dur: 0.2, glide: 0.15, v: 0.11 });
    sub(c, 80, 45, 0.14, 0.4);
  },
  nav(c: Ctx) {
    tone(c, { type: "square", f: midi(79), dur: 0.05, v: 0.05, lp: 3000 });
    tone(c, { type: "square", f: midi(84), dur: 0.08, v: 0.05, lp: 3000, at: 0.045 });
    sub(c, 150, 70, 0.09, 0.3);
  },
  deal(c: Ctx) {
    [60, 64, 67, 71, 74].forEach((m, i) => {
      const at = i * 0.085;
      tone(c, { type: "triangle", f: midi(m + 12), dur: 0.18, v: 0.14, at });
      tone(c, { type: "square", f: midi(m + 24), dur: 0.06, v: 0.03, lp: 4000, at });
      sub(c, 130, 55, 0.11, 0.38, at);
    });
  },
  swap(c: Ctx) {
    tone(c, { type: "sawtooth", f: 380, to: 110, dur: 0.16, v: 0.09, lp: 1800, lpTo: 500 });
    tone(c, { type: "sawtooth", f: 110, to: 520, dur: 0.2, v: 0.08, lp: 900, lpTo: 3500, at: 0.15, rev: true });
    sub(c, 100, 40, 0.2, 0.55, 0.12);
  },
  sweep(c: Ctx) {
    for (let i = 0; i < 5; i++) tone(c, { type: "square", f: midi(84 - i * 3), dur: 0.05, v: 0.04, lp: 2500, at: i * 0.04 });
  },
  fill(c: Ctx) {
    tone(c, { type: "square", f: 180, to: 900, dur: 1.05, glide: 1, v: 0.05, lp: 600, lpTo: 4000, q: 6 });
    tone(c, { type: "sine", f: 90, to: 180, dur: 1.05, glide: 1, v: 0.12 });
    tone(c, { type: "triangle", f: midi(84), dur: 0.4, v: 0.1, at: 1, rev: true });
    sub(c, 160, 60, 0.15, 0.5, 1);
  },
  count(c: Ctx) {
    for (let i = 0; i < 16; i++) tone(c, { type: "square", f: midi(72 + i), dur: 0.035, v: 0.04, lp: 3500, at: i * 0.055 });
    tone(c, { type: "triangle", f: midi(91), dur: 0.3, v: 0.1, at: 16 * 0.055, rev: true });
  },
  coin(c: Ctx) {
    tone(c, { type: "square", f: midi(83), dur: 0.07, v: 0.07, lp: 5000 });
    tone(c, { type: "square", f: midi(88), dur: 0.32, v: 0.07, lp: 5000, at: 0.07, rev: true });
  },
  complete(c: Ctx) {
    boom(c, 0, 0.7);
    [48, 55, 60, 64].forEach((m) => {
      tone(c, { type: "sawtooth", f: midi(m), dur: 0.55, v: 0.07, det: -8, lp: 5000, lpTo: 350, rev: true });
      tone(c, { type: "sawtooth", f: midi(m), dur: 0.55, v: 0.07, det: 8, lp: 5000, lpTo: 350 });
    });
    [72, 76, 79, 84].forEach((m, i) => tone(c, { type: "square", f: midi(m), dur: 0.14, v: 0.05, lp: 4500, at: 0.18 + i * 0.065, rev: true }));
    tone(c, { type: "triangle", f: midi(96), dur: 0.6, v: 0.06, at: 0.45, rev: true });
  },
  bonus(c: Ctx) {
    ([[67, 0, 0.16], [72, 0.16, 0.16], [76, 0.32, 0.9]] as const).forEach(([m, at, d]) => {
      tone(c, { type: "sawtooth", f: midi(m), dur: d, v: 0.08, lp: 3500, lpTo: 1200, at, rev: true });
      tone(c, { type: "square", f: midi(m - 12), dur: d, v: 0.04, lp: 2000, at });
    });
    boom(c, 0.32, 0.8);
  },
  levelup(c: Ctx) {
    [60, 64, 67, 71, 72, 76, 79, 83, 84].forEach((m, i) => tone(c, { type: "square", f: midi(m), dur: 0.1, v: 0.045, lp: 5000, at: i * 0.05 }));
    const at = 0.47;
    boom(c, at, 0.9);
    [60, 64, 67, 71, 76].forEach((m) => {
      tone(c, { type: "sawtooth", f: midi(m), dur: 1.6, a: 0.02, v: 0.05, det: -6, lp: 4500, lpTo: 900, vib: 12, at, rev: true });
      tone(c, { type: "sawtooth", f: midi(m), dur: 1.6, a: 0.02, v: 0.05, det: 6, lp: 4500, lpTo: 900, at });
    });
    tone(c, { type: "sine", f: midi(36), dur: 1.6, v: 0.25, at });
  },
  goal(c: Ctx) {
    boom(c, 0, 1.1);
    sub(c, 60, 30, 1.2, 0.6);
    [36, 43, 48, 52, 55, 60].forEach((m) => {
      tone(c, { type: "sawtooth", f: midi(m), dur: 1.4, v: 0.06, det: -10, lp: 6000, lpTo: 300, rev: true });
      tone(c, { type: "sawtooth", f: midi(m), dur: 1.4, v: 0.06, det: 10, lp: 6000, lpTo: 300 });
    });
    [72, 79, 84, 88, 91, 96].forEach((m, i) => tone(c, { type: "triangle", f: midi(m), dur: 0.5, v: 0.06, at: 0.25 + i * 0.07, rev: true }));
  },
  error(c: Ctx) {
    tone(c, { type: "sawtooth", f: 110, dur: 0.28, v: 0.1, lp: 900 });
    tone(c, { type: "sawtooth", f: 116.5, dur: 0.28, v: 0.1, lp: 900 });
    tone(c, { type: "sawtooth", f: 98, dur: 0.22, v: 0.09, lp: 700, at: 0.13 });
    sub(c, 70, 40, 0.25, 0.5);
  },
};

export type SoundName = keyof typeof SOUNDS;

export function sfx(name: SoundName, delay = 0) {
  if (!soundEnabled()) return;
  if (name === "hover") {
    const now = performance.now();
    if (now - lastHover < 70) return;
    lastHover = now;
  }
  const run = () => {
    const c = audio();
    if (c) SOUNDS[name](c);
  };
  if (delay > 0) setTimeout(run, delay);
  else run();
}
