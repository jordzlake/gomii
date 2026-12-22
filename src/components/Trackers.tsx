"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Emoji from "./Emoji";
import Icon from "./Icons";
import { useTaskFlow } from "./useTaskFlow";
import { burstFrom } from "@/lib/fx";
import { sfx } from "@/lib/sound";
import { emptyStats } from "@/lib/stats";
import type { ClientTask } from "@/lib/taskMeta";
import {
  EFFORT, GENRES, MEALS, MEAL_TAGS, TRACKERS, WORKOUTS,
  type BookLog, type BookStatus, type Genre, type GenreBook, type Log, type MealLog, type MealName, type Move, type TrackerKind, type WorkoutLog,
} from "@/lib/trackers";

const DAY = 86_400_000;
const sameDay = (a: string | Date, b: Date) => new Date(a).toDateString() === b.toDateString();
const lastWeek = () => Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * DAY));
const dayName = (d: Date) => d.toLocaleDateString("en", { weekday: "short" });
const when = (iso: string) => (sameDay(iso, new Date()) ? "Today" : sameDay(iso, new Date(Date.now() - DAY)) ? "Yesterday" : new Date(iso).toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" }));

async function send(method: string, body?: unknown, q = "") {
  const res = await fetch(`/api/track${q}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
  const data = await res?.json().catch(() => ({}));
  return { ok: Boolean(res?.ok), error: (data?.error as string) ?? "Could not save that. Try again." };
}

/** Saves, then refreshes the page's data. Returns true when it worked. */
function useSave() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (method: string, body?: unknown, q = "") => {
    setBusy(true);
    setError(null);
    const r = await send(method, body, q);
    setBusy(false);
    if (r.ok) {
      sfx(method === "DELETE" ? "close" : "coin");
      router.refresh();
    } else {
      sfx("error");
      setError(r.error);
    }
    return r.ok;
  };
  return { save, busy, error };
}

export default function Trackers({ logs, on, initial }: { logs: Log[]; on: TrackerKind[]; initial: TrackerKind }) {
  const [tab, setTab] = useState(initial);
  const { save, busy } = useSave();
  const t = TRACKERS.find((x) => x.kind === tab)!;
  const shown = on.includes(tab);
  return (
    <>
      <div className="seg" role="tablist" aria-label="Tracker" style={{ marginTop: 14 }}>
        {TRACKERS.map((x) => (
          <button key={x.kind} role="tab" aria-selected={tab === x.kind} aria-pressed={tab === x.kind} onClick={() => { setTab(x.kind); window.history.replaceState(null, "", `?tab=${x.kind}`); }} data-sfx="select">
            {x.label}
          </button>
        ))}
      </div>
      <div className="spread track-top">
        <p className="muted">{t.blurb}</p>
        <button className="btn btn--quiet btn--sm" disabled={busy} onClick={() => save("POST", { tracker: tab, on: !shown })}>
          {shown ? "Hide from Today" : "Show on Today"}
        </button>
      </div>
      {tab === "meals" && <Meals logs={logs.filter((l): l is MealLog => l.kind === "meals")} />}
      {tab === "workouts" && <Workouts logs={logs.filter((l): l is WorkoutLog => l.kind === "workouts")} />}
      {tab === "books" && <Books logs={logs.filter((l): l is BookLog => l.kind === "books")} />}
    </>
  );
}

function Problem({ text }: { text: string | null }) {
  return text ? <div className="note anim-shake" role="alert" style={{ marginBottom: 12 }}>{text}</div> : null;
}

// ------------------------------------------------------------------- Meals

function mealNow(): MealName {
  const h = new Date().getHours();
  return h < 11 ? "Breakfast" : h < 15 ? "Lunch" : h < 18 ? "Snack" : "Dinner";
}

function Meals({ logs }: { logs: MealLog[] }) {
  const { save, busy, error } = useSave();
  const [meal, setMeal] = useState<MealName>("Lunch");
  const [text, setText] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => setMeal(mealNow()), []);

  const week = lastWeek();
  const recent = logs.filter((l) => Date.now() - Date.parse(l.at) < 7 * DAY);
  const today = logs.filter((l) => sameDay(l.at, new Date()));
  // Suggest what you often have, to save typing.
  const usual = useMemo(() => Array.from(new Map(logs.filter((l) => l.meal === meal).map((l) => [l.text.toLowerCase(), l])).values()).slice(0, 4), [logs, meal]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (await save("POST", { kind: "meals", meal, text, tags })) {
      if (btn.current) burstFrom(btn.current, { count: 20, size: 17, speed: 3.6 });
      setText("");
      setTags([]);
    }
  }

  return (
    <>
      <form className="panel" onSubmit={add}>
        <Problem text={error} />
        <div className="track-four">
          {MEALS.map((m) => (
            <button type="button" key={m} className="toggle" aria-pressed={meal === m} style={{ ["--pick" as string]: "var(--easy)" }} onClick={() => setMeal(m)} data-sfx="select">{m}</button>
          ))}
        </div>
        <div className="field" style={{ marginTop: 14 }}>
          <label htmlFor="meal">What did you have?</label>
          <input id="meal" className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={160} placeholder="Lentil soup and bread" />
          {usual.length > 0 && (
            <div className="suggest-chips">
              {usual.map((u) => (
                <button type="button" key={u.id} className="suggest-chip" onClick={() => { setText(u.text); setTags(u.tags); }} data-sfx="select">{u.text}</button>
              ))}
            </div>
          )}
        </div>
        <div className="field">
          <span className="label">It had</span>
          <div className="suggest-chips">
            {MEAL_TAGS.map((t) => (
              <button type="button" key={t.id} className="toggle track-tag" aria-pressed={tags.includes(t.id)} style={{ ["--pick" as string]: "var(--good)" }} onClick={() => setTags((s) => (s.includes(t.id) ? s.filter((x) => x !== t.id) : [...s, t.id]))} data-sfx="select">
                <Emoji name={t.icon} size={18} /> {t.label}
              </button>
            ))}
          </div>
        </div>
        <button className="btn btn--block btn--easy" ref={btn} disabled={busy || !text.trim()}>Add {meal.toLowerCase()}</button>
      </form>

      <Head title="Today" note={`${today.length} logged`} />
      {today.length === 0 ? <Empty icon="salad" text="Nothing yet today. Add your first meal above." /> : <List items={today.map((l) => ({ id: l.id, icon: "salad", title: l.text, sub: [l.meal, ...l.tags.map((t) => MEAL_TAGS.find((x) => x.id === t)?.label)].filter(Boolean).join(" · ") }))} onRemove={(id) => save("DELETE", undefined, `?id=${id}`)} />}

      <Head title="This week" note={`${recent.length} ${recent.length === 1 ? "meal" : "meals"}`} />
      <div className="panel">
        <div className="week" role="img" aria-label={week.map((d) => `${dayName(d)}: ${logs.filter((l) => sameDay(l.at, d)).length} meals`).join(", ")}>
          {week.map((d) => {
            const day = logs.filter((l) => sameDay(l.at, d));
            return (
              <span key={d.toDateString()} suppressHydrationWarning>
                <i className={day.length ? "week-dia week-dia--on" : "week-dia"}><b>{day.length || ""}</b></i>
                {dayName(d)}
              </span>
            );
          })}
        </div>
        <div className="track-tally">
          {MEAL_TAGS.map((t) => (
            <span key={t.id}><Emoji name={t.icon} size={18} /> {t.label} <b>{recent.filter((l) => l.tags.includes(t.id)).length}</b></span>
          ))}
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Workouts

function Workouts({ logs }: { logs: WorkoutLog[] }) {
  const { save, busy, error } = useSave();
  const [type, setType] = useState("strength");
  const [minutes, setMinutes] = useState("30");
  const [km, setKm] = useState("");
  const [effort, setEffort] = useState(1);
  const [moves, setMoves] = useState<{ name: string; sets: string; reps: string; weight: string }[]>([]);
  const btn = useRef<HTMLButtonElement>(null);
  const far = ["run", "walk", "cycle", "swim"].includes(type);

  const week = lastWeek();
  const recent = logs.filter((l) => Date.now() - Date.parse(l.at) < 7 * DAY);
  const per = week.map((d) => logs.filter((l) => sameDay(l.at, d)).reduce((n, l) => n + l.minutes, 0));
  const top = Math.max(30, ...per);
  const names = useMemo(() => Array.from(new Set(logs.flatMap((l) => l.moves.map((m) => m.name)))).slice(0, 30), [logs]);
  const last = (name: string): Move | null => {
    const n = name.trim().toLowerCase();
    if (!n) return null;
    for (const l of logs) for (const m of l.moves) if (m.name.toLowerCase() === n) return m;
    return null;
  };
  const say = (m: Move) => `${m.sets || 1} × ${m.reps}${m.weight ? ` at ${m.weight} kg` : ""}`;
  const edit = (i: number, k: string, v: string) => setMoves((ms) => ms.map((m, j) => (j === i ? { ...m, [k]: v } : m)));

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (await save("POST", { kind: "workouts", type, minutes, effort, km: far ? km : 0, moves: type === "strength" || type === "other" ? moves : [] })) {
      if (btn.current) burstFrom(btn.current, { count: 24, size: 18, speed: 4 });
      setMoves([]);
      setKm("");
    }
  }

  return (
    <>
      <form className="panel" onSubmit={add}>
        <Problem text={error} />
        <div className="track-four">
          {WORKOUTS.map((w) => (
            <button type="button" key={w.id} className="toggle about-like" aria-pressed={type === w.id} style={{ ["--pick" as string]: "var(--normal)" }} onClick={() => setType(w.id)} data-sfx="select">
              <Emoji name={w.icon} size={22} />{w.label}
            </button>
          ))}
        </div>
        <div className="track-pair" style={{ marginTop: 14 }}>
          <div className="field">
            <label htmlFor="wmin">Minutes</label>
            <input id="wmin" className="input" type="number" inputMode="numeric" min={1} max={600} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </div>
          {far && (
            <div className="field">
              <label htmlFor="wkm">Distance (km)</label>
              <input id="wkm" className="input" type="number" inputMode="decimal" min={0} max={500} step="0.1" value={km} onChange={(e) => setKm(e.target.value)} placeholder="Optional" />
            </div>
          )}
        </div>
        <div className="field">
          <span className="label">How was it?</span>
          <div className="about-three">
            {EFFORT.map((x, i) => (
              <button type="button" key={x} className="toggle" aria-pressed={effort === i} style={{ ["--pick" as string]: ["var(--easy)", "var(--normal)", "var(--hard)"][i] }} onClick={() => setEffort(i)} data-sfx="select">{x}</button>
            ))}
          </div>
        </div>
        {(type === "strength" || type === "other") && (
          <div className="field">
            <span className="label">Exercises</span>
            <datalist id="moves">{names.map((n) => <option key={n} value={n} />)}</datalist>
            {moves.map((m, i) => {
              const l = last(m.name);
              return (
                <div key={i} className="move">
                  <input className="input" list="moves" value={m.name} onChange={(e) => edit(i, "name", e.target.value)} placeholder="Squats" aria-label="Exercise" maxLength={40} />
                  <button type="button" className="icon-btn" aria-label="Remove exercise" onClick={() => setMoves((ms) => ms.filter((_, j) => j !== i))}><Icon name="close" size={14} /></button>
                  <div className="move-nums">
                    {(["sets", "reps", "weight"] as const).map((k) => (
                      <label key={k}>{k === "weight" ? "kg" : k}<input className="input" type="number" inputMode="decimal" min={0} step={k === "weight" ? "0.5" : "1"} value={m[k]} onChange={(e) => edit(i, k, e.target.value)} /></label>
                    ))}
                  </div>
                  {l && <small className="faint">Last time: {say(l)}</small>}
                </div>
              );
            })}
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setMoves((ms) => [...ms, { name: "", sets: "3", reps: "10", weight: "" }])}>
              <Icon name="plus" size={14} /> Add exercise
            </button>
          </div>
        )}
        <button className="btn btn--block btn--easy" ref={btn} disabled={busy || !(Number(minutes) > 0)}>Log workout</button>
      </form>

      <Head title="This week" note={`${recent.length} ${recent.length === 1 ? "session" : "sessions"}, ${recent.reduce((n, l) => n + l.minutes, 0)} min`} />
      <div className="panel">
        <div className="bars" role="img" aria-label={week.map((d, i) => `${dayName(d)}: ${per[i]} minutes`).join(", ")}>
          {week.map((d, i) => (
            <span key={d.toDateString()} suppressHydrationWarning>
              <em>{per[i] || ""}</em>
              <i style={{ height: `${Math.max(per[i] ? 6 : 2, (per[i] / top) * 92)}px` }} className={per[i] ? "on" : ""} />
              {dayName(d)}
            </span>
          ))}
        </div>
      </div>

      <Head title="Sessions" />
      {logs.length === 0 ? <Empty icon="dumbbell" text="Your sessions will show here. Even ten minutes counts." /> : (
        <List
          items={logs.slice(0, 20).map((l) => {
            const w = WORKOUTS.find((x) => x.id === l.type)!;
            return { id: l.id, icon: w.icon, title: `${w.label}, ${l.minutes} min${l.km ? `, ${l.km} km` : ""}`, sub: [when(l.at), EFFORT[l.effort], ...l.moves.map((m) => `${m.name} ${say(m)}`)].join(" · ") };
          })}
          onRemove={(id) => save("DELETE", undefined, `?id=${id}`)}
        />
      )}
    </>
  );
}

// ------------------------------------------------------------------- Books

function Books({ logs }: { logs: BookLog[] }) {
  const { save, busy, error } = useSave();
  const flow = useTaskFlow();
  const [genre, setGenre] = useState<Genre>("Fiction");
  const [top, setTop] = useState<Partial<Record<Genre, GenreBook[] | null>>>({});
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const by = (s: BookStatus) => logs.filter((b) => b.status === s);
  const have = new Map(logs.map((b) => [b.bookKey, b.status]));

  useEffect(() => {
    if (top[genre]) return;
    let live = true;
    fetch(`/api/books?genre=${encodeURIComponent(genre)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setTop((t) => ({ ...t, [genre]: d?.books ?? null })))
      .catch(() => live && setTop((t) => ({ ...t, [genre]: null })));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [genre]);

  const put = (b: GenreBook, status: BookStatus) => save("POST", { kind: "books", bookKey: b.key, title: b.title, author: b.author, cover: b.cover, pages: b.pages, status });

  async function finish(b: BookLog) {
    if (!(await save("PATCH", { id: b.id, status: "done" }))) return;
    // Finishing a book is a quest: same reward as from the reading list.
    flow.complete({ key: b.bookKey, title: `Read “${b.title}”`, category: "Books", icon: "books", levelUnlocked: 1, repeat: "once", difficulty: "hard", stats: { ...emptyStats(), SKI: 2, CUL: 2, SUC: 1 }, points: 5, custom: false, unlocked: true, available: true, hidden: false } as ClientTask);
  }

  return (
    <>
      <Problem text={error} />
      <Head title="Reading now" note={by("reading").length ? String(by("reading").length) : undefined} />
      {by("reading").length === 0 ? <Empty icon="books" text="No book on the go. Pick one from the lists below, or add your own." /> : (
        <div className="stack">
          {by("reading").map((b) => <Reading key={b.id} b={b} busy={busy} save={(x) => save("PATCH", { id: b.id, ...x })} finish={() => finish(b)} drop={() => save("DELETE", undefined, `?id=${b.id}`)} />)}
        </div>
      )}

      <Head title="Top books" note="Most read on Open Library" />
      <div className="suggest-chips" role="tablist" aria-label="Genre" style={{ marginBottom: 14 }}>
        {GENRES.map((g) => (
          <button key={g} role="tab" aria-selected={genre === g} aria-pressed={genre === g} className="toggle track-tag" style={{ ["--pick" as string]: "var(--special)" }} onClick={() => setGenre(g)} data-sfx="select">{g}</button>
        ))}
      </div>
      {top[genre] === undefined ? <p className="muted">Finding the best ones…</p> : top[genre] === null ? <p className="muted">That list didn&apos;t load. Try another genre.</p> : (
        <div className="book-grid">
          {top[genre]!.map((b, i) => {
            const s = have.get(b.key);
            return (
              <article key={b.key} className="book">
                <Cover src={b.cover} rank={i + 1} />
                <b>{b.title}</b>
                <small>{b.author}</small>
                {s ? <span className="book-state">{s === "want" ? "On your list" : s === "reading" ? "Reading" : "Finished"}</span> : (
                  <span className="book-acts">
                    <button className="btn btn--sm" disabled={busy} onClick={() => put(b, "reading")}>Start</button>
                    <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => put(b, "want")}>Later</button>
                  </span>
                )}
              </article>
            );
          })}
        </div>
      )}

      <Head title="Want to read" note={by("want").length ? String(by("want").length) : undefined} />
      {by("want").length > 0 && (
        <List items={by("want").map((b) => ({ id: b.id, icon: "books", title: b.title, sub: b.author }))} action={{ label: "Start", run: (id) => save("PATCH", { id, status: "reading" }) }} onRemove={(id) => save("DELETE", undefined, `?id=${id}`)} />
      )}
      <form className="panel" style={{ marginTop: 10 }} onSubmit={async (e) => { e.preventDefault(); if (await save("POST", { kind: "books", title, author, status: "want" })) { setTitle(""); setAuthor(""); } }}>
        <div className="track-pair">
          <div className="field"><label htmlFor="bt">Add your own</label><input id="bt" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" maxLength={120} /></div>
          <div className="field"><label htmlFor="ba">Author</label><input id="ba" className="input" value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Optional" maxLength={80} /></div>
        </div>
        <button className="btn btn--sm" disabled={busy || !title.trim()}>Add book</button>
      </form>

      {by("done").length > 0 && (
        <>
          <Head title="Finished" note={String(by("done").length)} />
          <div className="stack">
            {by("done").map((b) => (
              <div key={b.id} className="track-line">
                <Emoji name="medal" size={24} />
                <span><b>{b.title}</b><small>{b.author}</small></span>
                <span className="stars" role="group" aria-label={`Rate ${b.title}`}>
                  {[1, 2, 3, 4, 5].map((n) => <button key={n} aria-label={`${n} out of 5`} aria-pressed={b.rating >= n} onClick={() => save("PATCH", { id: b.id, rating: b.rating === n ? 0 : n })}>★</button>)}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
      {flow.ui}
    </>
  );
}

function Reading({ b, busy, save, finish, drop }: { b: BookLog; busy: boolean; save: (x: object) => Promise<boolean>; finish: () => void; drop: () => void }) {
  const [page, setPage] = useState(String(b.page || ""));
  const [pages, setPages] = useState(String(b.pages || ""));
  const pct = b.pages ? Math.min(100, Math.round((b.page / b.pages) * 100)) : 0;
  const dirty = Number(page) !== b.page || Number(pages) !== b.pages;
  return (
    <div className="panel reading">
      <Cover src={b.cover} />
      <div>
        <b>{b.title}</b>
        <small className="muted">{b.author}</small>
        <div className="reading-bar" role="img" aria-label={`${pct}% read`}><i style={{ width: `${pct}%` }} /></div>
        <form className="reading-page" onSubmit={(e) => { e.preventDefault(); save({ page, pages }); }}>
          <label>Page <input className="input" type="number" inputMode="numeric" min={0} value={page} onChange={(e) => setPage(e.target.value)} /></label>
          <label>of <input className="input" type="number" inputMode="numeric" min={0} value={pages} onChange={(e) => setPages(e.target.value)} placeholder="?" /></label>
          {dirty && <button className="btn btn--sm" disabled={busy}>Save</button>}
        </form>
        <div className="row" style={{ gap: 8, marginTop: 10 }}>
          <button className="btn btn--easy btn--sm" disabled={busy} onClick={finish} data-sfx="none"><Icon name="check" size={14} /> Finished</button>
          <button className="btn btn--quiet btn--sm" disabled={busy} onClick={drop}>Remove</button>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Shared

function Cover({ src, rank }: { src: string | null; rank?: number }) {
  const [bad, setBad] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (ref.current?.complete && ref.current.naturalWidth === 0) setBad(true);
  }, []);
  return (
    <span className="shelf-cover">
      <Emoji name="books" size={34} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && !bad && <img ref={ref} src={src} alt="" loading="lazy" onError={() => setBad(true)} />}
      {rank && <span className="tag">{rank}</span>}
    </span>
  );
}

function Head({ title, note }: { title: string; note?: string }) {
  return <div className="section-head"><h2>{title}</h2>{note && <span>{note}</span>}</div>;
}

function Empty({ icon, text }: { icon: "salad" | "dumbbell" | "books"; text: string }) {
  return <div className="empty"><Emoji name={icon} size={40} animated /><p>{text}</p></div>;
}

function List({ items, onRemove, action }: { items: { id: string; icon: Parameters<typeof Emoji>[0]["name"]; title: string; sub: string }[]; onRemove: (id: string) => void; action?: { label: string; run: (id: string) => void } }) {
  return (
    <div className="stack">
      {items.map((i) => (
        <div key={i.id} className="track-line">
          <Emoji name={i.icon!} size={24} />
          <span><b>{i.title}</b><small suppressHydrationWarning>{i.sub}</small></span>
          <span className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
            {action && <button className="btn btn--sm" onClick={() => action.run(i.id)}>{action.label}</button>}
            <button className="icon-btn" aria-label={`Remove ${i.title}`} onClick={() => onRemove(i.id)} data-sfx="none"><Icon name="trash" size={15} /></button>
          </span>
        </div>
      ))}
    </div>
  );
}
