"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import TaskCard from "./TaskCard";
import Icon from "./Icons";
import Meter from "./Meter";
import { useTaskFlow } from "./useTaskFlow";
import { sfx } from "@/lib/sound";
import { burstFrom } from "@/lib/fx";
import type { ClientTask } from "@/lib/taskMeta";

export default function DrawDeck({
  cards,
  swaps,
  freeSwaps,
  swapCost,
  bonusClaimed,
  bonusXp,
}: {
  cards: ClientTask[];
  swaps: number;
  freeSwaps: number;
  swapCost: number;
  bonusClaimed: boolean;
  bonusXp: number;
}) {
  const router = useRouter();
  const deck = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [shuffling, setShuffling] = useState(false);
  const flow = useTaskFlow();
  const signature = cards.map((c) => c.key).join("|");
  const dealt = useRef<string>("");

  const done = cards.filter((c) => c.done).length;
  const freeLeft = Math.max(0, freeSwaps - swaps);

  // Deal animation whenever the hand changes. Cards that were already there stay put.
  useEffect(() => {
    if (!deck.current) return;
    const before = new Set(dealt.current.split("|"));
    const fresh = Array.from(deck.current.querySelectorAll<HTMLElement>(".card")).filter(
      (el) => !before.has(el.dataset.key ?? "")
    );
    dealt.current = signature;
    if (fresh.length === 0) return;
    sfx("deal");
    gsap.fromTo(
      fresh,
      { opacity: 0, y: -40, rotate: -30, scale: 0.6 },
      {
        opacity: 1,
        y: 0,
        rotate: 0,
        scale: 1,
        duration: 0.7,
        stagger: 0.09,
        ease: "back.out(1.5)",
        clearProps: "transform,opacity",
      }
    );
    // Each card lands with a soft puff.
    fresh.forEach((el, i) => setTimeout(() => burstFrom(el, { count: 6, size: 18, speed: 1.4, life: 44 }), 380 + i * 90));
  }, [signature]);

  function onScroll() {
    const el = deck.current;
    if (!el || window.innerWidth >= 760) return;
    const w = el.querySelector<HTMLElement>(".card")?.offsetWidth ?? 1;
    setActive(Math.round(el.scrollLeft / w));
  }

  async function shuffle() {
    if (!deck.current) return;
    setShuffling(true);
    sfx("sweep");
    const leaving = Array.from(deck.current.querySelectorAll<HTMLElement>(".card:not(.card--done)"));
    await gsap.to(leaving, { opacity: 0, scale: 0.6, rotate: 30, y: 30, duration: 0.3, stagger: 0.05, ease: "power2.in" });
    const res = await fetch("/api/draw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "shuffle" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      sfx("error");
      gsap.to(leaving, { opacity: 1, scale: 1, rotate: 0, y: 0, duration: 0.3, clearProps: "all" });
      flow.setToast(data.error ?? "Could not shuffle.");
    } else {
      flow.setToast(data.spent ? `Reshuffled for ${data.spent} coins` : "Fresh hand dealt");
      router.refresh();
    }
    setShuffling(false);
  }

  return (
    <div className="deck-wrap">
      <div className="deck" ref={deck} onScroll={onScroll}>
        {cards.map((c, i) => (
          <TaskCard key={c.key} task={c} index={i} onOpen={flow.open} />
        ))}
      </div>

      <div className="deck-dots" aria-hidden="true">
        {cards.map((c, i) => (
          <i key={c.key} className={i === active ? "on" : ""} />
        ))}
      </div>

      <div className="deck-bar">
        <div className="deck-progress">
          <div className="spread">
            <span className="label">
              {done}/{cards.length} cleared
            </span>
            <span className="label" style={{ color: bonusClaimed ? "var(--good)" : "var(--normal)" }}>
              {bonusClaimed ? "Bonus earned" : `Clear all · +${bonusXp} XP`}
            </span>
          </div>
          <Meter value={done} max={cards.length || 1} colour={bonusClaimed ? "var(--good)" : "var(--normal)"} />
        </div>
        <button className="btn btn--ghost btn--sm" onClick={shuffle} disabled={shuffling || done === cards.length} data-sfx="none">
          <Icon name="shuffle" size={16} />
          {freeLeft > 0 ? `Shuffle · ${freeLeft} free` : `Shuffle · ${swapCost} coins`}
        </button>
      </div>

      {flow.ui}
    </div>
  );
}

