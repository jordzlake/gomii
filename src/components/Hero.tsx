"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import Diamond from "./Diamond";
import Meter from "./Meter";
import Ticker from "./Ticker";
import { burstFrom } from "@/lib/fx";
import { sfx } from "@/lib/sound";
import { scoreDigits, xpForNextLevel } from "@/lib/stats";

function partOfDay(h: number) {
  if (h < 5) return "Late night";
  if (h < 12) return "Morning";
  if (h < 17) return "Afternoon";
  if (h < 21) return "Evening";
  return "Night";
}

// Today's rank, from how many tasks you've finished today (any task counts).
const RANKS = [
  { letter: "D", from: 0, colour: "#a8abc8" },
  { letter: "C", from: 2, colour: "#5fc8ef" },
  { letter: "B", from: 4, colour: "#56c477" },
  { letter: "A", from: 6, colour: "#f5ad47" },
  { letter: "S", from: 8, colour: "#ffd84d" },
];

export function rankFor(done: number) {
  let i = 0;
  while (i + 1 < RANKS.length && done >= RANKS[i + 1].from) i++;
  return { ...RANKS[i], next: RANKS[i + 1] ?? null };
}

export default function Hero({
  name,
  tint,
  level,
  xp,
  totalXp,
  streak,
  coins,
  doneToday,
  drawDone,
  drawSize,
  completedCount,
  weekCount,
}: {
  name: string;
  tint: string;
  level: number;
  xp: number;
  totalXp: number;
  streak: number;
  coins: number;
  doneToday: number;
  drawDone: number;
  drawSize: number;
  completedCount: number;
  weekCount: number;
}) {
  const root = useRef<HTMLElement>(null);
  const [score, setScore] = useState(0);
  const [when, setWhen] = useState("");
  const need = xpForNextLevel(level);
  const rank = rankFor(doneToday);
  const toNext = rank.next ? rank.next.from - doneToday : 0;
  const shownRank = useRef(rank.letter);

  // Ranking up: the letter slams in with a flash of light.
  useEffect(() => {
    if (shownRank.current === rank.letter) return;
    shownRank.current = rank.letter;
    const el = root.current?.querySelector<HTMLElement>(".rank-letter");
    if (!el) return;
    gsap.fromTo(el, { scale: 2.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.7, ease: "back.out(2.2)", delay: 0.3, clearProps: "transform,opacity" });
    setTimeout(() => {
      burstFrom(el, { count: 26, size: 22, speed: 4, life: 60, colors: [rank.colour, "#ffffff", "#ffe38a"] });
      sfx("bonus");
    }, 450);
  }, [rank.letter, rank.colour]);

  useEffect(() => {
    const now = new Date();
    setWhen(`${now.toLocaleDateString(undefined, { weekday: "long" })} · ${partOfDay(now.getHours())}`);

    const ctx = gsap.context(() => {
      gsap.from(".cluster > .dia", {
        scale: 0,
        opacity: 0,
        duration: 0.55,
        stagger: 0.06,
        ease: "back.out(1.8)",
        delay: 0.15,
        clearProps: "transform,opacity",
      });
      const counter = { v: 0 };
      gsap.to(counter, { v: totalXp, duration: 1.4, ease: "power3.out", delay: 0.2, onUpdate: () => setScore(counter.v) });
    }, root);
    return () => ctx.revert();
  }, [totalXp]);

  return (
    <section className="hero" ref={root} style={{ ["--tint" as string]: tint }}>
      <div className="hero-art" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>

      <div>
        <div className="label hero-when">{when || "\u00a0"}</div>
        <div className="hero-greet">
          Ready, <b>{name}</b>?
        </div>
        <div className="score">
          <span className="label">Score</span>
          <span className="score-num num">{scoreDigits(score)}</span>
        </div>
        <div className="xp">
          <Meter value={xp} max={need} colour="var(--easy)" />
          <div className="xp-legend">
            <span>
              {xp} / {need} XP
            </span>
            <span>{level >= 100 ? "Max level" : `${need - xp} to level ${level + 1}`}</span>
          </div>
        </div>
      </div>

      <div className="cluster" aria-label="Today at a glance">
        <Diamond variant="dark" className="c-a" title="Streak">
          <span className="dia-num" style={{ color: "var(--gold)" }}>
            <Ticker value={streak} />
            <small>Streak</small>
          </span>
        </Diamond>
        <Diamond variant="dark" className="c-b" title="Done today">
          <span className="dia-num" style={{ color: "var(--normal)" }}>
            <Ticker value={doneToday} />
            <small>Today</small>
          </span>
        </Diamond>
        <Diamond variant="dark" className="c-c" title="Coins">
          <span className="dia-num" style={{ color: "var(--combo)" }}>
            <Ticker value={coins} />
            <small>Coins</small>
          </span>
        </Diamond>
        <Diamond variant="dark" className="c-d" title="All time">
          <span className="dia-num" style={{ color: "#5fc8ef" }}>
            <Ticker value={completedCount} />
            <small>Done</small>
          </span>
        </Diamond>
        <Diamond variant="dark" className="c-e" title="Tasks finished this week">
          <span className="dia-num" style={{ color: "#ff6b73" }}>
            <Ticker value={weekCount} />
            <small>Week</small>
          </span>
        </Diamond>
        <Diamond variant="dark" className="c-big" title="Today's rank: finish more tasks to climb from D to S">
          <span className="ribbon">
            <b>{String(level).padStart(2, "0")}</b>
            <small>LV</small>
          </span>
          <span className="dia-num">
            <span className="rank-letter" style={{ color: rank.colour, display: "inline-block" }}>
              {rank.letter}
            </span>
            <small>{rank.next ? `${toNext} to ${rank.next.letter}` : "Top rank"}</small>
          </span>
        </Diamond>
      </div>
    </section>
  );
}
