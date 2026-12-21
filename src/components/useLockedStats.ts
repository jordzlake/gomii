"use client";

import { useMemo } from "react";
import type { Allocation } from "@/lib/ai/allocate";
import { AI_STATS, MAX_STATS } from "@/lib/ai/allocate";
import type { StatKey } from "@/lib/stats";

/**
 * The stats Miimii chose for a task. Players can't change them. `fallback`
 * (an existing task's stats) is kept only if Miimii can't read the name at all.
 */
export function useLockedStats(alloc: Allocation | null, fallback: StatKey[] = []) {
  const locked = useMemo(
    () => (alloc?.stats.length ? alloc.stats : fallback).slice(0, AI_STATS),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [alloc, fallback.join()]
  );
  return { locked, value: locked, max: MAX_STATS };
}
