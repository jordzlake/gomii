// gomii's ears. Everything here runs on this device and no sound leaves it.
//
//   Hearing the name   public/hey: sound.onnx, speech.onnx, name.bin
//   Hearing words      talk.*.bin: NVIDIA parakeet-tdt_ctc-110m (CC-BY-4.0), made smaller for gomii
//   Hearing a voice    voice.onnx: Silero VAD (MIT)
//
// One microphone feeds both, and stays open, so nothing said is lost in between.
import * as ort from "/hey/ort.wasm.min.mjs";
import { Words, picture, readings } from "./decode.js?v=2";
import { phrases } from "./phrases.js?v=2";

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

/** When Miimii was speaking, in wall-clock ms. Those moments are treated as silence. */
let hers = [];
/** Wall-clock time of sample 0, judged by the promptest arrivals: a busy moment only delays them. */
let zero = null;
let recent = [];
function clock() {
  const est = Date.now() - (total / RATE) * 1000;
  recent.push(est);
  if (recent.length > 400) recent = recent.slice(-300);
  zero = Math.min(...recent.slice(-300));
}
function silence(out, from) {
  if (zero === null) return out;
  for (const h of hers) {
    if (h.keep) continue;
    const a = Math.max(0, Math.floor(((h.from - zero) / 1000) * RATE) - from);
    const b = Math.min(out.length, h.to === Infinity ? out.length : Math.ceil(((h.to - zero) / 1000) * RATE) - from);
    if (b > a) out.fill(0, a, b);
  }
  return out;
}

function hold(x) {
  for (let i = 0; i < x.length; i++) ring[(total + i) % RING] = x[i];
  total += x.length;
}
function cut(from, to) {
  from = Math.max(from, total - RING, 0);
  const out = new Float32Array(Math.max(0, to - from));
  for (let i = 0; i < out.length; i++) out[i] = ring[(from + i) % RING];
  return silence(out, from);
}

// ------------------------------------------------------------------- Words

/** The best few readings of some sound. */
async function read(x, by = words, most = 3) {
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
  return all.filter((r, i) => r.text && (i === 0 || r.score > all[0].score - 3)).slice(0, most);
}

// ---------------------------------------------------------------- The name

