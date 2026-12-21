"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import Diamond from "./Diamond";
import Meter from "./Meter";
import { STATS, StatKey, scoreDigits, xpForNextLevel } from "@/lib/stats";

function partOfDay(h: number) {
  if (h < 5) return "Late night";
  if (h < 12) return "Morning";
  if (h < 17) return "Afternoon";
  if (h < 21) return "Evening";
  return "Night";
}

const GRADES = ["–", "D", "C", "B", "A", "S"];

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
  focus,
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
  focus: StatKey;
}) {
  const root = useRef<HTMLElement>(null);
  const [score, setScore] = useState(0);
  const [when, setWhen] = useState("");
  const need = xpForNextLevel(level);
  const grade = GRADES[Math.round((drawDone / Math.max(1, drawSize)) * 5)];
  const focusStat = STATS.find((s) => s.key === focus)!;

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
            {streak}
            <small>Streak</small>
          </span>
        </Diamond>
        <Diamond variant="dark" className="c-b" title="Done today">
          <span className="dia-num" style={{ color: "var(--normal)" }}>
            {doneToday}
            <small>Today</small>
          </span>
        </Diamond>
        <Diamond variant="dark" className="c-c" title="Coins">
          <span className="dia-num" style={{ color: "var(--combo)" }}>
            {coins}
            <small>Coins</small>
          </span>
        </Diamond>
        <Diamond variant="dark" className="c-d" title="All time">
          <span className="dia-num" style={{ color: "#5fc8ef" }}>
            {completedCount}
            <small>Done</small>
          </span>
        </Diamond>
        <Diamond variant="dark" className="c-e" title={`Focus: ${focusStat.name}`}>
          <span className="dia-num" style={{ color: "#ff6b73", fontSize: 19 }}>
            {focus}
            <small>Focus</small>
          </span>
        </Diamond>
        <Diamond variant="dark" className="c-big" title="Today's grade">
          <span className="ribbon">
            <b>{String(level).padStart(2, "0")}</b>
            <small>LV</small>
          </span>
          <span className="dia-num">
            {grade}
            <small>Today</small>
          </span>
        </Diamond>
      </div>
    </section>
  );
}
