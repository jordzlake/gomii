"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import gsap from "gsap";
import Diamond from "./Diamond";
import Emoji from "./Emoji";
import Icon from "./Icons";
import { useTaskFlow } from "./useTaskFlow";
import { STATS } from "@/lib/stats";
import { rankByInterest, startAi, useAiStatus } from "@/lib/ai/client";
import type { CoachTip } from "@/lib/coach";
import { sfx } from "@/lib/sound";
import { burstFrom, centreOf, reducedMotion, shockwave } from "@/lib/fx";
import WispSprite, { type WispMood } from "./WispSprite";
import { quip } from "@/lib/quips";
import VoiceDesk, { type VoiceMood } from "./VoiceDesk";
import { onWake, speechSupported, wakeEnabled } from "@/lib/speech";

// Miimii: a small glowing coach that lives in the corner. It gathers suggestions
// from the coach rules (/api/coach), re-orders them by what you tend to enjoy
// using the on-device model, and speaks up now and then. It cheers when you
// finish a task, thinks while the AI works, and dozes off if you leave it be.
// Toggle it on the You page. (Storage keys still say "gem" so settings carry over.)

const MASCOT_KEY = "gomii-mascot";
const DISMISS_KEY = "gomii-gem-dismissed";
const SEEN_KEY = "gomii-gem-seen";
const SLEEP_AFTER = 90_000;
const TYPE_MS = 22;

const PAGE_TIPS: Record<string, string> = {
  "/create": "Type a task and I'll pick its stats, difficulty and how often it repeats. Change anything you like.",
  "/goals": "Open a goal and press Suggest tasks. I'll break it into steps for you.",
  "/quests": "Search by idea, not just words. Try “get stronger”, “calm down” or “save money”.",
};

function load<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") as T;
  } catch {
    return fallback;
  }
}

