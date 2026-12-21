"use client";

import { useRef } from "react";
import gsap from "gsap";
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

export function StatPicker({
  value,
  onChange,
  points,
  locked = [],
  max = 4,
  waiting = false,
}: {
  value: StatKey[];
  onChange: (v: StatKey[]) => void;
  points: number;
  /** Stats Wisp chose. They're always on and can't be removed. */
  locked?: StatKey[];
  /** Most stats a task can raise, Wisp's included. */
  max?: number;
  /** Wisp hasn't read the task yet. */
  waiting?: boolean;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const left = Math.max(0, max - value.length);
  const full = left === 0;

  function pick(k: StatKey, el: HTMLElement) {
    if (locked.includes(k)) {
      sfx("error");
      gsap.fromTo(el, { x: -4 }, { x: 0, duration: 0.4, ease: "elastic.out(1.5, 0.3)", clearProps: "x" });
      return;
    }
    if (value.includes(k)) return onChange(value.filter((x) => x !== k));
    if (full) {
      sfx("error");
      const c = grid.current?.parentElement?.querySelector(".stat-left");
      if (c) gsap.fromTo(c, { x: -6 }, { x: 0, duration: 0.5, ease: "elastic.out(1.5, 0.3)", clearProps: "x" });
      return;
    }
    sfx("select");
    onChange([...value, k]);
  }

  return (
    <>
      <div className="toggle-grid" ref={grid}>
        {STATS.map((s) => {
          const isLocked = locked.includes(s.key);
          const on = value.includes(s.key);
          return (
            <button
              type="button"
              key={s.key}
              className={`toggle ${isLocked ? "toggle--locked" : ""} ${!on && full ? "toggle--full" : ""}`}
              aria-pressed={on}
              aria-disabled={isLocked || (!on && full) || undefined}
              style={{ ["--pick" as string]: s.colour }}
              onClick={(e) => pick(s.key, e.currentTarget)}
              title={isLocked ? `Wisp picked ${s.name} for this task` : s.meaning}
              data-sfx="none"
            >
              {isLocked && <span className="toggle-lock" aria-hidden="true">✦</span>}
              {s.name}
              <small>+{points}</small>
            </button>
          );
        })}
      </div>
      <span className="stat-left" aria-live="polite">
        {waiting
          ? `Type the task and Wisp picks up to ${Math.min(2, max)} stats. You can add up to ${max} in total.`
          : locked.length
            ? `✦ Wisp picked ${locked.length}. ${left === 0 ? "No more picks left." : `You can pick ${left} more.`}`
            : left === 0
              ? "No more picks left."
              : `Pick up to ${left} ${left === 1 ? "stat" : "stats"}.`}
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
