import { getDb } from "./db";
import type { SessionUser } from "./auth";
import { customTasks, goalsFor, lastCompletions, type CompletionDoc } from "./queries";
import { PRESET_TASKS, isAvailable, periodStart } from "./tasks";
import type { ClientTask, Task } from "./taskMeta";
import { DECK_BONUS, STATS, STAT_KEYS, StatKey, emptyStats, missCost } from "./stats";
import { dayKey } from "./draw";
import { LADDERS } from "@/data/ladders";
import { discoveryTask, todaysDiscoveries } from "./discover";

// Miimii's brain, the rules half. Looks at what the player has done and offers
// what comes next: the next rung of something they've started, a quick task for
// a stat that hasn't moved, the next step of a goal, routines at risk, new
// unlocks, and today's culture picks. The on-device model then re-orders these
// by what the player tends to enjoy (see components/Mascot.tsx).

export type CoachTip = {
  id: string;
  kind: "risk" | "streak" | "ladder" | "goal" | "neglect" | "deck" | "unlock" | "culture" | "rest";
  text: string;
  task?: ClientTask;
  href?: string;
  /** How much it matters right now, 0..1. */
  score: number;
};

const byTitle = new Map(PRESET_TASKS.map((t) => [t.title, t]));
const DAY = 86_400_000;

