"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import Emoji from "./Emoji";
import Icon from "./Icons";
import Portal from "./Portal";
import WispSprite from "./WispSprite";
import { AIM_IDEAS, INTERESTS, splitAims, type Pace, type PlannedTask, type Profile } from "@/lib/ai/plan";
import { DIFFICULTY, STATS } from "@/lib/stats";
import { REPEAT_LABEL, type Repeat } from "@/lib/taskMeta";
import { burstFrom, reducedMotion, shower } from "@/lib/fx";
import { listenOnce, speechSupported, type Listening } from "@/lib/speech";
import { sfx } from "@/lib/sound";

// A short chat with Miimii: what you want, what you like, how much time you
// have. The answers turn into a task list, and shape the daily draw.

const SEEN = "gomii-about-seen";
const TIMES: { v: Profile["minutes"]; label: string; note: string }[] = [
  { v: 10, label: "10 min", note: "2 daily tasks" },
  { v: 20, label: "20 min", note: "3 daily tasks" },
  { v: 45, label: "45 min", note: "5 daily tasks" },
];
const PACES: { v: Pace; label: string; note: string }[] = [
  { v: "gentle", label: "Gentle", note: "small wins" },
  { v: "steady", label: "Steady", note: "a fair stretch" },
  { v: "push", label: "Push me", note: "make it count" },
];
const ORDER: Repeat[] = ["daily", "weekly", "monthly", "yearly", "once"];

/** Shown on Today until Miimii knows something about you. */
export function AboutCard() {
  return (
    <button className="about-card" onClick={() => window.dispatchEvent(new Event("gomii:about"))}>
      <WispSprite size={64} mood="happy" />
      <span>
        <b>Get a list made for you</b>
        <span className="muted">Tell Miimii what you want to do. It takes a minute.</span>
      </span>
      <Icon name="plus" size={18} />
    </button>
  );
}

