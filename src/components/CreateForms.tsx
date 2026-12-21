"use client";

import { useEffect, useState } from "react";
import AiLine from "./AiLine";
import { useAllocation } from "./useAllocation";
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

  // Gem fills in anything the player hasn't set by hand.
  type Field = "category" | "difficulty" | "repeat" | "icon" | "stats";
  const [touched, setTouched] = useState<Set<Field>>(new Set());
  const [auto, setAuto] = useState<Set<Field>>(new Set());
  const touch = (f: Field) => {
    setTouched((t) => new Set(t).add(f));
    setAuto((a) => {
      const n = new Set(a);
      n.delete(f);
      return n;
    });
  };
  const { alloc, thinking } = useAllocation(title);

  function apply(a: NonNullable<typeof alloc>, touched: Set<Field>) {
    const filled = new Set<Field>();
    if (!touched.has("stats") && a.stats.length) {
      setStatKeys(a.stats);
      filled.add("stats");
    }
    if (!touched.has("difficulty")) {
      setDifficulty(a.difficulty);
      filled.add("difficulty");
    }
    if (!touched.has("repeat")) {
      setRepeat(a.repeat);
      filled.add("repeat");
    }
    if (!touched.has("icon")) {
      setIcon(a.icon);
      filled.add("icon");
    }
    if (!touched.has("category") && categories.includes(a.category)) {
      setCategory(a.category);
      filled.add("category");
    }
    setAuto(filled);
  }

  useEffect(() => {
    if (alloc) apply(alloc, touched);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alloc]);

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
    setTouched(new Set());
    setAuto(new Set());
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

      <div className="field" style={{ marginBottom: 10 }}>
        <label htmlFor="t-title">Task</label>
        <input id="t-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Practise guitar for 20 minutes" required />
      </div>
      <AiLine
        alloc={alloc}
        thinking={thinking}
        action={touched.size && alloc ? { label: "Let Gem decide", onClick: () => { setTouched(new Set()); apply(alloc, new Set()); } } : undefined}
      />

      <div className="field">
        <label htmlFor="t-cat" className={auto.has("category") ? "auto-dot" : ""}>Category</label>
        <select id="t-cat" className="select" value={category} onChange={(e) => { touch("category"); setCategory(e.target.value); }}>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      <div className="field">
        <span className={`label ${auto.has("difficulty") ? "auto-dot" : ""}`}>Difficulty</span>
        <DifficultyPicker value={difficulty} onChange={(v) => { touch("difficulty"); setDifficulty(v); }} />
      </div>

      <div className="field">
        <span className={`label ${auto.has("repeat") ? "auto-dot" : ""}`}>How often</span>
        <RepeatPicker value={repeat} onChange={(v) => { touch("repeat"); setRepeat(v); }} />
      </div>

      <div className="field">
        <span className={`label ${auto.has("stats") ? "auto-dot" : ""}`}>Stats it raises</span>
        <StatPicker value={statKeys} onChange={(v) => { touch("stats"); setStatKeys(v); }} points={d.points} />
        <span className="faint" style={{ fontSize: 13 }}>
          Each stat you pick gains {d.points} {d.points === 1 ? "point" : "points"} every time.{" "}
          {statKeys.length > 0 && `That is ${STATS.filter((s) => statKeys.includes(s.key)).map((s) => s.key).join(", ")}.`}
        </span>
      </div>

      <div className="field">
        <span className={`label ${auto.has("icon") ? "auto-dot" : ""}`}>Icon</span>
        <IconPicker value={icon} onChange={(v) => { touch("icon"); setIcon(v); }} />
      </div>

      {auto.size > 0 && <p className="faint" style={{ fontSize: 12.5, margin: "-6px 0 12px" }}>✦ marks what Gem filled in. Change anything; Gem won&apos;t touch it again.</p>}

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
