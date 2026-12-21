"use client";

import Emoji from "./Emoji";
import { DIFFICULTY, Difficulty, STATS, StatKey } from "@/lib/stats";
import { REPEAT_LABEL, Repeat } from "@/lib/taskMeta";
import { IconName, PICKER_ICONS } from "@/data/emoji";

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
}: {
  value: StatKey[];
  onChange: (v: StatKey[]) => void;
  points: number;
}) {
  return (
    <div className="toggle-grid" data-sfx="select">
      {STATS.map((s) => (
        <button
          type="button"
          key={s.key}
          className="toggle"
          aria-pressed={value.includes(s.key)}
          style={{ ["--pick" as string]: s.colour }}
          onClick={() => onChange(value.includes(s.key) ? value.filter((x) => x !== s.key) : [...value, s.key])}
          title={s.meaning}
        >
          {s.name}
          <small>+{points}</small>
        </button>
      ))}
    </div>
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
