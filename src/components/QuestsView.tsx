"use client";

import { useState } from "react";
import gsap from "gsap";
import BookShelf from "./BookShelf";
import TaskList from "./TaskList";
import { nextBackdrop } from "@/lib/backdrop";
import type { ClientTask } from "@/lib/taskMeta";

/** Quests first; the reading list sits on its own tab. */
export default function QuestsView({
  visible,
  hidden,
  books,
  categories,
  initialTab,
}: {
  visible: ClientTask[];
  hidden: ClientTask[];
  books: ClientTask[];
  categories: string[];
  initialTab: "quests" | "reading";
}) {
  const [tab, setTab] = useState(initialTab);

  function pick(next: "quests" | "reading") {
    if (next === tab) return;
    nextBackdrop();
    const body = document.querySelector(".quests-body");
    const swap = () => {
      setTab(next);
      window.history.replaceState(null, "", next === "reading" ? "?tab=reading" : "?");
      requestAnimationFrame(() =>
        gsap.fromTo(".quests-body", { opacity: 0, x: next === "reading" ? 30 : -30 }, { opacity: 1, x: 0, duration: 0.4, ease: "power3.out", clearProps: "all" })
      );
    };
    if (body) gsap.to(body, { opacity: 0, x: next === "reading" ? -30 : 30, duration: 0.14, ease: "power2.in", onComplete: swap });
    else swap();
  }

  return (
    <>
      <div className="seg" role="tablist" style={{ marginTop: 18 }} data-sfx="select">
        <button role="tab" aria-selected={tab === "quests"} aria-pressed={tab === "quests"} onClick={() => pick("quests")}>
          Quests · {visible.length}
        </button>
        <button role="tab" aria-selected={tab === "reading"} aria-pressed={tab === "reading"} onClick={() => pick("reading")}>
          Reading list · {books.length}
        </button>
      </div>

      <div className="quests-body">
        {tab === "quests" ? (
          <>
            <div className="section-head">
              <h2>All quests</h2>
              <span>{visible.length}</span>
            </div>
            <TaskList tasks={visible} categories={categories} showFilters limit={40} emptyLine="Nothing matches that filter." />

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
