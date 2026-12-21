"use client";

import { useEffect } from "react";
import Diamond from "./Diamond";
import Emoji from "./Emoji";
import Icon from "./Icons";
import { DIFFICULTY, STATS, XP_PER_POINT, missCost } from "@/lib/stats";
import { sfx } from "@/lib/sound";
import { REPEAT_LABEL, nextResetLabel, type ClientTask } from "@/lib/taskMeta";

export type SheetActions = {
  complete: (t: ClientTask) => void;
  swap?: (t: ClientTask) => void;
  hide: (t: ClientTask, hidden: boolean) => void;
  edit?: (t: ClientTask) => void;
  remove?: (t: ClientTask) => void;
};

/** Everything about one task, with the button that finishes it. */
export default function TaskSheet({
  task,
  busy,
  actions,
  onClose,
}: {
  task: ClientTask;
  busy: boolean;
  actions: SheetActions;
  onClose: () => void;
}) {
  const d = DIFFICULTY[task.difficulty];
  const gains = STATS.filter((s) => (task.stats[s.key] ?? 0) > 0);

  useEffect(() => {
    sfx("open");
  }, []);

  const close = () => {
    sfx("close");
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        sfx("close");
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={task.title} onClick={close} data-sfx="none">
      <div className="sheet-card" style={{ ["--c" as string]: d.colour }} onClick={(e) => e.stopPropagation()} data-sfx="tap">
        <button className="icon-btn sheet-close" onClick={close} aria-label="Close" data-sfx="none">
          <Icon name="close" />
        </button>

        <div className="detail-head">
          {task.cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="book-cover" src={task.cover} alt="" />
          ) : (
            <Diamond size={150} variant="tint" tint={d.colour}>
              <Emoji name={task.icon} size={72} animated />
            </Diamond>
          )}
          <span className="label">
            {task.category} · {REPEAT_LABEL[task.repeat]} · <span style={{ color: d.colour }}>{d.label}</span>
          </span>
          <h2>{task.title}</h2>
          {task.byline && <span className="muted" style={{ fontSize: 14 }}>{task.byline}</span>}
        </div>

        {task.tip && <p className="detail-tip">{task.tip}</p>}

        <div className="detail-gains">
          {gains.map((s) => (
            <Diamond key={s.key} size={76} variant="tint" tint={s.colour}>
              <span className="dia-num" style={{ color: s.colour }}>
                +{task.stats[s.key]}
                <small>{s.key}</small>
              </span>
            </Diamond>
          ))}
          <Diamond size={76} variant="dark">
            <span className="dia-num">
              {task.points * XP_PER_POINT}
              <small>XP</small>
            </span>
          </Diamond>
        </div>

        {task.penalty && task.repeat !== "once" && (
          <p className="stake">
            Skip a {({ daily: "day", weekly: "week", monthly: "month", yearly: "year" } as Record<string, string>)[task.repeat]} and lose{" "}
            <b>{missCost(task.stats).xp} XP</b> and half its stat points. Your level stays safe.
          </p>
        )}

        <div className="detail-actions">
          {!task.unlocked ? (
            <div className="note note--info">Unlocks at level {task.levelUnlocked}. Keep going.</div>
          ) : task.available ? (
            <button
              className="btn btn--block"
              style={{ ["--b" as string]: d.colour }}
              disabled={busy}
              data-sfx="none"
              onClick={() => actions.complete(task)}
            >
              <Icon name="check" /> {busy ? "Saving" : "Mark complete"}
            </button>
          ) : (
            <div className="note note--good">
              Done. {nextResetLabel(task.repeat)}.
            </div>
          )}

          <div className="row">
            {task.inDraw && task.available && actions.swap && (
              <button className="btn btn--ghost btn--sm" disabled={busy} data-sfx="none" onClick={() => actions.swap!(task)}>
                <Icon name="swap" size={16} /> Swap card
              </button>
            )}
            {task.url && (
              <a className="btn btn--ghost btn--sm" href={task.url} target="_blank" rel="noreferrer">
                <Icon name="external" size={16} /> Open book
              </a>
            )}
            {actions.edit && task.unlocked && !task.key.startsWith("b_") && !task.hidden && (
              <button className="btn btn--ghost btn--sm" onClick={() => actions.edit!(task)}>
                <Icon name="edit" size={16} /> Edit
              </button>
            )}
            {task.hidden ? (
              <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => actions.hide(task, false)}>
                <Icon name="eye" size={16} /> Put back
              </button>
            ) : (
              <button
                className="btn btn--ghost btn--sm"
                disabled={busy}
                onClick={() => (task.custom && actions.remove ? actions.remove(task) : actions.hide(task, true))}
                data-sfx="none"
              >
                <Icon name="trash" size={16} /> Remove
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
