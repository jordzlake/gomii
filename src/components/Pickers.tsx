"use client";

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

/** The stats a task raises. Wisp picks them; this only shows them. */
export function StatPicker({
  value,
  points,
  waiting = false,
}: {
  value: StatKey[];
  points: number;
  /** Wisp hasn't read the task yet. */
  waiting?: boolean;
}) {
  function nope(el: HTMLElement) {
    sfx("error");
    gsap.fromTo(el, { x: -4 }, { x: 0, duration: 0.4, ease: "elastic.out(1.5, 0.3)", clearProps: "x" });
    const note = el.closest(".field")?.querySelector(".stat-left");
    if (note) gsap.fromTo(note, { scale: 1.06 }, { scale: 1, duration: 0.5, ease: "elastic.out(1.4, 0.35)", clearProps: "transform" });
  }

  return (
    <>
      <div className="toggle-grid toggle-grid--readonly">
        {STATS.map((s) => {
          const on = value.includes(s.key);
          return (
            <button
              type="button"
              key={s.key}
              className={`toggle ${on ? "toggle--locked" : "toggle--off"}`}
              aria-pressed={on}
              aria-disabled="true"
              style={{ ["--pick" as string]: s.colour }}
              onClick={(e) => nope(e.currentTarget)}
              title={on ? `Wisp picked ${s.name} for this task` : s.meaning}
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
          ? "Type the task and Wisp picks up to 3 stats for it."
          : value.length
            ? `✦ Wisp picked ${value.length === 1 ? "this stat" : `these ${value.length} stats`} from the task's name. Rename it to change ${value.length === 1 ? "it" : "them"}.`
            : "Wisp needs a few more words to pick stats. Try describing what you'll do."}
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
