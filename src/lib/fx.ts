"use client";

// Glowing, wispy particles for presses, meters, cards and rewards.
// Particles are soft round glows with a little colour fringing, drawn from
// pre-rendered sprites so hundreds of them stay cheap.

export const IRIDESCENT = ["#ff7ab6", "#ffb86b", "#ffe38a", "#7ee0ff", "#b49cff", "#86f5cf"];

function darkScheme() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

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
  if (size > 15) {
    const fringe = size * 0.08;
    g.globalAlpha = alpha * 0.35;
    g.drawImage(glowSprite("#ff6fb0", hot), x - size / 2 - fringe, y - size / 2, size, size);
    g.drawImage(glowSprite("#6fe3ff", hot), x - size / 2 + fringe, y - size / 2, size, size);
  }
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
  /** Flies from here to `to` instead of drifting. */
  from?: [number, number];
  to?: [number, number];
  /** Sideways bow of that flight. */
  bow?: number;
  /** Falls instead of rising. */
  heavy?: boolean;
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
    dpr = Math.min(window.devicePixelRatio || 1, 1.25);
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
    if (p.life < 0) continue; // still waiting its turn
    if (p.life >= p.max) {
      parts.splice(i, 1);
      continue;
    }
    if (p.to && p.from) {
      const t = p.life / p.max;
      const e = t * t * (3 - 2 * t);
      const [ax, ay] = p.from;
      const [bx, by] = p.to;
      const arc = Math.sin(t * Math.PI) * (p.bow ?? 0);
      const d = Math.hypot(bx - ax, by - ay) || 1;
      p.x = ax + (bx - ax) * e - ((by - ay) / d) * arc;
      p.y = ay + (by - ay) * e + ((bx - ax) / d) * arc;
    } else {
      p.vx *= 0.95;
      p.vy = p.heavy ? p.vy * 0.985 + 0.03 : p.vy * 0.95 - 0.035; // a gentle lift, like smoke
      p.x += p.vx + Math.sin((p.life + p.wob) * 0.12) * 0.35;
      p.y += p.vy;
    }
    p.trail.push([p.x, p.y]);
    if (p.trail.length > 4) p.trail.shift();
    // Flights stay bright until they land; everything else fades as it goes.
    const k = p.to ? Math.min(1, (1 - p.life / p.max) * 5) : 1 - p.life / p.max;
    g.globalCompositeOperation = p.hot ? "lighter" : "source-over";
    p.trail.forEach(([tx, ty], n) => {
      const f = (n + 1) / p.trail.length;
      drawGlow(g, tx, ty, p.size * (0.4 + 0.6 * f) * (0.5 + k * 0.5), p.color, k * f * (p.hot ? 0.3 : 0.4), p.hot);
    });
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  if (parts.length) requestAnimationFrame(loop);
  else {
    running = false;
    layer.style.display = "none"; // an empty full-screen layer still costs time
  }
}

function kick() {
  if (!running) {
    running = true;
    if (layer) layer.style.display = "";
    requestAnimationFrame(loop);
  }
}

function trim() {
  if (parts.length > 260) parts.splice(0, parts.length - 260);
  kick();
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
      hot: o.hot ?? darkScheme(),
      wob: Math.random() * 100,
      trail: [],
    });
  }
  trim();
}

/** A single drifting wisp, for trails along meters and cards. */
export function wisp(x: number, y: number, o: BurstOptions = {}) {
  burst(x, y, { count: 1, speed: 0.6, size: o.size ?? 12, life: o.life ?? 50, colors: o.colors, hot: o.hot, spread: 3 });
}

export function burstFrom(el: Element, o: BurstOptions = {}) {
  const r = el.getBoundingClientRect();
  burst(r.left + r.width / 2, r.top + r.height / 2, o);
}