function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export async function coachFor(user: SessionUser): Promise<{ tips: CoachTip[]; interests: string[] }> {
  const db = await getDb();
  const now = Date.now();
  const today = dayKey();
  const startOfDay = periodStart("daily")!;
  const hidden = new Set(user.hiddenTasks ?? []);

  const [last, custom, goals, recent, discoveries] = await Promise.all([
    lastCompletions(user.id),
    customTasks(user.id),
    goalsFor(user.id),
    db
      .collection<CompletionDoc>("completions")
      .find({ userId: user.id, completedAt: { $gte: new Date(now - 30 * DAY) } })
      .sort({ completedAt: -1 })
      .limit(60)
      .toArray(),
    todaysDiscoveries(),
  ]);

  const usable = (t: Task) => t.levelUnlocked <= user.level && !hidden.has(t.key) && isAvailable(t.repeat, last[t.key] ?? null);
  const view = (t: Task): ClientTask => ({ ...t, unlocked: true, available: isAvailable(t.repeat, last[t.key] ?? null), hidden: hidden.has(t.key) });
  const tips: CoachTip[] = [];
  const offered = new Set<string>();
  const offer = (tip: CoachTip) => {
    if (tip.task) {
      if (offered.has(tip.task.key)) return;
      offered.add(tip.task.key);
    }
    tips.push(tip);
  };

  // Routines still open late in the day; those with the penalty on come first.
  const hour = new Date().getHours();
  for (const r of custom) {
    if (r.repeat !== "daily" || hidden.has(r.key)) continue;
    if (last[r.key] && last[r.key] >= startOfDay) continue;
    if (hour < 15) continue;
    offer({
      id: `risk:${r.key}:${today}`,
      kind: "risk",
      text: r.penalty
        ? `“${r.title}” is still open today. Skipping it costs ${missCost(r.stats).xp} XP.`
        : `“${r.title}” is still open today. Fancy ticking it off?`,
      task: view(r),
      score: r.penalty ? 0.97 : 0.72,
    });
  }

  // Streak keeper.
  const doneToday = recent.some((c) => new Date(c.completedAt) >= startOfDay);
  if (!doneToday && user.streak > 0) {
    const quick = PRESET_TASKS.filter((t) => usable(t) && t.points <= 2 && t.repeat === "daily");
    const pick = quick[Math.floor(seeded(`streak:${user.id}:${today}`)() * quick.length)];
    if (pick) {
      offer({
        id: `streak:${today}`,
        kind: "streak",
        text: `Your ${user.streak}-day streak needs one task today. “${pick.title}” takes minutes.`,
        task: view(pick),
        score: 0.9,
      });
    }
  }

  // Ladders: what comes after something they've done.
  const ladderTips: CoachTip[] = [];
  for (const l of LADDERS) {
    const rungs = l.rungs.map((title) => byTitle.get(title)).filter(Boolean) as Task[];
    let top = -1;
    let when = 0;
    rungs.forEach((t, i) => {
      if (last[t.key]) {
        top = i;
        when = Math.max(when, new Date(last[t.key]).getTime());
      }
    });
    if (top < 0) continue;
    const next = rungs.slice(top + 1).find(usable);
    if (!next) continue;
    const fresh = now - when < 14 * DAY;
    ladderTips.push({
      id: `ladder:${next.key}`,
      kind: "ladder",
      text: `You've done “${rungs[top].title}”. Ready for the next step: “${next.title}”?`,
      task: view(next),
      score: fresh ? 0.86 : 0.62,
    });
  }
  ladderTips.sort((a, b) => b.score - a.score).slice(0, 3).forEach(offer);

  // Goal steps.
  for (const g of goals) {
    if (g.completed) continue;
    const next = (g.steps ?? []).find((s) => !s.done);
    if (next) {
      offer({ id: `goal:${g._id}:${next.id}`, kind: "goal", text: `Next on “${g.title}”: ${next.title}.`, href: "/goals", score: 0.8 });
    } else if (!(g.steps ?? []).length && now - new Date(g.createdAt).getTime() > 2 * DAY) {
      offer({
        id: `goalsplit:${g._id}`,
        kind: "goal",
        text: `Big goals go better in small steps. Want me to suggest some for “${g.title}”?`,
        href: "/goals",
        score: 0.55,
      });
    }
  }

  // Stats that haven't moved this week.
  const week = emptyStats();
  for (const c of recent) {
    if (now - new Date(c.completedAt).getTime() > 7 * DAY) continue;
    for (const k of STAT_KEYS) week[k] += (c.stats as Partial<Record<StatKey, number>>)[k] ?? 0;
  }
  const rng = seeded(`neglect:${user.id}:${today}`);
  STAT_KEYS.filter((k) => week[k] === 0)
    .sort(() => rng() - 0.5)
    .slice(0, 2)
    .forEach((k) => {
      const pool = PRESET_TASKS.filter((t) => usable(t) && (t.stats[k] ?? 0) > 0 && t.points <= 3);
      const pick = pool[Math.floor(rng() * pool.length)];
      const stat = STATS.find((s) => s.key === k)!;
      if (pick) {
        offer({
          id: `neglect:${k}:${today}`,
          kind: "neglect",
          text: `Your ${stat.name} hasn't grown this week. Here's a quick one: “${pick.title}”.`,
          task: view(pick),
          score: 0.72,
        });
      }
    });

  // Today's hand.
  if (user.draw?.day === today && !user.draw.bonus) {
    const left = user.draw.keys.filter((k) => !(last[k] && last[k] >= startOfDay)).length;
    if (left > 0 && left < user.draw.keys.length) {
      offer({
        id: `deck:${today}:${left}`,
        kind: "deck",
        text: `${left} ${left === 1 ? "card" : "cards"} left in today's hand. Clear them all for +${DECK_BONUS.xp} XP.`,
        href: "/today",
        score: 0.66,
      });
    }
  }

  // Fresh unlocks.
  const unlocked = PRESET_TASKS.filter((t) => t.levelUnlocked === user.level && usable(t));
  if (unlocked.length) {
    const pick = unlocked[Math.floor(seeded(`unlock:${user.id}:${user.level}`)() * unlocked.length)];
    offer({ id: `unlock:${pick.key}`, kind: "unlock", text: `New at level ${user.level}: “${pick.title}”.`, task: view(pick), score: 0.6 });
  }

  // Culture picks from today's world.
  for (const d of discoveries.slice(0, 3)) {
    const t = discoveryTask(d);
    if (!isAvailable("once", last[t.key] ?? null) || hidden.has(t.key)) continue;
    offer({ id: `culture:${t.key}`, kind: "culture", text: `${d.byline}: ${t.title}.`, task: view(t), score: 0.64 });
  }

  if (tips.length === 0) {
    offer({ id: `rest:${today}`, kind: "rest", text: "Nothing urgent. Rest counts too.", score: 0.1 });
  }

  const interests = Array.from(new Set([...recent.map((c) => c.title), ...custom.map((t) => t.title)])).slice(0, 24);
  return { tips: tips.sort((a, b) => b.score - a.score).slice(0, 10), interests };
}
