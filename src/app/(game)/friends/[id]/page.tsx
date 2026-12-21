import { notFound } from "next/navigation";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { friendProfile } from "@/lib/friends";
import { getAvatar } from "@/data/emoji";
import { emptyStats, xpForNextLevel } from "@/lib/stats";
import Avatar from "@/components/Avatar";
import Diamond from "@/components/Diamond";
import Icon from "@/components/Icons";
import Meter from "@/components/Meter";
import StatRadar from "@/components/StatRadar";
import AchievementFeed from "@/components/AchievementFeed";
import TopBar from "@/components/TopBar";

export const dynamic = "force-dynamic";

export default async function FriendProfilePage({ params }: { params: { id: string } }) {
  const user = (await currentUser())!;
  const profile = await friendProfile(user.id, params.id);
  if (!profile) notFound();

  const avatar = getAvatar(profile.avatarId);
  const stats = { ...emptyStats(), ...profile.stats };

  return (
    <>
      <TopBar user={user} title="Friend" />

      <section className="char-hero" style={{ ["--tint" as string]: avatar.tint }}>
        <div className="hero-art" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <div className="anim-float">
          <Avatar id={profile.avatarId} size={150} animated />
        </div>
        <div>
          <h2>{profile.username}</h2>
          <div className="label" style={{ marginTop: 6 }}>
            {avatar.name} · Level {profile.level}
          </div>
        </div>
        <div className="xp">
          <Meter value={profile.xp} max={xpForNextLevel(profile.level)} colour="var(--easy)" />
        </div>
        <div className="totals">
          {[
            { v: profile.streak, l: "Streak", c: "var(--normal)" },
            { v: profile.completedCount, l: "Done", c: "var(--easy)" },
            { v: profile.cheersReceived, l: "Cheers", c: "var(--hard)" },
          ].map((t) => (
            <Diamond key={t.l} size={86} variant="dark">
              <span className="dia-num" style={{ color: t.c }}>
                {t.v}
                <small>{t.l}</small>
              </span>
            </Diamond>
          ))}
        </div>
        <Link href="/friends" className="btn btn--ghost btn--sm">
          <Icon name="back" size={16} /> Back to friends
        </Link>
      </section>

      <div className="section-head">
        <h2>Balance</h2>
      </div>
      <div className="panel radar-wrap">
        <StatRadar stats={stats} />
      </div>

      <div className="section-head">
        <h2>Achievements</h2>
      </div>
      <AchievementFeed
        items={profile.achievements}
        linkToProfiles={false}
        emptyLine={`${profile.username} has not finished a one-off task yet.`}
      />
    </>
  );
}