export default function AboutYou({ name, profile, fresh }: { name: string; profile: Profile | null; fresh: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [aims, setAims] = useState("");
  const [likes, setLikes] = useState<string[]>([]);
  const [minutes, setMinutes] = useState<Profile["minutes"]>(20);
  const [pace, setPace] = useState<Pace>("steady");
  const [list, setList] = useState<PlannedTask[]>([]);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [seed, setSeed] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mic, setMic] = useState<"none" | "ready" | "on">("none");
  const stop = useRef<Listening | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const show = () => {
      setAims((profile?.aims ?? []).join(", "));
      setLikes(profile?.interests ?? []);
      setMinutes(profile?.minutes ?? 20);
      setPace(profile?.pace ?? "steady");
      setStep(0);
      setError(null);
      setMic(speechSupported() ? "ready" : "none");
      setSeed(Math.floor(Math.random() * 1e6));
      setOpen(true);
      sfx("open");
    };
    window.addEventListener("gomii:about", show);
    return () => window.removeEventListener("gomii:about", show);
  }, [profile]);

  // Brand new players meet Miimii straight away, once.
  useEffect(() => {
    if (profile || !fresh) return;
    try {
      if (localStorage.getItem(SEEN)) return;
      localStorage.setItem(SEEN, "1");
    } catch {
      return;
    }
    const t = setTimeout(() => window.dispatchEvent(new Event("gomii:about")), 1400);
    return () => clearTimeout(t);
  }, [profile, fresh]);

  useEffect(() => {
    if (!open || !body.current || reducedMotion()) return;
    gsap.fromTo(body.current.children, { opacity: 0, x: 22 }, { opacity: 1, x: 0, duration: 0.32, stagger: 0.04, ease: "back.out(1.6)", clearProps: "all" });
  }, [step, open]);

  useEffect(() => {
    if (!open) stop.current?.cancel();
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    if (open) window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);

  if (!open) return null;

  const append = (t: string) => setAims((a) => (splitAims(a).some((x) => x.toLowerCase() === t.toLowerCase()) ? a : [a.trim().replace(/,$/, ""), t].filter(Boolean).join(", ")));

  function dictate() {
    if (mic === "on") {
      stop.current?.finish();
      return;
    }
    setMic("on");
    const before = aims.trim().replace(/,$/, "");
    const join = (t: string) => [before, t].filter(Boolean).join(", ");
    stop.current = listenOnce({
      onInterim: (t) => setAims(join(t)),
      onHeard: ([t]) => {
        setAims(join(t));
        setMic("ready");
      },
      onEnd: (why) => {
        setMic(why === "blocked" ? "none" : "ready");
        if (why === "blocked") setError("The microphone is blocked. You can type instead.");
      },
    });
  }

  async function make(nextSeed = seed) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "make", seed: nextSeed, profile: { aims: splitAims(aims), interests: likes, minutes, pace } }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok || !data) {
      sfx("error");
      setError(data?.error ?? "Could not make the list. Try again.");
      return;
    }
    setSeed(nextSeed);
    setList(data.tasks);
    setOff(new Set());
    setStep(3);
    sfx("bonus");
    if (body.current) burstFrom(body.current, { count: 30, size: 20, speed: 4.5, spread: 120 });
  }

  async function keep() {
    const chosen = list.filter((t) => !off.has(t.title));
    setBusy(true);
    const res = await fetch("/api/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", tasks: chosen }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      sfx("error");
      setError("Could not add those. Try again.");
      return;
    }
    sfx("goal");
    shower({ count: 60 });
    if (add.current) burstFrom(add.current, { count: 30, size: 20, speed: 5 });
    setOpen(false);
    router.refresh();
    window.dispatchEvent(new Event("gomii:coach"));
    window.dispatchEvent(new CustomEvent("gomii:quip", { detail: `${chosen.length} new tasks, made for you. Let's go!` }));
  }

  const said = splitAims(aims);
  const kept = list.length - off.size;

  return (
    <Portal>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="About you" onClick={() => setOpen(false)}>
        <div className="sheet-card about" onClick={(e) => e.stopPropagation()}>
          <button className="icon-btn sheet-close" onClick={() => setOpen(false)} aria-label="Close" data-sfx="close">
            <Icon name="close" />
          </button>
          <div className="about-top">
            <WispSprite size={72} mood={busy ? "think" : step === 3 ? "happy" : "talk"} />
            <h2>
              {step === 0 && `Hi ${name}! What would you like to do?`}
              {step === 1 && "What do you enjoy?"}
              {step === 2 && "How much feels right?"}
              {step === 3 && "I made this for you"}
            </h2>
          </div>
          {error && <div className="note anim-shake" style={{ marginBottom: 12 }} role="alert">{error}</div>}

          <div ref={body}>
            {step === 0 && (
              <>
                <div className="field">
                  <label htmlFor="ab-aims">Anything you want to learn, change or get better at</label>
                  <div className="about-say">
                    <textarea
                      id="ab-aims"
                      className="textarea"
                      value={aims}
                      onChange={(e) => setAims(e.target.value)}
                      placeholder="Learn Spanish, run a 10k, get better at chess"
                      maxLength={400}
                    />
                    {mic !== "none" && (
                      <button type="button" className={`voice-mic ${mic === "on" ? "voice-mic--on" : ""}`} onClick={dictate} aria-label={mic === "on" ? "Stop listening" : "Say it"} aria-pressed={mic === "on"} data-sfx="none">
                        <MicIcon />
                      </button>
                    )}
                  </div>
                </div>
                <div className="suggest-chips" style={{ marginBottom: 18 }}>
                  {AIM_IDEAS.filter((i) => !said.some((s) => s.toLowerCase() === i.toLowerCase())).map((i) => (
                    <button type="button" key={i} className="suggest-chip" onClick={() => append(i)} data-sfx="select">
                      + {i}
                    </button>
                  ))}
                </div>
              </>
            )}

            {step === 1 && (
              <div className="about-grid">
                {INTERESTS.map((i) => (
                  <button
                    type="button"
                    key={i.id}
                    className="toggle about-like"
                    aria-pressed={likes.includes(i.id)}
                    style={{ ["--pick" as string]: "var(--special)" }}
                    onClick={() => setLikes((l) => (l.includes(i.id) ? l.filter((x) => x !== i.id) : [...l, i.id]))}
                    data-sfx="select"
                  >
                    <Emoji name={i.icon} size={26} />
                    {i.label}
                  </button>
                ))}
              </div>
            )}

            {step === 2 && (
              <>
                <div className="field">
                  <span className="label">Time each day</span>
                  <div className="about-three">
                    {TIMES.map((t) => (
                      <button type="button" key={t.v} className="toggle" aria-pressed={minutes === t.v} style={{ ["--pick" as string]: "var(--easy)" }} onClick={() => setMinutes(t.v)} data-sfx="select">
                        {t.label}
                        <small>{t.note}</small>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <span className="label">Pace</span>
                  <div className="about-three">
                    {PACES.map((p) => (
                      <button type="button" key={p.v} className="toggle" aria-pressed={pace === p.v} style={{ ["--pick" as string]: "var(--normal)" }} onClick={() => setPace(p.v)} data-sfx="select">
                        {p.label}
                        <small>{p.note}</small>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <p className="muted" style={{ margin: "0 0 12px", fontSize: 14.5 }}>Untick anything you don&apos;t fancy.</p>
                {ORDER.map((r) => {
                  const rows = list.filter((t) => t.repeat === r);
                  if (!rows.length) return null;
                  return (
                    <div key={r} style={{ marginBottom: 14 }}>
                      <span className="label">{REPEAT_LABEL[r]}</span>
                      {rows.map((t) => {
                        const on = !off.has(t.title);
                        return (
                          <button
                            type="button"
                            key={t.title}
                            role="checkbox"
                            aria-checked={on}
                            className={`plan-row ${on ? "" : "plan-row--off"}`}
                            data-sfx={on ? "close" : "select"}
                            onClick={() =>
                              setOff((o) => {
                                const n = new Set(o);
                                if (!n.delete(t.title)) n.add(t.title);
                                return n;
                              })
                            }
                          >
                            <Emoji name={t.icon} size={26} />
                            <span>
                              <b>{t.title}</b>
                              <span className="row" style={{ gap: 8 }}>
                                <span className="faint" style={{ fontSize: 12 }}>{t.why}</span>
                                {t.statKeys.map((k) => {
                                  const s = STATS.find((x) => x.key === k)!;
                                  return (
                                    <span key={k} className="gain" style={{ ["--c" as string]: s.colour, fontSize: 11.5 }}>
                                      +{DIFFICULTY[t.difficulty].points} {k}
                                    </span>
                                  );
                                })}
                              </span>
                            </span>
                            <i className="plan-tick" aria-hidden="true">{on && <Icon name="check" size={13} />}</i>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </>
            )}
          </div>

          <div className="about-foot">
            {step > 0 && (
              <button className="btn btn--quiet" onClick={() => setStep(step - 1)} disabled={busy}>
                Back
              </button>
            )}
            {step < 2 && (
              <button className="btn" onClick={() => { stop.current?.finish(); setStep(step + 1); }} disabled={step === 1 && !said.length && !likes.length}>
                Next
              </button>
            )}
            {step === 2 && (
              <button className="btn btn--special" onClick={() => make()} disabled={busy}>
                {busy ? "Thinking" : "Make my list"}
              </button>
            )}
            {step === 3 && (
              <>
                <button className="btn btn--ghost" onClick={() => make(seed + 1)} disabled={busy}>
                  <Icon name="shuffle" size={16} /> Different list
                </button>
                <button className="btn btn--easy" ref={add} onClick={keep} disabled={busy || kept === 0}>
                  Add {kept} {kept === 1 ? "task" : "tasks"}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}

export function MicIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
    </svg>
  );
}