const STEP = 1280; // 80 ms
const LOOK = 76;
const KEEP = LOOK + 15 * 8;
const n = {};
function freshName(at) {
  Object.assign(n, { at, from: at, maybe: null, floor: 200, awake: 0, stale: 16, before: 0, checked: 0, mel: Array.from({ length: KEEP }, () => new Float32Array(32)), feats: [] });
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

// Hearing "Hey Miimii" takes agreement: the network that knows the sound of it,
// the words that come out when it's read, and a pause before it.
const NAMES = "(?:mimi|mi mi|me me|mee mee|meemee|mimmy|mimmie|mimmi|mimis|miimii|mi me|me mi|mimy|mim|mimius|nimi|amimi)";
/** Reads as her name. */
const CALLED = new RegExp(`^(?:hey|hi|hay|hello|ey|okay|ok|a|pay|he) ${NAMES}\\b|^(?:mimi|meemee|miimii|amimi|amimy)\\b`);
/** Close to it: enough when the network is nearly certain. */
const NEARLY = /^(?:hey|hi|hay|ey|a|h|pay|he|amy|emmy|amimy|tell|harry)? ?(?:m\w*|amimy|me \w+)\b/;
/** Clearly something else. */
const ANOTHER = /\b(?:meaning|means|mean|maybe|meet|man|money|mary|molly|mike|too|marie|meeting|mister|millie|maisie|my|made|make|more|remember|family|may i|many|much|need|please)\b/;
/** While waiting for her name, that's the thing to listen for, along with what it's often confused with. */
const CALLS = [["hey mimi", 60], ["hey mimi add a task", 10], ["hey maybe", 4], ["hey mommy", 4], ["hey mum", 4], ["hey me too", 6], ["hey mary", 3], ["hey man", 4], ["hey there", 4], ["hey buddy", 3], ["hey baby", 3], ["hey siri", 3], ["hey", 10]];
let calls;

async function nameStep() {
  if (n.maybe && n.at >= n.maybe.at + RATE / 4) await decide();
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
  if (n.maybe) n.maybe.peak = Math.max(n.maybe.peak, p);
  else if (p > 0.012 && n.at - n.checked > RATE * 0.4 && n.at > calledAt + RATE * 2 && n.at > n.from + RATE * 1.5) {
    n.checked = n.at;
    // Give the word time to finish: "Hey mea..." may be "Hey, meaning".
    n.maybe = { at: n.at, peak: Math.max(p, n.before) };
  }
  n.before = p;
}

async function decide() {
  const { at, peak } = n.maybe;
  n.maybe = null;
  const end = at + RATE / 4;
  if (peak < 0.05) return;
  if (!(await afterQuiet(end))) return;
  let yes = peak > 0.85;
  if (talk) {
    const all = await read(cut(end - Math.round(RATE * 2.15), end), calls, 5);
    yes = all.length > 0 && !ANOTHER.test(all[0].text) && (all.some((r) => r.score >= all[0].score - 1 && CALLED.test(r.text)) || (peak > 0.7 && all.some((r) => NEARLY.test(r.text))));
  }
  if (yes && mode === "name") {
    calledAt = at;
    postMessage({ type: "name" });
  }
}

/** Calling someone starts after a pause. The same sounds in the middle of talk, or on TV, don't count. */
async function afterQuiet(end) {
  const x = cut(end - Math.round(RATE * 2.65), end);
  let h = tensor("float32", new Float32Array(128), [2, 1, 64]);
  let c = h;
  const on = [];
  for (let i = 0; i + 512 <= x.length; i += 512) {
    if (!voice) return true;
    const out = await run(voice, { x: tensor("float32", x.slice(i, i + 512), [1, 512]), h, c });
    h = out.new_h;
    c = out.new_c;
    on.push(out.prob.data[0] > 0.4);
  }
  let i = on.lastIndexOf(true);
  const last = i;
  for (let still = 0; i >= 0; i--) {
    still = on[i] ? 0 : still + 1;
    if (still >= 6) return (last - i - 5) * 0.032 <= 1.6;
  }
  return false;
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

/**
 * Someone may start talking before Miimii has finished. Her line is silenced, so
 * once it's over, look back: if they're still going, bring back the whole thing
 * (gomii takes her words off the front). If they said it all while she spoke,
 * send what was heard, and only clear answers and commands count.
 */
async function overlap() {
  const h = hers.find((x) => x.to !== Infinity && !x.seen);
  if (!h || zero === null) return;
  const place = (ms) => Math.max(0, Math.round(((ms - zero) / 1000) * RATE));
  const to = place(h.to);
  if (v.at < to + RATE * 0.35) return;
  h.seen = true;
  const from = place(h.from);
  if (v.at - from > RATE * 20) return;
  if (v.on && v.first <= to + RATE * 0.3) {
    h.keep = true;
    v.from = Math.min(v.from, from);
    v.seen = 0;
    return;
  }
  if (v.on || v.run) return; // a fresh sentence has begun; nothing was lost
  h.keep = true;
  const x = cut(from, to);
  h.keep = false;
  const texts = (await read(x)).map((r) => r.raw || r.text);
  if (texts.length) postMessage({ type: "over", talk: talkId, texts });
}

async function talkStep(flush) {
  if (!flush) {
    const x = cut(v.at, v.at + HOP);
    v.at += HOP;
    const out = await run(voice, { x: tensor("float32", x, [1, HOP]), h: v.h, c: v.c });
    v.h = out.new_h;
    v.c = out.new_c;
    const p = out.prob.data[0];
    if (p > (v.on ? 0.3 : 0.45)) {
      if (!v.run++ && !v.on) v.first = v.at;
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
  if (!flush) await overlap();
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
    clock();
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
      recent = []; // a new microphone keeps its own time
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
    case "hers":
      if (d.on) hers.push({ from: d.at - 40, to: Infinity });
      else for (const h of hers) if (h.to === Infinity) h.to = d.at + d.tail;
      hers = hers.slice(-12);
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
