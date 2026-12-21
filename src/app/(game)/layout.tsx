import { redirect } from "next/navigation";
import Nav from "@/components/Nav";
import ReminderClock from "@/components/ReminderClock";
import AboutYou from "@/components/AboutYou";
import Mascot from "@/components/Mascot";
import { currentUser } from "@/lib/auth";
import { unseenAchievements } from "@/lib/friends";

export const dynamic = "force-dynamic";

export default async function GameLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/login");

  // Only players who asked to track friends get a count on the nav.
  const unseen =
    user.trackFriends === false
      ? 0
      : await unseenAchievements(user.id, user.friendsSeenAt ? new Date(user.friendsSeenAt) : null);

  return (
    <div className="shell-wrap">
      <div className="shell">{children}</div>
      <Nav friendAlerts={unseen} />
      <ReminderClock />
      <Mascot />
      <AboutYou name={user.username} profile={user.profile ? JSON.parse(JSON.stringify(user.profile)) : null} fresh={user.xp === 0 && user.level === 1} />
    </div>
  );
}
