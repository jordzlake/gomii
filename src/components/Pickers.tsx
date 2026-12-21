"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { burstFrom, coloursOf } from "@/lib/fx";
import Emoji from "./Emoji";
import { DIFFICULTY, Difficulty, STATS, StatKey } from "@/lib/stats";
import { REPEAT_LABEL, Repeat } from "@/lib/taskMeta";
import { IconName, PICKER_ICONS } from "@/data/emoji";
import { sfx } from "@/lib/sound";

export function IconPicker({ value, onChange }: { value: IconName; onChange: (i: IconName) => void }) {
  return (
    <div className="icon-picker" role="radiogroup" aria-label="Icon" data-sfx="select">
      {PICKER_ICONS.map((n) => (
        <button
          type="button"
          key={n}
          role="radio"
          aria-checked={n === value}
          aria-pressed={n === value}
          onClick={() => onChange(n)}
          title={n}
        >
          <Emoji name={n} size={28} animated={n === value} />
        </button>
      ))}
    </div>
  );
}

/** The stats a task raises. Miimii picks them; this only shows them. */
export function StatPicker({
  value,
  points,
  waiting = false,
}: {
  value: StatKey[];
  points: number;
  /** Miimii hasn't read the task yet. */
  waiting?: boolean;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const before = useRef<string[]>([]);
  const chosen = value.join();
  useEffect(() => {
    const now = chosen ? chosen.split(",") : [];
    now
      .filter((k) => !before.current.includes(k))
      .forEach((k, i) =>
        setTimeout(() => {
          const el = grid.current?.querySelector(`[data-stat="${k}"]`);
          if (!el) return;
          const r = el.getBoundingClientRect();
          if (r.bottom > 0 && r.top < innerHeight) burstFrom(el, { count: 16, size: 17, speed: 2.8, spread: 40, colors: coloursOf(el) });
        }, i * 110)
      );
    before.current = now;
  }, [chosen]);

  function nope(el: HTMLElement) {
    sfx("error");
    gsap.fromTo(el, { x: -4 }, { x: 0, duration: 0.4, ease: "elastic.out(1.5, 0.3)", clearProps: "x" });
    const note = el.closest(".field")?.querySelector(".stat-left");
    if (note) gsap.fromTo(note, { scale: 1.06 }, { scale: 1, duration: 0.5, ease: "elastic.out(1.4, 0.35)", clearProps: "transform" });
  }

  return (
    <>
      <div className="toggle-grid toggle-grid--readonly" ref={grid}>
        {STATS.map((s) => {
          const on = value.includes(s.key);
          return (
            <button
              type="button"
              key={s.key}
              data-stat={s.key}
              className={`toggle ${on ? "toggle--locked" : "toggle--off"}`}
              aria-pressed={on}
              aria-disabled="true"
              style={{ ["--pick" as string]: s.colour }}
              onClick={(e) => nope(e.currentTarget)}
              title={on ? `Miimii picked ${s.name} for this task` : s.meaning}
              data-sfx="none"
            >
              {on && <span className="toggle-lock" aria-hidden="true">✦</span>}
              {s.name}
              <small>+{points}</small>
            </button>
          );
        })}
      </div>
      <span className="stat-left" aria-live="polite">
        {waiting
          ? "Type the task and Miimii picks up to 3 stats for it."
          : value.length
            ? `✦ Miimii picked ${value.length === 1 ? "this stat" : `these ${value.length} stats`} from the task's name. Rename it to change ${value.length === 1 ? "it" : "them"}.`
            : "Miimii needs a few more words to pick stats. Try describing what you'll do."}
      </span>
    </>
  );
}

const DIFFS = Object.keys(DIFFICULTY) as Difficulty[];
export function DifficultyPicker({ value, onChange }: { value: Difficulty; onChange: (d: Difficulty) => void }) {
  return (
    <div className="toggle-grid" data-sfx="select">
      {DIFFS.map((d) => (
        <button
          type="button"
          key={d}
          className="toggle"
          aria-pressed={value === d}
          style={{ ["--pick" as string]: DIFFICULTY[d].colour }}
          onClick={() => onChange(d)}
        >
          {DIFFICULTY[d].label}
          <small>+{DIFFICULTY[d].points} each</small>
        </button>
      ))}
    </div>
  );
}

const REPEATS = Object.keys(REPEAT_LABEL) as Repeat[];
export function RepeatPicker({ value, onChange }: { value: Repeat; onChange: (r: Repeat) => void }) {
  return (
    <div className="toggle-grid" data-sfx="select">
      {REPEATS.map((r) => (
        <button type="button" key={r} className="toggle" aria-pressed={value === r} onClick={() => onChange(r)}>
          {REPEAT_LABEL[r]}
        </button>
      ))}
    </div>
  );
}

const SPAN: Record<string, string> = { daily: "day", weekly: "week", monthly: "month", yearly: "year" };

/** Opt-in, per task: skipping it costs points. Only makes sense for repeating tasks. */
export function PenaltySwitch({ repeat, value, onChange }: { repeat: Repeat; value: boolean; onChange: (v: boolean) => void }) {
  if (repeat === "once") return null;
  return (
    <div className="field">
      <div className="spread" style={{ flexWrap: "nowrap", gap: 14 }}>
        <div>
          <span className="label">Lose points if I skip it</span>
          <div className="faint" style={{ fontSize: 13, marginTop: 4 }}>
            {value
              ? `Each ${SPAN[repeat]} you skip costs half its XP and stat points, starting ${repeat === "daily" ? "tomorrow" : `next ${SPAN[repeat]}`}. Your level stays safe.`
              : "Off. Skipping this task costs nothing."}
          </div>
        </div>
        <button
          type="button"
          className={`switch ${value ? "switch--on" : ""}`}
          role="switch"
          aria-checked={value}
          aria-label="Lose points if I skip it"
          onClick={() => onChange(!value)}
          data-sfx="select"
        >
          <span />
        </button>
      </div>
    </div>
  );
}
