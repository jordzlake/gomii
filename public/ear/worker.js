// gomii's ears. Everything here runs on this device and no sound leaves it.
//
//   Hearing the name   public/hey: sound.onnx, speech.onnx, name.bin
//   Hearing words      talk.*.bin: NVIDIA parakeet-tdt_ctc-110m (CC-BY-4.0), made smaller for gomii
//   Hearing a voice    voice.onnx: Silero VAD (MIT)
//
// One microphone feeds both, and stays open, so nothing said is lost in between.
import * as ort from "/hey/ort.wasm.min.mjs";
import { Words, picture, readings } from "./decode.js?v=1";
import { phrases } from "./phrases.js?v=1";

ort.env.wasm.wasmPaths = new URL("/hey/", self.location.origin).href;
ort.env.wasm.numThreads = 1;
ort.env.logLevel = "error";

const RATE = 16000;
const PARTS = 5;
const SIZE = 77_327_151;
const STORE = "gomii-ear-1"; // kept when gomii updates, so it's only downloaded once

const run = (s, feeds) => s.run(feeds);
const tensor = (type, data, dims) => new ort.Tensor(type, data, dims);

// ----------------------------------------------------------------- Loading

async function get(url, onBytes) {
  const store = await self.caches?.open(STORE).catch(() => null);
  const kept = await store?.match(url).catch(() => null);
  const res = kept ?? (await fetch(url));
  if (!res.ok || (res.headers.get("content-type") ?? "").includes("text/html")) throw new Error(`missing ${url}`);
  const chunks = [];
  let n = 0;
  const r = res.body.getReader();
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    chunks.push(value);
    n += value.length;
    onBytes?.(value.length);
  }
  const all = new Uint8Array(n);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  if (!kept) await store?.put(url, new Response(all, { headers: { "Content-Type": "application/octet-stream" } })).catch(() => undefined);
  return all;
}

let sound, speech, name;
async function loadName() {
  const [a, b, c] = await Promise.all(["sound.onnx", "speech.onnx", "name.bin"].map((f) => get(`/hey/${f}`)));
  sound = await ort.InferenceSession.create(a);
  speech = await ort.InferenceSession.create(b);
  name = unpack(c.buffer);
}

