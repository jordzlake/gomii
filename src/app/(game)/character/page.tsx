import { currentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { weakestStats } from "@/lib/draw";
import { emptyStats } from "@/lib/stats";
import TopBar from "@/components/TopBar";
import CharacterSheet from "@/components/CharacterSheet";

export const dynamic = "force-dynamic";

export default async function CharacterPage() {
  const user = (await currentUser())!;
  const db = await getDb();
  const completedCount = await db.collection("completions").countDocuments({ userId: user.id });
  const stats = { ...emptyStats(), ...user.stats };

  return (
    <>
      <TopBar user={user} title="You" />
      <CharacterSheet
        username={user.username}
        avatarId={user.avatarId}
        level={user.level}
        xp={user.xp}
        coins={user.coins}
        streak={user.streak}
        stats={stats}
        completedCount={completedCount}
        cheersReceived={user.cheersReceived ?? 0}
        weakest={weakestStats(stats)}
      />
    </>
  );
}
