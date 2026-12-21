"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import Ambient from "./Ambient";
import Diamond from "./Diamond";
import { burst, centreOf, reducedMotion, shockwave, shower, stream } from "@/lib/fx";
import { sfx } from "@/lib/sound";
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

/** Results screen: big diamond, a counting score, and the gains laid out as a cluster. */
export default function RewardOverlay({ reward, onClose: close }: { reward: Reward; onClose: () => void }) {
  // On the way out, the XP flies up to your level badge.
  function onClose() {
    const from = root.current?.querySelector(".cluster .c-big");
    const home = document.querySelector(".topbar .dia, .avatar");
    if (from && home) {
      const to = centreOf(home);
      stream(centreOf(from), to, { count: 22, spread: 70, size: 17 });
      setTimeout(() => burst(to[0], to[1], { count: 14, size: 17, speed: 2.6 }), 760);
    }
    close();
  }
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

      // Sound and light, timed to the animation.
      const big = reward.kind === "goal" ? "goal" : "complete";
      sfx(big);
      sfx("count", 380);
      sfx(reward.bonus ? "bonus" : "coin", 1300);
      if (levelUp) sfx("levelup", reward.bonus ? 2100 : 1650);

      const centre = () => {
        const d = root.current?.querySelector(".reward-main > .dia");
        const r = d?.getBoundingClientRect();
        return r ? [r.left + r.width / 2, r.top + r.height / 2] : [innerWidth / 2, innerHeight / 3];
      };
      setTimeout(() => {
        const [x, y] = centre();
        burst(x, y, { count: 40, size: 24, speed: 6, life: 70, hot: true, spread: 60 });
        burst(x, y, { count: 10, size: 40, speed: 3, life: 90, hot: true, spread: 80 });
        shockwave(x, y, { count: 34, speed: 9, size: 16, life: 44, hot: true, spread: 40 });
        if (levelUp || reward.bonus || reward.kind === "goal") shower({ count: 60, hot: true });
      }, 120);
      // The gains light up one by one, each in its own colour.
      slots.forEach((_, i) =>
        setTimeout(() => {
          const d = root.current?.querySelector(`.cluster .${CLUSTER_SLOTS[i]}`);
          if (!d) return;
          const [x, y] = centreOf(d);
          burst(x, y, { count: 8, size: 18, speed: 2.6, life: 46, hot: true, spread: 24 });
        }, 620 + i * 80)
      );
      if (levelUp) {
        setTimeout(() => {
          const [x, y] = centre();
          shockwave(x, y, { count: 40, speed: 12, size: 20, life: 50, hot: true, spread: 50, colors: ["#ffe38a", "#ffb86b"] });
          burst(x, y, { count: 60, size: 26, speed: 7.5, life: 90, hot: true, spread: 70, colors: ["#ffe38a", "#ffb86b", "#b49cff"] });
        }, reward.bonus ? 2150 : 1700);
      }
      // A little weight: the card jolts when the hit lands.
      if (!reducedMotion()) {
        gsap.fromTo(".reward-card", { x: -7, y: 4 }, { x: 0, y: 0, duration: 0.5, ease: "elastic.out(1.2, 0.25)", delay: 0.12 });
      }
    }, root);
    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        <Ambient fixed={false} dark scene="drifters" intensity={0.8} />
      </div>

      <div className="reward-card" onClick={(e) => e.stopPropagation()}>
        <div className="reward-main">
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
          <button className="dia dia--dark dbtn" onClick={onClose} autoFocus data-sfx="close">
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
