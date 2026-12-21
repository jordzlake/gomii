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
  /** Time since this scene appeared, on the same slowed clock as t. */
  age: number;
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

// ---------------------------------------------------------------- Lifetimes
// Every element fades in, holds, fades out, then comes back somewhere new.
// Lives are in scene time (the slowed clock), so 12000 here is about 40 s real.

type Life = { life: number; off: number; cycle: number };

function lifePhase(it: Life, age: number) {
  const x = age + it.off;
  return { cycle: Math.floor(x / it.life), u: (x / it.life) % 1 };
}

const smooth = (x: number) => x * x * (3 - 2 * x);

/** 0..1 opacity over a lifetime: quick fade in, long hold, gentle fade out. */
function envelope(u: number) {
  if (u < 0.18) return smooth(u / 0.18);
  if (u > 0.68) return smooth((1 - u) / 0.32);
  return 1;
}

/** A fresh, repeatable random source for element `i` in its `cycle`-th life. */
function cycleRng(seed: number, i: number, cycle: number) {
  return makeRng(seed ^ Math.imul(i + 1, 2654435761) ^ Math.imul(cycle + 7, 40503));
}

type Scene = {
  make: (rng: Rng, w: number, h: number) => unknown;
  draw: (g: CanvasRenderingContext2D, e: Env, state: never) => void;
};

