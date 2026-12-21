"use client";

// Gray diamond backdrops. Big, very light, softly filled diamonds in several
// pale shades that layer where they overlap. Nothing sits on a grid: every
// scene is laid out at random each time it appears, then drifts, breathes or
// grows slowly. The app moves to a different scene on every screen change.

export const SCENES = ["drifters", "bloom", "cascade", "echo", "petals", "giants"] as const;
export type SceneName = (typeof SCENES)[number];

type Rng = () => number;

function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable 0..1 noise for a pair of integers, so things born over time stay random but repeatable. */
function hash(a: number, b: number, seed: number) {
  return makeRng((a * 73856093) ^ (b * 19349663) ^ seed)();
}

type Env = {
  w: number;
  h: number;
  /** The larger screen side, so sizes scale with the screen. */
  S: number;
  t: number;
  px: number;
  py: number;
  scroll: number;
  fade: number;
  dark: boolean;
};

// Pale shades of the gomii gray: blue-gray, violet-gray, slate.
const TONES_LIGHT = ["138,141,170", "150,142,184", "128,146,176", "160,163,186"];
const TONES_DARK = ["200,204,235", "178,186,235", "205,192,240", "185,210,235"];

/** One diamond: a very light fill, a thin outline and a fainter inset outline. */
function diamond(
  g: CanvasRenderingContext2D,
  e: Env,
  cx: number,
  cy: number,
  r: number,
  rot: number,
  tone: number,
  shade: number,
  opts: { fill?: number; line?: number; stretch?: number } = {}
) {
  if (r < 2 || shade <= 0.003) return;
  const rgb = (e.dark ? TONES_DARK : TONES_LIGHT)[tone % 4];
  const k = shade * e.fade;
  const stretch = opts.stretch ?? 1;
  const pts = (rr: number) =>
    [0, 1, 2, 3].map((i) => {
      const a = rot + (i * Math.PI) / 2;
      const s = i % 2 === 0 ? 1 : stretch; // top and bottom points reach a little further
      return [cx + Math.sin(a) * rr, cy - Math.cos(a) * rr * s] as const;
    });
  const trace = (rr: number) => {
    const p = pts(rr);
    g.beginPath();
    g.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < 4; i++) g.lineTo(p[i][0], p[i][1]);
    g.closePath();
  };

  trace(r);
  g.fillStyle = `rgba(${rgb},${Math.min(1, (opts.fill ?? 0.032) * k)})`;
  g.fill();
  g.strokeStyle = `rgba(${rgb},${Math.min(1, (opts.line ?? 0.11) * k)})`;
  g.stroke();
  if (r > 18) {
    trace(r * 0.69);
    g.strokeStyle = `rgba(${rgb},${Math.min(1, (opts.line ?? 0.11) * 0.5 * k)})`;
    g.stroke();
  }
}

type Scene = {
  make: (rng: Rng, w: number, h: number) => unknown;
  draw: (g: CanvasRenderingContext2D, e: Env, state: never) => void;
};

