"use client";

import { useEffect, useState } from "react";

/** A thin progress line with a diamond at the tip. Fills in on mount. */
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
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(pct));
    return () => cancelAnimationFrame(id);
  }, [pct]);

  return (
    <div
      className={["meter", slim ? "meter--slim" : "", dark ? "meter--dark" : ""].join(" ")}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      style={{ ["--fill" as string]: colour }}
    >
      <i style={{ width: `${shown}%` }} />
    </div>
  );
}
