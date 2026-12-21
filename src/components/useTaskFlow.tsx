"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Portal from "./Portal";
import TaskSheet from "./TaskSheet";
import TaskEditor from "./TaskEditor";
import RewardOverlay, { Reward } from "./RewardOverlay";
import type { ClientTask } from "@/lib/taskMeta";
import { removeTask } from "@/lib/taskActions";
import { sfx } from "@/lib/sound";

type Toast = string | { text: string; undo: () => void };

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}

/**
 * Open a task, finish it, swap it, hide it. Every list uses the same flow, so
 * the sheet, the reward screen and the toasts look the same everywhere.
 */
export function useTaskFlow({ categories = [] as string[], onSwapped }: { categories?: string[]; onSwapped?: () => void } = {}) {
  const router = useRouter();
  const [open, setOpen] = useState<ClientTask | null>(null);
  const [editing, setEditing] = useState<ClientTask | null>(null);
  const [reward, setReward] = useState<Reward | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), typeof toast === "string" ? 2600 : 6500);
    return () => clearTimeout(id);
  }, [toast]);

  const complete = useCallback(
    async (t: ClientTask) => {
      setBusy(true);
      const { ok, data } = await call("/api/complete", "POST", { key: t.key });
      setBusy(false);
      if (!ok) {
        sfx("error");
        setToast(data.error ?? "Could not save that.");
        return;
      }
      setOpen(null);
      setReward({ ...data, kind: "task" });
      router.refresh();
      window.dispatchEvent(new Event("gomii:coach"));
      window.dispatchEvent(new Event("gomii:cheer"));
    },
    [router]
  );

  const swap = useCallback(
    async (t: ClientTask) => {
      setBusy(true);
      const { ok, data } = await call("/api/draw", "POST", { action: "swap", key: t.key });
      setBusy(false);
      if (!ok) {
        sfx("error");
        setToast(data.error ?? "Could not swap that card.");
        return;
      }
      sfx("swap");
      setOpen(null);
      setToast(data.spent ? `Swapped for ${data.spent} coins` : "New card dealt");
      onSwapped?.();
      router.refresh();
    },
    [router, onSwapped]
  );

  const hide = useCallback(
    async (t: ClientTask, hidden: boolean) => {
      setBusy(true);
      await call("/api/tasks/hidden", "PATCH", { key: t.key, hidden });
      setBusy(false);
      setOpen(null);
      sfx(hidden ? "close" : "select");
      if (hidden) setToast({ text: `Removed “${t.title}”`, undo: () => hide(t, false) });
      else setToast("Back on the board.");
      router.refresh();
    },
    [router]
  );

  const remove = useCallback(
    async (t: ClientTask) => {
      setBusy(true);
      const r = await removeTask(t);
      setBusy(false);
      setOpen(null);
      sfx(r.ok ? "close" : "error");
      setToast(
        r.ok
          ? {
              text: `Removed “${t.title}”`,
              undo: async () => {
                await r.undo?.();
                setToast("Back on the board.");
                router.refresh();
              },
            }
          : r.error ?? "Could not remove that."
      );
      router.refresh();
    },
    [router]
  );

  const ui = (
    <Portal>
      {open && (
        <TaskSheet
          task={open}
          busy={busy}
          onClose={() => setOpen(null)}
          actions={{
            complete,
            swap,
            hide,
            remove,
            edit: (t) => {
              setOpen(null);
              setEditing(t);
            },
          }}
        />
      )}
      {editing && <TaskEditor task={editing} categories={categories} onClose={() => setEditing(null)} />}
      {reward && <RewardOverlay reward={reward} onClose={() => setReward(null)} />}
      {toast && (
        <div className="toast" role="status">
          {typeof toast === "string" ? toast : (
            <>
              {toast.text}
              <button className="toast-undo" onClick={toast.undo}>Undo</button>
            </>
          )}
        </div>
      )}
    </Portal>
  );

  return { open: setOpen, edit: setEditing, complete, setToast, ui };
}