const SCENE: Record<SceneName, Scene> = {
  // Large diamonds scattered at random, each floating on its own slow path.
  drifters: {
    // Placed so no two diamonds can touch, even at the far ends of their drift.
    make: (rng, w, h) => {
      const S = Math.max(w, h, 1);
      const DRIFT = 0.04; // how far each one wanders, as a share of the screen
      const items: { x: number; y: number; r: number; ph: number; sp: number; tone: number; shade: number; tilt: number; stretch: number }[] = [];
      for (let n = 0; n < 3; n++) {
        for (let tries = 0; tries < 300; tries++) {
          const shrink = 1 - Math.min(0.5, tries / 400); // ease off on size if space is tight
          const r = (0.09 + Math.pow(rng(), 1.4) * 0.22) * shrink;
          const x = rng() * 1.1 - 0.05;
          const y = rng() * 1.1 - 0.05;
          const clear = items.every((o) => {
            const d = Math.hypot((x - o.x) * w, (y - o.y) * h);
            // Diamonds reach r*1.25 at their tips; leave room for both to drift toward each other.
            return d > (r + o.r) * S * 1.25 + DRIFT * 2 * S * 2;
          });
          if (!clear) continue;
          items.push({
            x,
            y,
            r,
            ph: rng() * 100,
            sp: 0.00005 + rng() * 0.00009,
            tone: Math.floor(rng() * 4),
            shade: 0.55 + rng() * 0.6,
            tilt: (rng() - 0.5) * 0.4,
            stretch: 1 + rng() * 0.25,
          });
          break;
        }
      }
      return items.sort((a, b) => b.r - a.r);
    },
    draw(g, e, items: { x: number; y: number; r: number; ph: number; sp: number; tone: number; shade: number; tilt: number; stretch: number }[]) {
      for (const d of items) {
        const cx = d.x * e.w + Math.sin(e.t * d.sp + d.ph) * e.S * 0.04 + e.px * 12;
        const cy = d.y * e.h + Math.cos(e.t * d.sp * 0.8 + d.ph * 1.3) * e.S * 0.04 + e.py * 10 - e.scroll * 0.03;
        const rot = d.tilt + Math.sin(e.t * d.sp * 0.6 + d.ph) * 0.12;
        const breathe = 1 + 0.05 * Math.sin(e.t / 3000 + d.ph);
        diamond(g, e, cx, cy, d.r * e.S * breathe, rot, d.tone, d.shade, { stretch: d.stretch });
      }
    },
  },

  // Diamonds bloom out of a few wandering seeds at uneven moments and sizes.
  bloom: {
    make: (rng) => ({
      seed: Math.floor(rng() * 1e9),
      seeds: Array.from({ length: 2 }, () => ({
        x: 0.1 + rng() * 0.8,
        y: 0.05 + rng() * 0.8,
        period: 7000 + rng() * 5000,
        off: rng() * 5000,
        ph: rng() * 100,
      })),
    }),
    draw(g, e, s: { seed: number; seeds: { x: number; y: number; period: number; off: number; ph: number }[] }) {
      const LIFE = 11000;
      s.seeds.forEach((src, k) => {
        const first = Math.floor((e.t - LIFE - src.off) / src.period);
        const lastIdx = Math.floor((e.t - src.off) / src.period);
        for (let i = Math.max(0, first); i <= lastIdx; i++) {
          const born = src.off + i * src.period;
          const age = (e.t - born) / LIFE;
          if (age < 0 || age > 1) continue;
          const size = 0.15 + hash(k, i, s.seed) * 0.35;
          const tone = Math.floor(hash(i, k, s.seed) * 4);
          const tilt = (hash(k + 9, i, s.seed) - 0.5) * 0.6;
          const cx = (src.x + Math.sin(born / 9000 + src.ph) * 0.08) * e.w + e.px * 24;
          const cy = (src.y + Math.cos(born / 11000 + src.ph) * 0.08) * e.h + e.py * 18 - e.scroll * 0.05;
          const r = e.S * size * (0.06 + 0.94 * (1 - Math.pow(1 - age, 2.5)));
          diamond(g, e, cx, cy, r, tilt * 0.6 + age * 0.1, tone, Math.pow(Math.sin(age * Math.PI), 1.2) * 1.1);
        }
      });
    },
  },

  // Diamonds of every size rising slowly, like bubbles, at their own pace.
  cascade: {
    make: (rng) =>
      Array.from({ length: 5 }, () => ({
        x: rng(),
        y: rng() * 1.8 - 0.4,
        r: 0.05 + Math.pow(rng(), 1.8) * 0.2,
        v: 0.000006 + rng() * 0.000014,
        ph: rng() * 100,
        tone: Math.floor(rng() * 4),
        shade: 0.5 + rng() * 0.6,
        spin: (rng() - 0.5) * 0.00005,
      })).sort((a, b) => b.r - a.r),
    draw(g, e, items: { x: number; y: number; r: number; v: number; ph: number; tone: number; shade: number; spin: number }[]) {
      for (const d of items) {
        const span = 1 + d.r * 4;
        const y = ((((d.y - e.t * d.v) % span) + span) % span) - d.r * 2;
        const cx = (d.x + Math.sin(e.t / 5000 + d.ph) * 0.04) * e.w + e.px * 30 * d.r * 4;
        const cy = y * e.h - e.scroll * 0.15 * d.r * 4;
        diamond(g, e, cx, cy, d.r * e.S, Math.sin(e.t * d.spin * 10 + d.ph) * 0.2, d.tone, d.shade, { stretch: 1.12 });
      }
    },
  },

  // A tunnel of diamonds whose centre wanders, so each layer trails the last.
  echo: {
    make: (rng) => ({ a: 7000 + rng() * 5000, b: 9000 + rng() * 6000, p1: rng() * 100, p2: rng() * 100, tone: Math.floor(rng() * 4) }),
    draw(g, e, s: { a: number; b: number; p1: number; p2: number; tone: number }) {
      const L = 4;
      const PERIOD = 40000;
      for (let i = L - 1; i >= 0; i--) {
        const life = (e.t / PERIOD + i / L) % 1;
        const when = e.t - life * PERIOD * 0.5; // older, bigger layers follow where the centre used to be
        const cx = (0.5 + 0.3 * Math.sin(when / s.a + s.p1)) * e.w + e.px * 30;
        const cy = (0.38 + 0.24 * Math.sin(when / s.b + s.p2)) * e.h + e.py * 24 - e.scroll * 0.05;
        const r = e.S * (0.02 + 0.9 * Math.pow(life, 1.7));
        const shade = Math.pow(Math.sin(life * Math.PI), 1.3) * 0.65;
        diamond(g, e, cx, cy, r, Math.sin(when / 6000) * 0.22, (s.tone + i) % 4, shade, { fill: 0.02 });
      }
    },
  },

  // Giant petals around a slowly moving heart, each breathing on its own beat.
  petals: {
    make: (rng) => ({
      cx: 0.3 + rng() * 0.4,
      cy: 0.25 + rng() * 0.35,
      items: Array.from({ length: 4 }, () => ({
        ang: rng() * Math.PI * 2,
        dist: 0.05 + rng() * 0.22,
        r: 0.12 + rng() * 0.22,
        ph: rng() * 100,
        tone: Math.floor(rng() * 4),
        shade: 0.5 + rng() * 0.6,
        stretch: 1 + rng() * 0.35,
      })).sort((a, b) => b.r - a.r),
    }),
    draw(g, e, s: { cx: number; cy: number; items: { ang: number; dist: number; r: number; ph: number; tone: number; shade: number; stretch: number }[] }) {
      const turn = e.t / 90000;
      const hx = (s.cx + Math.sin(e.t / 23000) * 0.06) * e.w + e.px * 26;
      const hy = (s.cy + Math.cos(e.t / 29000) * 0.05) * e.h + e.py * 20 - e.scroll * 0.06;
      for (const p of s.items) {
        const a = p.ang + turn;
        const breathe = 0.85 + 0.15 * Math.sin(e.t / 2700 + p.ph);
        const d = p.dist * e.S * (0.8 + 0.2 * Math.sin(e.t / 4100 + p.ph));
        const tilt = Math.sin(a) * 0.28; // lean, but stay a diamond
        diamond(g, e, hx + Math.cos(a) * d, hy + Math.sin(a) * d, p.r * e.S * breathe, tilt, p.tone, p.shade, { stretch: p.stretch });
      }
    },
  },

  // A few enormous diamonds half off the screen, with smaller ones circling them.
  giants: {
    make: (rng) => {
      const giants = Array.from({ length: 2 }, () => ({
        x: rng() < 0.5 ? -0.1 + rng() * 0.35 : 0.75 + rng() * 0.35,
        y: rng() * 1.1 - 0.05,
        r: 0.22 + rng() * 0.25,
        ph: rng() * 100,
        tone: Math.floor(rng() * 4),
        shade: 0.6 + rng() * 0.5,
      }));
      const moons = Array.from({ length: 3 }, () => ({
        host: Math.floor(rng() * giants.length),
        orbit: 0.6 + rng() * 0.9,
        r: 0.025 + rng() * 0.07,
        sp: (rng() < 0.5 ? -1 : 1) * (0.000025 + rng() * 0.00004),
        ph: rng() * Math.PI * 2,
        tone: Math.floor(rng() * 4),
        shade: 0.6 + rng() * 0.6,
      }));
      return { giants, moons };
    },
    draw(
      g,
      e,
      s: {
        giants: { x: number; y: number; r: number; ph: number; tone: number; shade: number }[];
        moons: { host: number; orbit: number; r: number; sp: number; ph: number; tone: number; shade: number }[];
      }
    ) {
      const at = s.giants.map((d) => ({
        x: d.x * e.w + Math.sin(e.t / 17000 + d.ph) * e.S * 0.03 + e.px * 50,
        y: d.y * e.h + Math.cos(e.t / 19000 + d.ph) * e.S * 0.03 + e.py * 40 - e.scroll * 0.08,
        r: d.r * e.S * (1 + 0.04 * Math.sin(e.t / 3500 + d.ph)),
      }));
      s.giants.forEach((d, i) => diamond(g, e, at[i].x, at[i].y, at[i].r, Math.sin(e.t / 40000 + d.ph) * 0.15, d.tone, d.shade));
      for (const m of s.moons) {
        const host = at[m.host];
        const a = m.ph + e.t * m.sp;
        const R = host.r * m.orbit;
        diamond(g, e, host.x + Math.cos(a) * R, host.y + Math.sin(a) * R * 0.8, m.r * e.S, Math.sin(a) * 0.25, m.tone, m.shade);
      }
    },
  },
};

