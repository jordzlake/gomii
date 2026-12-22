import { getDb } from "./db";
import type { Log, TrackerKind } from "./trackers";

/** Recent entries, newest first. Books are kept whole; meals and workouts go back a few weeks. */
export async function logsFor(userId: string, kinds: TrackerKind[], days = 28): Promise<Log[]> {
  if (!kinds.length) return [];
  const db = await getDb();
  const since = new Date(Date.now() - days * 86_400_000);
  const lists = await Promise.all(
    kinds.map((kind) =>
      db
        .collection("logs")
        .find(kind === "books" ? { userId, kind } : { userId, kind, at: { $gte: since } })
        .sort({ at: -1 })
        .limit(kind === "books" ? 300 : 200)
        .toArray()
    )
  );
  return lists.flat().map(({ _id, userId: _u, at, ...rest }) => ({ ...rest, id: _id.toString(), at: new Date(at).toISOString() }) as unknown as Log);
}
