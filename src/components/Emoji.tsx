"use client";

import { useEffect, useRef, useState } from "react";
import { ICONS, IconName, animatedSrc, codeToChar } from "@/data/emoji";

let reducedMotion: boolean | null = null;

function prefersReducedMotion() {
  if (reducedMotion === null && typeof window !== "undefined") {
    reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  return Boolean(reducedMotion);
}

/**
 * A Noto emoji. `animated` plays the Noto animation (a lazy-loaded webp from
 * Google Fonts); otherwise it is drawn with the Noto Color Emoji font, which
 * keeps long lists light. If the animation cannot load, the font takes over.
 */
export default function Emoji({
  name,
  code,
  size = 32,
  animated = false,
  label,
  className = "",
}: {
  name?: IconName;
  code?: string;
  size?: number;
  animated?: boolean;
  label?: string;
  className?: string;
}) {
  const c = code ?? (name ? ICONS[name] : ICONS.sparkles);
  const [failed, setFailed] = useState(false);
  const [play, setPlay] = useState(animated);
  const img = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setFailed(false);
  }, [c]);

  useEffect(() => {
    setPlay(animated && !prefersReducedMotion());
  }, [animated]);

  // An image that failed before hydration never fires onError in React.
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setFailed(true);
  });

  if (!play || failed) {
    return (
      <span
        className={`emo ${className}`}
        style={{ width: size, height: size, fontSize: Math.round(size * 0.84) }}
        role={label ? "img" : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
      >
        {codeToChar(c)}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={img}
      className={`emo-img ${className}`}
      src={animatedSrc(c)}
      width={size}
      height={size}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}
