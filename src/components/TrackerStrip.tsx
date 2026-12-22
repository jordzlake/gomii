"use client";

import Link from "next/link";
import Emoji from "./Emoji";
import { TRACKERS, type BookLog, type Log, type TrackerKind, type WorkoutLog } from "@/lib/trackers";

const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

/** One line per tracker on Today, saying where things stand. */
export default function TrackerStrip({ kinds, logs }: { kinds: TrackerKind[]; logs: Log[] }) {
  const line = (k: TrackerKind) => {
    const mine = logs.filter((l) => l.kind === k);
    if (k === "meals") {
      const n = mine.filter((l) => isToday(l.at)).length;
      return n ? `${n} ${n === 1 ? "meal" : "meals"} today` : "What did you eat?";
    }
    if (k === "workouts") {
      const week = (mine as WorkoutLog[]).filter((l) => Date.now() - Date.parse(l.at) < 7 * 86_400_000);
      return week.length ? `${week.length} this week, ${week.reduce((n, w) => n + w.minutes, 0)} min` : "Log a session";
    }
    const now = (mine as BookLog[]).find((b) => b.status === "reading");
    return now ? (now.pages ? `${now.title}, ${Math.round((now.page / now.pages) * 100)}%` : now.title) : "Pick your next book";
  };
  return (
    <section>
      <div className="section-head">
        <h2>Your trackers</h2>
      </div>
      <div className="track-strip">
        {TRACKERS.filter((t) => kinds.includes(t.kind)).map((t) => (
          <Link key={t.kind} href={`/track?tab=${t.kind}`} className="track-tile">
            <Emoji name={t.icon} size={30} />
            <span>
              <b>{t.label}</b>
              <small suppressHydrationWarning>{line(t.kind)}</small>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
