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
import { burstFrom } from "@/lib/fx";

// Gem: a small coach that lives in the corner. It gathers suggestions from the
// coach rules (/api/coach), re-orders them by what you tend to enjoy using the
// on-device model, and speaks up now and then. Toggle it on the You page.

const MASCOT_KEY = "gomii-mascot";
const DISMISS_KEY = "gomii-gem-dismissed";
const SEEN_KEY = "gomii-gem-seen";
const GEM = "1f916";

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
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const interests = useRef<string[]>([]);

  // On/off, from the You page switch.
  useEffect(() => {
    const sync = () => setOn(mascotEnabled());
    sync();
    window.addEventListener("gomii:mascot", sync);
    return () => window.removeEventListener("gomii:mascot", sync);
  }, []);

  // Load the model once the page has settled, whether or not Gem is shown:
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
      setBubble(say);
      sfx("hover");
      sessionStorage.setItem("gomii-gem-spoke", String(Date.now()));
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, fresh ? fresh.id : `page:${path}`].slice(-200)));
      if (btn.current) gsap.fromTo(btn.current, { rotate: -12 }, { rotate: 0, duration: 0.8, ease: "elastic.out(1.4, 0.3)" });
    }, 1800);
    const hide = setTimeout(() => setBubble(null), 1800 + 8000);
    return () => {
      clearTimeout(t);
      clearTimeout(hide);
    };
  }, [tips, on, open, path]);

  useEffect(() => {
    if (open && panel.current) {
      gsap.fromTo(panel.current, { opacity: 0, y: 16, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.35, ease: "back.out(1.8)" });
      gsap.fromTo(panel.current.querySelectorAll(".gem-tip"), { opacity: 0, x: 14 }, { opacity: 1, x: 0, duration: 0.3, stagger: 0.05, delay: 0.08, clearProps: "all" });
    }
  }, [open]);

  function toggle() {
    setBubble(null);
    setOpen((o) => !o);
    sfx(open ? "close" : "open");
    if (!open && btn.current) burstFrom(btn.current, { count: 8, size: 14, speed: 1.6 });
  }

  function dismiss(tip: CoachTip) {
    const d = load<Record<string, number>>(DISMISS_KEY, {});
    d[tip.id] = Date.now() + 3 * 86_400_000; // quiet for three days
    localStorage.setItem(DISMISS_KEY, JSON.stringify(d));
    setTips((ts) => ts.filter((t) => t.id !== tip.id));
  }

  if (!on) return flow.ui;

  const pageTip = PAGE_TIPS[path];
  const count = tips.filter((t) => t.score >= 0.6).length;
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
        <button className="gem-bubble anim-pop" onClick={toggle} data-sfx="none">
          {bubble}
        </button>
      )}

      {open && (
        <div className="gem-panel" ref={panel} role="dialog" aria-label="Gem, your coach">
          <div className="spread" style={{ marginBottom: 10 }}>
            <div className="row" style={{ gap: 8 }}>
              <Emoji code={GEM} size={26} animated />
              <div>
                <b>Gem</b>
                <div className="faint" style={{ fontSize: 12 }}>{status}</div>
              </div>
            </div>
            <button className="icon-btn" style={{ width: 34, height: 34 }} onClick={toggle} aria-label="Close" data-sfx="none">
              <Icon name="close" size={16} />
            </button>
          </div>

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

      <button ref={btn} className="gem" onClick={toggle} aria-label={`Gem, your coach${count ? `: ${count} suggestions` : ""}`} aria-expanded={open} data-sfx="none">
        <Diamond size={62} variant="tint" tint="var(--special)">
          <Emoji code={GEM} size={30} animated />
        </Diamond>
        {count > 0 && !open && <span className="badge gem-badge">{count > 9 ? "9+" : count}</span>}
        {ai.status === "loading" && <span className="gem-think" aria-hidden="true" />}
      </button>

      {flow.ui}
    </>
  );
}
