"use client";

import { STATS, DIFFICULTY } from "@/lib/stats";
import { REPEAT_LABEL } from "@/lib/taskMeta";
import type { Allocation } from "@/lib/ai/client";

/** "Miimii picked: Skill, Culture · Normal · Daily, like “Learn three chords…”" */
export default function AiLine({
  alloc,
  thinking,
  action,
}: {
  alloc: Allocation | null;
  thinking: boolean;
  action?: { label: string; onClick: () => void };
}) {
  if (!alloc && !thinking) return null;
  if (!alloc) {
    return (
      <div className="ai-line" aria-live="polite">
        <span className="ai-tag">Miimii</span> Reading your task…
      </div>
    );
  }
  const names = alloc.stats.map((k) => STATS.find((s) => s.key === k)!.name).join(", ");
  const unsure = alloc.confidence < 0.35;
  return (
    <div className="ai-line" aria-live="polite">
      <span className="ai-tag">{alloc.source === "model" ? "Miimii · on-device AI" : "Miimii"}</span>
      <span>
        {unsure ? "My best guess: " : ""}
        <b>{names}</b> · {DIFFICULTY[alloc.difficulty].label} · {REPEAT_LABEL[alloc.repeat]}
        {alloc.basedOn[0] && !unsure ? <>, like “{alloc.basedOn[0]}”</> : null}
      </span>
      {action && (
        <button type="button" className="btn btn--quiet btn--sm" style={{ marginLeft: "auto" }} onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}
