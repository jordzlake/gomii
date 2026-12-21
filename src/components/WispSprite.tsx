"use client";

import { forwardRef, memo, useEffect, useId, useRef } from "react";
import { reducedMotion } from "@/lib/fx";

// Miimii: a small glowing spirit. Each moving part is its own layer, animated
// with transform and opacity only, so the graphics chip does the work and the
// rest of the app stays quick. The parent picks the mood.

export type WispMood =
  | "idle" | "talk" | "happy" | "think" | "sleep" | "listen"
  // Short acts, played once in a while or in reply to something.
  | "wave" | "dance" | "nod" | "shake" | "spin" | "peek" | "love" | "yawn" | "sing" | "stretch" | "surprise";

type Props = {
  mood?: WispMood;
  size?: number;
  /** Eyes follow the pointer. Only one Miimii on screen should do this. */
  track?: boolean;
};

const JOY: WispMood[] = ["happy", "dance", "wave", "spin", "sing", "love"];
const SHUT: WispMood[] = ["sleep", "yawn", "stretch"];
const OPEN_MOUTH: WispMood[] = ["talk", "yawn", "sing", "surprise", "sleep"];

const WispSprite = memo(
  forwardRef<HTMLSpanElement, Props>(function WispSprite({ mood = "idle", size = 64, track = false }, ref) {
    const id = `w${useId().replace(/:/g, "")}`;
    const face = useRef<HTMLSpanElement>(null);

    useEffect(() => {
      if (!track || reducedMotion()) return;
      let frame = 0;
      let last = 0;
      const move = (e: PointerEvent) => {
        if (frame || e.timeStamp - last < 60) return;
        last = e.timeStamp;
        const { clientX, clientY } = e;
        frame = requestAnimationFrame(() => {
          frame = 0;
          const el = face.current;
          if (!el) return;
          const r = el.getBoundingClientRect();
          const dx = clientX - (r.left + r.width / 2);
          const dy = clientY - (r.top + r.height / 2);
          const d = Math.hypot(dx, dy) || 1;
          const k = (Math.min(1, d / 240) * size) / 120;
          el.style.transform = `translate(${((dx / d) * 3 * k).toFixed(1)}px, ${((dy / d) * 2.4 * k).toFixed(1)}px)`;
        });
      };
      window.addEventListener("pointermove", move, { passive: true });
      return () => {
        window.removeEventListener("pointermove", move);
        cancelAnimationFrame(frame);
      };
    }, [track, size]);

    const joy = JOY.includes(mood);
    const shut = SHUT.includes(mood);
    const wide = OPEN_MOUTH.includes(mood);
    const ink = { stroke: "var(--wisp-ink)", fill: "none", strokeLinecap: "round" as const };

    return (
      <span ref={ref} className={`wisp wisp--${mood}`} style={{ width: size, height: size, ["--u" as string]: `${size / 120}px` }} aria-hidden="true">
        <i className="w-aura" />
        <i className="w-mote" />
        <i className="w-mote" />
        <i className="w-mote" />

        {mood === "listen" && (
          <>
            <i className="w-ring" />
            <i className="w-ring" />
          </>
        )}

        <span className="w-body">
          <svg className="w-tail" viewBox="0 0 120 120">
            <defs>
              <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="54" cy="48" r="58">
                <stop offset="0" stopColor="var(--wisp-hi)" />
                <stop offset="0.55" stopColor="var(--wisp-body)" />
                <stop offset="1" stopColor="var(--wisp-edge)" />
              </radialGradient>
            </defs>
            <path d="M33 66 Q32 92 46 100 Q52 104 56 98 Q60 108 66 100 Q72 106 78 96 Q88 86 87 66 Z" fill={`url(#${id})`} />
          </svg>
          <svg className="w-arm w-arm--l" viewBox="0 0 120 120">
            <ellipse cx="29" cy="75" rx="6.5" ry="9" fill="var(--wisp-body)" transform="rotate(28 29 75)" />
          </svg>
          <svg className="w-arm w-arm--r" viewBox="0 0 120 120">
            <ellipse cx="91" cy="75" rx="6.5" ry="9" fill="var(--wisp-body)" transform="rotate(-28 91 75)" />
          </svg>
          <svg viewBox="0 0 120 120">
            <circle cx="60" cy="58" r="29" fill={`url(#${id})`} />
            <ellipse cx="49" cy="43" rx="7" ry="5" fill="#fff" opacity="0.85" transform="rotate(-25 49 43)" />
          </svg>

          <span className="w-face" ref={face}>
            <svg viewBox="0 0 120 120">
              <ellipse cx="43" cy="68" rx="6" ry="3.5" fill="var(--wisp-cheek)" opacity={joy ? 1 : 0.8} />
              <ellipse cx="77" cy="68" rx="6" ry="3.5" fill="var(--wisp-cheek)" opacity={joy ? 1 : 0.8} />
              {joy && mood !== "love" && <path d="M44 61 q5 -8 10 0 M66 61 q5 -8 10 0" {...ink} strokeWidth="3" />}
              {shut && <path d="M44 59 q5 4 10 0 M66 59 q5 4 10 0" {...ink} strokeWidth="2.6" />}
              {mood === "love" && (
                <path d="M49 64 l-5.5 -5.5 a3.2 3.2 0 0 1 5.5 -3.4 a3.2 3.2 0 0 1 5.5 3.4 Z M71 64 l-5.5 -5.5 a3.2 3.2 0 0 1 5.5 -3.4 a3.2 3.2 0 0 1 5.5 3.4 Z" fill="#ef5b8c" />
              )}
              {!wide && <path d={joy ? "M54 66 q6 7 12 0" : mood === "shake" ? "M55 70 q5 -4 10 0" : "M55 67 q5 5 10 0"} {...ink} strokeWidth="2.5" />}
            </svg>
            {!joy && !shut && (
              <svg className="w-eyes" viewBox="0 0 120 120">
                <ellipse cx="49" cy="59" rx={mood === "surprise" ? 5.6 : 4.6} ry={mood === "surprise" ? 7.2 : 5.8} fill="var(--wisp-ink)" />
                <ellipse cx="71" cy="59" rx={mood === "surprise" ? 5.6 : 4.6} ry={mood === "surprise" ? 7.2 : 5.8} fill="var(--wisp-ink)" />
                <circle cx="50.6" cy="56.8" r="1.7" fill="#fff" />
                <circle cx="72.6" cy="56.8" r="1.7" fill="#fff" />
              </svg>
            )}
            {wide && (
              <svg className="w-o" viewBox="0 0 120 120">
                <ellipse cx="60" cy="69.5" rx="3.6" ry="4.2" fill="var(--wisp-ink)" />
              </svg>
            )}
          </span>
        </span>

        {mood === "think" && <span className="w-bits w-bits--dots"><i /><i /><i /></span>}
        {mood === "sleep" && <span className="w-bits"><b>z</b><b>z</b></span>}
        {(mood === "sing" || mood === "dance") && <span className="w-bits"><b>♪</b><b>♫</b></span>}
        {mood === "love" && <span className="w-bits w-bits--love"><b>♥</b><b>♥</b></span>}
      </span>
    );
  })
);

export default WispSprite;
