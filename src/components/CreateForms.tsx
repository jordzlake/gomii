"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Diamond from "./Diamond";
import Emoji from "./Emoji";
import { DifficultyPicker, IconPicker, RepeatPicker, StatPicker } from "./Pickers";
import { DIFFICULTY, Difficulty, STATS, StatKey, XP_PER_POINT } from "@/lib/stats";
import { REPEAT_LABEL, type Repeat } from "@/lib/taskMeta";
import type { IconName } from "@/data/emoji";

export function TaskForm({ categories }: { categories: string[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(categories[0] ?? "Custom");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [repeat, setRepeat] = useState<Repeat>("daily");
  const [icon, setIcon] = useState<IconName>("sparkles");
  const [statKeys, setStatKeys] = useState<StatKey[]>(["SKI"]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const d = DIFFICULTY[difficulty];
  const total = d.points * statKeys.length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, category, difficulty, repeat, icon, statKeys }),
    });
    setBusy(false);
    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error ?? "Could not save that task.");
      return;
    }
    setTitle("");
    setDone(true);
    router.refresh();
    setTimeout(() => setDone(false), 2600);
  }

  return (
    <form className="panel" onSubmit={submit}>
      {/* Live preview of the card being made. */}
      <div className="row" style={{ marginBottom: 18, flexWrap: "nowrap" }}>
        <Diamond size={84} variant="tint" tint={d.colour}>
          <Emoji name={icon} size={40} animated />
        </Diamond>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>{title || "Your new task"}</div>
          <div className="row" style={{ gap: 8, marginTop: 4 }}>
            <span className="chip" style={{ ["--c" as string]: d.colour }}>{d.label}</span>
            <span className="chip">{REPEAT_LABEL[repeat]}</span>
            <span className="chip">+{total * XP_PER_POINT} XP</span>
          </div>
        </div>
      </div>

      {error && <div className="note anim-shake" style={{ marginBottom: 14 }}>{error}</div>}
      {done && <div className="note note--good anim-pop" style={{ marginBottom: 14 }}>Saved. It is on your quest board now.</div>}

      <div className="field">
        <label htmlFor="t-title">Task</label>
        <input id="t-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Practise guitar for 20 minutes" required />
      </div>

      <div className="field">
        <label htmlFor="t-cat">Category</label>
        <select id="t-cat" className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      <div className="field">
        <span className="label">Difficulty</span>
        <DifficultyPicker value={difficulty} onChange={setDifficulty} />
      </div>

      <div className="field">
        <span className="label">How often</span>
        <RepeatPicker value={repeat} onChange={setRepeat} />
      </div>

      <div className="field">
        <span className="label">Stats it raises</span>
        <StatPicker value={statKeys} onChange={setStatKeys} points={d.points} />
        <span className="faint" style={{ fontSize: 13 }}>
          Each stat you pick gains {d.points} {d.points === 1 ? "point" : "points"} every time.{" "}
          {statKeys.length > 0 && `That is ${STATS.filter((s) => statKeys.includes(s.key)).map((s) => s.key).join(", ")}.`}
        </span>
      </div>

      <div className="field">
        <span className="label">Icon</span>
        <IconPicker value={icon} onChange={setIcon} />
      </div>

      <button className="btn btn--block btn--easy" disabled={busy}>
        {busy ? "Saving" : "Add task"}
      </button>
    </form>
  );
}

export function CategoryForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<IconName>("target");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, icon }),
    });
    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error ?? "Could not save that category.");
      return;
    }
    setName("");
    router.refresh();
  }

  return (
    <form className="panel" onSubmit={submit}>
      {error && <div className="note anim-shake" style={{ marginBottom: 14 }}>{error}</div>}
      <div className="field">
        <label htmlFor="c-name">Category name</label>
        <input id="c-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Guitar" required />
      </div>
      <div className="field">
        <span className="label">Icon</span>
        <IconPicker value={icon} onChange={setIcon} />
      </div>
      <button className="btn btn--block">Add category</button>
    </form>
  );
}
