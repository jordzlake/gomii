"use client";

import { useMemo, useState } from "react";
import gsap from "gsap";
import BookShelf from "./BookShelf";
import Emoji from "./Emoji";
import Link from "next/link";
import RoutineGroups from "./RoutineGroups";
import TaskList from "./TaskList";
import { nextBackdrop } from "@/lib/backdrop";
import { PRESET_TASKS } from "@/lib/tasks";
import type { ClientTask } from "@/lib/taskMeta";

/** A built-in quest as [key, flags, fit], or one of your own tasks in full. */
export type SlimTask = [key: string, flags: number, fit: number] | ClientTask;
const POOL = new Map(PRESET_TASKS.map((t) => [t.key, t]));

function expand(list: SlimTask[]): ClientTask[] {
  return list.flatMap((t) => {
    if (!Array.isArray(t)) return [t];
    const p = POOL.get(t[0]);
    return p ? [{ ...p, available: Boolean(t[1] & 1), unlocked: Boolean(t[1] & 2), hidden: Boolean(t[1] & 4), fit: t[2] }] : [];
  });
}

type Tab = "quests" | "yours" | "reading";
const ORDER: Tab[] = ["quests", "yours", "reading"];

/** Quests first; your own tasks and the reading list have tabs of their own. */
export default function QuestsView({
  visible: slimVisible,
  hidden: slimHidden,
  books,
  categories,
  initialTab,
  personal,
}: {
  personal: boolean;
  visible: SlimTask[];
  hidden: SlimTask[];
  books: ClientTask[];
  categories: string[];
  initialTab: Tab;
}) {
  const [tab, setTab] = useState(initialTab);
  const visible = useMemo(() => expand(slimVisible), [slimVisible]);
  const hidden = useMemo(() => expand(slimHidden), [slimHidden]);
  const mine = useMemo(() => visible.filter((t) => t.custom), [visible]);
  const quests = useMemo(() => visible.filter((t) => !t.custom), [visible]);

  function pick(next: Tab) {
    if (next === tab) return;
    nextBackdrop();
    const forward = ORDER.indexOf(next) > ORDER.indexOf(tab);
    const body = document.querySelector(".quests-body");
    const swap = () => {
      setTab(next);
      window.history.replaceState(null, "", next === "quests" ? "?" : `?tab=${next}`);
      requestAnimationFrame(() =>
        gsap.fromTo(".quests-body", { opacity: 0, x: forward ? 30 : -30 }, { opacity: 1, x: 0, duration: 0.4, ease: "power3.out", clearProps: "all" })
      );
    };
    if (body) gsap.to(body, { opacity: 0, x: forward ? -30 : 30, duration: 0.14, ease: "power2.in", onComplete: swap });
    else swap();
  }

  return (
    <>
      <div className="seg" role="tablist" style={{ marginTop: 18 }} data-sfx="select">
        <button role="tab" aria-selected={tab === "quests"} aria-pressed={tab === "quests"} onClick={() => pick("quests")}>
          Quests · {quests.length}
        </button>
        <button role="tab" aria-selected={tab === "yours"} aria-pressed={tab === "yours"} onClick={() => pick("yours")}>
          Yours · {mine.length}
        </button>
        <button role="tab" aria-selected={tab === "reading"} aria-pressed={tab === "reading"} onClick={() => pick("reading")}>
          Reading · {books.length}
        </button>
      </div>

      <div className="quests-body">
        {tab === "quests" ? (
          <>
            <div className="section-head">
              <h2>{personal ? "Picked for you" : "All quests"}</h2>
              <span>{quests.length}</span>
            </div>
            <TaskList tasks={quests} categories={categories} showFilters limit={24} emptyLine="Nothing matches that filter." />

            <details className="panel" style={{ marginTop: 24 }}>
              <summary className="label" style={{ cursor: "pointer" }}>Hidden · {hidden.length}</summary>
              <div style={{ marginTop: 14 }}>
                <TaskList
                  tasks={hidden}
                  categories={categories}
                  emptyLine="Nothing hidden. Open any task and choose Hide to tuck it away."
                />
              </div>
            </details>
          </>
        ) : tab === "yours" ? (
          mine.length ? (
            <div style={{ marginTop: 20 }}>
              <button className="btn btn--ghost btn--block" onClick={() => window.dispatchEvent(new Event("gomii:about"))}>
                ✦ Make me a list
              </button>
              <RoutineGroups tasks={mine} categories={categories} />
            </div>
          ) : (
            <div className="empty" style={{ marginTop: 20 }}>
              <Emoji name="sparkles" size={44} animated />
              <p>Nothing of yours yet. Tell Miimii what you want to do and get a list made for you.</p>
              <button className="btn btn--sm" style={{ marginTop: 6 }} onClick={() => window.dispatchEvent(new Event("gomii:about"))}>Make me a list</button>
              <Link href="/create" className="btn btn--quiet btn--sm">Write one myself</Link>
            </div>
          )
        ) : (
          <>
            <div className="section-head">
              <h2>Reading list</h2>
              <span>Open Library · Gutenberg</span>
            </div>
            <p className="muted" style={{ fontSize: 15, marginTop: -4 }}>
              This week&apos;s most-read books and the most downloaded free classics. Finishing one is a big task: +2 Skill, +2
              Culture, +1 Success. One also turns up in your daily draw now and then.
            </p>
            <BookShelf books={books} grid />
          </>
        )}
      </div>
    </>
  );
}