/** Scenes run on a slowed clock: 0.3 = under a third of their natural pace. */
const SPEED = 0.3;

export type BackdropOptions = { dark?: boolean; scene?: SceneName; intensity?: number };
export type Backdrop = { setScene: (s: SceneName) => void; stop: () => void };

export function reduced() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function startBackdrop(canvas: HTMLCanvasElement, opts: BackdropOptions = {}): Backdrop {
  const g = canvas.getContext("2d");
  if (!g) return { setScene: () => undefined, stop: () => undefined };
  const still = reduced();
  const dark = Boolean(opts.dark);
  const intensity = opts.intensity ?? 1;

  type Live = { name: SceneName; state: unknown; seed: number };
  const build = (name: SceneName, seed = Math.floor(Math.random() * 1e9)): Live => ({
    name,
    seed,
    state: SCENE[name].make(makeRng(seed), w, h),
  });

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
  let changedAt = -1e9;
  const FADE = 1300;
  let cur: Live;
  let prev: Live | null = null;

  const draw = (t: number) => {
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    g.lineWidth = 1;
    g.lineJoin = "miter";
    const mix = Math.min(1, (t - changedAt) / FADE);
    const ease = 1 - Math.pow(1 - mix, 3);
    const run = (live: Live, fade: number, zoom: number) => {
      if (fade <= 0.001) return;
      g.save();
      g.translate(w / 2, h / 2);
      g.scale(zoom, zoom);
      g.translate(-w / 2, -h / 2);
      SCENE[live.name].draw(g, { w, h, S: Math.max(w, h), t: t * SPEED, px, py, scroll, fade: fade * intensity, dark }, live.state as never);
      g.restore();
    };
    if (prev && mix < 1) run(prev, 1 - ease, 1 + ease * 0.08);
    run(cur, prev ? ease : 1, prev ? 0.92 + ease * 0.08 : 1);
    if (mix >= 1) prev = null;
  };

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    w = r.width;
    h = r.height;
    canvas.width = Math.max(1, w * ratio);
    canvas.height = Math.max(1, h * ratio);
    if (ready) {
      cur = build(cur.name, cur.seed);
      if (still) draw(20000);
    }
  };
  resize();
  cur = build(opts.scene ?? "drifters");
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
    setScene(name) {
      prev = cur;
      cur = build(name);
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
