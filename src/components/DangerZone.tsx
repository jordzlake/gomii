"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Portal from "./Portal";
import Diamond from "./Diamond";
import Emoji from "./Emoji";
import Icon from "./Icons";
import Meter from "./Meter";
import { sfx } from "@/lib/sound";

type Action = "tasks" | "account";

const COPY: Record<Action, { title: string; body: string; button: string; done: string }> = {
  tasks: {
    title: "Remove all your custom tasks?",
    body: "Every task you created will be deleted, along with any missed-routine notices for them. Your level, stats, history and goals stay as they are.",
    button: "Remove my tasks",
    done: "Your custom tasks are gone.",
  },
  account: {
    title: "Reset your whole account?",
    body: "Back to level 1 with zero stats, XP, coins and streak. Your custom tasks, goals, categories, history and cheers are deleted. Your sign-in, name, character and friends stay. This can't be undone.",
    button: "Reset everything",
    done: "Fresh start. Welcome back to level 1.",
  },
};

const WAIT = 5;

/** Two destructive buttons, each behind a confirmation that unlocks after 5 seconds. */
export default function DangerZone() {
  const router = useRouter();
  const [asking, setAsking] = useState<Action | null>(null);
  const [left, setLeft] = useState(WAIT);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!asking) return;
    setLeft(WAIT);
    const started = Date.now();
    const id = setInterval(() => {
      const remaining = Math.max(0, WAIT - Math.floor((Date.now() - started) / 1000));
      setLeft(remaining);
      if (remaining === 0) {
        clearInterval(id);
        sfx("select");
      }
    }, 200);
    return () => clearInterval(id);
  }, [asking]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!asking) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && setAsking(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [asking, busy]);

  async function confirm() {
    if (!asking || left > 0) return;
    setBusy(true);
    const res = await fetch("/api/account/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: asking }),
    });
    setBusy(false);
    if (!res.ok) {
      sfx("error");
      setToast((await res.json().catch(() => ({}))).error ?? "That didn't work. Try again.");
      return;
    }
    sfx(asking === "account" ? "swap" : "close");
    setToast(COPY[asking].done);
    setAsking(null);
    router.refresh();
  }

  const c = asking ? COPY[asking] : null;

  return (
    <>
      <div className="section-head">
        <h2>Danger zone</h2>
      </div>
      <div className="panel panel--flat danger">
        <div className="danger-row">
          <div>
            <b>Remove all custom tasks</b>
            <div className="muted" style={{ fontSize: 14 }}>Deletes every task you created. Progress stays.</div>
          </div>
          <button className="btn btn--ghost btn--sm danger-btn" onClick={() => setAsking("tasks")} data-sfx="open">
            <Icon name="trash" size={16} /> Remove tasks
          </button>
        </div>
        <div className="danger-row">
          <div>
            <b>Reset account</b>
            <div className="muted" style={{ fontSize: 14 }}>Back to level 1, and removes all custom tasks, goals and history.</div>
          </div>
          <button className="btn btn--hard btn--sm" onClick={() => setAsking("account")} data-sfx="open">
            <Icon name="shuffle" size={16} /> Reset
          </button>
        </div>
      </div>

      {c && asking && (
        <Portal>
          <div className="sheet" role="alertdialog" aria-modal="true" aria-label={c.title} onClick={() => !busy && setAsking(null)} data-sfx="none">
            <div className="sheet-card" onClick={(e) => e.stopPropagation()} data-sfx="none">
              <div className="detail-head">
                <Diamond size={120} variant="tint" tint="var(--hard)">
                  <Emoji name={asking === "account" ? "bolt" : "broom"} size={56} animated />
                </Diamond>
                <h2>{c.title}</h2>
              </div>
              <p className="detail-tip" style={{ ["--c" as string]: "var(--hard)" }}>{c.body}</p>

              <div style={{ marginBottom: 14 }}>
                <Meter value={WAIT - left} max={WAIT} colour="var(--hard)" slim />
              </div>

              <div className="detail-actions">
                <button className="btn btn--hard btn--block" disabled={left > 0 || busy} onClick={confirm} data-sfx="none" aria-live="polite">
                  {busy ? "Working" : left > 0 ? `Wait ${left}s` : c.button}
                </button>
                <button className="btn btn--ghost btn--block" disabled={busy} onClick={() => setAsking(null)} data-sfx="close">
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}

      {toast && (
        <Portal>
          <div className="toast" role="status">{toast}</div>
        </Portal>
      )}
    </>
  );
}
