"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";

/** A number that rolls to its new value and gives a small kick when it changes. */
export default function Ticker({ value, digits, className = "" }: { value: number; digits?: number; className?: string }) {
  const [shown, setShown] = useState(value);
  const prev = useRef(value);
  const el = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const from = prev.current;
    prev.current = value;
    if (from === value) return;
    const o = { v: from };
    const tw = gsap.to(o, { v: value, duration: 0.9, ease: "power3.out", onUpdate: () => setShown(o.v) });
    if (el.current) gsap.fromTo(el.current, { scale: 1.35 }, { scale: 1, duration: 0.6, ease: "elastic.out(1, 0.4)" });
    return () => {
      tw.kill();
    };
  }, [value]);

  const n = Math.round(shown);
  return (
    <span ref={el} className={className} style={{ display: "inline-block" }}>
      {digits ? String(Math.max(0, n)).padStart(digits, "0") : n}
    </span>
  );
}
