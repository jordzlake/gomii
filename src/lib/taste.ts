import { getDb } from "./db";
import { tasteFor, type Profile } from "./ai/plan";
import type { CompletionDoc } from "./queries";

/** What suits this player: what they said they want, plus what they really do. */
export async function tasteOf(user: { id: string; profile?: Profile | null; hiddenTasks?: string[] }) {
  const db = await getDb();
  const done = await db.collection<CompletionDoc>("completions").find({ userId: user.id }).sort({ completedAt: -1 }).limit(80).toArray();
  return tasteFor(user.profile, done.map((c) => ({ title: c.title, category: c.category })), new Set(user.hiddenTasks ?? []));
}
