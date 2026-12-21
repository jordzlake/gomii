"use client";

import { useEffect, useMemo, useState } from "react";
import { searchTasks, useAiStatus } from "@/lib/ai/client";
import Diamond from "./Diamond";
import Emoji from "./Emoji";
import Icon from "./Icons";
import { useTaskFlow } from "./useTaskFlow";
import { DIFFICULTY, STATS, StatKey } from "@/lib/stats";
import { REPEAT_LABEL, nextResetLabel, type ClientTask } from "@/lib/taskMeta";
import { CATEGORY_ICONS } from "@/data/emoji";

export type { ClientTask };

function order(t: ClientTask) {
  if (!t.unlocked) return 3;
  if (!t.available) return 2;
  return t.custom ? 0 : 1;
}

export default function TaskList({
  tasks,
  emptyLine = "Nothing here yet.",
  showFilters = false,
  categories = [],
  limit,
}: {
  tasks: ClientTask[];
  emptyLine?: string;
  showFilters?: boolean;
  /** Category names offered in the editor. */
  categories?: string[];
  /** Show this many, with a button for the rest. */
  limit?: number;
}) {
  const flow = useTaskFlow({ categories });
  const [category, setCategory] = useState("All");
  const [stat, setStat] = useState<StatKey | "All">("All");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [scores, setScores] = useState<Map<string, number> | null>(null);
  const ai = useAiStatus();

  // Search by meaning: "get stronger" finds push-ups, "calm down" finds breathing.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setScores(null);
      return;
    }
    let live = true;
    const id = setTimeout(async () => {
      const r = await searchTasks(q, tasks).catch(() => null);
      if (live) setScores(r);
    }, 280);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [query, tasks, ai.status]);

  const cats = useMemo(() => ["All", ...Array.from(new Set(tasks.map((t) => t.category))).sort()], [tasks]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = (t: ClientTask) => {
      if (q === "") return 1;
      const plain = t.title.toLowerCase().includes(q) || t.category.toLowerCase().includes(q) ? 0.6 : 0;
      return plain + (scores?.get(t.key) ?? 0);
    };
    return tasks
      .filter((t) => (category === "All" || t.category === category) && (stat === "All" || (t.stats[stat] ?? 0) > 0) && match(t) > 0)
      .sort((a, b) => (q ? match(b) - match(a) : 0) || order(a) - order(b) || (b.fit ?? 0) - (a.fit ?? 0) || a.levelUnlocked - b.levelUnlocked);
  }, [tasks, category, stat, query, scores]);

  const shown = limit && !showAll ? visible.slice(0, limit) : visible;

  return (
    <>
      {showFilters && (
        <div style={{ marginBottom: 12 }}>
          <label className="search" style={{ display: "block", marginBottom: 10 }}>
            <span className="sr-only">Search tasks</span>
            <Icon name="search" />
            <input
              className="input"
              placeholder={ai.status === "ready" ? "Search by idea, e.g. get stronger, calm down" : "Search tasks, e.g. cook, sew, budget"}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="filters" role="group" aria-label="Filter by stat" data-sfx="select">
            <button className="filter" aria-pressed={stat === "All"} onClick={() => setStat("All")}>
              All stats
            </button>
            {STATS.map((s) => (
              <button
                key={s.key}
                className="filter"
                style={{ ["--c" as string]: s.colour }}
                aria-pressed={stat === s.key}
                onClick={() => setStat(stat === s.key ? "All" : s.key)}
                title={s.meaning}
              >
                {s.name}
              </button>
            ))}
          </div>
          <div className="filters" role="group" aria-label="Filter by category" data-sfx="select">
            {cats.map((c) => (
              <button key={c} className="filter" aria-pressed={category === c} onClick={() => setCategory(c)}>
                {c !== "All" && <Emoji name={CATEGORY_ICONS[c] ?? "sparkles"} size={16} />}
                {c}
              </button>
            ))}
          </div>
        </div>
      )}

      {shown.length === 0 ? (
        <div className="empty">
          <Emoji name="hourglass" size={44} animated />
          <p>{emptyLine}</p>
        </div>
      ) : (
        <div className="stack stagger" key={`${category}-${stat}`}>
          {shown.map((t) => {
            const d = DIFFICULTY[t.difficulty];
            const gains = STATS.filter((s) => (t.stats[s.key] ?? 0) > 0);
            const done = t.unlocked && !t.available;
            return (
              <button
                key={t.key}
                className={`trow ${!t.unlocked ? "trow--locked" : ""} ${done ? "trow--done" : ""} ${t.hidden ? "trow--hidden" : ""}`}
                onClick={() => flow.open(t)}
                data-sfx="none"
              >
                <Diamond size={58} variant="tint" tint={d.colour}>
                  <Emoji name={t.icon} size={28} />
                </Diamond>
                <span>
                  <span className="trow-title">{t.title}</span>
                  <span className="trow-meta">
                    <span>{REPEAT_LABEL[t.repeat]}</span>
                    {gains.map((s) => (
                      <span key={s.key} className="gain" style={{ ["--c" as string]: s.colour }}>
                        +{t.stats[s.key]} {s.key}
                      </span>
                    ))}
                    {!t.unlocked && <span>Level {t.levelUnlocked}</span>}
                    {done && <span style={{ color: "var(--good)" }}>{nextResetLabel(t.repeat)}</span>}
                  </span>
                </span>
                <span className="trow-end">
                  {!t.unlocked ? (
                    <Diamond size={46} variant="ghost">
                      <Icon name="lock" size={16} />
                    </Diamond>
                  ) : done ? (
                    <Diamond size={46} variant="solid" tint="var(--good)">
                      <Icon name="check" size={18} />
                    </Diamond>
                  ) : (
                    <Diamond size={46} variant="solid" tint={d.colour}>
                      <span className="dia-num" style={{ fontSize: 17 }}>
                        {t.points}
                      </span>
                    </Diamond>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {limit && visible.length > limit && (
        <button className="btn btn--ghost btn--block" style={{ marginTop: 12 }} onClick={() => setShowAll((s) => !s)}>
          {showAll ? "Show fewer" : `Show all ${visible.length}`}
        </button>
      )}

      {flow.ui}
    </>
  );
}
