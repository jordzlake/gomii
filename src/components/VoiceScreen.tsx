"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import Icon from "./Icons";
import Portal from "./Portal";
import WispSprite, { type WispMood } from "./WispSprite";
import { allocate, startAi, type Allocation } from "@/lib/ai/client";
import { familiar } from "@/lib/ai/lexical";
import { matchTasks, readRepeat, readYesNo, understand, type Change, type Match } from "@/lib/voice";
import { holdWake, listenOnce, setWakeEnabled, speechSupported, wakeEnabled, type Listening } from "@/lib/speech";
import { hush, speak } from "@/lib/speak";
import { changeTask, removeTask } from "@/lib/taskActions";
import { DIFFICULTY, type Difficulty } from "@/lib/stats";
import type { ClientTask, Repeat } from "@/lib/taskMeta";
import { burst, centreOf, reducedMotion, shockwave } from "@/lib/fx";
import { sfx } from "@/lib/sound";

// Talking to Miimii. Just Miimii in the middle and the words you're saying.
// Miimii answers out loud, assumes a sensible task from whatever it hears, and
// only ever asks one thing: how often.

type Draft = { title: string; alloc: Allocation };
type Option = { label: string; run: () => void };
type Stage =
  | { k: "ready" }
  | { k: "repeat"; draft: Draft }
  /** A yes-or-no question. */
  | { k: "yesno"; yes: () => void; no: () => void };

