"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import Diamond from "./Diamond";
import Emoji from "./Emoji";
import { STATS, StatKey, scoreDigits } from "@/lib/stats";
import type { IconName } from "@/data/emoji";

export type Reward = {
  title: string;
  icon?: IconName;
  stats: Partial<Record<StatKey, number>>;
  xp: number;
  coins: number;
  levelsGained: number;
  level: number;
  streak: number;
  totalXp?: number;
  bonus?: { xp: number; coins: number } | null;
  kind: "task" | "goal";
};

const CLUSTER_SLOTS = ["c-a", "c-b", "c-c", "c-d", "c-e"];
const BURST_COLOURS = ["var(--easy)", "var(--gold)", "var(--combo)", "var(--hard)", "var(--special)", "#fff"];

/** Results screen: big diamond, a counting score, and the gains laid out as a cluster. */
export default function RewardOverlay({ reward, onClose }: { reward: Reward; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const end = reward.totalXp ?? reward.xp;
  const [score, setScore] = useState(Math.max(0, end - reward.xp));

  const levelUp = reward.levelsGained > 0;
  const hero: IconName = levelUp ? "trophy" : reward.kind === "goal" ? "mountain" : reward.bonus ? "confetti" : "celebrate";

  const gains = STATS.filter((s) => (reward.stats[s.key] ?? 0) > 0).map((s) => ({
    key: s.key,
    value: `+${reward.stats[s.key]}`,
    label: s.key,
    colour: s.colour,
  }));
  const extras = [
    { key: "coins", value: `+${reward.coins}`, label: "Coins", colour: "var(--gold)" },
    { key: "streak", value: String(reward.streak), label: "Streak", colour: "var(--normal)" },
  ];
  const slots = [...gains, ...extras].slice(0, 5);

  useEffect(() => {
    const ctx = gsap.context(() => {
      const tl = gsap.timeline();
      tl.from(".reward-main > .dia", { scale: 0.4, rotate: -90, opacity: 0, duration: 0.7, ease: "back.out(1.6)" })
        .from(".reward-main > :not(.dia)", { y: 16, opacity: 0, stagger: 0.06, duration: 0.4, ease: "power3.out" }, "-=0.35")
        .fromTo(
          ".cluster > .dia",
          { scale: 0, opacity: 0 },
          { scale: 1, opacity: 1, stagger: 0.07, duration: 0.45, ease: "back.out(2)", clearProps: "transform,opacity" },
          "-=0.3"
        )
        .from(".reward-actions", { opacity: 0, y: 10, duration: 0.3 }, "-=0.1");

      const counter = { v: Math.max(0, end - reward.xp) };
      tl.to(counter, { v: end, duration: 1.2, ease: "power2.out", onUpdate: () => setScore(counter.v) }, 0.35);

      // A burst of small diamonds from behind the main one.
      gsap.utils.toArray<HTMLElement>(".burst i").forEach((el, i) => {
        const angle = (i / 18) * Math.PI * 2;
        const dist = 120 + Math.random() * 120;
        gsap.fromTo(
          el,
          { x: 0, y: 0, opacity: 1, scale: 1 },
          {
            x: Math.cos(angle) * dist,
            y: Math.sin(angle) * dist,
            opacity: 0,
            scale: 0.3,
            rotate: 180,
            duration: 1.1 + Math.random() * 0.5,
            ease: "power3.out",
            delay: 0.2,
          }
        );
      });
    }, root);
    return () => ctx.revert();
  }, [end, reward.xp]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => (e.key === "Escape" || e.key === "Enter") && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="reward" ref={root} role="dialog" aria-modal="true" aria-label="Reward" onClick={onClose}>
      <div className="reward-art" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>

      <div className="reward-card" onClick={(e) => e.stopPropagation()}>
        <div className="reward-main">
          <div className="burst" aria-hidden="true">
            {Array.from({ length: 18 }, (_, i) => (
              <i key={i} style={{ background: BURST_COLOURS[i % BURST_COLOURS.length] }} />
            ))}
          </div>
          <Diamond size={176} variant="dark">
            <Emoji name={hero} size={88} animated />
          </Diamond>
          <span className="label reward-kind">{reward.kind === "goal" ? "Goal complete" : "Clear"}</span>
          <div className="reward-title">{reward.title}</div>
          {reward.bonus && (
            <span className="reward-bonus">
              Daily deck cleared · +{reward.bonus.xp} XP · +{reward.bonus.coins} coins
            </span>
          )}
          <span className="label reward-kind" style={{ marginTop: 14 }}>
            Total score
          </span>
          <div className="reward-score num">{scoreDigits(score)}</div>
          <div className="reward-best">{levelUp ? `Level ${reward.level} reached!` : ""}</div>
        </div>

        <div className="cluster">
          {CLUSTER_SLOTS.map((slot, i) => {
            const s = slots[i];
            return (
              <Diamond key={slot} variant="dark" className={slot}>
                {s ? (
                  <span className="dia-num" style={{ color: s.colour }}>
                    {s.value}
                    <small>{s.label}</small>
                  </span>
                ) : null}
              </Diamond>
            );
          })}
          <Diamond variant="dark" className="c-big">
            <span className="dia-num">
              +{reward.xp}
              <small>XP</small>
            </span>
          </Diamond>
        </div>

        <div className="reward-actions">
          <button className="dia dia--dark dbtn" onClick={onClose} autoFocus>
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
