"use client";

import { forwardRef, useEffect, useId, useRef } from "react";
import { reducedMotion } from "@/lib/fx";

// Miimii: a small glowing spirit, drawn in SVG and animated with CSS so it keeps
// moving even while the page is busy. The parent picks its mood.

export type WispMood = "idle" | "talk" | "happy" | "think" | "sleep" | "listen";

type Props = {
  mood?: WispMood;
  size?: number;
  /** Pupils follow the pointer. Only one Miimii on screen should do this. */
  track?: boolean;
};

const WispSprite = forwardRef<SVGSVGElement, Props>(function WispSprite({ mood = "idle", size = 64, track = false }, ref) {
  const uid = useId().replace(/:/g, "");
  const eyes = useRef<SVGGElement>(null);

  useEffect(() => {
    if (!track || reducedMotion()) return;
    let frame = 0;
    let px = 0;
    let py = 0;
    const move = (e: PointerEvent) => {
      px = e.clientX;
      py = e.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const g = eyes.current;
        if (!g) return;
        const r = g.getBoundingClientRect();
        const dx = px - (r.left + r.width / 2);
        const dy = py - (r.top + r.height / 2);
        const d = Math.hypot(dx, dy) || 1;
        const k = Math.min(1, d / 240);
        g.style.transform = `translate(${((dx / d) * 2.6 * k).toFixed(2)}px, ${((dy / d) * 2.2 * k).toFixed(2)}px)`;
      });
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
    };
  }, [track]);

  return (
    <svg ref={ref} className={`wisp wisp--${mood}`} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <radialGradient id={`wa${uid}`}>
          <stop offset="0" stopColor="var(--wisp-glow)" stopOpacity="0.55" />
          <stop offset="0.55" stopColor="var(--wisp-glow)" stopOpacity="0.18" />
          <stop offset="1" stopColor="var(--wisp-glow)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`wb${uid}`} cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stopColor="var(--wisp-hi)" />
          <stop offset="0.6" stopColor="var(--wisp-body)" />
          <stop offset="1" stopColor="var(--wisp-edge)" />
        </radialGradient>
      </defs>

      <circle className="wisp-aura" cx="60" cy="60" r="58" fill={`url(#wa${uid})`} />

      <g className="wisp-motes">
        <circle className="wisp-mote" cx="22" cy="80" r="2.4" />
        <circle className="wisp-mote" cx="98" cy="70" r="1.8" />
        <circle className="wisp-mote" cx="88" cy="26" r="2" />
      </g>

      <g className="wisp-body">
        <path className="wisp-tail" d="M33 66 Q32 92 46 100 Q52 104 56 98 Q60 108 66 100 Q72 106 78 96 Q88 86 87 66 Z" fill={`url(#wb${uid})`} />
        <circle cx="60" cy="58" r="29" fill={`url(#wb${uid})`} />
        <ellipse className="wisp-shine" cx="49" cy="44" rx="7" ry="5" fill="var(--wisp-hi)" opacity="0.9" transform="rotate(-25 49 44)" />

        <ellipse className="wisp-cheek" cx="43" cy="68" rx="6" ry="3.5" />
        <ellipse className="wisp-cheek" cx="77" cy="68" rx="6" ry="3.5" />

        <g className="wisp-eyes" ref={eyes}>
          <g className="wisp-open">
            <ellipse cx="49" cy="59" rx="4.6" ry="5.8" fill="var(--wisp-ink)" />
            <ellipse cx="71" cy="59" rx="4.6" ry="5.8" fill="var(--wisp-ink)" />
            <circle cx="50.6" cy="56.8" r="1.6" fill="#fff" />
            <circle cx="72.6" cy="56.8" r="1.6" fill="#fff" />
          </g>
        </g>
        <g className="wisp-joy" stroke="var(--wisp-ink)" strokeWidth="3" fill="none" strokeLinecap="round">
          <path d="M44 61 q5 -8 10 0" />
          <path d="M66 61 q5 -8 10 0" />
        </g>
        <g className="wisp-shut" stroke="var(--wisp-ink)" strokeWidth="2.6" fill="none" strokeLinecap="round">
          <path d="M44 59 q5 4 10 0" />
          <path d="M66 59 q5 4 10 0" />
        </g>

        <path className="wisp-mouth" d="M55 67 q5 5 10 0" stroke="var(--wisp-ink)" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <ellipse className="wisp-o" cx="60" cy="69" rx="3.2" ry="3.6" fill="var(--wisp-ink)" />
      </g>

      <g className="wisp-waves" fill="none" stroke="var(--wisp-glow)" strokeWidth="3" strokeLinecap="round">
        <path d="M24 46 q-8 12 0 24" />
        <path d="M14 40 q-12 18 0 36" />
        <path d="M96 46 q8 12 0 24" />
        <path d="M106 40 q12 18 0 36" />
      </g>
      <g className="wisp-dots" fill="var(--wisp-ink)">
        <circle cx="30" cy="30" r="3" />
        <circle cx="21" cy="22" r="3" />
        <circle cx="12" cy="14" r="3" />
      </g>
      <g className="wisp-z" fill="var(--wisp-ink)" fontFamily="var(--font-display, sans-serif)" fontWeight="800">
        <text x="24" y="34" fontSize="13">z</text>
        <text x="12" y="20" fontSize="10">z</text>
      </g>
    </svg>
  );
});

export default WispSprite;
