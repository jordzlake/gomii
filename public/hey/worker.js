// Listens for "Hey Miimii" on this device. No sound leaves it, and none is kept
// beyond the last two seconds.
//   sound.onnx   turns sound into a picture of its pitches (openWakeWord, Apache-2.0)
//   speech.onnx  turns that picture into speech features (Google speech_embedding, Apache-2.0)
//   name.bin     a small network trained for gomii that recognises the name
import * as ort from "./ort.wasm.min.mjs";

ort.env.wasm.wasmPaths = new URL("./", import.meta.url).href;
ort.env.wasm.numThreads = 1;
ort.env.logLevel = "error";

const RATE = 16000;
const STEP = 1280; // 80 ms
const LOOK = 76; // pitch frames per feature
const KEEP = LOOK + 15 * 8; // enough to rebuild all 16 features
let sound, speech, name, ready;

async function load() {
  const at = (f) => new URL(f, import.meta.url).href;
  const [a, b, c] = await Promise.all([
    ort.InferenceSession.create(at("sound.onnx")),
    ort.InferenceSession.create(at("speech.onnx")),
    fetch(at("name.bin")).then((r) => {
      if (!r.ok) throw new Error("missing");
      return r.arrayBuffer();
    }),
  ]);
  sound = a;
  speech = b;
  name = unpack(c);
}

/** name.bin: header length, JSON header, then every number as float32. */
function unpack(buf) {
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const f = new Float32Array(buf, 4 + n);
  let i = 0;
  const take = (k) => f.subarray(i, (i += k));
  const mean = take(96);
  const scale = take(96);
  const nets = head.nets.map((sizes) => sizes.slice(1).map((out, l) => ({ in: sizes[l], out, w: take(sizes[l] * out), b: take(out) })));
  return { mean, scale, nets, over: head.over };
}

function judge(features) {
  const x0 = new Float32Array(1536);
  for (let t = 0; t < 16; t++) for (let k = 0; k < 96; k++) x0[t * 96 + k] = (features[t][k] - name.mean[k]) / name.scale[k];
  let sum = 0;
  for (const net of name.nets) {
    let x = x0;
    net.forEach((l, li) => {
      const y = new Float32Array(l.out);
      for (let o = 0; o < l.out; o++) {
        let v = l.b[o];
        for (let i = 0, p = o * l.in; i < l.in; i++, p++) v += x[i] * l.w[p];
        y[o] = li < net.length - 1 ? Math.max(0, v) : v;
      }
      x = y;
    });
    sum += 1 / (1 + Math.exp(-x[0]));
  }
  return sum / name.nets.length;
}

/** Any microphone rate to 16 kHz, without letting high sounds fold down. */
function resampler(from) {
  if (from === RATE) return (x) => x;
  const r = from / RATE;
  const half = Math.ceil(8 * Math.max(1, r));
  const cut = Math.min(1, 1 / r) * 0.95;
  let hist = new Float32Array(half * 2);
  let pos = half;
  return (x) => {
    const b = new Float32Array(hist.length + x.length);
    b.set(hist);
    b.set(x, hist.length);
    const out = [];
    while (pos + half < b.length) {
      const c = Math.floor(pos);
      let s = 0;
      let g = 0;
      for (let i = c - half + 1; i <= c + half; i++) {
        const d = i - pos;
        const u = d * cut * Math.PI;
        const w = (u === 0 ? 1 : Math.sin(u) / u) * (0.5 + 0.5 * Math.cos((Math.PI * d) / (half + 1)));
        s += b[i] * w;
        g += w;
      }
      out.push(s / g);
      pos += r;
    }
    const drop = Math.max(0, Math.floor(pos) - half);
    hist = b.slice(drop);
    pos -= drop;
    return Float32Array.from(out);
  };
}

let run = 0; // which listen this is; older ones stop themselves

