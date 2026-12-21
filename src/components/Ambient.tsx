"use client";

import { useEffect, useRef } from "react";
import { startField, type FieldOptions } from "@/lib/fx";

/** The slow diamond-fractal field. Fixed behind the app, or filling a parent. */
export default function Ambient({ fixed = true, ...opts }: FieldOptions & { fixed?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(opts);

  useEffect(() => {
    if (!ref.current) return;
    return startField(ref.current, JSON.parse(key));
  }, [key]);

  return <canvas ref={ref} className={fixed ? "ambient" : "ambient ambient--local"} aria-hidden="true" />;
}
