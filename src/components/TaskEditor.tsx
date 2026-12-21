"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Icon from "./Icons";
import AiLine from "./AiLine";
import { useLockedStats } from "./useLockedStats";
import { changeTask } from "@/lib/taskActions";
import { useAllocation } from "./useAllocation";
import { DifficultyPicker, IconPicker, PenaltySwitch, RepeatPicker, StatPicker } from "./Pickers";
import { DIFFICULTY, Difficulty, STATS } from "@/lib/stats";
import type { ClientTask, Repeat } from "@/lib/taskMeta";
import type { IconName } from "@/data/emoji";

export default function TaskEditor({
  task,
  categories,
  onClose,
}: {
  task: ClientTask;
  categories: string[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(task.title);
  const [category, setCategory] = useState(task.category);
  const [difficulty, setDifficulty] = useState<Difficulty>(task.difficulty);
  const [repeat, setRepeat] = useState<Repeat>(task.repeat);
  const [icon, setIcon] = useState<IconName>(task.icon);
  const [penalty, setPenalty] = useState(task.penalty === true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Miimii picks the stats from the task's name; players can't change them.
  const { alloc, thinking } = useAllocation(title);
  const stats = useLockedStats(
    thinking ? null : alloc,
    STATS.filter((s) => (task.stats[s.key] ?? 0) > 0).map((s) => s.key)
  );
  const statKeys = stats.value;
  const renamed = title !== task.title;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await changeTask(task, { title, category, difficulty, repeat, icon, statKeys, penalty });
    setBusy(false);
    if (!r.ok) {
      setError(r.error ?? "Could not save that task.");
      return;
    }
    onClose();
    router.refresh();
  }

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="Edit task" onClick={onClose}>
      <form className="sheet-card" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <button type="button" className="icon-btn sheet-close" onClick={onClose} aria-label="Close">
          <Icon name="close" />
        </button>
        <h2 style={{ marginBottom: 18 }}>Edit task</h2>

        {!task.custom && <p className="muted" style={{ margin: "-10px 0 16px", fontSize: 14 }}>This makes your own version. The original goes under Hidden on Quests.</p>}

        {error && <div className="note anim-shake" style={{ marginBottom: 14 }}>{error}</div>}

        <div className="field">
          <label htmlFor="e-title">Task</label>
          <input id="e-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
        </div>
        <AiLine
          alloc={renamed ? alloc : null}
          thinking={renamed && thinking}
          action={
            renamed && alloc
              ? {
                  label: "Apply",
                  onClick: () => {
                    setDifficulty(alloc.difficulty);
                    setRepeat(alloc.repeat);
                    setIcon(alloc.icon);
                    if (categories.includes(alloc.category)) setCategory(alloc.category);
                  },
                }
              : undefined
          }
        />

        <div className="field">
          <label htmlFor="e-cat">Category</label>
          <input id="e-cat" className="input" list="editor-categories" value={category} onChange={(e) => setCategory(e.target.value)} />
          <datalist id="editor-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>

        <div className="field">
          <span className="label">Difficulty</span>
          <DifficultyPicker value={difficulty} onChange={setDifficulty} />
        </div>

        <div className="field">
          <span className="label">How often</span>
          <RepeatPicker value={repeat} onChange={setRepeat} />
        </div>
        <PenaltySwitch repeat={repeat} value={penalty} onChange={setPenalty} />

        <div className="field">
          <span className="label">Stats it raises</span>
          <StatPicker
            value={statKeys}
            waiting={!alloc && thinking}
            points={DIFFICULTY[difficulty].points}
          />
          <span className="faint" style={{ fontSize: 13 }}>Changes apply from the next time you finish it.</span>
        </div>

        <div className="field">
          <span className="label">Icon</span>
          <IconPicker value={icon} onChange={setIcon} />
        </div>

        <button className="btn btn--block" disabled={busy || statKeys.length === 0}>
          {busy ? "Saving" : "Save changes"}
        </button>
      </form>
    </div>
  );
}
