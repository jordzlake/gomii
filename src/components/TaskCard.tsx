"use client";

import Emoji from "./Emoji";
import { DIFFICULTY, STATS, XP_PER_POINT } from "@/lib/stats";
import type { ClientTask } from "@/lib/taskMeta";

const STAT_COLOUR = Object.fromEntries(STATS.map((s) => [s.key, s.colour]));
const STAT_NAME = Object.fromEntries(STATS.map((s) => [s.key, s.name]));

/** One big diamond. Today's draw and your own tasks both use it, so they match. */
export default function TaskCard({
  task: c,
  index,
  onOpen,
  style,
  still = false,
}: {
  /** Draw a still icon: long lists of animated ones are heavy. */
  still?: boolean;
  task: ClientTask;
  index: number;
  onOpen: (t: ClientTask) => void;
  style?: React.CSSProperties;
}) {
  const d = DIFFICULTY[c.difficulty];
  const gains = STATS.filter((s) => (c.stats[s.key] ?? 0) > 0);
  return (
    <button
      data-key={c.key}
      className={`card ${c.done ? "card--done" : ""} ${c.key.startsWith("b_") ? "card--book" : ""}`}
      style={{ ["--i" as string]: index, ["--c" as string]: d.colour, ...style }}
      onClick={() => onOpen(c)}
      data-sfx="none"
      aria-label={`${c.title}${c.done ? ", done" : ""}`}
    >
      <div className="card-body">
        <Emoji name={c.icon} size={42} animated={!still} />
        <div className="card-diff">{c.key.startsWith("b_") ? "Book pick" : d.label}</div>
        <div className="card-title">{c.title}</div>
        <div className="card-gains">
          {gains.map((s) => (
            <span key={s.key} className="gain" style={{ ["--c" as string]: s.colour }}>
              +{c.stats[s.key]} {s.key}
            </span>
          ))}
        </div>
      </div>
      {c.focus && !c.done && (
        <span className="card-focus" style={{ ["--c" as string]: STAT_COLOUR[c.focus] }} title="Grows one of your lowest stats">
          ↑ {STAT_NAME[c.focus]}
        </span>
      )}
      {c.penalty && !c.done && (
        <span className="card-focus" style={{ ["--c" as string]: "var(--hard)" }} title="You lose points if you skip this one">
          At stake
        </span>
      )}
      {c.done && (
        <span className="card-clear">
          CLEAR
          <small>+{c.points * XP_PER_POINT} XP</small>
        </span>
      )}
    </button>
  );
}
