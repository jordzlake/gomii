"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Diamond from "./Diamond";
import Emoji from "./Emoji";
import Icon from "./Icons";
import { IconPicker, StatPicker } from "./Pickers";
import Portal from "./Portal";
import RewardOverlay, { Reward } from "./RewardOverlay";
import { GOAL_POINTS_PER_STAT, STATS, StatKey } from "@/lib/stats";
import type { IconName } from "@/data/emoji";

export type ClientGoal = {
  id: string;
  title: string;
  detail: string;
  icon: IconName;
  statKeys: string[];
  completed: boolean;
};

const IDEAS = [
  "Run a 10k",
  "Hold a conversation in Spanish",
  "Save three months of expenses",
  "Cook 30 different dinners",
  "Read 12 books this year",
  "Learn to play five songs on guitar",
];

export default function GoalBoard({ goals }: { goals: ClientGoal[] }) {
  const router = useRouter();
  const [reward, setReward] = useState<Reward | null>(null);
  const [open, setOpen] = useState(goals.length === 0);
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [icon, setIcon] = useState<IconName>("mountain");
  const [statKeys, setStatKeys] = useState<StatKey[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/goals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, detail, icon, statKeys }),
    });
    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error ?? "Could not save that goal.");
      return;
    }
    setTitle("");
    setDetail("");
    setStatKeys([]);
    setOpen(false);
    router.refresh();
  }

  async function claim(goal: ClientGoal) {
    setBusy(goal.id);
    const res = await fetch("/api/goals", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: goal.id }),
    });
    setBusy(null);
    if (!res.ok) return;
    setReward({ ...(await res.json()), kind: "goal" });
    router.refresh();
  }

  async function remove(goal: ClientGoal) {
    if (!window.confirm(`Delete the goal “${goal.title}”?`)) return;
    setBusy(goal.id);
    await fetch(`/api/goals?id=${goal.id}`, { method: "DELETE" });
    setBusy(null);
    router.refresh();
  }

  return (
    <>
      <div className="stack stagger">
        {goals.map((g) => (
          <article key={g.id} className={`goal ${g.completed ? "goal--done" : ""}`}>
            <Diamond size={70} variant="tint" tint={g.completed ? "var(--good)" : "var(--special)"}>
              <Emoji name={g.icon} size={34} animated={!g.completed} />
            </Diamond>
            <div>
              <h3>{g.title}</h3>
              {g.detail && <p>{g.detail}</p>}
              <div className="chip-row" style={{ marginTop: 8 }}>
                {g.statKeys.map((k) => {
                  const s = STATS.find((x) => x.key === k);
                  return s ? (
                    <span key={k} className="gain" style={{ ["--c" as string]: s.colour }}>
                      +{GOAL_POINTS_PER_STAT} {k}
                    </span>
                  ) : null;
                })}
              </div>
              <div className="row">
                {g.completed ? (
                  <span className="label" style={{ color: "var(--good)" }}>Achieved</span>
                ) : (
                  <button className="btn btn--special btn--sm" disabled={busy === g.id} onClick={() => claim(g)}>
                    <Icon name="check" size={16} /> I did it
                  </button>
                )}
                <button className="btn btn--quiet btn--sm" disabled={busy === g.id} onClick={() => remove(g)}>
                  <Icon name="trash" size={16} /> Delete
                </button>
              </div>
            </div>
          </article>
        ))}

        {goals.length === 0 && (
          <div className="empty">
            <Emoji name="plant" size={56} animated />
            <p>No long term goals yet. Set one that takes months, not minutes.</p>
          </div>
        )}
      </div>

      <button className="btn btn--block" style={{ marginTop: 16 }} onClick={() => setOpen((o) => !o)}>
        <Icon name={open ? "close" : "plus"} size={16} /> {open ? "Close" : "Set a new goal"}
      </button>

      {open && (
        <form className="panel anim-rise" style={{ marginTop: 12 }} onSubmit={create}>
          {error && <div className="note anim-shake" style={{ marginBottom: 14 }}>{error}</div>}

          <div className="field">
            <label htmlFor="g-title">The goal</label>
            <input id="g-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Run a 10k" required />
            <div className="chip-row">
              {IDEAS.map((i) => (
                <button type="button" key={i} className="chip" onClick={() => setTitle(i)}>
                  {i}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="g-detail">Why it matters</label>
            <textarea id="g-detail" className="textarea" value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="So I can do the charity run with my sister in spring." />
          </div>

          <div className="field">
            <span className="label">Stats it pays into</span>
            <StatPicker value={statKeys} onChange={setStatKeys} points={GOAL_POINTS_PER_STAT} />
          </div>

          <div className="field">
            <span className="label">Icon</span>
            <IconPicker value={icon} onChange={setIcon} />
          </div>

          <button className="btn btn--block btn--special">Save goal</button>
        </form>
      )}

      {reward && (
        <Portal>
          <RewardOverlay reward={reward} onClose={() => setReward(null)} />
        </Portal>
      )}
    </>
  );
}
