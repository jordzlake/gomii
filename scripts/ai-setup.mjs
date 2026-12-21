// Puts the on-device AI into public/ai so gomii serves it itself:
//   public/ai/transformers.min.js  transformers.js + ONNX runtime glue, bundled into one file
//   public/ai/ort/     the ONNX runtime (copied from node_modules, no download)
//   public/ai/models/  all-MiniLM-L6-v2, quantised (~23 MB, downloaded once from Hugging Face)
// Runs automatically after `npm install`; run `npm run ai:setup` to retry.
// If the model can't be downloaded, gomii still works: it loads the model from
// the Hugging Face CDN on first use, or uses its built-in classifier.

import { copyFile, mkdir, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const ortSrc = path.join(root, "node_modules", "onnxruntime-web", "dist");
const ortDst = path.join(root, "public", "ai", "ort");
const MODEL = "Xenova/all-MiniLM-L6-v2";
const modelDst = path.join(root, "public", "ai", "models", MODEL);
const FILES = ["config.json", "tokenizer.json", "tokenizer_config.json", "special_tokens_map.json", "onnx/model_quantized.onnx"];

const libSrc = path.join(root, "node_modules", "@huggingface", "transformers", "dist", "transformers.web.js");

/** Bundles the library with its runtime imports, the way any app bundler would. */
async function bundleLibrary() {
  if (!existsSync(libSrc)) return;
  const { build } = await import("esbuild");
  await mkdir(path.join(root, "public", "ai"), { recursive: true });
  await build({
    entryPoints: [libSrc],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    legalComments: "none",
    outfile: path.join(root, "public", "ai", "transformers.min.js"),
    logLevel: "warning",
  });
  console.log("[ai] library ready in public/ai");
}

async function copyRuntime() {
  if (!existsSync(ortSrc)) {
    console.log("[ai] onnxruntime-web not installed yet; skipping runtime copy.");
    return;
  }
  await mkdir(ortDst, { recursive: true });
  for (const f of ["ort-wasm-simd-threaded.asyncify.mjs", "ort-wasm-simd-threaded.asyncify.wasm", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) {
    await copyFile(path.join(ortSrc, f), path.join(ortDst, f));
  }
  console.log("[ai] runtime ready in public/ai/ort");
}

async function downloadModel() {
  for (const f of FILES) {
    const dst = path.join(modelDst, f);
    if (existsSync(dst) && (await stat(dst)).size > 0) continue;
    const url = `https://huggingface.co/${MODEL}/resolve/main/${f}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} for ${url}`);
    await mkdir(path.dirname(dst), { recursive: true });
    await writeFile(dst, Buffer.from(await res.arrayBuffer()));
    console.log(`[ai] downloaded ${f}`);
  }
  console.log("[ai] model ready in public/ai/models");
}

try {
  await bundleLibrary();
} catch (e) {
  console.warn("[ai] couldn't bundle the library:", e.message);
}
try {
  await copyRuntime();
} catch (e) {
  console.warn("[ai] couldn't copy the runtime:", e.message);
}
try {
  await downloadModel();
} catch (e) {
  console.warn("[ai] couldn't download the model now:", e.message);
  console.warn("[ai] gomii will fetch it from Hugging Face on first use instead. Run `npm run ai:setup` to retry.");
}
