"use client";

// gomii's own ears (public/ear): one microphone that stays open, for both
// "Hey Miimii" and everything said afterwards. It all happens on the device.

type Msg = {
  type: "ready" | "failed" | "progress" | "beat" | "name" | "interim" | "final" | "over" | "broken";
  what?: "name" | "talk";
  pct?: number;
  talk?: number;
  texts?: string[];
  /** How long ago this sentence began, in ms. */
  ago?: number;
  /** How long ago the last word ended, in ms. */
  ended?: number;
  /** This sentence began with her name. */
  called?: boolean;
};
type Processor = new (o: { track: MediaStreamTrack; maxBufferSize?: number }) => { readable: ReadableStream };
export type Talker = {
  onOpen: () => void;
  /** began and ended: how long ago, in ms. */
  onText: (final: boolean, texts: string[], began: number, ended: number, called: boolean) => void;
  /** What was heard while Miimii herself was speaking, her own words included. */
  onOver?: (texts: string[]) => void;
  onBlocked: () => void;
};
export type Context = { stage?: string; mine?: string[]; line?: string; pool?: string[] };

export function isPhone() {
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export const earPossible = () => typeof window !== "undefined" && typeof Worker !== "undefined" && typeof WebAssembly !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

// ----------------------------------------------------------------- Loading

let worker: Worker | null = null;
const loads: Partial<Record<"name" | "talk", { done: Promise<boolean>; ok: boolean | null }>> = {};
const waiting: Partial<Record<"name" | "talk", (ok: boolean) => void>> = {};

/** null: hasn't been tried. */
let progress: number | null = null;
export const earProgress = () => (loads.talk?.ok ? 100 : loads.talk?.ok === false ? -1 : progress);
export const canTalk = () => loads.talk?.ok === true;
const told = () => window.dispatchEvent(new Event("gomii:ear-load"));

function boot() {
  if (worker) return worker;
  worker = new Worker("/ear/worker.js?v=2", { type: "module" });
  worker.onmessage = ({ data }: MessageEvent<Msg>) => heard(data);
  worker.onerror = () => {
    waiting.name?.(false);
    waiting.talk?.(false);
  };
  return worker;
}

/** "name" is about 17 MB, "talk" about 78 MB. Each is downloaded once and kept. */
export function loadEar(what: "name" | "talk"): Promise<boolean> {
  const had = loads[what];
  if (had) return had.done;
  const entry: { done: Promise<boolean>; ok: boolean | null } = { done: Promise.resolve(false), ok: null };
  entry.done = !earPossible()
    ? Promise.resolve(false)
    : new Promise<boolean>((done) => {
        waiting[what] = done;
        if (what === "talk") {
          progress = 0;
          told();
        }
        try {
          boot().postMessage({ type: "load", what });
        } catch {
          done(false);
        }
      });
  entry.done = entry.done.then((ok) => {
    entry.ok = ok;
    delete waiting[what];
    if (what === "talk") {
      told();
      // The list of gomii's own quests helps it guess right.
      if (ok) import("@/data/tasks").then((m) => expectWords({ pool: m.TASK_ROWS.map((r) => r[0]) })).catch(() => undefined);
    }
    return ok;
  });
  loads[what] = entry;
  return entry.done;
}

/** What someone is likely to say next. */
export function expectWords(context: Context) {
  if (worker) worker.postMessage({ type: "expect", context });
}

/**
 * Miimii starts or stops speaking. She doesn't listen to herself: whatever the
 * microphone picks up meanwhile counts as silence. `late` is how long this
 * device takes to turn sound into something you can hear, in ms.
 */
export function selfSpeaking(on: boolean, late = 0) {
  worker?.postMessage({ type: "hers", on, at: Date.now(), tail: Math.min(1500, 220 + late) });
}

// -------------------------------------------------------------- Microphone

let naming: { onName: () => void; onOn: () => void; onBlocked: () => void } | null = null;
let talker: Talker | null = null;
let talks = 0;
let mic: { stop: () => void } | null = null;
let opening = false;
let lastBeat = 0;
let tries = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
let clock: ReturnType<typeof setInterval> | undefined;
let live = false;

const wants = () => Boolean(naming || talker);

function sync() {
  if (!wants() || document.hidden) return close();
  boot().postMessage({ type: "mode", mode: talker ? "talk" : "name", talk: talks });
  if (mic) {
    if (live) announce();
  } else open();
}

function announce() {
  if (talker) talker.onOpen();
  else naming?.onOn();
}

function close() {
  clearTimeout(retry);
  clearInterval(clock);
  live = false;
  mic?.stop();
  mic = null;
  worker?.postMessage({ type: "mute" });
  worker?.postMessage({ type: "mode", mode: "off" });
}

/** Something else took the microphone, such as a call, or it went silent. Opens it again. */
function reopen(ms = 0) {
  live = false;
  clearInterval(clock);
  mic?.stop();
  mic = null;
  clearTimeout(retry);
  retry = setTimeout(() => wants() && !document.hidden && open(), Math.max(ms, Math.min(15_000, 300 * 2 ** tries++)));
}

async function open() {
  if (mic || opening) return;
  opening = true;
  clearTimeout(retry);
  const phone = isPhone();
  const stream = await navigator.mediaDevices
    // Phones drop to call volume when cancelling echo, so there Miimii's own words are filtered out instead.
    .getUserMedia({ audio: { echoCancellation: !phone, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
    .catch((e: Error) => e);
  opening = false;
  if (stream instanceof Error) {
    if (stream.name === "NotAllowedError" || stream.name === "NotFoundError") {
      if (talker) talker.onBlocked();
      else naming?.onBlocked();
      return;
    }
    return reopen(1000);
  }
  if (!wants() || document.hidden) return stream.getTracks().forEach((t) => t.stop());

  const track = stream.getAudioTracks()[0];
  let ctx: AudioContext | null = null;
  const wakeUp = () => void ctx?.resume().catch(() => undefined);
  let over = false;
  const mine = {
    stop: () => {
      over = true;
      stream.getTracks().forEach((t) => t.stop());
      window.removeEventListener("pointerdown", wakeUp);
      void ctx?.close().catch(() => undefined);
    },
  };
  mic = mine;
  track.addEventListener("ended", () => !over && reopen());

  const w = boot();
  const Direct = (window as unknown as { MediaStreamTrackProcessor?: Processor }).MediaStreamTrackProcessor;
  if (Direct) {
    // Room for sound that arrives while the worker is thinking. Otherwise it's thrown away.
    const readable = new Direct({ track, maxBufferSize: 2000 }).readable;
    w.postMessage({ type: "mic", stream: readable }, [readable as unknown as Transferable]);
  } else {
    try {
      const c = new AudioContext();
      ctx = c;
      await c.audioWorklet.addModule("/ear/tap.js");
      if (over) return;
      const tap = new AudioWorkletNode(c, "tap", { numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
      const pipe = new MessageChannel();
      w.postMessage({ type: "mic", port: pipe.port1, rate: c.sampleRate }, [pipe.port1]);
      tap.port.postMessage(pipe.port2, [pipe.port2]);
      c.createMediaStreamSource(stream).connect(tap);
      // Some browsers hold sound back until the first touch.
      window.addEventListener("pointerdown", wakeUp);
      c.onstatechange = () => !over && c.state !== "running" && wakeUp();
      wakeUp();
    } catch {
      if (!over) reopen(1000);
      return;
    }
  }
  // No sound at all for a while means the microphone has quietly died.
  lastBeat = Date.now();
  clearInterval(clock);
  clock = setInterval(() => {
    if (over || document.hidden) return;
    if (ctx && ctx.state !== "running") return wakeUp();
    if (Date.now() - lastBeat > 5000) reopen();
  }, 1000);
}

function heard(d: Msg) {
  switch (d.type) {
    case "ready":
    case "failed":
      return waiting[d.what!]?.(d.type === "ready");
    case "progress":
      progress = d.pct ?? 0;
      return told();
    case "beat":
      lastBeat = Date.now();
      if (!live && mic) {
        live = true;
        tries = 0;
        announce();
      }
      return;
    case "name":
      if (!talker) naming?.onName();
      return;
    case "interim":
    case "final":
      if (talker && d.talk === talks) talker.onText(d.type === "final", d.texts ?? [], d.ago ?? 0, d.ended ?? 0, Boolean(d.called));
      return;
    case "over":
      if (talker && d.talk === talks) talker.onOver?.(d.texts ?? []);
      return;
    case "broken":
      return sync();
  }
}

if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => (wants() ? sync() : undefined));

// ------------------------------------------------------------------- Using it

/** Listens for the name until stopped. Pauses by itself during a conversation. */
export function hearName(h: NonNullable<typeof naming>) {
  naming = h;
  sync();
  return () => {
    if (naming !== h) return;
    naming = null;
    sync();
  };
}

/** Listens to everything said until stopped. */
export function hearTalk(t: Talker) {
  talker = t;
  talks++;
  sync();
  return {
    pause: (ms: number) => worker?.postMessage({ type: "quiet", ms }),
    flush: () => worker?.postMessage({ type: "flush" }),
    end: () => {
      if (talker !== t) return;
      talker = null;
      sync();
    },
  };
}
