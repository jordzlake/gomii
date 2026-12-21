"use client";

import { useMemo, useState } from "react";
import type { Allocation } from "@/lib/ai/allocate";
import { AI_STATS, MAX_STATS } from "@/lib/ai/allocate";
import type { StatKey } from "@/lib/stats";

/**
 * Wisp's stats are fixed; the player adds the rest. Returns everything a
 * StatPicker needs. `start` seeds the player's own picks (e.g. an existing task).
 */
export function useLockedStats(alloc: Allocation | null, start: StatKey[] = []) {
  const [extras, setExtras] = useState<StatKey[]>(start);
  const locked = useMemo(() => (alloc?.stats ?? []).slice(0, AI_STATS), [alloc]);
  const value = useMemo(
    () => [...locked, ...extras.filter((k) => !locked.includes(k))].slice(0, MAX_STATS),
    [locked, extras]
  );
  return {
    locked,
    value,
    max: MAX_STATS,
    /** For StatPicker's onChange: keeps only the player's own picks. */
    onChange: (v: StatKey[]) => setExtras(v.filter((k) => !locked.includes(k))),
    reset: () => setExtras([]),
  };
}
