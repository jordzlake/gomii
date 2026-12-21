"use client";

import { useEffect } from "react";

type Lock = { release: () => Promise<void>; released: boolean };

/** Keeps the screen on while `on` is true. Browsers drop the lock when the app is hidden, so it's taken again on return. */
export function useAwake(on: boolean) {
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Lock> } }).wakeLock;
    if (!on || !wl) return;
    let lock: Lock | null = null;
    let over = false;
    const take = async () => {
      if (over || document.hidden || (lock && !lock.released)) return;
      const l = await wl.request("screen").catch(() => null); // refused on low battery
      if (over) l?.release().catch(() => undefined);
      else lock = l;
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", take);
      lock?.release().catch(() => undefined);
    };
  }, [on]);
}
