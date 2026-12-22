// Turns the speech model's guesses into words, using what someone could
// sensibly be saying to Miimii: real words, her commands, and your own tasks.

// ------------------------------------------------------------------- Sound

const BINS = 80;
const FFT = 512;
const WIN = 400;
const HOP = 160;

const hann = Float64Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)));
const mels = (() => {
  // Slaney mel scale, the one the model was trained with.
  const toMel = (f) => (f < 1000 ? (3 * f) / 200 : 15 + (27 * Math.log(f / 1000)) / Math.log(6.4));
  const toHz = (m) => (m < 15 ? (200 * m) / 3 : 1000 * Math.exp(((m - 15) * Math.log(6.4)) / 27));
  const top = toMel(8000);
  const hz = Array.from({ length: BINS + 2 }, (_, i) => toHz((top * i) / (BINS + 1)));
  return Array.from({ length: BINS }, (_, b) => {
    const [l, c, r] = hz.slice(b, b + 3);
    const w = [];
    for (let k = 0; k <= FFT / 2; k++) {
      const f = (k * 16000) / FFT;
      const v = Math.max(0, Math.min((f - l) / (c - l), (r - f) / (r - c)));
      if (v > 0) w.push([k, (v * 2) / (r - l)]);
    }
    return w;
  });
})();

const cos = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / FFT));
const sin = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / FFT));
function fft(re, im) {
  for (let i = 1, j = 0; i < FFT; i++) {
    let bit = FFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= FFT; len <<= 1) {
    const half = len >> 1;
    const s = FFT / len;
    for (let i = 0; i < FFT; i += len)
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const c = cos[k * s];
        const d = -sin[k * s];
        const x = re[b] * c - im[b] * d;
        const y = re[b] * d + im[b] * c;
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
  }
}

/** 16 kHz sound (-1..1) to the picture the model reads: 80 pitches by time. */
export function picture(x) {
  const T = Math.floor(x.length / HOP) + 1;
  const out = new Float32Array(BINS * T);
  const y = new Float64Array(x.length + FFT);
  for (let i = 0; i < x.length; i++) y[i + FFT / 2] = x[i] - (i ? 0.97 * x[i - 1] : 0);
  const re = new Float64Array(FFT);
  const im = new Float64Array(FFT);
  const off = (FFT - WIN) / 2;
  for (let t = 0; t < T; t++) {
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < WIN; i++) re[off + i] = (y[t * HOP + off + i] || 0) * hann[i];
    fft(re, im);
    for (let b = 0; b < BINS; b++) {
      let s = 0;
      for (const [k, w] of mels[b]) s += w * (re[k] * re[k] + im[k] * im[k]);
      out[b * T + t] = Math.log(s + 2 ** -24);
    }
  }
  for (let b = 0; b < BINS; b++) {
    let m = 0;
    let v = 0;
    for (let t = 0; t < T; t++) m += out[b * T + t];
    m /= T;
    for (let t = 0; t < T; t++) v += (out[b * T + t] - m) ** 2;
    const sd = Math.sqrt(v / Math.max(1, T - 1)) + 1e-5;
    for (let t = 0; t < T; t++) out[b * T + t] = (out[b * T + t] - m) / sd;
  }
  return { data: out, frames: T };
}

// ------------------------------------------------------------------- Words

export const plain = (t) => t.toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

/** How likely a word is after another. Common English, mixed with what gomii's players say. */
export class Words {
  constructor(common) {
    this.uni = new Map();
    this.starts = new Set();
    common.forEach((w, i) => this.know(w, Math.log(0.09 / (i + 3))));
    this.base = [];
    this.pairs = new Map();
  }
  know(w, p) {
    if (!this.uni.has(w) || this.uni.get(w) < p) this.uni.set(w, p);
    for (let i = 1; i <= w.length; i++) this.starts.add(w.slice(0, i));
  }
  /** sentences: [text, weight][] */
  expect(sentences) {
    this.pairs = new Map();
    for (const [text, n] of sentences) {
      const ws = ["<s>", ...plain(text).split(" ").filter(Boolean), "</s>"];
      for (let i = 1; i < ws.length; i++) {
        if (ws[i] !== "</s>") this.know(ws[i], -9.5);
        let m = this.pairs.get(ws[i - 1]);
        if (!m) this.pairs.set(ws[i - 1], (m = { all: 0, next: new Map() }));
        m.all += n;
        m.next.set(ws[i], (m.next.get(ws[i]) ?? 0) + n);
      }
    }
  }
  after(prev, w) {
    const u = w === "</s>" ? 0.12 : Math.exp(this.uni.get(w) ?? -13 - 0.6 * w.length);
    const m = this.pairs.get(prev);
    if (!m) return Math.log(u);
    const share = 0.55 * (m.all / (m.all + 3));
    return Math.log(share * ((m.next.get(w) ?? 0) / m.all) + (1 - share) * u);
  }
}

