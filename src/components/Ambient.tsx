"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { SCENES, SceneName, startBackdrop, type Backdrop } from "@/lib/backdrop";

/**
 * The gray diamond backdrop. With no `scene`, it moves to a different scene on
 * every screen change (and whenever something calls nextBackdrop()).
 */
export default function Ambient({
  fixed = true,
  dark: forceDark,
  scene,
  intensity,
}: {
  fixed?: boolean;
  dark?: boolean;
  scene?: SceneName;
  intensity?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const backdrop = useRef<Backdrop | null>(null);
  const current = useRef<SceneName>(scene ?? "drifters");
  const path = usePathname();
  // Follows the device theme unless a caller forces dark lines.
  const [systemDark, setSystemDark] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const on = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const dark = forceDark ?? systemDark;

  useEffect(() => {
    if (!ref.current) return;
    if (!scene) current.current = SCENES[Math.floor(Math.random() * SCENES.length)];
    backdrop.current = startBackdrop(ref.current, { dark, intensity, scene: current.current });
    return () => backdrop.current?.stop();
  }, [dark, intensity, scene]);

  useEffect(() => {
    if (scene) return;
    const advance = () => {
      const others = SCENES.filter((s) => s !== current.current);
      current.current = others[Math.floor(Math.random() * others.length)];
      backdrop.current?.setScene(current.current);
    };
    window.addEventListener("gomii:scene", advance);
    return () => window.removeEventListener("gomii:scene", advance);
  }, [scene]);

  // A new screen, a new scene. Skips the very first render.
  const first = useRef(true);
  useEffect(() => {
    if (scene) return;
    if (first.current) {
      first.current = false;
      return;
    }
    window.dispatchEvent(new Event("gomii:scene"));
  }, [path, scene]);

  return <canvas ref={ref} className={fixed ? "ambient" : "ambient ambient--local"} aria-hidden="true" />;
}
