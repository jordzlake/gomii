"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "./Avatar";
import Diamond from "./Diamond";
import Emoji from "./Emoji";
import Icon from "./Icons";
import Meter from "./Meter";
import StatRadar from "./StatRadar";
import SoundToggle from "./SoundToggle";
import RemindersToggle from "./RemindersToggle";
import DangerZone from "./DangerZone";
import AiSettings from "./AiSettings";
import { STATS, StatKey, xpForNextLevel } from "@/lib/stats";
import { AVATARS, getAvatar } from "@/data/emoji";

export default function CharacterSheet({
  username,
  avatarId,
  level,
  xp,
  coins,
  streak,
  stats,
  completedCount,
  cheersReceived,
  weakest,
}: {
  username: string;
  avatarId: string;
  level: number;
  xp: number;
  coins: number;
  streak: number;
  stats: Record<string, number>;
  completedCount: number;
  cheersReceived: number;
  weakest: StatKey[];
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(getAvatar(avatarId).id);
  const [picking, setPicking] = useState(false);
  const highest = Math.max(10, ...STATS.map((s) => stats[s.key] ?? 0));
  const avatar = getAvatar(current);
  const focus = STATS.filter((s) => weakest.slice(0, 2).includes(s.key));

  async function choose(id: string) {
    setCurrent(id);
    await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ avatarId: id }),
    });
    router.refresh();
  }

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <>
      <section className="char-hero" style={{ ["--tint" as string]: avatar.tint }}>
        <div className="hero-art" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <div className="anim-float">
          <Avatar id={current} size={170} animated />
        </div>
        <div>
          <h2>{username}</h2>
          <div className="label" style={{ marginTop: 6 }}>
            {avatar.name} · Level {level}
          </div>
          <div className="muted" style={{ fontSize: 14, marginTop: 4 }}>{avatar.blurb}</div>
        </div>
        <div className="xp">
          <Meter value={xp} max={xpForNextLevel(level)} colour="var(--easy)" />
          <div className="xp-legend">
            <span>{xp} / {xpForNextLevel(level)} XP</span>
            <span>{100 - level} levels to go</span>
          </div>
        </div>
        <div className="totals">
          {[
            { v: coins, l: "Coins", c: "var(--combo)" },
            { v: streak, l: "Streak", c: "var(--normal)" },
            { v: completedCount, l: "Done", c: "var(--easy)" },
            { v: cheersReceived, l: "Cheers", c: "var(--hard)" },
          ].map((t) => (
            <Diamond key={t.l} size={86} variant="dark">
              <span className="dia-num" style={{ color: t.c }}>
                {t.v}
                <small>{t.l}</small>
              </span>
            </Diamond>
          ))}
        </div>
        <button className="btn btn--ghost btn--sm" onClick={() => setPicking((p) => !p)}>
          {picking ? "Done" : "Change character"}
        </button>
      </section>

      {picking && (
        <div className="panel anim-rise" style={{ marginTop: 12 }}>
          <div className="avatar-grid">
            {AVATARS.map((a) => (
              <button key={a.id} className="avatar-opt" aria-pressed={a.id === current} onClick={() => choose(a.id)}>
                <Diamond size={76} variant={a.id === current ? "solid" : "tint"} tint={a.tint}>
                  <Emoji code={a.code} size={36} animated={a.id === current} label={a.name} />
                </Diamond>
                {a.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="section-head">
        <h2>Balance</h2>
        <span>all eight stats</span>
      </div>
      <div className="panel radar-wrap">
        <StatRadar stats={stats} />
        <div className="focus-card">
          <Diamond size={70} variant="tint" tint={focus[0]?.colour}>
            <Emoji name={(focus[0]?.icon as never) ?? "target"} size={32} animated />
          </Diamond>
          <div>
            <b>Focus: {focus.map((f) => f.name).join(" and ")}</b>
            <div className="muted" style={{ fontSize: 14 }}>
              Your lowest stats right now. Every daily draw deals at least one card for each, so the whole sheet keeps growing.
            </div>
          </div>
        </div>
      </div>

      <div className="section-head">
        <h2>Stats</h2>
        <span>eight ways to grow</span>
      </div>
      <div className="stat-rows stagger">
        {STATS.map((s) => (
          <div className="stat-row" key={s.key} style={{ ["--c" as string]: s.colour }}>
            <Diamond size={54} variant="tint" tint={s.colour}>
              <Emoji name={s.icon as never} size={24} />
            </Diamond>
            <div>
              <b>{s.name}</b>
              <small>{s.meaning}</small>
              <Meter value={stats[s.key as StatKey] ?? 0} max={highest} colour={s.colour} slim />
            </div>
            <span className="num">{stats[s.key as StatKey] ?? 0}</span>
          </div>
        ))}
      </div>

      <SoundToggle />
      <RemindersToggle />
      <AiSettings />

      <DangerZone />

      <button className="btn btn--hard btn--block" style={{ marginTop: 26 }} onClick={signOut}>
        <Icon name="logout" size={16} /> Sign out
      </button>
    </>
  );
}
