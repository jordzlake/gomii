"use client";

// Hearing "Hey Miimii" on the device itself (public/hey). The microphone opens
// silently and nothing is sent anywhere, so unlike the browser's speech
// recognition it can start again after every conversation.

type Msg = { type: "ready" | "failed" | "listening" | "name" | "broken"; id?: number };
type Processor = new (o: { track: MediaStreamTrack }) => { readable: ReadableStream };

let worker: Worker | null = null;
let loading: Promise<boolean> | null = null;
let current: { id: number; on: (m: Msg["type"]) => void } | null = null;
let ids = 0;

/** Loads the listener (about 17 MB, once). False when this browser can't run it. */
export function loadHey(): Promise<boolean> {
  loading ??= new Promise<boolean>((done) => {
    if (typeof Worker === "undefined" || typeof WebAssembly === "undefined" || !navigator.mediaDevices?.getUserMedia) return done(false);
    const give = setTimeout(() => done(false), 60_000);
    const finish = (ok: boolean) => {
      clearTimeout(give);
      done(ok);
    };
    try {
      worker = new Worker("/hey/worker.js", { type: "module" });
    } catch {
      return finish(false);
    }
    worker.onmessage = ({ data }: MessageEvent<Msg>) => {
      if (data.type === "ready") finish(true);
      else if (data.type === "failed") finish(false);
      else if (current && data.id === current.id) current.on(data.type);
    };
    worker.onerror = () => finish(false);
    worker.postMessage({ type: "load" });
  }).then((ok) => {
    if (!ok) {
      worker?.terminate();
      worker = null;
    }
    return ok;
  });
  return loading;
}

/** Listens to `stream` until stopped, then lets the microphone go. */
export function hearName(stream: MediaStream, h: { onListening: () => void; onName: () => void; onLost: () => void }) {
  const id = ++ids;
  const track = stream.getAudioTracks()[0];
  let ctx: AudioContext | null = null;
  let over = false;
  const wakeUp = () => void ctx?.resume().catch(() => undefined);

  const stop = () => {
    if (over) return;
    over = true;
    if (current?.id === id) current = null;
    worker?.postMessage({ type: "stop", id });
    stream.getTracks().forEach((t) => t.stop());
    window.removeEventListener("pointerdown", wakeUp);
    void ctx?.close().catch(() => undefined);
  };
  const lost = () => {
    if (over) return;
    stop();
    h.onLost();
  };
  current = {
    id,
    on: (m) => {
      if (over) return;
      if (m === "listening") h.onListening();
      else if (m === "broken") lost();
      else if (m === "name") {
        stop();
        h.onName();
      }
    },
  };
  // A phone call or another app took the microphone.
  track.addEventListener("ended", lost);

  const Direct = (window as unknown as { MediaStreamTrackProcessor?: Processor }).MediaStreamTrackProcessor;
  if (Direct) {
    const readable = new Direct({ track }).readable;
    worker!.postMessage({ type: "listen", id, stream: readable }, [readable as unknown as Transferable]);
  } else {
    (async () => {
      const c = new AudioContext();
      ctx = c;
      await c.audioWorklet.addModule("/hey/tap.js");
      if (over) return;
      const tap = new AudioWorkletNode(c, "tap", { numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
      const pipe = new MessageChannel();
      worker!.postMessage({ type: "listen", id, port: pipe.port1, rate: c.sampleRate }, [pipe.port1]);
      tap.port.postMessage(pipe.port2, [pipe.port2]);
      c.createMediaStreamSource(stream).connect(tap);
      // Some browsers hold sound back until the first touch.
      window.addEventListener("pointerdown", wakeUp);
      wakeUp();
    })().catch(lost);
  }
  return stop;
}
