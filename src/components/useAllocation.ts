"use client";

import { useEffect, useState } from "react";
import { allocate, type Allocation } from "@/lib/ai/client";

/** Reads a task's wording as the player types and suggests how to score it. */
export function useAllocation(text: string, delay = 380) {
  const [alloc, setAlloc] = useState<Allocation | null>(null);
  const [thinking, setThinking] = useState(false);

  useEffect(() => {
    const t = text.trim();
    if (t.length < 3) {
      setAlloc(null);
      return;
    }
    let live = true;
    setThinking(true);
    const id = setTimeout(async () => {
      const a = await allocate(t).catch(() => null);
      if (!live) return;
      setAlloc(a);
      setThinking(false);
    }, delay);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [text, delay]);

  return { alloc, thinking };
}
