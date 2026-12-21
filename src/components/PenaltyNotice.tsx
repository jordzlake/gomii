"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import Diamond from "./Diamond";
import Emoji from "./Emoji";
import { STATS } from "@/lib/stats";
import { sfx } from "@/lib/sound";

export type ClientPenalty = {
  id: string;
  title: string;
  repeat: string;
  missed: number;
  xp: number;
  stats: Record<string, number>;
};

const UNIT: Record<string, [string, string]> = {
  daily: ["day", "days"],
  weekly: ["week", "weeks"],
  monthly: ["month", "months"],
  yearly: ["year", "years"],
};

/** Shown once after routines were missed: what was lost, and why. */
export default function PenaltyNotice({ items }: { items: ClientPenalty[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const totalXp = items.reduce((n, p) => n + p.xp, 0);

  useEffect(() => {
    sfx("error", 400);
    // The jolt goes on an inner element, so it never fights the page's entrance animation.
    if (inner.current) gsap.fromTo(inner.current, { x: -10 }, { x: 0, duration: 0.6, ease: "elastic.out(1.2, 0.3)", delay: 0.45, clearProps: "transform" });
  }, []);

  async function dismiss() {
    if (ref.current) await gsap.to(ref.current, { opacity: 0, y: -12, height: 0, marginTop: 0, paddingTop: 0, paddingBottom: 0, duration: 0.35, ease: "power2.in" });
    setOpen(false);
    await fetch("/api/penalties", { method: "PATCH" });
    router.refresh();
  }

  if (!open || items.length === 0) return null;

  return (
    <div className="panel penalty" ref={ref} role="status">
      <div className="row" ref={inner} style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
        <Diamond size={64} variant="tint" tint="var(--hard)">
          <Emoji name="hourglass" size={30} animated />
        </Diamond>
        <div style={{ minWidth: 0, flex: 1 }}>
          <b>Missed routines cost you {totalXp} XP</b>
          <div className="muted" style={{ fontSize: 14 }}>Your level is safe. Pick them back up today.</div>
          <div className="stack" style={{ gap: 6, marginTop: 10 }}>
            {items.map((p) => {
              const [one, many] = UNIT[p.repeat] ?? ["time", "times"];
              return (
                <div key={p.id} className="penalty-row">
                  <span>
                    <b>{p.title}</b>
                    <small>
                      Missed {p.missed} {p.missed === 1 ? one : many}
                    </small>
                  </span>
                  <span className="chip-row" style={{ justifyContent: "flex-end" }}>
                    <span className="gain" style={{ ["--c" as string]: "var(--hard)" }}>−{p.xp} XP</span>
                    {STATS.filter((s) => (p.stats[s.key] ?? 0) > 0).map((s) => (
                      <span key={s.key} className="gain" style={{ ["--c" as string]: s.colour }}>
                        −{p.stats[s.key]} {s.key}
                      </span>
                    ))}
                  </span>
                </div>
              );
            })}
          </div>
          <button className="btn btn--sm" style={{ marginTop: 12 }} onClick={dismiss} data-sfx="close">
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