function listen(id) {
  let convert = null;
  let rate = 0;
  let queue = [];
  let queued = 0;
  let busy = false;
  let floor = 200;
  let awake = 0; // steps left to keep thinking after a sound
  let stale = 16;
  let before = 0;
  let tail = new Float32Array(480);
  let mel = Array.from({ length: KEEP }, () => new Float32Array(32));
  let feats = [];

  async function feature(end) {
    const w = new Float32Array(LOOK * 32);
    for (let i = 0; i < LOOK; i++) w.set(mel[end - LOOK + i], i * 32);
    const out = await speech.run({ [speech.inputNames[0]]: new ort.Tensor("float32", w, [1, LOOK, 32, 1]) });
    return Float32Array.from(out[speech.outputNames[0]].data);
  }

  async function step(x) {
    const s = new Float32Array(480 + STEP);
    s.set(tail);
    s.set(x, 480);
    tail = s.slice(-480);
    const out = await sound.run({ [sound.inputNames[0]]: new ort.Tensor("float32", s, [1, s.length]) });
    const m = out[sound.outputNames[0]].data;
    for (let i = 0; i + 32 <= m.length; i += 32) mel.push(Float32Array.from(m.subarray(i, i + 32), (v) => v / 10 + 2));
    mel = mel.slice(-KEEP);

    // Quiet, or a steady hum: rest, to save battery.
    let e = 0;
    for (const v of x) e += v * v;
    const loud = Math.sqrt(e / x.length);
    floor = Math.min(loud + 1, floor * 1.02 + 0.2);
    if (loud > 20 && loud > floor * 1.5) awake = 14;
    if (awake <= 0) {
      stale = Math.min(16, stale + 1);
      before = 0;
      return;
    }
    awake--;
    for (let k = Math.min(15, stale); k >= 0; k--) feats.push(await feature(KEEP - k * 8));
    stale = 0;
    feats = feats.slice(-16);
    if (feats.length < 16) return;
    const p = judge(feats);
    if (Math.min(p, before) > name.over && id === run) {
      run++;
      postMessage({ type: "name", id });
    }
    before = p;
  }

  async function work() {
    if (busy) return;
    busy = true;
    while (queued >= STEP && id === run) {
      // Fell far behind (a slow or sleeping phone): skip to now.
      if (queued > RATE * 3) {
        queue = [];
        queued = 0;
        break;
      }
      const x = new Float32Array(STEP);
      let n = 0;
      while (n < STEP) {
        const q = queue[0];
        const k = Math.min(q.length, STEP - n);
        x.set(q.subarray(0, k), n);
        n += k;
        if (k === q.length) queue.shift();
        else queue[0] = q.subarray(k);
      }
      queued -= STEP;
      for (let i = 0; i < STEP; i++) x[i] *= 32767;
      await step(x);
    }
    busy = false;
  }

  let first = true;
  return (x, from) => {
    if (id !== run) return;
    if (from !== rate) {
      rate = from;
      convert = resampler(from);
    }
    const y = convert(x);
    queue.push(y);
    queued += y.length;
    if (first) {
      first = false;
      postMessage({ type: "listening", id });
    }
    work().catch(() => postMessage({ type: "broken", id }));
  };
}

async function read(stream, feed, id) {
  const r = stream.getReader();
  for (;;) {
    const { value, done } = await r.read();
    if (done) return;
    if (id !== run) {
      value.close();
      await r.cancel().catch(() => undefined);
      return;
    }
    const x = new Float32Array(value.numberOfFrames);
    value.copyTo(x, { planeIndex: 0, format: "f32-planar" });
    const rate = value.sampleRate;
    value.close();
    feed(x, rate);
  }
}

onmessage = async ({ data }) => {
  if (data.type === "load") {
    ready ??= load();
    ready.then(() => postMessage({ type: "ready" }), () => postMessage({ type: "failed" }));
  } else if (data.type === "listen") {
    run = data.id;
    const feed = listen(data.id);
    if (data.stream) read(data.stream, feed, data.id).catch(() => undefined);
    else data.port.onmessage = (e) => feed(e.data, data.rate);
  } else if (data.type === "stop" && run === data.id) run++;
};
