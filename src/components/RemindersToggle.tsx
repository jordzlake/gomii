"use client";

import { useEffect, useState } from "react";
import { sfx } from "@/lib/sound";

const KEY = "gomii-reminders";
const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function toKey(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = "unsupported" | "blocked" | "off" | "on" | "busy";

/**
 * Turns reminders on for this device. With VAPID keys set, it subscribes to
 * Web Push so reminders arrive even when gomii is closed; without them, it
 * falls back to reminders while the app is open (see ReminderClock).
 */
export default function RemindersToggle() {
  const [state, setState] = useState<State>("off");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      setState("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setState("blocked");
      return;
    }
    (async () => {
      let on = localStorage.getItem(KEY) === "on" && Notification.permission === "granted";
      if (VAPID && "PushManager" in window) {
        const reg = await navigator.serviceWorker.ready;
        on = Boolean(await reg.pushManager.getSubscription()) && Notification.permission === "granted";
      }
      setState(on ? "on" : "off");
    })();
  }, []);

  async function enable() {
    setState("busy");
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      setState(perm === "denied" ? "blocked" : "off");
      return;
    }
    try {
      if (VAPID && "PushManager" in window) {
        const reg = await navigator.serviceWorker.ready;
        const sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(VAPID) }));
        const res = await fetch("/api/push", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subscription: sub.toJSON(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone }),
        });
        if (!res.ok) throw new Error();
        setNote("");
      } else {
        const reg = await navigator.serviceWorker.ready;
        await reg.showNotification("Reminders are on", {
          body: "While gomii is open, it will nudge you at 9:00, 13:00, 19:00 and 21:00.",
          icon: "/icons/wisp-192.png",
          tag: "gomii-hello",
        });
        setNote("These arrive while gomii is open. Set up push on the server for reminders when it is closed.");
      }
      localStorage.setItem(KEY, "on");
      sfx("coin");
      setState("on");
    } catch {
      sfx("error");
      setNote("Couldn't turn reminders on. Try again, or check your browser's notification settings.");
      setState("off");
    }
  }

  async function disable() {
    setState("busy");
    localStorage.setItem(KEY, "off");
    if (VAPID && "PushManager" in window) {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe().catch(() => undefined);
      }
    }
    sfx("close");
    setState("off");
  }

  const on = state === "on";
  const disabled = state === "busy" || state === "unsupported" || state === "blocked";

  return (
    <div className="track-row panel panel--flat" style={{ marginTop: 10 }}>
      <div>
        <b>Reminders</b>
        <div className="muted" style={{ fontSize: 14 }}>
          {state === "unsupported"
            ? "This browser can't show notifications. On iPhone, add gomii to your Home Screen first."
            : state === "blocked"
              ? "Notifications are blocked for gomii. Allow them in your browser or phone settings."
              : "Your hand at 9:00, cards left at 13:00, open routines at 19:00, and a last call at 21:00 for any you chose to lose points on."}
        </div>
        {note && <div className="faint" style={{ fontSize: 13, marginTop: 4 }}>{note}</div>}
      </div>
      <button
        className={`switch ${on ? "switch--on" : ""}`}
        role="switch"
        aria-checked={on}
        aria-label="Reminders"
        disabled={disabled}
        onClick={on ? disable : enable}
        data-sfx="none"
      >
        <span />
      </button>
    </div>
  );
}
