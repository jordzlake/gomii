"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { burst, reducedMotion, wisp } from "@/lib/fx";

/** A thin progress line with a diamond at the tip. Fills with a trail of wisps. */
export default function Meter({
  value,
  max,
  colour = "var(--easy)",
  slim = false,
  dark = false,
}: {
  value: number;
  max: number;
  colour?: string;
  slim?: boolean;
  dark?: boolean;
}) {
  const pct = Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));
  const bar = useRef<HTMLElement>(null);
  const shown = useRef(0);

  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    if (reducedMotion()) {
      el.style.width = `${pct}%`;
      shown.current = pct;
      return;
    }
    const o = { v: shown.current };
    let frame = 0;
    const tw = gsap.to(o, {
      v: pct,
      duration: 1.2,
      ease: "power3.out",
      delay: 0.15,
      onUpdate: () => {
        el.style.width = `${o.v}%`;
        shown.current = o.v;
        // Wisps only on bars big enough to see them, and only while moving.
        if (++frame % (slim ? 4 : 2) === 0 && Math.abs(pct - o.v) > 0.5) {
          const r = el.getBoundingClientRect();
          if (r.width > 4 && r.top > 0 && r.top < innerHeight) wisp(r.right, r.top + r.height / 2, { size: slim ? 9 : 13, life: 40, hot: dark || undefined });
        }
      },
      onComplete: () => {
        // Filling up completely is worth a pop.
        if (pct < 100) return;
        const r = el.getBoundingClientRect();
        if (r.width > 4 && r.top > 0 && r.top < innerHeight) burst(r.right, r.top + r.height / 2, { count: 16, size: 15, speed: 2.8, hot: dark || undefined });
      },
    });
    return () => {
      tw.kill();
    };
  }, [pct, slim, dark]);

  return (
    <div
      className={["meter", slim ? "meter--slim" : "", dark ? "meter--dark" : ""].join(" ")}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      style={{ ["--fill" as string]: colour }}
    >
      <i ref={bar} />
    </div>
  );
}
