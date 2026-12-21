"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Diamond from "./Diamond";
import Emoji from "./Emoji";
import Icon from "./Icons";
import Meter from "./Meter";
import { burstFrom } from "@/lib/fx";
import { allocate } from "@/lib/ai/client";
import { suggestSteps } from "@/lib/ai/goals";
import { sfx } from "@/lib/sound";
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
  steps: { id: string; title: string; done: boolean }[];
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

export default function GoalBoard({ goals: initial }: { goals: ClientGoal[] }) {
  const router = useRouter();
  const [goals, setGoals] = useState(initial);
  useEffect(() => setGoals(initial), [initial]);
  const [adding, setAdding] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [stepsText, setStepsText] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const addInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  function setSteps(id: string, steps: ClientGoal["steps"]) {
    setGoals((gs) => gs.map((g) => (g.id === id ? { ...g, steps } : g)));
  }

  async function patch(body: Record<string, unknown>) {
    const res = await fetch("/api/goals", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      sfx("error");
      setToast(data.error ?? "Could not save that.");
      return null;
    }
    return data;
  }

  async function addSteps(goal: ClientGoal, e?: React.FormEvent) {
    e?.preventDefault();
    if (draft.trim().length < 2) return;
    const data = await patch({ id: goal.id, action: "addSteps", titles: draft });
    if (!data) return;
    sfx("select");
    setSteps(goal.id, data.steps);
    setDraft("");
    addInput.current?.focus();
  }

  async function toggleStep(goal: ClientGoal, stepId: string, el: HTMLElement) {
    // Tick it straight away; the server confirms.
    setSteps(goal.id, goal.steps.map((st) => (st.id === stepId ? { ...st, done: !st.done } : st)));
    const wasDone = goal.steps.find((st) => st.id === stepId)?.done;
    if (!wasDone) {
      sfx("select");
      burstFrom(el, { count: 10, size: 16, speed: 2 });
    }
    const data = await patch({ id: goal.id, action: "toggleStep", stepId });
    if (!data) {
      setSteps(goal.id, goal.steps);
      return;
    }
    setSteps(goal.id, data.steps);
    if (data.completed && data.reward) {
      setReward({ ...data.reward, kind: "goal" });
      router.refresh();
    }
  }

  async function removeStep(goal: ClientGoal, stepId: string) {
    const data = await patch({ id: goal.id, action: "removeStep", stepId });
    if (!data) return;
    setSteps(goal.id, data.steps);
    if (data.completed && data.reward) {
      setReward({ ...data.reward, kind: "goal" });
      router.refresh();
    }
  }
  const [reward, setReward] = useState<Reward | null>(null);
  const [open, setOpen] = useState(goals.length === 0);
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [icon, setIcon] = useState<IconName>("mountain");
  const [statKeys, setStatKeys] = useState<StatKey[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [ideas, setIdeas] = useState<Record<string, string[]>>({});
  const [statsTouched, setStatsTouched] = useState(false);
  const [autoStats, setAutoStats] = useState(false);

  // Gem tags the new goal's stats from its name, until the player picks their own.
  useEffect(() => {
    if (statsTouched || title.trim().length < 3) return;
    let live = true;
    const id = setTimeout(async () => {
      const a = await allocate(title).catch(() => null);
      if (live && a && a.stats.length) {
        setStatKeys(a.stats.slice(0, 2));
        setIcon(a.icon);
        setAutoStats(true);
      }
    }, 400);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [title, statsTouched]);

  async function ideasFor(goal: ClientGoal) {
    const list = await suggestSteps(goal.title, goal.steps.map((s) => s.title));
    setIdeas((m) => ({ ...m, [goal.id]: list }));
    sfx("select");
  }

  async function addIdea(goal: ClientGoal, idea: string) {
    const data = await patch({ id: goal.id, action: "addSteps", titles: [idea] });
    if (!data) return;
    sfx("select");
    setSteps(goal.id, data.steps);
    setIdeas((m) => ({ ...m, [goal.id]: (m[goal.id] ?? []).filter((x) => x !== idea) }));
  }

  async function ideasForNew() {
    if (title.trim().length < 2) return;
    const list = await suggestSteps(title);
    setStepsText((t) => [t.trim(), ...list].filter(Boolean).join("\n"));
    sfx("select");
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/goals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, detail, icon, statKeys, steps: stepsText }),
    });
    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error ?? "Could not save that goal.");
      return;
    }
    setTitle("");
    setDetail("");
    setStepsText("");
    setStatKeys([]);
    setStatsTouched(false);
    setAutoStats(false);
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
    if (!res.ok) {
      sfx("error");
      setToast((await res.json().catch(() => ({}))).error ?? "Could not claim that goal.");
      return;
    }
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
              {g.steps.length > 0 && (
                <div className="steps">
                  <div className="spread">
                    <span className="label">
                      {g.steps.filter((st) => st.done).length}/{g.steps.length} tasks
                    </span>
                    {!g.completed && <span className="label">Goal completes with the last one</span>}
                  </div>
                  <Meter value={g.steps.filter((st) => st.done).length} max={g.steps.length} colour={g.completed ? "var(--good)" : "var(--special)"} slim />
                  <ul className="step-list">
                    {g.steps.map((st) => (
                      <li key={st.id} className={`step ${st.done ? "step--done" : ""}`}>
                        <button
                          className="step-check"
                          aria-pressed={st.done}
                          aria-label={`${st.done ? "Untick" : "Tick"} ${st.title}`}
                          disabled={g.completed}
                          data-sfx="none"
                          onClick={(e) => toggleStep(g, st.id, e.currentTarget)}
                        >
                          <Diamond size={30} variant={st.done ? "solid" : "ghost"} tint="var(--special)">
                            {st.done && <Icon name="check" size={12} />}
                          </Diamond>
                        </button>
                        <span className="step-title">{st.title}</span>
                        {!g.completed && (
                          <button className="step-remove" aria-label={`Remove ${st.title}`} onClick={() => removeStep(g, st.id)} data-sfx="close">
                            <Icon name="close" size={14} />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {adding === g.id && !g.completed && (
                <form className="step-add anim-rise" onSubmit={(e) => addSteps(g, e)}>
                  <input
                    ref={addInput}
                    className="input"
                    value={draft}
                    autoFocus
                    onChange={(e) => setDraft(e.target.value)}
                    onPaste={(e) => {
                      const text = e.clipboardData.getData("text");
                      if (text.includes("\n")) {
                        e.preventDefault();
                        setDraft(text);
                      }
                    }}
                    placeholder="e.g. Run 5 km without stopping"
                    aria-label={`New task for ${g.title}`}
                  />
                  <button className="btn btn--special btn--sm" data-sfx="none">Add</button>
                  <span className="faint" style={{ fontSize: 12.5, gridColumn: "1 / -1" }}>
                    Press Enter to add each one. Paste a list to add several at once.
                  </span>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <button type="button" className="btn btn--quiet btn--sm" onClick={() => ideasFor(g)} style={{ paddingLeft: 0 }}>
                      ✦ Suggest tasks
                    </button>
                    {(ideas[g.id] ?? []).length > 0 && (
                      <div className="suggest-chips">
                        {ideas[g.id].map((idea) => (
                          <button type="button" key={idea} className="suggest-chip" onClick={() => addIdea(g, idea)} data-sfx="none">
                            + {idea}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </form>
              )}

              <div className="row">
                {g.completed ? (
                  <span className="label" style={{ color: "var(--good)" }}>Achieved</span>
                ) : (
                  <>
                    <button
                      className="btn btn--ghost btn--sm"
                      onClick={() => {
                        setAdding(adding === g.id ? null : g.id);
                        setDraft("");
                      }}
                    >
                      <Icon name={adding === g.id ? "check" : "plus"} size={16} /> {adding === g.id ? "Done adding" : "Add tasks"}
                    </button>
                    {g.steps.length === 0 && (
                      <button className="btn btn--special btn--sm" disabled={busy === g.id} onClick={() => claim(g)} data-sfx="none">
                        <Icon name="check" size={16} /> I did it
                      </button>
                    )}
                  </>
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
            <label htmlFor="g-steps">Tasks along the way (optional)</label>
            <textarea
              id="g-steps"
              className="textarea"
              value={stepsText}
              onChange={(e) => setStepsText(e.target.value)}
              placeholder={"One per line, e.g.\nRun 3 km\nRun 5 km\nRun 8 km"}
            />
            <span className="faint" style={{ fontSize: 13 }}>
              With tasks, the goal completes itself when the last one is ticked. You can add more later.
            </span>
            <button type="button" className="btn btn--quiet btn--sm" style={{ paddingLeft: 0, justifySelf: "start" }} onClick={ideasForNew}>
              ✦ Suggest tasks for this goal
            </button>
          </div>

          <div className="field">
            <span className={`label ${autoStats && !statsTouched ? "auto-dot" : ""}`}>Stats it pays into</span>
            <StatPicker
              value={statKeys}
              onChange={(v) => {
                setStatsTouched(true);
                setStatKeys(v);
              }}
              points={GOAL_POINTS_PER_STAT}
            />
          </div>

          <div className="field">
            <span className="label">Icon</span>
            <IconPicker value={icon} onChange={setIcon} />
          </div>

          <button className="btn btn--block btn--special">Save goal</button>
        </form>
      )}

      {toast && (
        <Portal>
          <div className="toast" role="status">{toast}</div>
        </Portal>
      )}

      {reward && (
        <Portal>
          <RewardOverlay reward={reward} onClose={() => setReward(null)} />
        </Portal>
      )}
    </>
  );
}
