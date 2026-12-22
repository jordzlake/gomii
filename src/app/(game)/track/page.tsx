import TopBar from "@/components/TopBar";
import Trackers from "@/components/Trackers";
import { currentUser } from "@/lib/auth";
import { logsFor } from "@/lib/logs";
import { TRACKERS, trackersFor, type TrackerKind } from "@/lib/trackers";

export const dynamic = "force-dynamic";

export default async function TrackPage({ searchParams }: { searchParams: { tab?: string } }) {
  const user = (await currentUser())!;
  const on = trackersFor(user.profile, user.trackers);
  const asked = TRACKERS.find((t) => t.kind === searchParams.tab)?.kind as TrackerKind | undefined;
  const logs = await logsFor(user.id, TRACKERS.map((t) => t.kind));
  return (
    <>
      <TopBar user={user} title="Track" />
      <Trackers logs={logs} on={on} initial={asked ?? on[0] ?? "meals"} />
    </>
  );
}
