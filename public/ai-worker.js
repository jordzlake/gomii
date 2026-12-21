// gomii's on-device model, in a Web Worker so the app never stutters while it thinks.
// all-MiniLM-L6-v2 (quantised, ~23 MB) turns text into 384 numbers that capture
// its meaning; similar meanings land close together. The library, runtime and
// model are served from /ai/ (made by `npm run ai:setup`), with public CDNs as a fallback.

const MODEL = "Xenova/all-MiniLM-L6-v2";
const VERSION = "4.3.2";

let tf = null;
let extractor = null;
let poolKeys = [];
let poolVecs = [];
const extraCache = new Map();

async function exists(url) {
  try {
    const r = await fetch(url, { method: "HEAD" });
    return r.ok && !(r.headers.get("content-type") || "").includes("text/html");
  } catch {
    return false;
  }
}

async function loadLibrary() {
  if (await exists("/ai/transformers.min.js")) return import("/ai/transformers.min.js");
  // jsDelivr's +esm build resolves the library's own imports.
  return import(`https://cdn.jsdelivr.net/npm/@huggingface/transformers@${VERSION}/+esm`);
}

async function embed(texts) {
  const out = [];
  for (let i = 0; i < texts.length; i += 32) {
    const batch = texts.slice(i, i + 32);
    const t = await extractor(batch, { pooling: "mean", normalize: true });
    const dim = t.dims[t.dims.length - 1];
    for (let j = 0; j < batch.length; j++) out.push(t.data.slice(j * dim, (j + 1) * dim));
  }
  return out;
}

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

// The built-in tasks' vectors are cached in IndexedDB, so they're computed once per device.
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open("gomii-ai", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("pool");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function cacheGet(key) {
  try {
    const db = await idb();
    return await new Promise((res) => {
      const q = db.transaction("pool").objectStore("pool").get(key);
      q.onsuccess = () => res(q.result || null);
      q.onerror = () => res(null);
    });
  } catch {
    return null;
  }
}
async function cachePut(key, value) {
  try {
    const db = await idb();
    db.transaction("pool", "readwrite").objectStore("pool").put(value, key);
  } catch {
    /* fine without a cache */
  }
}

async function vecFor(item) {
  const i = poolKeys.indexOf(item.key);
  if (i >= 0) return poolVecs[i];
  if (extraCache.has(item.text)) return extraCache.get(item.text);
  const [v] = await embed([item.text]);
  if (extraCache.size > 500) extraCache.clear();
  extraCache.set(item.text, v);
  return v;
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === "init") {
      tf = await loadLibrary();
      const { env, pipeline } = tf;
      env.allowLocalModels = true;
      env.localModelPath = "/ai/models/";
      env.allowRemoteModels = true; // only used if the bundled model is missing
      // Use our own copy of the runtime, choosing the same build transformers.js would
      // fetch from its CDN (older Safari without WebGPU gets the plain one).
      const ua = self.navigator.userAgent;
      const safari = /Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua);
      const safariMajor = safari ? Number((ua.match(/Version\/(\d+)/) || [])[1] || 0) : 0;
      const suffix = safari && safariMajor < 26 && !self.navigator.gpu ? "" : ".asyncify";
      if (env.backends.onnx.wasm && (await exists(`/ai/ort/ort-wasm-simd-threaded${suffix}.wasm`))) {
        env.backends.onnx.wasm.wasmPaths = {
          mjs: `/ai/ort/ort-wasm-simd-threaded${suffix}.mjs`,
          wasm: `/ai/ort/ort-wasm-simd-threaded${suffix}.wasm`,
        };
      }
      const local = await exists(`/ai/models/${MODEL}/onnx/model_quantized.onnx`);
      self.postMessage({ type: "progress", stage: "model", local });

      extractor = await pipeline("feature-extraction", MODEL, {
        dtype: "q8",
        device: "wasm",
        progress_callback: (p) => {
          if (p.status === "progress") self.postMessage({ type: "progress", stage: "download", pct: Math.round(p.progress || 0) });
        },
      });

      const cached = await cacheGet(msg.poolHash);
      if (cached) {
        poolKeys = cached.keys;
        poolVecs = cached.vecs;
      } else {
        self.postMessage({ type: "progress", stage: "index" });
        poolKeys = msg.pool.map((p) => p.key);
        poolVecs = await embed(msg.pool.map((p) => p.text));
        await cachePut(msg.poolHash, { keys: poolKeys, vecs: poolVecs });
      }
      self.postMessage({ type: "ready", local });
      return;
    }

    if (!extractor) throw new Error("not ready");

    if (msg.type === "nearest") {
      const [q] = await embed([msg.text]);
      const allowed = msg.keys ? new Set(msg.keys) : null;
      const hits = poolKeys
        .map((key, i) => ({ key, sim: dot(q, poolVecs[i]) }))
        .filter((h) => !allowed || allowed.has(h.key))
        .sort((a, b) => b.sim - a.sim)
        .slice(0, msg.k);
      self.postMessage({ type: "result", id: msg.id, hits });
      return;
    }

    if (msg.type === "rank") {
      const qs = await embed(msg.queries.slice(0, 24));
      // The interest profile is the average of the query vectors.
      const centre = new Float32Array(qs[0].length);
      for (const q of qs) for (let i = 0; i < q.length; i++) centre[i] += q[i] / qs.length;
      let n = 0;
      for (let i = 0; i < centre.length; i++) n += centre[i] * centre[i];
      n = Math.sqrt(n) || 1;
      const scores = {};
      for (const item of msg.items) scores[item.key] = dot(centre, await vecFor(item)) / n;
      self.postMessage({ type: "result", id: msg.id, scores });
    }
  } catch (err) {
    self.postMessage({ type: "error", id: msg.id, message: String(err) });
  }
};