const SCENE: Record<SceneName, Scene> = {
  // Large diamonds, well apart, each floating, fading out and reappearing elsewhere.
  drifters: {
    make: (rng) => {
      const seed = Math.floor(rng() * 1e9);
      const items = Array.from({ length: 3 }, (_, i) => ({
        life: 12000 + rng() * 6000,
        // Spread the lives out so they never all fade at once.
        off: (i / 3) * 14000 + rng() * 3000,
        cycle: -1,
        x: 0,
        y: 0,
        r: 0,
        ph: rng() * 100,
        sp: 0.00005 + rng() * 0.00009,
        tone: 0,
        shade: 1,
        tilt: 0,
        stretch: 1,
      }));
      return { seed, items };
    },
    draw(
      g,
      e,
      s: {
        seed: number;
        items: (Life & { x: number; y: number; r: number; ph: number; sp: number; tone: number; shade: number; tilt: number; stretch: number })[];
      }
    ) {
      const DRIFT = 0.04;
      s.items.forEach((d, i) => {
        const { cycle, u } = lifePhase(d, e.age);
        if (cycle !== d.cycle) {
          // A new life: find a spot clear of the others, even at the ends of their drift.
          d.cycle = cycle;
          const rng = cycleRng(s.seed, i, cycle);
          for (let tries = 0; tries < 200; tries++) {
            const shrink = 1 - Math.min(0.5, tries / 260);
            const r = (0.09 + Math.pow(rng(), 1.4) * 0.22) * shrink;
            const x = rng() * 1.1 - 0.05;
            const y = rng() * 1.1 - 0.05;
            const clear = s.items.every(
              (o, j) => j === i || o.cycle < 0 || Math.hypot((x - o.x) * e.w, (y - o.y) * e.h) > (r + o.r) * e.S * 1.25 + DRIFT * 4 * e.S
            );
            if (clear || tries === 199) {
              Object.assign(d, { x, y, r, tone: Math.floor(rng() * 4), shade: 0.55 + rng() * 0.6, tilt: (rng() - 0.5) * 0.4, stretch: 1 + rng() * 0.25 });
              break;
            }
          }
        }
        const cx = d.x * e.w + Math.sin(e.t * d.sp + d.ph) * e.S * DRIFT + e.px * 12;
        const cy = d.y * e.h + Math.cos(e.t * d.sp * 0.8 + d.ph * 1.3) * e.S * DRIFT + e.py * 10 - e.scroll * 0.03;
        const rot = d.tilt + Math.sin(e.t * d.sp * 0.6 + d.ph) * 0.12;
        const breathe = 1 + 0.05 * Math.sin(e.t / 3000 + d.ph);
        diamond(g, e, cx, cy, d.r * e.S * breathe, rot, d.tone, d.shade * envelope(u), { stretch: d.stretch });
      });
    },
  },

  // Diamonds bloom out of two wandering seeds, then fade quickly.
  bloom: {
    make: (rng) => ({
      seed: Math.floor(rng() * 1e9),
      seeds: Array.from({ length: 2 }, (_, k) => ({
        x: 0.15 + rng() * 0.7,
        y: 0.1 + rng() * 0.7,
        period: 4200 + rng() * 1800,
        // The first bloom of each seed is already under way when the scene appears.
        off: -1200 - k * 2600,
        ph: rng() * 100,
      })),
    }),
    draw(g, e, s: { seed: number; seeds: { x: number; y: number; period: number; off: number; ph: number }[] }) {
      const LIFE = 7000; // about 23 s real: the shortest-lived element of any scene
      s.seeds.forEach((src, k) => {
        const first = Math.floor((e.age - LIFE - src.off) / src.period);
        const lastIdx = Math.floor((e.age - src.off) / src.period);
        for (let i = Math.max(0, first); i <= lastIdx; i++) {
          const born = src.off + i * src.period;
          const age = (e.age - born) / LIFE;
          if (age < 0 || age > 1) continue;
          const size = 0.15 + hash(k, i, s.seed) * 0.33;
          const tone = Math.floor(hash(i, k, s.seed) * 4);
          const tilt = (hash(k + 9, i, s.seed) - 0.5) * 0.36;
          const cx = (src.x + (hash(k, i + 50, s.seed) - 0.5) * 0.3) * e.w + e.px * 24;
          const cy = (src.y + (hash(k + 50, i, s.seed) - 0.5) * 0.3) * e.h + e.py * 18 - e.scroll * 0.05;
          const r = e.S * size * (0.08 + 0.92 * (1 - Math.pow(1 - age, 3)));
          // Quick to appear, then fades steadily away.
          const alpha = Math.min(1, age / 0.1) * Math.pow(1 - age, 1.8);
          diamond(g, e, cx, cy, r, tilt + age * 0.1, tone, alpha * 1.15);
        }
      });
    },
  },

  // Diamonds of every size rising slowly, fading out partway and starting again elsewhere.
  cascade: {
    make: (rng) => {
      const seed = Math.floor(rng() * 1e9);
      const items = Array.from({ length: 5 }, (_, i) => ({
        life: 11000 + rng() * 6000,
        off: (i / 5) * 15000 + rng() * 2000,
        cycle: -1,
        x: 0,
        y0: 0,
        r: 0,
        v: 0,
        ph: rng() * 100,
        tone: 0,
        shade: 1,
      }));
      return { seed, items };
    },
    draw(g, e, s: { seed: number; items: (Life & { x: number; y0: number; r: number; v: number; ph: number; tone: number; shade: number })[] }) {
      s.items.forEach((d, i) => {
        const { cycle, u } = lifePhase(d, e.age);
        if (cycle !== d.cycle) {
          d.cycle = cycle;
          const rng = cycleRng(s.seed, i, cycle);
          Object.assign(d, {
            x: rng(),
            y0: 0.35 + rng() * 0.75,
            r: 0.05 + Math.pow(rng(), 1.8) * 0.18,
            v: 0.25 + rng() * 0.35, // share of the screen climbed over one life
            tone: Math.floor(rng() * 4),
            shade: 0.5 + rng() * 0.6,
          });
        }
        const cx = (d.x + Math.sin(e.t / 5000 + d.ph) * 0.04) * e.w + e.px * 10;
        const cy = (d.y0 - u * d.v) * e.h - e.scroll * 0.05;
        diamond(g, e, cx, cy, d.r * e.S, Math.sin(e.t / 9000 + d.ph) * 0.2, d.tone, d.shade * envelope(u), { stretch: 1.12 });
      });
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

  // Giant petals around a slowly moving heart; each one fades and regrows at a new angle.
  petals: {
    make: (rng) => ({
      seed: Math.floor(rng() * 1e9),
      cx: 0.3 + rng() * 0.4,
      cy: 0.25 + rng() * 0.35,
      items: Array.from({ length: 4 }, (_, i) => ({
        life: 12000 + rng() * 6000,
        off: (i / 4) * 15000 + rng() * 2000,
        cycle: -1,
        ang: 0,
        dist: 0,
        r: 0,
        ph: rng() * 100,
        tone: 0,
        shade: 1,
        stretch: 1,
      })),
    }),
    draw(
      g,
      e,
      s: {
        seed: number;
        cx: number;
        cy: number;
        items: (Life & { ang: number; dist: number; r: number; ph: number; tone: number; shade: number; stretch: number })[];
      }
    ) {
      const turn = e.t / 90000;
      const hx = (s.cx + Math.sin(e.t / 23000) * 0.06) * e.w + e.px * 26;
      const hy = (s.cy + Math.cos(e.t / 29000) * 0.05) * e.h + e.py * 20 - e.scroll * 0.06;
      s.items.forEach((p, i) => {
        const { cycle, u } = lifePhase(p, e.age);
        if (cycle !== p.cycle) {
          p.cycle = cycle;
          const rng = cycleRng(s.seed, i, cycle);
          Object.assign(p, {
            ang: rng() * Math.PI * 2,
            dist: 0.05 + rng() * 0.2,
            r: 0.12 + rng() * 0.2,
            tone: Math.floor(rng() * 4),
            shade: 0.5 + rng() * 0.6,
            stretch: 1 + rng() * 0.35,
          });
        }
        const a = p.ang + turn;
        const breathe = 0.85 + 0.15 * Math.sin(e.t / 2700 + p.ph);
        const d = p.dist * e.S * (0.8 + 0.2 * Math.sin(e.t / 4100 + p.ph));
        diamond(g, e, hx + Math.cos(a) * d, hy + Math.sin(a) * d, p.r * e.S * breathe, Math.sin(a) * 0.28, p.tone, p.shade * envelope(u), {
          stretch: p.stretch,
        });
      });
    },
  },

  // Two enormous diamonds half off the screen, with smaller ones circling them.
  // The giants live longest of anything; the moons fade and return on shorter lives.
  giants: {
    make: (rng) => {
      const seed = Math.floor(rng() * 1e9);
      const giants = Array.from({ length: 2 }, (_, i) => ({
        life: 20000 + rng() * 6000,
        off: i * 12000 + rng() * 3000,
        cycle: -1,
        side: i % 2,
        x: 0,
        y: 0,
        r: 0,
        ph: rng() * 100,
        tone: 0,
        shade: 1,
      }));
      const moons = Array.from({ length: 3 }, (_, i) => ({
        life: 9000 + rng() * 4000,
        off: (i / 3) * 10000 + rng() * 2000,
        cycle: -1,
        host: i % 2,
        orbit: 0,
        r: 0,
        sp: (rng() < 0.5 ? -1 : 1) * (0.000025 + rng() * 0.00004),
        ph: rng() * Math.PI * 2,
        tone: 0,
        shade: 1,
      }));
      return { seed, giants, moons };
    },
    draw(
      g,
      e,
      s: {
        seed: number;
        giants: (Life & { side: number; x: number; y: number; r: number; ph: number; tone: number; shade: number })[];
        moons: (Life & { host: number; orbit: number; r: number; sp: number; ph: number; tone: number; shade: number })[];
      }
    ) {
      const at = s.giants.map((d, i) => {
        const { cycle, u } = lifePhase(d, e.age);
        if (cycle !== d.cycle) {
          d.cycle = cycle;
          const rng = cycleRng(s.seed, i, cycle);
          Object.assign(d, {
            x: d.side ? 0.75 + rng() * 0.35 : -0.1 + rng() * 0.35,
            y: rng() * 1.1 - 0.05,
            r: 0.22 + rng() * 0.22,
            tone: Math.floor(rng() * 4),
            shade: 0.6 + rng() * 0.5,
          });
        }
        return {
          x: d.x * e.w + Math.sin(e.t / 17000 + d.ph) * e.S * 0.03 + e.px * 14,
          y: d.y * e.h + Math.cos(e.t / 19000 + d.ph) * e.S * 0.03 + e.py * 12 - e.scroll * 0.05,
          r: d.r * e.S * (1 + 0.04 * Math.sin(e.t / 3500 + d.ph)),
          fade: envelope(u),
        };
      });
      s.giants.forEach((d, i) => diamond(g, e, at[i].x, at[i].y, at[i].r, Math.sin(e.t / 40000 + d.ph) * 0.15, d.tone, d.shade * at[i].fade));
      s.moons.forEach((m, i) => {
        const { cycle, u } = lifePhase(m, e.age);
        if (cycle !== m.cycle) {
          m.cycle = cycle;
          const rng = cycleRng(s.seed, i + 10, cycle);
          Object.assign(m, { orbit: 0.6 + rng() * 0.8, r: 0.025 + rng() * 0.06, tone: Math.floor(rng() * 4), shade: 0.6 + rng() * 0.6 });
        }
        const host = at[m.host];
        const a = m.ph + e.t * m.sp;
        const R = host.r * m.orbit;
        diamond(g, e, host.x + Math.cos(a) * R, host.y + Math.sin(a) * R * 0.8, m.r * e.S, Math.sin(a) * 0.25, m.tone, m.shade * envelope(u));
      });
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

  type Live = { name: SceneName; state: unknown; seed: number; start: number };
  const build = (name: SceneName, seed = Math.floor(Math.random() * 1e9), start = performance.now()): Live => ({
    name,
    seed,
    start,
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
      SCENE[live.name].draw(g, { w, h, S: Math.max(w, h), t: t * SPEED, age: (t - live.start) * SPEED, px, py, scroll, fade: fade * intensity, dark }, live.state as never);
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
      cur = build(cur.name, cur.seed, cur.start);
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