export function mascotEnabled() {
  try {
    return localStorage.getItem(MASCOT_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setMascotEnabled(on: boolean) {
  try {
    localStorage.setItem(MASCOT_KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event("gomii:mascot"));
}

export default function Mascot() {
  const path = usePathname();
  const ai = useAiStatus();
  const flow = useTaskFlow();
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  const [tips, setTips] = useState<CoachTip[]>([]);
  const [bubble, setBubble] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [typed, setTyped] = useState(0);
  const [cheer, setCheer] = useState(false);
  const [asleep, setAsleep] = useState(false);
  const [voice, setVoice] = useState<VoiceMood>(null);
  const [start, setStart] = useState<{ mode: "listen" | "say" | "quiet"; text?: string; n: number }>({ mode: "quiet", n: 0 });
  const [hands, setHands] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const sprite = useRef<SVGSVGElement>(null);
  const lastActive = useRef(Date.now());
  const panel = useRef<HTMLDivElement>(null);
  const interests = useRef<string[]>([]);

  // On/off, from the You page switch.
  useEffect(() => {
    const sync = () => setOn(mascotEnabled());
    sync();
    window.addEventListener("gomii:mascot", sync);
    return () => window.removeEventListener("gomii:mascot", sync);
  }, []);

  // Load the model once the page has settled, whether or not Miimii is shown:
  // task creation and search use it too.
  useEffect(() => {
    const go = () => startAi();
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 6000 });
    else setTimeout(go, 3000);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/coach").catch(() => null);
    const data = res?.ok ? await res.json() : null;
    setLoading(false);
    if (!data) return;
    interests.current = data.interests ?? [];
    const dismissed = load<Record<string, number>>(DISMISS_KEY, {});
    let list: CoachTip[] = (data.tips as CoachTip[]).filter((t) => !(dismissed[t.id] && dismissed[t.id] > Date.now()));

    // Nudge suggestions towards what the player already enjoys.
    const rankable = list.filter((t) => t.task && ["ladder", "neglect", "unlock", "culture"].includes(t.kind));
    if (rankable.length > 1 && interests.current.length) {
      const scores = await rankByInterest(
        rankable.map((t) => ({ key: t.task!.key, title: t.task!.title, category: t.task!.category })),
        interests.current
      ).catch(() => new Map<string, number>());
      list = list
        .map((t) => (t.task && scores.has(t.task.key) ? { ...t, score: t.score + 0.18 * (scores.get(t.task.key) ?? 0) } : t))
        .sort((a, b) => b.score - a.score);
    }
    setTips(list);
  }, []);

  useEffect(() => {
    if (!on) return;
    refresh();
    const again = () => refresh();
    window.addEventListener("gomii:coach", again);
    return () => window.removeEventListener("gomii:coach", again);
  }, [on, refresh, path]);

  // Speak up about the most important new thing, at most once every few minutes.
  useEffect(() => {
    if (!on || open || tips.length === 0) return;
    const seen = load<string[]>(SEEN_KEY, []);
    const lastSpoke = Number(sessionStorage.getItem("gomii-gem-spoke") ?? 0);
    const fresh = tips.find((t) => t.score >= 0.6 && !seen.includes(t.id));
    const pageTip = PAGE_TIPS[path];
    const pageSeen = seen.includes(`page:${path}`);
    const say = fresh?.text ?? (pageTip && !pageSeen ? pageTip : null);
    if (!say || Date.now() - lastSpoke < 4 * 60_000) return;
    const t = setTimeout(() => {
      setAsleep(false);
      lastActive.current = Date.now();
      setBubble(say);
      sfx("chirp");
      sessionStorage.setItem("gomii-gem-spoke", String(Date.now()));
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, fresh ? fresh.id : `page:${path}`].slice(-200)));
      if (sprite.current && !reducedMotion())
        gsap.fromTo(sprite.current, { y: 8, scaleY: 0.85 }, { y: 0, scaleY: 1, duration: 0.7, ease: "elastic.out(1.3, 0.35)", clearProps: "transform" });
    }, 1800);
    const hide = setTimeout(() => setBubble(null), 1800 + say.length * TYPE_MS + 7000);
    return () => {
      clearTimeout(t);
      clearTimeout(hide);
    };
  }, [tips, on, open, path]);

  // Type the speech bubble out, so Miimii looks like it's talking.
  useEffect(() => {
    setTyped(0);
    if (!bubble) return;
    if (reducedMotion()) {
      setTyped(bubble.length);
      return;
    }
    const id = setInterval(() => {
      setTyped((n) => {
        if (n >= bubble.length) {
          clearInterval(id);
          return n;
        }
        return n + 1;
      });
    }, TYPE_MS);
    return () => clearInterval(id);
  }, [bubble]);

  // Encouraging quips from around the app (see lib/quips: they only come sometimes).
  useEffect(() => {
    if (!on) return;
    let hide: ReturnType<typeof setTimeout>;
    const say = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      if (!text || open) return;
      setAsleep(false);
      lastActive.current = Date.now();
      setBubble(text);
      sfx("chirp");
      if (btn.current) burstFrom(btn.current, { count: 10, size: 15, speed: 2.2 });
      if (sprite.current && !reducedMotion())
        gsap.fromTo(sprite.current, { y: 6, scaleY: 0.88 }, { y: 0, scaleY: 1, duration: 0.6, ease: "elastic.out(1.3, 0.35)", clearProps: "transform" });
      clearTimeout(hide);
      hide = setTimeout(() => setBubble((b) => (b === text ? null : b)), text.length * TYPE_MS + 3800);
    };
    window.addEventListener("gomii:quip", say);
    return () => {
      window.removeEventListener("gomii:quip", say);
      clearTimeout(hide);
    };
  }, [on, open]);

  // Now and then, say hi when the player switches section.
  const prevPath = useRef(path);
  useEffect(() => {
    if (prevPath.current === path) return;
    prevPath.current = path;
    if (on) quip("nav", { path });
  }, [path, on]);

  // Celebrate finished tasks.
  useEffect(() => {
    if (!on) return;
    let t: ReturnType<typeof setTimeout>;
    const party = () => {
      setAsleep(false);
      lastActive.current = Date.now();
      setCheer(true);
      clearTimeout(t);
      t = setTimeout(() => setCheer(false), 3200);
      if (btn.current) burstFrom(btn.current, { count: 24, size: 18, speed: 3.4 });
      sfx("chirp", 0.35);
      // Let the reward screen finish before saying anything.
      setTimeout(() => quip("done"), 2600);
    };
    window.addEventListener("gomii:cheer", party);
    return () => {
      window.removeEventListener("gomii:cheer", party);
      clearTimeout(t);
    };
  }, [on]);

  // Doze off when nobody is around; wake on any activity.
  useEffect(() => {
    if (!on) return;
    const wake = () => {
      lastActive.current = Date.now();
      setAsleep((was) => {
        if (was && sprite.current && !reducedMotion())
          gsap.fromTo(sprite.current, { y: 6, rotate: -10 }, { y: 0, rotate: 0, duration: 0.8, ease: "elastic.out(1.4, 0.3)", clearProps: "transform" });
        return false;
      });
    };
    const evs = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    evs.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    const id = setInterval(() => {
      if (Date.now() - lastActive.current > SLEEP_AFTER) setAsleep(true);
    }, 5000);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, wake));
      clearInterval(id);
    };
  }, [on]);

  useEffect(() => {
    if (open && panel.current) {
      gsap.fromTo(panel.current, { opacity: 0, y: 16, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.35, ease: "back.out(1.8)" });
      gsap.fromTo(panel.current.querySelectorAll(".gem-tip"), { opacity: 0, x: 14 }, { opacity: 1, x: 0, duration: 0.3, stagger: 0.05, delay: 0.08, clearProps: "all" });
    }
  }, [open]);

  // "Hey Miimii": opens the panel and acts on whatever came after the name.
  useEffect(() => {
    if (!on) return;
    const sync = () => setHands(wakeEnabled() && speechSupported());
    sync();
    window.addEventListener("gomii:wake", sync);
    const off = onWake((rest) => {
      setAsleep(false);
      lastActive.current = Date.now();
      setBubble(null);
      sfx("chirp");
      if (btn.current) {
        burstFrom(btn.current, { count: 22, size: 18, speed: 3.6 });
        shockwave(...centreOf(btn.current), { count: 22, speed: 5 });
      }
      setStart((s) => ({ mode: rest.length > 2 ? "say" : "listen", text: rest, n: s.n + 1 }));
      setOpen(true);
    });
    return () => {
      window.removeEventListener("gomii:wake", sync);
      off();
    };
  }, [on]);

  /** Tapping Miimii opens the panel and starts listening; tapping a speech bubble only opens it. */
  function toggle(mode: "listen" | "quiet" = "quiet") {
    setBubble(null);
    setStart((s) => ({ mode, n: s.n + 1 }));
    setOpen((o) => !o);
    sfx(open ? "close" : "open");
    if (!open && btn.current) burstFrom(btn.current, { count: 18, size: 17, speed: 3 });
    if (open) sfx("boop", 0.05);
  }

  function dismiss(tip: CoachTip) {
    const d = load<Record<string, number>>(DISMISS_KEY, {});
    d[tip.id] = Date.now() + 3 * 86_400_000; // quiet for three days
    localStorage.setItem(DISMISS_KEY, JSON.stringify(d));
    setTips((ts) => ts.filter((t) => t.id !== tip.id));
  }

  if (!on) return flow.ui;

  const pageTip = PAGE_TIPS[path];
  const talking = !!bubble && typed < bubble.length;
  const mood: WispMood = cheer
    ? "happy"
    : voice
      ? voice
      : talking
      ? "talk"
      : asleep && !open && !bubble
        ? "sleep"
        : loading || ai.status === "loading"
          ? "think"
          : "idle";
  const status =
    ai.status === "ready"
      ? "On-device AI ready"
      : ai.status === "loading"
        ? `Loading on-device AI${ai.progress.pct ? ` · ${ai.progress.pct}%` : "…"}`
        : ai.status === "off"
          ? "On-device AI off · using built-in rules"
          : "Built-in mode";

  return (
    <>
      {bubble && !open && (
        <button className="gem-bubble anim-pop" onClick={() => toggle()} data-sfx="none" aria-label={bubble}>
          <span aria-hidden="true">
            {bubble.slice(0, typed)}
            <span style={{ visibility: "hidden" }}>{bubble.slice(typed)}</span>
          </span>
        </button>
      )}

      {open && (
        <div className="gem-panel" ref={panel} role="dialog" aria-label="Miimii, your coach">
          <div className="spread" style={{ marginBottom: 10 }}>
            <div className="row" style={{ gap: 8 }}>
              <WispSprite mood={mood === "sleep" ? "idle" : mood} size={40} />
              <div>
                <b>Miimii</b>
                <div className="faint" style={{ fontSize: 12 }}>{status}</div>
              </div>
            </div>
            <button className="icon-btn" style={{ width: 34, height: 34 }} onClick={() => toggle()} aria-label="Close" data-sfx="none">
              <Icon name="close" size={16} />
            </button>
          </div>

          <VoiceDesk key={start.n} start={start} onMood={setVoice} onDone={flow.complete} onClose={() => setOpen(false)} />

          {pageTip && <p className="gem-page">{pageTip}</p>}

          {loading && tips.length === 0 && <p className="faint" style={{ fontSize: 14 }}>Thinking…</p>}

          <div className="gem-tips">
            {tips.slice(0, 6).map((tip) => (
              <div className="gem-tip" key={tip.id}>
                <p>{tip.text}</p>
                {tip.task && (
                  <button className="gem-task" onClick={() => flow.open(tip.task!)} data-sfx="none">
                    <Diamond size={40} variant="tint" tint="var(--special)">
                      <Emoji name={tip.task.icon} size={20} />
                    </Diamond>
                    <span>
                      <span className="gem-task-title">{tip.task.title}</span>
                      <span className="row" style={{ gap: 8 }}>
                        {STATS.filter((s) => (tip.task!.stats[s.key] ?? 0) > 0).map((s) => (
                          <span key={s.key} className="gain" style={{ ["--c" as string]: s.colour, fontSize: 11.5 }}>
                            +{tip.task!.stats[s.key]} {s.key}
                          </span>
                        ))}
                      </span>
                    </span>
                  </button>
                )}
                <div className="row" style={{ gap: 4 }}>
                  {tip.href && (
                    <Link href={tip.href} className="btn btn--quiet btn--sm" onClick={() => setOpen(false)}>
                      Go
                    </Link>
                  )}
                  {tip.kind !== "rest" && (
                    <button className="btn btn--quiet btn--sm" onClick={() => dismiss(tip)} data-sfx="close">
                      Not now
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <button ref={btn} className="gem wisp-host" onClick={() => toggle("listen")} aria-label="Talk to Miimii" aria-expanded={open} data-sfx="none">
        <WispSprite ref={sprite} mood={mood} size={72} track={!open} />
        {hands && !open && <span className="gem-ear" title="Listening for “Hey Miimii”" />}
      </button>

      {flow.ui}
    </>
  );
}
