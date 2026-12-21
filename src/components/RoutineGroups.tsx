"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import TaskCard from "./TaskCard";
import TaskList from "./TaskList";
import { useTaskFlow } from "./useTaskFlow";
import { burstFrom, reducedMotion } from "@/lib/fx";
import type { ClientTask, Repeat } from "@/lib/taskMeta";

const GROUPS: { repeat: Repeat; label: string; done: string }[] = [
  { repeat: "daily", label: "Daily", done: "today" },
  { repeat: "weekly", label: "Weekly", done: "this week" },
  { repeat: "monthly", label: "Monthly", done: "this month" },
  { repeat: "yearly", label: "Yearly", done: "this year" },
  { repeat: "once", label: "One-offs", done: "so far" },
];
const PER_ROW = 5;

/** Your own tasks by rhythm: daily ones as diamond cards like the daily draw, the rest as lists. */
export default function RoutineGroups({ tasks, categories }: { tasks: ClientTask[]; categories: string[] }) {
  const flow = useTaskFlow({ categories });
  const groups = GROUPS.map((g) => ({
    ...g,
    tasks: tasks
      .filter((t) => t.repeat === g.repeat)
      .map((t) => ({ ...t, done: !t.available }))
      .sort((a, b) => Number(a.done) - Number(b.done)),
  })).filter((g) => g.tasks.length > 0);

  return (
    <>
      {groups.map((g) => (
        <section key={g.repeat} className="routine-group" aria-label={`${g.label} tasks`}>
          <div className="routine-head">
            <h3>{g.label}</h3>
            <span className="label">
              {g.tasks.filter((t) => t.done).length}/{g.tasks.length} {g.done}
            </span>
          </div>
          {g.repeat === "daily" ? <Lattice tasks={g.tasks} onOpen={flow.open} /> : <TaskList tasks={g.tasks} categories={categories} limit={8} />}
        </section>
      ))}
      {flow.ui}
    </>
  );
}

function Lattice({ tasks, onOpen }: { tasks: ClientTask[]; onOpen: (t: ClientTask) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const signature = tasks.map((t) => t.key).sort().join("|");
  const dealt = useRef("");

  // New cards drop in with a puff, like the daily hand.
  useEffect(() => {
    if (!box.current) return;
    const before = new Set(dealt.current.split("|"));
    const fresh = Array.from(box.current.querySelectorAll<HTMLElement>(".card")).filter((el) => !before.has(el.dataset.key ?? ""));
    dealt.current = signature;
    if (!fresh.length || reducedMotion()) return;
    gsap.fromTo(
      fresh,
      { opacity: 0, y: -30, rotate: -20, scale: 0.7 },
      { opacity: 1, y: 0, rotate: 0, scale: 1, duration: 0.6, stagger: 0.06, delay: 0.15, ease: "back.out(1.5)", clearProps: "transform,opacity" }
    );
    const timers = fresh.map((el, i) =>
      setTimeout(() => {
        const r = el.getBoundingClientRect();
        if (r.bottom > 0 && r.top < innerHeight) burstFrom(el, { count: 6, size: 18, speed: 1.5, life: 44 });
      }, 480 + i * 60)
    );
    return () => timers.forEach(clearTimeout);
  }, [signature]);

  const cols = Math.min(PER_ROW, tasks.length);
  const rows = Math.ceil(tasks.length / PER_ROW);
  // Rows interlock: every second card hangs half a diamond lower.
  const last = tasks.length - (rows - 1) * PER_ROW;
  const tall = last > 1 || rows > 1 ? Math.max(rows + (last > 1 ? 0.5 : 0), rows - 1 + 0.5) : 1;

  return (
    <div className="deck deck--group" ref={box} style={{ ["--w" as string]: (cols + 1) / 2, ["--h" as string]: tall }}>
      {tasks.map((t, i) => {
        const col = i % PER_ROW;
        return (
          <TaskCard
            key={t.key}
            task={t}
            index={i}
            onOpen={onOpen}
            still
            style={{ ["--col" as string]: col, ["--row" as string]: Math.floor(i / PER_ROW) + (col % 2 ? 0.5 : 0) }}
          />
        );
      })}
    </div>
  );
}
