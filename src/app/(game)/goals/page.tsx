import { currentUser } from "@/lib/auth";
import { goalsFor } from "@/lib/queries";
import TopBar from "@/components/TopBar";
import GoalBoard, { ClientGoal } from "@/components/GoalBoard";
import { GOAL_POINTS_PER_STAT } from "@/lib/stats";
import { isIcon } from "@/data/emoji";

export const dynamic = "force-dynamic";

export default async function GoalsPage() {
  const user = (await currentUser())!;
  const docs = await goalsFor(user.id);
  const goals: ClientGoal[] = docs.map((g) => ({
    id: g._id.toString(),
    title: g.title,
    detail: g.detail,
    icon: isIcon(g.icon) ? g.icon : "mountain",
    statKeys: g.statKeys,
    steps: (g.steps ?? []).map((st) => ({ id: st.id, title: st.title, done: st.done })),
    completed: g.completed,
  }));

  return (
    <>
      <TopBar user={user} title="Goals" />
      <p className="muted" style={{ fontSize: 15, margin: "6px 0 18px" }}>
        The big ones, months not minutes. Break a goal into tasks and it completes itself when the last one is done, paying {GOAL_POINTS_PER_STAT} points into every stat you tag.
      </p>
      <GoalBoard goals={goals} />
    </>
  );
}
