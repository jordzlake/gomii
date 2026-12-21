"use client";

// Gray diamond backdrops. Thin double-outlined diamonds (the original gomii
// pattern) arranged as slow, looping fractals. Six scenes; the app moves to a
// new one on every screen change and crossfades between them.

export const SCENES = ["tunnel", "ripple", "recursive", "spiral", "drift", "orbit"] as const;
export type SceneName = (typeof SCENES)[number];

type Env = {
  w: number;
  h: number;
  t: number;
  px: number;
  py: number;
  scroll: number;
  /** Line colour at a given opacity, already scaled by the crossfade. */
  ink: (a: number) => string;
};

const TAU = Math.PI * 2;

function path(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, rot: number) {
  for (let k = 0; k < 4; k++) {
    const a = rot + (k * Math.PI) / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (k === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}

/** The gomii mark: a diamond with a fainter one inset inside it. */
function mark(g: CanvasRenderingContext2D, e: Env, cx: number, cy: number, r: number, rot: number, a: number) {
  if (a < 0.004 || r < 1.5) return;
  g.beginPath();
  path(g, cx, cy, r, rot);
  g.strokeStyle = e.ink(a);
  g.stroke();
  if (r > 7) {
    g.beginPath();
    path(g, cx, cy, r * 0.69, rot);
    g.strokeStyle = e.ink(a * 0.5);
    g.stroke();
  }
}

const SCENE_DRAW: Record<SceneName, (g: CanvasRenderingContext2D, e: Env) => void> = {
  // Nested diamonds that zoom outward forever.
  tunnel(g, e) {
    const cx = e.w * 0.78 + e.px * 20;
    const cy = e.h * 0.2 + e.py * 16 - e.scroll * 0.05;
    const far = Math.hypot(Math.max(cx, e.w - cx), Math.max(cy, e.h - cy)) * 1.15;
    const L = 14;
    for (let i = 0; i < L; i++) {
      const life = (e.t / 30000 + i / L) % 1;
      const r = 10 * Math.pow(far / 10, life);
      const a = Math.pow(Math.sin(life * Math.PI), 1.4) * 0.55;
      const rot = Math.sin(life * Math.PI) * 0.25 + e.scroll * 0.0004;
      mark(g, e, cx, cy, r, rot, a);
    }
  },

  // A lattice of diamonds; a slow wave swells them as it passes.
  ripple(g, e) {
    const step = 58;
    const ox = e.w * (0.5 + 0.35 * Math.sin(e.t / 9000)) + e.px * 30;
    const oy = e.h * (0.35 + 0.25 * Math.cos(e.t / 11000)) + e.py * 30;
    const shift = (e.scroll * 0.15) % step;
    for (let y = -step; y < e.h + step; y += step) {
      for (let x = -step, row = Math.round(y / step); x < e.w + step; x += step) {
        const cx = x + (row % 2 ? step / 2 : 0);
        const cy = y - shift;
        const d = Math.hypot(cx - ox, cy - oy);
        const wave = 0.5 + 0.5 * Math.sin(d / 70 - e.t / 1100);
        const s = 0.18 + 0.82 * Math.pow(wave, 2.2);
        mark(g, e, cx, cy, (step / 2) * 0.82 * s, wave * 0.35, 0.12 + 0.4 * wave * wave);
      }
    }
  },

  // A diamond that splits into four at its corners, again and again, breathing.
  recursive(g, e) {
    const cx = e.w * 0.5 + e.px * 18;
    const cy = e.h * 0.45 + e.py * 14 - e.scroll * 0.04;
    const R = Math.min(e.w, e.h) * 0.5;
    const breathe = 0.5 + 0.5 * Math.sin(e.t / 3200);
    const spin = e.t / 26000;
    const rec = (x: number, y: number, r: number, depth: number, rot: number) => {
      mark(g, e, x, y, r, rot, 0.1 + depth * 0.12);
      if (depth === 0) return;
      const k = 0.4 + 0.08 * breathe;
      const reach = 0.7 + 0.25 * breathe;
      for (let i = 0; i < 4; i++) {
        const a = rot + (i * Math.PI) / 2;
        rec(x + Math.cos(a) * r * reach, y + Math.sin(a) * r * reach, r * k, depth - 1, rot - spin * 0.8);
      }
    };
    rec(cx, cy, R * 0.8, 3, spin);
  },

  // Diamonds on a golden-angle spiral, like seeds in a sunflower, turning.
  spiral(g, e) {
    const cx = e.w * 0.62 + e.px * 22;
    const cy = e.h * 0.4 + e.py * 18 - e.scroll * 0.05;
    const n = 220;
    const c = Math.max(e.w, e.h) / 30;
    const turn = e.t / 40000;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 1; i < n; i++) {
      const a = i * golden + turn * (1 + 3 / Math.sqrt(i));
      const r = c * Math.sqrt(i);
      const pulse = 0.5 + 0.5 * Math.sin(i * 0.15 - e.t / 900);
      mark(g, e, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 3 + Math.sqrt(i) * 1.1 * (0.6 + 0.4 * pulse), a, 0.1 + 0.35 * pulse * (1 - i / n));
    }
  },

  // The original drifting pattern, in three depths moving at different speeds.
  drift(g, e) {
    const layers = [
      { size: 22, gap: 92, speed: 0.008, a: 0.22 },
      { size: 38, gap: 160, speed: 0.014, a: 0.34 },
      { size: 74, gap: 300, speed: 0.024, a: 0.2 },
    ];
    for (const L of layers) {
      const off = (e.t * L.speed + e.scroll * L.speed * 20) % L.gap;
      const sx = e.px * L.size * 0.4;
      const sy = e.py * L.size * 0.4;
      for (let y = -L.gap; y < e.h + L.gap; y += L.gap) {
        for (let x = -L.gap, row = Math.round(y / L.gap); x < e.w + L.gap; x += L.gap) {
          const cx = x + off + sx + (row % 2 ? L.gap / 2 : 0);
          const cy = y + off + sy;
          const twinkle = 0.65 + 0.35 * Math.sin(e.t / 1800 + x * 0.013 + y * 0.021);
          mark(g, e, cx, cy, L.size * (0.85 + 0.15 * twinkle), 0, L.a * twinkle);
        }
      }
    }
  },

  // Rings of diamonds orbiting in alternate directions, with a travelling swell.
  orbit(g, e) {
    const cx = e.w * 0.5 + e.px * 20;
    const cy = e.h * 0.32 + e.py * 16 - e.scroll * 0.05;
    const rings = Math.ceil(Math.hypot(e.w, e.h) / 2 / 64) + 1;
    for (let k = 1; k <= rings; k++) {
      const R = k * 64;
      const count = 6 * k;
      const dir = k % 2 ? 1 : -1;
      const base = (dir * e.t) / (16000 + k * 2500);
      for (let i = 0; i < count; i++) {
        const a = base + (i / count) * TAU;
        const swell = 0.5 + 0.5 * Math.sin(a * 3 - e.t / 1300 + k);
        mark(g, e, cx + Math.cos(a) * R, cy + Math.sin(a) * R, 5 + 11 * swell, a, (0.1 + 0.38 * swell) * Math.max(0.2, 1 - k / (rings + 2)));
      }
    }
  },
};

export type BackdropOptions = { dark?: boolean; scene?: SceneName; intensity?: number };

export type Backdrop = { setScene: (s: SceneName) => void; stop: () => void };

export function reduced() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function startBackdrop(canvas: HTMLCanvasElement, opts: BackdropOptions = {}): Backdrop {
  const g = canvas.getContext("2d");
  if (!g) return { setScene: () => undefined, stop: () => undefined };
  const still = reduced();
  const rgb = opts.dark ? "255,255,255" : "138,141,170";
  const intensity = opts.intensity ?? 1;

  let cur: SceneName = opts.scene ?? "tunnel";
  let prev: SceneName | null = null;
  let changedAt = -1e9;
  const FADE = 1100;

  let w = 0;
  let h = 0;
  let ratio = 1;
  let ready = false;
  let raf = 0;
  let last = 0;
  let px = 0;
  let py = 0;
  let tx = 0;
  let ty = 0;
  let scroll = 0;

  const draw = (t: number) => {
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    g.lineWidth = 1;
    g.lineJoin = "miter";
    const mix = Math.min(1, (t - changedAt) / FADE);
    const ease = 1 - Math.pow(1 - mix, 3);
    const run = (name: SceneName, alpha: number, zoom: number) => {
      if (alpha <= 0.001) return;
      g.save();
      g.translate(w / 2, h / 2);
      g.scale(zoom, zoom);
      g.translate(-w / 2, -h / 2);
      SCENE_DRAW[name](g, { w, h, t, px, py, scroll, ink: (a) => `rgba(${rgb},${Math.min(1, a * alpha * intensity)})` });
      g.restore();
    };
    if (prev && mix < 1) run(prev, 1 - ease, 1 + ease * 0.06);
    run(cur, prev ? ease : 1, prev ? 0.94 + ease * 0.06 : 1);
    if (mix >= 1) prev = null;
  };

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    w = r.width;
    h = r.height;
    canvas.width = Math.max(1, w * ratio);
    canvas.height = Math.max(1, h * ratio);
    if (still && ready) draw(20000);
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  const onMove = (e: PointerEvent) => {
    tx = (e.clientX / innerWidth - 0.5) * 2;
    ty = (e.clientY / innerHeight - 0.5) * 2;
  };
  window.addEventListener("pointermove", onMove, { passive: true });

  const frame = (t: number) => {
    raf = requestAnimationFrame(frame);
    if (t - last < 30) return;
    last = t;
    px += (tx - px) * 0.03;
    py += (ty - py) * 0.03;
    scroll += ((window.scrollY || 0) - scroll) * 0.08;
    draw(t);
  };

  const onVisibility = () => {
    cancelAnimationFrame(raf);
    if (!document.hidden && !still) raf = requestAnimationFrame(frame);
  };
  document.addEventListener("visibilitychange", onVisibility);

  ready = true;
  if (still) draw(20000);
  else raf = requestAnimationFrame(frame);

  return {
    setScene(s) {
      if (s === cur) return;
      prev = cur;
      cur = s;
      changedAt = performance.now();
      if (still) {
        prev = null;
        draw(20000);
      }
    },
    stop() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVisibility);
    },
  };
}

/** Ask the app background to move on to another scene (e.g. on a tab change). */
export function nextBackdrop() {
  window.dispatchEvent(new Event("gomii:scene"));
}