// ---------------------------------------------------------------- Decoding

const add = (a, b) => (a === -Infinity ? b : b === -Infinity ? a : a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b)));

export const TUNE = { lm: 0.5, word: 0.6, beam: 16, floor: -9, end: 1 };

/**
 * Beam search over the model's output.
 * logp: frames x pieces log-probabilities; blank is the last piece.
 * Returns the best few readings: { text, score }.
 */
export function readings(logp, frames, pieces, tokens, words, tune = TUNE) {
  const blank = pieces - 1;
  let beams = new Map([["", { pb: 0, pn: -Infinity, last: -1, prev: "<s>", part: "", out: "", raw: "", bias: 0, open: 0 }]]);
  const total = (b) => add(b.pb, b.pn) + b.bias + b.open;

  const extend = (b, tok) => {
    // A new piece either starts a word or continues one.
    const raw = tokens[tok];
    const starts = raw[0] === "▁";
    const bit = (starts ? raw.slice(1) : raw).toLowerCase().replace(/[^a-z0-9']/g, "");
    let { prev, part, out, raw: shown, bias } = b;
    if (starts && part) {
      bias += tune.lm * words.after(prev, part) + tune.word;
      out = out ? `${out} ${part}` : part;
      prev = part;
      part = "";
    }
    part += bit;
    // The same words as the model wrote them, so names keep their capitals.
    shown = starts ? `${shown} ${raw.slice(1)}` : shown + raw;
    const open = part && !words.starts.has(part) ? -tune.lm * 9 : 0;
    return { prev, part, out, raw: shown, bias, open };
  };

  for (let t = 0; t < frames; t++) {
    const at = t * pieces;
    const next = new Map();
    const get = (key, make) => {
      let n = next.get(key);
      if (!n) next.set(key, (n = { pb: -Infinity, pn: -Infinity, ...make() }));
      return n;
    };
    const picks = [];
    for (let k = 0; k < blank; k++) if (logp[at + k] > tune.floor) picks.push(k);
    if (picks.length > 40) picks.sort((a, b) => logp[at + b] - logp[at + a]).splice(40);
    const pBlank = logp[at + blank];
    for (const [key, b] of beams) {
      const keep = () => ({ last: b.last, prev: b.prev, part: b.part, out: b.out, raw: b.raw, bias: b.bias, open: b.open, kids: b.kids ?? (b.kids = new Map()) });
      const all = add(b.pb, b.pn);
      if (pBlank > -25) {
        const n = get(key, keep);
        n.pb = add(n.pb, all + pBlank);
      }
      if (b.last >= 0) {
        const p = logp[at + b.last];
        if (p > -25) {
          const n = get(key, keep);
          n.pn = add(n.pn, b.pn + p);
        }
      }
      for (const k of picks) {
        const from = k === b.last ? b.pb : all;
        if (from === -Infinity) continue;
        const n = get(`${key},${k}`, () => {
          const kids = b.kids ?? (b.kids = new Map());
          let e = kids.get(k);
          if (!e) kids.set(k, (e = extend(b, k)));
          return { last: k, ...e };
        });
        n.pn = add(n.pn, from + logp[at + k]);
      }
    }
    beams = new Map([...next].map((e) => [e, total(e[1])]).sort((a, b) => b[1] - a[1]).slice(0, tune.beam).map((x) => x[0]));
  }

  const done = new Map();
  for (const b of beams.values()) {
    let s = add(b.pb, b.pn) + b.bias;
    let text = b.out;
    let prev = b.prev;
    if (b.part) {
      s += tune.lm * words.after(prev, b.part) + tune.word;
      text = text ? `${text} ${b.part}` : b.part;
      prev = b.part;
    }
    if (text) s += tune.end * tune.lm * words.after(prev, "</s>");
    const d = done.get(text);
    const raw = b.raw.replace(/[.,!?;:"]+(?=\s|$)/g, "").trim();
    done.set(text, { raw: d && d.score > s ? d.raw : raw, score: add(d?.score ?? -Infinity, s) });
  }
  return [...done].map(([text, d]) => ({ text, ...d })).sort((a, b) => b.score - a.score);
}

/** Plain best guess, without any context. */
export function greedy(logp, frames, pieces, tokens) {
  let last = -1;
  let s = "";
  for (let t = 0; t < frames; t++) {
    let k = 0;
    for (let i = 1; i < pieces; i++) if (logp[t * pieces + i] > logp[t * pieces + k]) k = i;
    if (k !== last && k !== pieces - 1) s += tokens[k];
    last = k;
  }
  return plain(s.replace(/▁/g, " "));
}
