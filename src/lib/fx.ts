"use client";

// Glowing, wispy particles and the slow diamond-fractal field behind the app.
// Particles are soft round glows with a little colour fringing, drawn from
// pre-rendered sprites so hundreds of them stay cheap.

export const IRIDESCENT = ["#ff7ab6", "#ffb86b", "#ffe38a", "#7ee0ff", "#b49cff", "#86f5cf"];

export function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const spriteCache = new Map<string, HTMLCanvasElement>();

/** A 64px soft glow. `hot` gives it a white core for dark backdrops. */
export function glowSprite(color: string, hot: boolean) {
  const key = `${color}:${hot}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (hot) {
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.18, rgba(color, 0.95));
    grad.addColorStop(0.45, rgba(color, 0.28));
    grad.addColorStop(1, rgba(color, 0));
  } else {
    grad.addColorStop(0, rgba(color, 0.95));
    grad.addColorStop(0.3, rgba(color, 0.5));
    grad.addColorStop(0.65, rgba(color, 0.12));
    grad.addColorStop(1, rgba(color, 0));
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  spriteCache.set(key, c);
  return c;
}

/** Draws one glow with a faint chromatic fringe, like light through a lens. */
function drawGlow(g: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, alpha: number, hot: boolean) {
  const s = glowSprite(color, hot);
  const fringe = Math.max(1, size * 0.08);
  g.globalAlpha = alpha * 0.35;
  g.drawImage(glowSprite("#ff6fb0", hot), x - size / 2 - fringe, y - size / 2, size, size);
  g.drawImage(glowSprite("#6fe3ff", hot), x - size / 2 + fringe, y - size / 2, size, size);
  g.globalAlpha = alpha;
  g.drawImage(s, x - size / 2, y - size / 2, size, size);
}

// ---------------------------------------------------------------- Overlay FX

type P = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  hot: boolean;
  wob: number;
  trail: [number, number][];
};

let layer: HTMLCanvasElement | null = null;
let lctx: CanvasRenderingContext2D | null = null;
const parts: P[] = [];
let running = false;
let dpr = 1;

function ensureLayer() {
  if (layer || typeof document === "undefined") return;
  layer = document.createElement("canvas");
  layer.className = "fx-layer";
  layer.setAttribute("aria-hidden", "true");
  document.body.appendChild(layer);
  lctx = layer.getContext("2d");
  const size = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    layer!.width = innerWidth * dpr;
    layer!.height = innerHeight * dpr;
  };
  size();
  window.addEventListener("resize", size);
}

function loop() {
  if (!lctx || !layer) return;
  const g = lctx;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, layer.width, layer.height);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life++;
    if (p.life >= p.max) {
      parts.splice(i, 1);
      continue;
    }
    p.vx *= 0.95;
    p.vy = p.vy * 0.95 - 0.035; // a gentle lift, like smoke
    p.x += p.vx + Math.sin((p.life + p.wob) * 0.12) * 0.35;
    p.y += p.vy;
    p.trail.push([p.x, p.y]);
    if (p.trail.length > 7) p.trail.shift();
    const k = 1 - p.life / p.max;
    g.globalCompositeOperation = p.hot ? "lighter" : "source-over";
    p.trail.forEach(([tx, ty], n) => {
      const f = (n + 1) / p.trail.length;
      drawGlow(g, tx, ty, p.size * (0.4 + 0.6 * f) * (0.5 + k * 0.5), p.color, k * f * (p.hot ? 0.3 : 0.4), p.hot);
    });
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  if (parts.length) requestAnimationFrame(loop);
  else running = false;
}

function kick() {
  if (!running) {
    running = true;
    requestAnimationFrame(loop);
  }
}

export type BurstOptions = {
  count?: number;
  speed?: number;
  size?: number;
  colors?: string[];
  /** Additive glow, for dark surfaces. */
  hot?: boolean;
  life?: number;
  spread?: number;
};

/** A soft puff of glowing wisps at a screen point. */
export function burst(x: number, y: number, o: BurstOptions = {}) {
  if (reducedMotion()) return;
  ensureLayer();
  const colors = o.colors ?? IRIDESCENT;
  const n = o.count ?? 10;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = (o.speed ?? 2.2) * (0.35 + Math.random());
    parts.push({
      x: x + (Math.random() - 0.5) * (o.spread ?? 6),
      y: y + (Math.random() - 0.5) * (o.spread ?? 6),
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 0.6,
      life: 0,
      max: (o.life ?? 46) * (0.6 + Math.random() * 0.7),
      size: (o.size ?? 16) * (0.6 + Math.random() * 0.8),
      color: colors[(Math.random() * colors.length) | 0],
      hot: Boolean(o.hot),
      wob: Math.random() * 100,
      trail: [],
    });
  }
  if (parts.length > 500) parts.splice(0, parts.length - 500);
  kick();
}

/** A single drifting wisp, for trails along meters and cards. */
export function wisp(x: number, y: number, o: BurstOptions = {}) {
  burst(x, y, { count: 1, speed: 0.6, size: o.size ?? 12, life: o.life ?? 50, colors: o.colors, hot: o.hot, spread: 3 });
}

export function burstFrom(el: Element, o: BurstOptions = {}) {
  const r = el.getBoundingClientRect();
  burst(r.left + r.width / 2, r.top + r.height / 2, o);
}

// ------------------------------------------------------------ Fractal field

export type FieldOptions = {
  /** Dark backdrops get additive glow; light ones get soft colour. */
  dark?: boolean;
  /** 0..1, how visible the whole thing is. */
  intensity?: number;
  /** Where the zoom centres, as fractions of width and height. */
  focus?: { x: number; y: number };
  wisps?: number;
};

/**
 * Nested diamonds that slowly zoom outward forever, breathing between straight
 * edges and petal curves, with wisps rising through them. Returns a stop function.
 */
export function startField(canvas: HTMLCanvasElement, opts: FieldOptions = {}) {
  const g = canvas.getContext("2d");
  if (!g) return () => undefined;
  const dark = Boolean(opts.dark);
  const intensity = opts.intensity ?? 1;
  const focus = opts.focus ?? { x: 0.8, y: 0.16 };
  const still = reducedMotion();

  let w = 0;
  let h = 0;
  let ratio = 1;
  let ready = false;
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    w = r.width;
    h = r.height;
    canvas.width = Math.max(1, w * ratio);
    canvas.height = Math.max(1, h * ratio);
    if (still && ready) draw(8000);
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  // Pointer and scroll give the field a little parallax.
  let px = 0;
  let py = 0;
  let tx = 0;
  let ty = 0;
  const onMove = (e: PointerEvent) => {
    tx = (e.clientX / innerWidth - 0.5) * 2;
    ty = (e.clientY / innerHeight - 0.5) * 2;
  };
  window.addEventListener("pointermove", onMove, { passive: true });

  const motes = Array.from({ length: opts.wisps ?? 14 }, (_, i) => ({
    x: Math.random(),
    y: Math.random(),
    s: 6 + Math.random() * (dark ? 22 : 14),
    v: 0.00004 + Math.random() * 0.00008,
    p: Math.random() * 1000,
    c: IRIDESCENT[i % IRIDESCENT.length],
  }));

  const LAYERS = 10;
  const PERIOD = 26000;

  function diamond(cx: number, cy: number, r: number, rot: number, bow: number) {
    const pts = [0, 1, 2, 3].map((k) => {
      const a = rot + (k * Math.PI) / 2;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as const;
    });
    g!.beginPath();
    g!.moveTo(pts[0][0], pts[0][1]);
    for (let k = 0; k < 4; k++) {
      const [ax, ay] = pts[k];
      const [bx, by] = pts[(k + 1) % 4];
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      const ox = mx - cx;
      const oy = my - cy;
      g!.quadraticCurveTo(mx + ox * bow, my + oy * bow, bx, by);
    }
    g!.closePath();
  }

  let raf = 0;
  let last = 0;
  let scroll = 0;

  function frame(t: number) {
    raf = requestAnimationFrame(frame);
    if (t - last < 30) return; // ~33 fps is plenty for something this slow
    last = t;
    scroll += ((window.scrollY || 0) - scroll) * 0.08;
    px += (tx - px) * 0.03;
    py += (ty - py) * 0.03;
    draw(t);
  }

  function draw(t: number) {
    g!.setTransform(ratio, 0, 0, ratio, 0, 0);
    g!.clearRect(0, 0, w, h);
    g!.globalCompositeOperation = dark ? "lighter" : "source-over";
    g!.lineJoin = "round";

    const cx = w * focus.x + px * 18;
    const cy = h * focus.y + py * 14 - scroll * 0.05;
    const far = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) * 1.1;
    const near = 14;
    const base = (dark ? 0.5 : 0.24) * intensity;

    for (let i = 0; i < LAYERS; i++) {
      const life = ((t / PERIOD + i / LAYERS) % 1 + 1) % 1;
      const r = near * Math.pow(far / near, life);
      const alpha = Math.pow(Math.sin(life * Math.PI), 1.6) * base;
      if (alpha < 0.004) continue;
      const rot = life * 0.9 + (i % 2 ? 1 : -1) * t * 0.000015 + scroll * 0.0006;
      const bow = 0.22 * Math.sin(t / 3400 + i * 0.7);
      const c1 = IRIDESCENT[i % IRIDESCENT.length];
      const c2 = IRIDESCENT[(i + 3) % IRIDESCENT.length];
      g!.lineWidth = dark ? 1.3 : 1.1;

      // Colour fringe: the same curve twice, nudged apart.
      g!.strokeStyle = rgba(c2, alpha * 0.6);
      g!.save();
      g!.translate(1.4, 0.6);
      diamond(cx, cy, r, rot, bow);
      g!.stroke();
      g!.restore();
      g!.strokeStyle = rgba(c1, alpha);
      diamond(cx, cy, r, rot, bow);
      g!.stroke();

      // One level of self-similarity: a turned diamond and four petals inside.
      g!.strokeStyle = rgba(c2, alpha * 0.55);
      diamond(cx, cy, r * 0.62, rot + Math.PI / 4, -bow * 0.8);
      g!.stroke();
      for (let k = 0; k < 4; k++) {
        const a = rot + (k * Math.PI) / 2;
        diamond(cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5, r * 0.25, rot, bow * 1.4);
      }
      g!.strokeStyle = rgba(c1, alpha * 0.35);
      g!.stroke();
    }

    // Wisps drifting up through the field.
    for (const m of motes) {
      const y = ((m.y - t * m.v) % 1 + 1) % 1;
      const x = m.x + Math.sin(t / 2600 + m.p) * 0.02 + px * 0.006;
      const flicker = 0.6 + 0.4 * Math.sin(t / 700 + m.p);
      const edge = Math.min(1, y * 6, (1 - y) * 6);
      drawGlow(g!, x * w, y * h, m.s, m.c, (dark ? 0.5 : 0.42) * intensity * flicker * edge, dark);
    }
    g!.globalAlpha = 1;
    g!.globalCompositeOperation = "source-over";
  }

  const onVisibility = () => {
    cancelAnimationFrame(raf);
    if (!document.hidden && !still) raf = requestAnimationFrame(frame);
  };
  document.addEventListener("visibilitychange", onVisibility);

  ready = true;
  if (still) draw(8000);
  else raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    window.removeEventListener("pointermove", onMove);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