const OFTEN: Record<Repeat, string> = { daily: "every day", weekly: "every week", monthly: "every month", yearly: "every year", once: "just once" };
const HARDER: Difficulty[] = ["easy", "medium", "hard", "veryhard"];
const WAKE_ASKED = "gomii-wake-asked";
const any = (...lines: string[]) => lines[Math.floor(Math.random() * lines.length)];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function VoiceScreen({
  start,
  onDone,
  onEdit,
  onClose,
}: {
  start: { mode: "listen" | "say"; text?: string };
  /** Finish a task: shows the usual reward. */
  onDone: (t: ClientTask) => void;
  onEdit: (t: ClientTask) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [line, setLine] = useState("");
  const [words, setWords] = useState("");
  const [options, setOptions] = useState<Option[]>([]);
  const [mood, setMood] = useState<WispMood>("listen");
  const [on, setOn] = useState(false);
  /** The microphone takes a moment to open. */
  const [ready, setReady] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const stage = useRef<Stage>({ k: "ready" });
  const misses = useRef(0);
  /** Something was heard since the microphone opened. */
  const got = useRef(false);
  const ear = useRef<Listening | null>(null);
  const alive = useRef(true);
  const turn = useRef(0);
  const board = useRef<Promise<ClientTask[]> | null>(null);
  /** What "it" means: the last task touched. */
  const it = useRef<ClientTask | null>(null);
  const undo = useRef<(() => Promise<unknown>) | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLButtonElement>(null);

  const load = useCallback((fresh = false) => {
    if (!board.current || fresh)
      board.current = fetch("/api/voice")
        .then((r) => (r.ok ? r.json() : { tasks: [] }))
        .then((d) => d.tasks as ClientTask[])
        .catch(() => []);
    return board.current;
  }, []);

  // ------------------------------------------------------- Talking & listening

  /** Miimii says something, then (if it asked something) listens for the answer. */
  async function say(text: string, o: { then?: "listen" | "close" | "stay"; options?: Option[]; act?: WispMood; keepWords?: boolean; show?: string } = {}) {
    const mine = ++turn.current;
    ear.current?.cancel();
    setLine(o.show ?? text);
    setOptions(o.options ?? []);
    if (!o.keepWords) setWords("");
    if (o.act) {
      setMood(o.act);
      await wait(reducedMotion() ? 0 : 420);
      if (mine !== turn.current) return;
    }
    setMood("talk");
    const [spoken] = await Promise.all([speak(text), wait(Math.min(1400, 500 + text.length * 18))]);
    void spoken;
    if (!alive.current || mine !== turn.current) return;
    setMood("idle");
    if (o.then === "listen") listen(stage.current.k === "ready" ? "task" : "answer");
    if (o.then === "close") {
      // Time to read it, and to tap Undo.
      await wait(o.options && o.options.length > 1 ? 5000 : o.options?.length ? 2200 : 900);
      if (alive.current && mine === turn.current) onClose();
    }
  }

  function listen(kind: "task" | "answer" = "task") {
    if (!alive.current) return;
    if (!speechSupported()) {
      setTyping(true);
      return;
    }
    const mine = ++turn.current;
    hush();
    ear.current?.cancel();
    // While asking "how often?", the task stays on screen.
    if (stage.current.k !== "repeat") setWords("");
    setOn(true);
    setReady(false);
    got.current = false;
    setMood("idle");
    ear.current = listenOnce({
      patience: 14_000,
      pause: kind === "task" ? 2_800 : 1_800,
      onOpen: () => {
        if (mine !== turn.current) return;
        setReady(true);
        setMood("listen");
      },
      onInterim: (t) => {
        if (mine !== turn.current) return;
        got.current = true;
        setMood("listen");
        if (stage.current.k === "repeat") setLine(`“${t}”`);
        else setWords(t);
      },
      onHeard: (alts) => {
        setOn(false);
        if (!alive.current || mine !== turn.current) return;
        if (stage.current.k !== "repeat") setWords(alts[0]);
        hear.current(alts);
      },
      onEnd: (why) => {
        setOn(false);
        if (!alive.current || mine !== turn.current) return;
        if (why === "blocked" || why === "offline") {
          setTyping(true);
          say(why === "blocked" ? "I can't hear you. Allow the microphone, or type it here." : "I need a connection to hear you. You can type it here.", { act: "shake", then: "stay" });
        } else if (why === "silent") quiet();
      },
    });
  }

  /** Nothing was said. */
  function quiet() {
    const s = stage.current;
    if (s.k === "repeat") return unsure(s.draft);
    // Never reopens the microphone by itself: one tap starts it again.
    stage.current = { k: "ready" };
    say(any("Tap me when you're ready.", "I'm here. Tap me to talk."), { act: "wave", then: "stay" });
  }

  // ------------------------------------------------------------- Understanding

  const hear = useRef<(alts: string[]) => void>(() => undefined);
  hear.current = async (alts) => {
    const mine = ++turn.current;
    const s = stage.current;
    setMood("think");
    setOptions([]);

    if (s.k === "yesno") {
      const y = readYesNo(alts[0]);
      stage.current = { k: "ready" };
      if (y !== null) return y ? s.yes() : s.no();
    }
    if (s.k === "repeat") {
      for (const a of alts) {
        const r = readRepeat(a);
        if (r) return save(s.draft, r);
      }
      const n = understand(alts[0]);
      if (n.kind === "cancel") {
        stage.current = { k: "ready" };
        return say(any("Okay, forgotten.", "No problem."), { act: "nod", then: "close" });
      }
      // A clear new request wins over the question.
      if (n.kind === "add" || n.kind === "nothing") return unsure(s.draft);
      stage.current = { k: "ready" };
    }

    const tasks = await load();
    if (!alive.current || mine !== turn.current) return;
    const text = best(alts, tasks);
    const h = understand(text);

    switch (h.kind) {
      case "cancel":
        return say(any("Okay!", "See you soon."), { act: "wave", then: "close" });
      case "undo":
        return takeBack();
      case "plan":
        onClose();
        window.dispatchEvent(new Event("gomii:about"));
        return;
      case "list": {
        const open = tasks.filter((t) => t.available && (t.custom || t.inDraw));
        if (!open.length) return say("Nothing left. You've done it all!", { act: "dance", then: "close" });
        const names = open.slice(0, 3).map((t) => t.title);
        return say(`You have ${open.length} left. ${open.length > 1 ? "First up" : "It's"}: ${names.join(", ")}.`, {
          then: "listen",
          options: open.slice(0, 4).map((t) => ({ label: t.title, run: () => finish(t) })),
        });
      }
      case "nothing":
        misses.current++;
        if (misses.current > 2) return say("Let's try that again later.", { act: "shake", then: "close" });
        return say(any("Sorry, say that once more?", "I missed that. One more time?"), { act: "shake", then: "listen" });
      case "remove": {
        const m = find(h.what, tasks);
        if (m) return drop(m.task);
        // "Remove the stains from the sofa" is a job, not a command.
        if (h.what.split(" ").length > 2 || !/^(?:delete|remove)/i.test(h.whole)) return begin(h.whole);
        return say(`I can't find ${h.what}. Which one should I remove?`, {
          act: "shake",
          then: "listen",
          options: tasks.filter((t) => t.custom).slice(0, 4).map((t) => ({ label: t.title, run: () => drop(t) })),
        });
      }
      case "change": {
        const m = find(h.what, tasks);
        return m ? change(m.task, h.to) : begin(h.whole);
      }
      case "edit": {
        const m = find(h.what, tasks);
        if (!m) return begin(h.whole);
        onClose();
        onEdit(m.task);
        return;
      }
      case "done": {
        const all = matchTasks(h.what, tasks);
        const [a] = all.filter((m) => m.task.available);
        if (a && a.score >= (h.sure ? 0.58 : 0.62)) return finish(a.task);
        const gone = all.find((m) => !m.task.available && m.score >= 0.62);
        if (gone) return say(`${gone.task.title} is already done. Nice work!`, { act: "love", then: "close" });
        if (a && h.sure && a.score >= 0.45) return ask(`Did you mean ${a.task.title}?`, () => finish(a.task), () => begin(h.whole));
        return begin(h.whole);
      }
      case "add": {
        const twin = h.bare ? matchTasks(h.title, tasks.filter((t) => (t.custom || t.inDraw) && t.available))[0] : null;
        if (twin && twin.score >= 0.9) return ask(`${twin.task.title} is already on your list. Did you do it?`, () => finish(twin.task), () => begin(h.title, h.repeat));
        return begin(h.title, h.repeat);
      }
    }
  };

  /** Of everything the browser thinks it heard, the reading that makes most sense here. */
  function best(alts: string[], tasks: ClientTask[]) {
    if (alts.length < 2) return alts[0];
    const mine = tasks.filter((t) => t.custom || t.inDraw);
    return alts
      .map((a, i) => ({ a, v: familiar(a) + (matchTasks(a, mine)[0]?.score ?? 0) * 0.5 + (i === 0 ? 0.25 : 0) }))
      .sort((x, y) => y.v - x.v)[0].a;
  }

  function find(what: string, tasks: ClientTask[]): Match | null {
    if (/^(?:it|that|this|that one|this one|the last one|last one)$/i.test(what) && it.current) return { task: it.current, score: 1 };
    const own = matchTasks(what, tasks.filter((t) => t.custom || t.inDraw))[0];
    if (own && own.score >= 0.45) return own;
    const rest = matchTasks(what, tasks)[0];
    return rest && rest.score >= 0.7 ? rest : null;
  }

  function ask(text: string, yes: () => void, no: () => void) {
    stage.current = { k: "yesno", yes, no };
    const pick = (f: () => void) => () => {
      stage.current = { k: "ready" };
      f();
    };
    say(text, { then: "listen", options: [{ label: "Yes", run: pick(yes) }, { label: "No", run: pick(no) }] });
  }

  // ------------------------------------------------------------------- Actions

  /** Whatever was said becomes a task. The only question is how often. */
  async function begin(title: string, repeat: Repeat | null = null) {
    const mine = turn.current;
    const u = repeat ? null : understand(title, true);
    const name = u?.kind === "add" ? u.title : title.charAt(0).toUpperCase() + title.slice(1);
    const often = repeat ?? (u?.kind === "add" ? u.repeat : null);
    const alloc: Allocation = (await allocate(name).catch(() => null)) ?? {
      stats: ["SKI"], weights: { SKI: 1 }, difficulty: "medium", repeat: "daily", category: "Custom", icon: "sparkles", basedOn: [], confidence: 0, source: "basic",
    };
    if (!alive.current || mine !== turn.current) return;
    misses.current = 0;
    const draft = { title: name, alloc };
    setWords(name);
    if (often) return save(draft, often);
    stage.current = { k: "repeat", draft };
    say(any(`${name}. How often?`, `${name}! How often should we do it?`, `Ooh, ${name}. How often?`), { act: "nod", then: "listen", keepWords: true, show: "How often?", options: often_(draft) });
  }

  const often_ = (draft: Draft): Option[] =>
    ([["Daily", "daily"], ["Weekly", "weekly"], ["Monthly", "monthly"], ["Once", "once"]] as [string, Repeat][]).map(([label, r]) => ({ label, run: () => save(draft, r) }));

  /** No clear answer to "how often": ask once more, then go with the likeliest. */
  function unsure(draft: Draft) {
    if (misses.current++ < 1) return say("Every day, every week, every month, or just once?", { act: "peek", then: "listen", keepWords: true, options: often_(draft) });
    return save(draft, draft.alloc.repeat, true);
  }

  async function save(draft: Draft, repeat: Repeat, guessed = false) {
    const mine = ++turn.current;
    stage.current = { k: "ready" };
    ear.current?.cancel();
    setMood("think");
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: draft.title, category: draft.alloc.category, difficulty: draft.alloc.difficulty, repeat, icon: draft.alloc.icon, statKeys: draft.alloc.stats }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!alive.current || mine !== turn.current) return;
    if (!res?.ok) {
      sfx("error");
      return say("I couldn't save that. Try again in a moment.", { act: "shake", then: "stay" });
    }
    misses.current = 0;
    const key = data.key as string;
    undo.current = () => fetch(`/api/tasks?key=${encodeURIComponent(key)}`, { method: "DELETE" });
    setWords(draft.title);
    changed();
    load(true).then((l) => {
      it.current = l.find((t) => t.key === key) ?? null;
    });
    celebrate("coin");
    const offer = wakeOffer();
    say(guessed ? `Added! I'll go with ${OFTEN[repeat]}. Tell me if that's wrong.` : any(`Added, ${OFTEN[repeat]}. You've got this!`, `Done! ${cap(OFTEN[repeat])}.`, `Got it, ${OFTEN[repeat]}. Go you!`), {
      act: any("happy", "spin", "dance") as WispMood,
      keepWords: true,
      options: [{ label: "Undo", run: takeBack }, ...offer],
      then: guessed ? "listen" : "close",
    });
  }

  async function change(t: ClientTask, to: Change) {
    const patch: Parameters<typeof changeTask>[1] = {};
    const at = HARDER.indexOf(t.difficulty);
    if (to.difficulty === "easier") patch.difficulty = HARDER[Math.max(0, at - 1)];
    else if (to.difficulty === "harder") patch.difficulty = HARDER[Math.min(3, at + 1)];
    else if (to.difficulty) patch.difficulty = to.difficulty;
    if (to.repeat) patch.repeat = to.repeat;
    if (to.title) {
      patch.title = to.title;
      const a = await allocate(to.title).catch(() => null);
      if (a) Object.assign(patch, { statKeys: a.stats, icon: a.icon, category: a.category });
    }
    const r = await changeTask(t, patch);
    if (!r.ok) {
      sfx("error");
      return say(r.error ?? "I couldn't change that.", { act: "shake", then: "stay" });
    }
    undo.current = r.undo ?? null;
    changed();
    load(true).then((l) => {
      it.current = l.find((x) => x.key === r.key) ?? null;
    });
    celebrate("select");
    setWords(to.title ?? t.title);
    const what = to.title ? `It's now ${to.title}` : to.repeat ? `${t.title} is now ${OFTEN[to.repeat]}` : `${t.title} is now ${DIFFICULTY[patch.difficulty!].label.toLowerCase()}`;
    say(`${what}.`, { act: "nod", keepWords: true, then: "close", options: [{ label: "Undo", run: takeBack }] });
  }

  async function drop(t: ClientTask) {
    const r = await removeTask(t);
    if (!r.ok) {
      sfx("error");
      return say(r.error ?? "I couldn't remove that.", { act: "shake", then: "stay" });
    }
    undo.current = r.undo ?? null;
    changed();
    load(true);
    sfx("close");
    setWords(t.title);
    say(any(`Removed ${t.title}.`, `${t.title} is gone.`), { act: "wave", keepWords: true, then: "close", options: [{ label: "Undo", run: takeBack }] });
  }

  async function takeBack() {
    const u = undo.current;
    if (!u) return say("There's nothing to undo.", { act: "shake", then: "close" });
    undo.current = null;
    await u();
    changed();
    load(true);
    say(any("Undone.", "Back how it was."), { act: "spin", then: "close" });
  }

  function finish(t: ClientTask) {
    ear.current?.cancel();
    turn.current++;
    speak(any("Yes! You did it!", "Amazing work!", "So proud of you!", "Woohoo!"));
    onDone(t);
    onClose();
  }

  function changed() {
    router.refresh();
    window.dispatchEvent(new Event("gomii:coach"));
  }

  function celebrate(sound: "coin" | "select") {
    sfx(sound);
    if (!body.current) return;
    const [x, y] = centreOf(body.current);
    shockwave(x, y, { count: 26, speed: 8, size: 16, spread: 60 });
    burst(x, y, { count: 30, size: 20, speed: 5, spread: 80 });
  }

  /** Once the microphone has worked, offer hands-free, one time. */
  function wakeOffer(): Option[] {
    try {
      if (!speechSupported() || wakeEnabled() || localStorage.getItem(WAKE_ASKED)) return [];
      localStorage.setItem(WAKE_ASKED, "1");
    } catch {
      return [];
    }
    return [{ label: "Turn on “Hey Miimii”", run: () => { setWakeEnabled(true); say("Now just say, Hey Miimii, any time gomii is open.", { act: "love", then: "close" }); } }];
  }

  // -------------------------------------------------------------------- Set-up

  useEffect(() => {
    alive.current = true;
    const wake = holdWake();
    let first: ReturnType<typeof setTimeout> | undefined;
    startAi();
    load();
    if (root.current && !reducedMotion()) {
      gsap.fromTo(root.current, { opacity: 0 }, { opacity: 1, duration: 0.2 });
      if (body.current) gsap.fromTo(body.current, { y: 160, scale: 0.4 }, { y: 0, scale: 1, duration: 0.55, ease: "back.out(1.7)", clearProps: "transform" });
    }
    if (start.mode === "say" && start.text) {
      setWords(start.text);
      hear.current([start.text]);
    } else {
      setMood("wave");
      first = setTimeout(() => listen(), 500); // arrive, then open the microphone, once
    }
    return () => {
      clearTimeout(first);
      wake.release();
      alive.current = false;
      turn.current++;
      ear.current?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && leave();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function leave() {
    hush();
    sfx("close");
    onClose();
  }

  /** Tapping Miimii: done talking, or start again. */
  function tap() {
    if (on) {
      if (got.current) ear.current?.finish();
      return;
    }
    if (stage.current.k === "ready") setLine("");
    listen(stage.current.k === "ready" ? "task" : "answer");
  }

  function send(e: React.FormEvent) {
    e.preventDefault();
    const t = typed.trim();
    if (!t) return;
    turn.current++;
    ear.current?.cancel();
    setTyped("");
    if (stage.current.k !== "repeat") setWords(t);
    hear.current([t]);
  }

  return (
    <Portal>
      <div className="vs" ref={root} role="dialog" aria-modal="true" aria-label="Talk to Miimii">
        <button className="icon-btn vs-close" onClick={leave} aria-label="Close" data-sfx="none">
          <Icon name="close" />
        </button>

        <div className="vs-mid">
          <button className="vs-body" ref={body} onClick={tap} aria-label={on ? "I'm done talking" : "Talk"} data-sfx="none">
            <WispSprite mood={mood} size={210} />
          </button>
          <p className="vs-words">{words || (on ? "\u00a0" : "")}</p>
          <p className="vs-line" aria-live="polite">{line || (on ? (ready ? "I'm listening" : "One moment…") : "")}</p>
          <div className="vs-opts">
            {options.map((o, i) => (
              <button
                key={`${i}:${o.label}`}
                className="voice-opt"
                data-sfx="select"
                onClick={() => {
                  turn.current++;
                  ear.current?.cancel();
                  hush();
                  setOptions([]);
                  o.run();
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {typing ? (
          <form className="vs-type" onSubmit={send}>
            <input className="input" value={typed} autoFocus onChange={(e) => setTyped(e.target.value)} onFocus={() => { if (on) { turn.current++; ear.current?.cancel(); setOn(false); setMood("idle"); } }} placeholder="Type to Miimii" aria-label="Type to Miimii" />
            <button className="btn btn--sm" disabled={!typed.trim()}>Send</button>
          </form>
        ) : (
          <button className="btn btn--quiet btn--sm vs-key" onClick={() => setTyping(true)}>Type instead</button>
        )}
      </div>
    </Portal>
  );
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
