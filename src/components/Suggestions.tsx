"use client";

import Link from "next/link";
import Diamond from "./Diamond";
import Emoji from "./Emoji";
import Icon from "./Icons";
import WispSprite from "./WispSprite";
import { useTaskFlow } from "./useTaskFlow";
import { dismissTip, useTips } from "@/lib/tips";
import { STATS } from "@/lib/stats";

/** Miimii's ideas for today: a strip to swipe through, on the Today screen. */
export default function Suggestions({ categories }: { categories: string[] }) {
  const tips = useTips().filter((t) => t.kind !== "rest").slice(0, 6);
  const flow = useTaskFlow({ categories });
  if (!tips.length) return <>{flow.ui}</>;
  return (
    <section className="ideas">
      <div className="section-head">
        <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}><WispSprite size={34} /> Miimii suggests</h2>
      </div>
      <div className="ideas-row">
        {tips.map((t) => (
          <article key={t.id} className="idea">
            <button className="idea-x" onClick={() => dismissTip(t.id)} aria-label="Not now" data-sfx="close">
              <Icon name="close" size={13} />
            </button>
            <p>{t.text}</p>
            {t.task ? (
              <button className="gem-task" onClick={() => flow.open(t.task!)} data-sfx="none">
                <Diamond size={40} variant="tint" tint="var(--special)">
                  <Emoji name={t.task.icon} size={20} />
                </Diamond>
                <span>
                  <span className="gem-task-title">{t.task.title}</span>
                  <span className="row" style={{ gap: 8 }}>
                    {STATS.filter((s) => (t.task!.stats[s.key] ?? 0) > 0).map((s) => (
                      <span key={s.key} className="gain" style={{ ["--c" as string]: s.colour, fontSize: 11.5 }}>
                        +{t.task!.stats[s.key]} {s.key}
                      </span>
                    ))}
                  </span>
                </span>
              </button>
            ) : (
              t.href && <Link href={t.href} className="btn btn--ghost btn--sm">Take a look</Link>
            )}
          </article>
        ))}
      </div>
      {flow.ui}
    </section>
  );
}