/** A ring of light that opens outward, for big moments. */
export function shockwave(x: number, y: number, o: BurstOptions = {}) {
  if (reducedMotion()) return;
  ensureLayer();
  const colors = o.colors ?? IRIDESCENT;
  const n = o.count ?? 28;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const sp = o.speed ?? 6;
    parts.push({
      x: x + Math.cos(a) * (o.spread ?? 10),
      y: y + Math.sin(a) * (o.spread ?? 10),
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 0,
      max: o.life ?? 40,
      size: o.size ?? 14,
      color: colors[i % colors.length],
      hot: o.hot ?? darkScheme(),
      wob: 0,
      trail: [],
    });
  }
  trim();
}

/** Lights that fly from one point to another, like XP going home. */
export function stream(from: [number, number], to: [number, number], o: BurstOptions = {}) {
  if (reducedMotion()) return;
  ensureLayer();
  const colors = o.colors ?? IRIDESCENT;
  const n = o.count ?? 16;
  const reach = Math.hypot(to[0] - from[0], to[1] - from[1]);
  for (let i = 0; i < n; i++) {
    const start: [number, number] = [from[0] + (Math.random() - 0.5) * (o.spread ?? 40), from[1] + (Math.random() - 0.5) * (o.spread ?? 40)];
    parts.push({
      x: start[0],
      y: start[1],
      vx: 0,
      vy: 0,
      life: -Math.floor(i * 1.6),
      max: (o.life ?? 46) * (0.85 + Math.random() * 0.3),
      size: (o.size ?? 15) * (0.7 + Math.random() * 0.6),
      color: colors[(Math.random() * colors.length) | 0],
      hot: o.hot ?? darkScheme(),
      wob: 0,
      trail: [],
      from: start,
      to,
      bow: (Math.random() - 0.5) * reach * 0.6,
    });
  }
  trim();
}

/** Soft lights falling from the top of the screen. */
export function shower(o: BurstOptions = {}) {
  if (reducedMotion()) return;
  ensureLayer();
  const colors = o.colors ?? IRIDESCENT;
  const n = o.count ?? 50;
  for (let i = 0; i < n; i++) {
    parts.push({
      x: Math.random() * innerWidth,
      y: -20,
      vx: (Math.random() - 0.5) * 0.8,
      vy: 1.5 + Math.random() * 2.5,
      life: -Math.floor(Math.random() * 70),
      max: 110 + Math.random() * 60,
      size: (o.size ?? 16) * (0.5 + Math.random()),
      color: colors[(Math.random() * colors.length) | 0],
      hot: o.hot ?? darkScheme(),
      wob: Math.random() * 100,
      trail: [],
      heavy: true,
    });
  }
  trim();
}

export function centreOf(el: Element): [number, number] {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}

/** The element's own accent as particle colours, or undefined for the default mix. */
export function coloursOf(el: Element): string[] | undefined {
  const css = getComputedStyle(el);
  for (const name of ["--pick", "--b", "--c", "--tint"]) {
    const v = css.getPropertyValue(name).trim();
    if (/^#[0-9a-f]{6}$/i.test(v)) {
      const n = parseInt(v.slice(1), 16);
      const spread = Math.max((n >> 16) & 255, (n >> 8) & 255, n & 255) - Math.min((n >> 16) & 255, (n >> 8) & 255, n & 255);
      if (spread > 60) return [v, v, "#ffe38a", "#b49cff"]; // greys fall through to the full mix
    }
  }
  return undefined;
}

/** One slow ambient wisp. A plain element, so it costs next to nothing. */
export function mote(x: number, y: number, color?: string) {
  if (document.getElementsByClassName("mote").length > 10) return;
  const el = document.createElement("i");
  el.className = "mote";
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.setProperty("--m", color ?? IRIDESCENT[(Math.random() * IRIDESCENT.length) | 0]);
  el.style.setProperty("--dx", `${((Math.random() - 0.5) * 34).toFixed(0)}px`);
  el.onanimationend = () => el.remove();
  document.body.appendChild(el);
}
