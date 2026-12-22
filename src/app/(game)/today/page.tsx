import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { customTasks, decorate, lastCompletions, recentCompletions, userCategories } from "@/lib/queries";
import { topBooks } from "@/lib/books";
import { doneToday, ensureDraw, weakestStats } from "@/lib/draw";
import { isAvailable, periodStart, PRESET_CATEGORIES, type ClientTask } from "@/lib/tasks";
import { DECK_BONUS, FREE_SWAPS, SWAP_COST, emptyStats, lifetimeXp } from "@/lib/stats";
import { getAvatar } from "@/data/emoji";
import TopBar from "@/components/TopBar";
import Hero from "@/components/Hero";
import DrawDeck from "@/components/DrawDeck";
import Suggestions from "@/components/Suggestions";
import TrackerStrip from "@/components/TrackerStrip";
import { logsFor } from "@/lib/logs";
import { trackersFor } from "@/lib/trackers";
import RoutineGroups from "@/components/RoutineGroups";
import Emoji from "@/components/Emoji";
import Diamond from "@/components/Diamond";
import { AboutCard } from "@/components/AboutYou";
import PenaltyNotice from "@/components/PenaltyNotice";
import { unseenPenalties } from "@/lib/penalty";

export const dynamic = "force-dynamic";

function ago(d: Date) {
  const mins = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

export default async function TodayPage() {
  const user = (await currentUser())!;
  const stats = { ...emptyStats(), ...user.stats };
  const db = await getDb();

  const [last, custom, history, books, mine, doneTodayCount, completedCount, weekCount, penalties] = await Promise.all([
    lastCompletions(user.id),
    customTasks(user.id),
    recentCompletions(user.id, 6),
    topBooks(),
    userCategories(user.id),
    db.collection("completions").countDocuments({ userId: user.id, completedAt: { $gte: periodStart("daily")! } }),
    db.collection("completions").countDocuments({ userId: user.id }),
    db.collection("completions").countDocuments({ userId: user.id, completedAt: { $gte: periodStart("weekly")! } }),
    unseenPenalties(user.id),
  ]);

  const hidden = new Set(user.hiddenTasks ?? []);
  const { draw, cards } = await ensureDraw(user, { level: user.level, stats, last, hidden, books });
  const weakest = weakestStats(stats);

  const hand: ClientTask[] = cards.map((t) => ({
    ...t,
    unlocked: true,
    available: isAvailable(t.repeat, last[t.key] ?? null),
    hidden: hidden.has(t.key),
    done: doneToday(t.key, last),
    inDraw: true,
    focus: weakest.slice(0, 2).find((k) => (t.stats[k] ?? 0) > 0) ?? null,
  }));

  // Finished one-offs leave the board; they stay under Yours on Quests.
  const routines = decorate(custom, user.level, last, hidden).filter((t) => !t.hidden && (t.repeat !== "once" || t.available));
  const categories = Array.from(new Set([...mine.map((c) => c.name), ...PRESET_CATEGORIES, "Custom"]));
  const avatar = getAvatar(user.avatarId);
  const trackers = trackersFor(user.profile, user.trackers);
  const logs = await logsFor(user.id, trackers, 8);
  const freeLeft = Math.max(0, FREE_SWAPS - draw.swaps);

  return (
    <>
      <TopBar user={user} title="Today" />

      {penalties.length > 0 && (
        <PenaltyNotice
          items={penalties.map((p) => ({
            id: p._id.toString(),
            title: p.title,
            repeat: p.repeat,
            missed: p.missed,
            xp: p.xp,
            stats: p.stats,
          }))}
        />
      )}

      <Hero
        name={user.username}
        tint={avatar.tint}
        level={user.level}
        xp={user.xp}
        totalXp={lifetimeXp(user.level, user.xp)}
        streak={user.streak}
        coins={user.coins}
        doneToday={doneTodayCount}
        drawDone={hand.filter((c) => c.done).length}
        drawSize={hand.length}
        completedCount={completedCount}
        weekCount={weekCount}
      />

      {!user.profile && <AboutCard />}

      <div className="section-head">
        <h2>Today&apos;s draw</h2>
        <span>{freeLeft > 0 ? `${freeLeft} free ${freeLeft === 1 ? "swap" : "swaps"}` : "swaps cost coins"}</span>
      </div>
      <DrawDeck
        cards={JSON.parse(JSON.stringify(hand))}
        swaps={draw.swaps}
        freeSwaps={FREE_SWAPS}
        swapCost={SWAP_COST}
        bonusClaimed={draw.bonus}
        bonusXp={DECK_BONUS.xp}
      />

      {trackers.length > 0 && <TrackerStrip kinds={trackers} logs={logs} />}

      <Suggestions categories={categories} />

      <div className="section-head">
        <h2>Your tasks</h2>
        <span>{routines.filter((t) => t.available).length} waiting</span>
      </div>
      {routines.length === 0 ? (
        <div className="empty">
          <Emoji name="sparkles" size={44} animated />
          <p>Tasks you make yourself live here. Tap Miimii and say one out loud, or write it.</p>
          <Link href="/create" className="btn btn--sm" style={{ marginTop: 6 }}>Make one</Link>
        </div>
      ) : (
        <RoutineGroups tasks={JSON.parse(JSON.stringify(routines))} categories={categories} />
      )}

      <div className="section-head">
        <h2>Recently done</h2>
      </div>
      {history.length === 0 ? (
        <div className="empty">
          <Emoji name="hourglass" size={44} animated />
          <p>Your log is empty. Tap a card above to start it.</p>
        </div>
      ) : (
        <div className="ledger stagger">
          {history.map((c) => (
            <div className="ledger-row" key={c._id.toString()}>
              <Diamond size={40} variant="solid" tint="var(--good)">
                <span style={{ fontSize: 13 }}>✓</span>
              </Diamond>
              <div>
                {c.title}
                <small>{c.category} · {ago(c.completedAt)} ago</small>
              </div>
              <span className="num">+{c.xp} XP</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
