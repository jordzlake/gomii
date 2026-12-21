"use client";

import { useEffect } from "react";

const SLOTS = [
  { id: "morning", hour: 9 },
  { id: "midday", hour: 13 },
  { id: "evening", hour: 19 },
  { id: "lastcall", hour: 21 },
];

/**
 * In-app reminders, for setups without server push: while gomii is open,
 * checks once a minute and shows each slot's reminder once a day.
 */
export default function ReminderClock() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return; // server push handles it
    if (!("Notification" in window) || !("serviceWorker" in navigator)) return;

    const tick = async () => {
      if (localStorage.getItem("gomii-reminders") !== "on" || Notification.permission !== "granted") return;
      const now = new Date();
      const slot = SLOTS.find((s) => s.hour === now.getHours());
      if (!slot) return;
      const day = now.toDateString();
      const mark = `gomii-reminded-${slot.id}`;
      if (localStorage.getItem(mark) === day) return;
      localStorage.setItem(mark, day);
      const weekday = now.toLocaleDateString("en-US", { weekday: "short" });
      const res = await fetch(`/api/reminder?slot=${slot.id}&weekday=${weekday}`).catch(() => null);
      const data = await res?.json().catch(() => null);
      if (!data?.reminder) return;
      const reg = await navigator.serviceWorker.ready;
      reg.showNotification(data.reminder.title, {
        body: data.reminder.body,
        tag: data.reminder.tag,
        icon: "/icons/wisp-192.png",
        badge: "/icons/wisp-badge.png",
        data: { url: data.reminder.url },
      });
    };

    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);

  return null;
}