let voice, talk, pieces, words;
async function loadTalk() {
  let got = 0;
  let told = -1;
  const tell = (n) => {
    got += n;
    const pct = Math.min(99, Math.floor((got / SIZE) * 100));
    if (pct !== told) postMessage({ type: "progress", pct: (told = pct) });
  };
  const text = (b) => new TextDecoder().decode(b);
  const [v, p, w] = await Promise.all([get("/ear/voice.onnx"), get("/ear/pieces.txt"), get("/ear/words.txt")]);
  let model = new Uint8Array(SIZE);
  let at = 0;
  for (let i = 0; i < PARTS; i++) {
    const part = await get(`/ear/talk.${i}.bin`, tell);
    model.set(part, at);
    at += part.length;
  }
  if (at !== SIZE) throw new Error("incomplete");
  voice = await ort.InferenceSession.create(v);
  pieces = text(p).trim().split("\n").map((l) => l.slice(0, l.lastIndexOf(" ")));
  const common = text(w).split("\n");
  words = new Words(common);
  calls = new Words(common);
  calls.expect(CALLS);
  words.expect(phrases({}));
  talk = await ort.InferenceSession.create(model);
  model = null;
  // Too slow a device is better off with the browser's own recognition.
  await read(new Float32Array(RATE));
  const t = performance.now();
  await read(Float32Array.from({ length: RATE * 2 }, () => Math.random() * 0.02));
  const ms = performance.now() - t;
  if (ms > 2600) {
    talk = null;
    throw new Error("slow");
  }
  return ms;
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

// ------------------------------------------------------------------- Sound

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

/** The last half minute of sound, addressed by how many samples have ever arrived. */
const RING = RATE * 32;
const ring = new Float32Array(RING);
let total = 0;
function hold(x) {
  for (let i = 0; i < x.length; i++) ring[(total + i) % RING] = x[i];
  total += x.length;
}
function cut(from, to) {
  from = Math.max(from, total - RING, 0);
  const out = new Float32Array(Math.max(0, to - from));
  for (let i = 0; i < out.length; i++) out[i] = ring[(from + i) % RING];
  return out;
}

// ------------------------------------------------------------------- Words

/** The best few readings of some sound. */
async function read(x, by = words) {
  // Quiet speakers and far-away phones: bring it up to a normal level.
  let top = 0;
  for (const v of x) top = Math.max(top, Math.abs(v));
  if (top > 0 && top < 0.5) x = x.map((v) => (v * 0.5) / Math.max(top, 0.004));
  const p = picture(x);
  const out = await run(talk, {
    audio_signal: tensor("float32", p.data, [1, 80, p.frames]),
    length: tensor("int64", BigInt64Array.from([BigInt(p.frames)]), [1]),
  });
  const lp = out[talk.outputNames[0]];
  const all = readings(lp.data, lp.dims[1], lp.dims[2], pieces, by);
  return all.filter((r, i) => r.text && (i === 0 || r.score > all[0].score - 3)).slice(0, 3);
}

// ---------------------------------------------------------------- The name

const STEP = 1280; // 80 ms
const LOOK = 76;
const KEEP = LOOK + 15 * 8;
const n = {};
function freshName(at) {
  Object.assign(n, { at, floor: 200, awake: 0, stale: 16, before: 0, checked: 0, mel: Array.from({ length: KEEP }, () => new Float32Array(32)), feats: [] });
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

async function feature(end) {
  const w = new Float32Array(LOOK * 32);
  for (let i = 0; i < LOOK; i++) w.set(n.mel[end - LOOK + i], i * 32);
  const out = await run(speech, { [speech.inputNames[0]]: tensor("float32", w, [1, LOOK, 32, 1]) });
  return Float32Array.from(out[speech.outputNames[0]].data);
}

/** Ways the words come out when someone says "Hey Miimii". */
const CALLED = /\b(?:hey|hi|hay|hello|ey|a|okay|ok|he|they|pay|harry) (?:mimi|mi mi|me me|mee mee|meemee|mimmy|mimmie|mini|mimmi|meme|memes|mi me|me mi|mimis|miimii|mim|mime|mi|mimic|nimi|mimy|mimius|me mid|me it|me may|me man|me are|me areas|me mayor)\b|^(?:mimi|meemee|miimii|amimi|amimy)\b/;
/** While waiting for her name, that's the thing to listen for, along with what it's often confused with. */
const CALLS = [["hey mimi", 60], ["hey mimi add a task", 10], ["hey maybe", 4], ["hey mommy", 4], ["hey mum", 4], ["hey me too", 6], ["hey mary", 3], ["hey man", 4], ["hey there", 4], ["hey buddy", 3], ["hey baby", 3], ["hey siri", 3], ["hey", 10]];
let calls;

async function nameStep() {
  const x = cut(n.at - 480, n.at + STEP).map((v) => v * 32767);
  n.at += STEP;
  const s = new Float32Array(480 + STEP);
  s.set(x, s.length - x.length);
  const out = await run(sound, { [sound.inputNames[0]]: tensor("float32", s, [1, s.length]) });
  const m = out[sound.outputNames[0]].data;
  for (let i = 0; i + 32 <= m.length; i += 32) n.mel.push(Float32Array.from(m.subarray(i, i + 32), (v) => v / 10 + 2));
  n.mel = n.mel.slice(-KEEP);

  // Quiet, or a steady hum: rest, to save battery.
  let e = 0;
  for (let i = 480; i < s.length; i++) e += s[i] * s[i];
  const loud = Math.sqrt(e / STEP);
  n.floor = Math.min(loud + 1, n.floor * 1.02 + 0.2);
  if (loud > 20 && loud > n.floor * 1.5) n.awake = 14;
  if (n.awake <= 0) {
    n.stale = Math.min(16, n.stale + 1);
    n.before = 0;
    return;
  }
  n.awake--;
  for (let k = Math.min(15, n.stale); k >= 0; k--) n.feats.push(await feature(KEEP - k * 8));
  n.stale = 0;
  n.feats = n.feats.slice(-16);
  if (n.feats.length < 16) return;
  const p = judge(n.feats);
  const sure = Math.min(p, n.before);
  n.before = p;
  let yes = sure > name.over;
  // Not certain: read the words to make sure, so quiet or accented calls count too.
  if (!yes && talk && p > 0.012 && n.at - n.checked > RATE * 0.4) {
    n.checked = n.at;
    yes = (await read(cut(n.at - RATE * 1.9, n.at), calls)).some((r) => CALLED.test(r.text));
  }
  if (yes && mode === "name" && n.at > calledAt + RATE * 2) {
    calledAt = n.at;
    postMessage({ type: "name" });
  }
}

// ------------------------------------------------------------- Conversation

const HOP = 512; // 32 ms
const v = {};
let quiet = 1500;
function freshVoice() {
  v.h = tensor("float32", new Float32Array(128), [2, 1, 64]);
  v.c = tensor("float32", new Float32Array(128), [2, 1, 64]);
}
function freshTalk(at) {
  freshVoice();
  Object.assign(v, { at, on: false, from: 0, end: 0, run: 0, seen: 0, looked: 0, best: [], cost: 300 });
}

/** Still in the middle of saying something, by the sound of it. */
const DANGLING = /(?:^|\s)(?:to|the|a|an|my|and|every|for|with|of|on|at|in|is|i|i said|add|called|two|three|four|five|six|ten|twenty|thirty|some|no i said|i want to|i need to|three times|twice)$/;
/** Clearly finished. */
const WHOLE = /^(?:(?:every|once|twice|\w+ times) (?:a |single )?\w+|daily|weekly|monthly|yearly|once|just once|no|nope|yes|yeah|undo|never mind|stop|cancel|scrap it|scrap that|done|make it \w+)$/;

const message = (type) => postMessage({ type, talk: talkId, texts: v.best.map((r) => r.raw || r.text), ago: ((total - v.from) / RATE) * 1000, ended: ((total - v.end) / RATE) * 1000, called: v.from < calledAt });

async function talkStep(flush) {
  if (!flush) {
    const x = cut(v.at, v.at + HOP);
    v.at += HOP;
    const out = await run(voice, { x: tensor("float32", x, [1, HOP]), h: v.h, c: v.c });
    v.h = out.new_h;
    v.c = out.new_c;
    const p = out.prob.data[0];
    if (p > (v.on ? 0.3 : 0.45)) {
      v.run++;
      if (!v.on && v.run >= 2) {
        v.on = true;
        v.from = Math.max(v.floor ?? 0, v.at - Math.round(RATE * 0.5));
        v.seen = 0;
        v.looked = v.at;
        v.best = [];
      }
      if (v.on) v.end = v.at;
    } else v.run = 0;
  }
  if (!v.on) return;

  const hush = v.at - v.end;
  const behind = total - v.at; // sound still waiting, while this device catches up
  const stale = v.seen < v.end;
  const every = Math.max(RATE * 0.7, ((v.cost * 3) / 1000) * RATE);
  // Look while they talk, and once more as soon as they pause.
  // Soft last words can fall below what counts as a voice, so look again a little later.
  const again = !stale && !v.twice && hush >= RATE * 0.65;
  if (again || (stale && (flush || hush >= RATE * 0.22 || (v.at - v.looked > every && behind < RATE * 0.3 && v.cost < 1200)))) {
    v.twice = again;
    v.looked = v.at;
    const until = v.end;
    const t = performance.now();
    v.best = await read(cut(v.from, Math.min(total, Math.max(v.at, until + Math.round(RATE * 0.25)))));
    v.cost = v.cost * 0.5 + (performance.now() - t) * 0.5;
    v.seen = until;
    if (v.best.length) message("interim");
  }
  const text = v.best[0]?.text ?? "";
  const wait = DANGLING.test(text) ? quiet + 1200 : WHOLE.test(text) ? Math.min(quiet, 750) : quiet;
  if (flush || (hush / RATE) * 1000 >= wait || v.at - v.from > RATE * 25) {
    message("final"); // even when empty, so nothing waits for it
    v.on = false;
    v.run = 0;
    v.floor = v.end + Math.round(RATE * 0.2);
    v.best = [];
    freshVoice();
  }
}

// --------------------------------------------------------------- Main loop

let mode = "off";
let talkId = 0;
let calledAt = -RATE * 10;
let feedId = 0;
let flush = false;
let busy = false;
let context = {};
let beat = 0;

async function work() {
  if (busy) return;
  busy = true;
  try {
    for (;;) {
      if (mode === "name" && name) {
        // Fell far behind (a sleeping phone): skip to now.
        if (total - n.at > RATE * 4) freshName(total);
        if (total - n.at < STEP) break;
        await nameStep();
      } else if (mode === "talk" && talk) {
        if (flush) {
          flush = false;
          await talkStep(true);
        }
        if (total - v.at > RATE * 28) freshTalk(total);
        if (total - v.at < HOP) break;
        await talkStep(false);
      } else break;
    }
  } catch (e) {
    postMessage({ type: "broken", why: String(e?.message ?? e) });
  }
  busy = false;
}

function feeder(id) {
  let rate = 0;
  let convert = null;
  return (x, from) => {
    if (id !== feedId) return false;
    if (from !== rate) {
      rate = from;
      convert = resampler(from);
    }
    hold(convert(x));
    // Proof of life: gomii reopens the microphone when these stop.
    if (total - beat > RATE / 2) {
      beat = total;
      postMessage({ type: "beat" });
    }
    work();
    return true;
  };
}

async function drain(stream, feed) {
  const r = stream.getReader();
  for (;;) {
    const { value, done } = await r.read();
    if (done) return;
    const x = new Float32Array(value.numberOfFrames);
    value.copyTo(x, { planeIndex: 0, format: "f32-planar" });
    const rate = value.sampleRate;
    value.close();
    if (!feed(x, rate)) return void r.cancel().catch(() => undefined);
  }
}

const once = {};
onmessage = async ({ data: d }) => {
  switch (d.type) {
    case "load": {
      const what = d.what;
      once[what] ??= what === "name" ? loadName() : loadTalk();
      once[what].then(
        (ms) => postMessage({ type: "ready", what, ms }),
        (e) => {
          once[what] = null;
          postMessage({ type: "failed", what, why: String(e?.message ?? e) });
        },
      );
      break;
    }
    case "mic": {
      const feed = feeder(++feedId);
      if (d.stream) drain(d.stream, feed).catch(() => undefined);
      else d.port.onmessage = (e) => feed(e.data, d.rate);
      break;
    }
    case "mute":
      feedId++;
      break;
    case "mode":
      if (d.mode === "talk") {
        talkId = d.talk;
        // Called by name a moment ago: include what was said straight after.
        const at = total - calledAt < RATE * 5 ? calledAt - Math.round(RATE * 1.3) : total;
        freshTalk(Math.max(0, at));
        v.floor = Math.max(0, at);
      } else if (d.mode === "name" && mode !== "name") {
        freshName(total);
        calledAt = -RATE * 10;
      }
      flush = false;
      mode = d.mode;
      work();
      break;
    case "expect":
      Object.assign(context, d.context);
      words?.expect(phrases(context));
      break;
    case "quiet":
      quiet = d.ms;
      break;
    case "flush":
      flush = true;
      work();
      break;
  }
};
