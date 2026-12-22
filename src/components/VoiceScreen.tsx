"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import Icon from "./Icons";
import Portal from "./Portal";
import WispSprite, { type WispMood } from "./WispSprite";
import { allocate, startAi, type Allocation } from "@/lib/ai/client";
import { familiar } from "@/lib/ai/lexical";
import { fixFront, matchTasks, readAnswer, readChange, readCorrection, readYesNo, understand, type Change, type Match } from "@/lib/voice";
import { earProgress } from "@/lib/ear";
import { converse, setWakeEnabled, speechSupported, wakeEnabled, type Conversation } from "@/lib/speech";
import { hush, pickLine, speak, type LineId } from "@/lib/speak";
import { useAwake } from "./useAwake";
import { changeTask, removeTask } from "@/lib/taskActions";
import { DIFFICULTY, type Difficulty } from "@/lib/stats";
import type { ClientTask, Repeat } from "@/lib/taskMeta";
import { burst, centreOf, reducedMotion, shockwave } from "@/lib/fx";
import { sfx } from "@/lib/sound";

// Talking to Miimii. Just Miimii in the middle and the words you're saying.
// Miimii answers out loud, assumes a sensible task from whatever it hears, and
// only ever asks one thing: how often. It's one ongoing conversation: the
// microphone stays open, so you can answer, interrupt or add the next task at
// any moment, until you say you're done.

type Draft = { title: string; alloc: Allocation };
type Option = { label: string; run: () => void | Promise<void> };
type Stage =
  | { k: "ready" }
  | { k: "repeat"; draft: Draft }
  /** "Add a task", with the task still to come. */
  | { k: "title" }
  /** "Edit", "Remove" or "Done", with the task still to come. */
  | { k: "pick"; to: "edit" | "remove" | "done" }
  /** Which task is settled; what to change is not. */
  | { k: "change"; task: ClientTask }
  /** A yes-or-no question. */
  | { k: "yesno"; yes: () => void | Promise<void>; no: () => void | Promise<void> };

const OFTEN: Record<Repeat, string> = { daily: "every day", weekly: "every week", monthly: "every month", yearly: "every year", once: "just once" };
const HARDER: Difficulty[] = ["easy", "medium", "hard", "veryhard"];
/** "Every day", "three times a week": how often, with no task named. */
const RHYTHM = /^(?:(?:make it |do it )?(?:every|each|once|twice|\w+ times)(?: a| per| single| other)* (?:days?|weeks?|months?|years?|nights?|mornings?|evenings?|weekdays?|weekends?|\w+days?)|daily|weekly|monthly|yearly|(?:just |only )?once)$/i;
const WAKE_ASKED = "gomii-wake-asked";
/** How long a question waits for an answer, and how long a quiet conversation stays open. */
const ANSWER_WAIT = 14_000;
const QUIET_FOR = 60_000;
const any = (...lines: string[]) => lines[Math.floor(Math.random() * lines.length)];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function VoiceScreen({
  start,
  onDone,
  onEdit,
  onClose,
}: {
  /** called: opened by her name rather than a tap. */
  start: { mode: "listen" | "say"; text?: string; called?: boolean };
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
  const [ear, setEar] = useState<"opening" | "open" | "closed">("closed");
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const stage = useRef<Stage>({ k: "ready" });
  const misses = useRef(0);
  const chat = useRef<Conversation | null>(null);
  const earNow = useRef(ear);
  /** Sentences are dealt with one at a time, in order. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  const lastSaid = useRef(Date.now());
  const asked = useRef(0);
  const justAdded = useRef(0);
  /** When she was called by name, until something is said or touched. */
  const idle = useRef(start.called ? Date.now() : 0);
  const alive = useRef(true);
  const turn = useRef(0);
  const board = useRef<Promise<ClientTask[]> | null>(null);
  /** What "it" means: the last task touched. */
  const it = useRef<ClientTask | null>(null);
  const undo = useRef<(() => Promise<unknown>) | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLButtonElement>(null);

  // The better ears arrive once, in the background.
  const [pct, setPct] = useState<number | null>(null);
  useEffect(() => {
    const sync = () => setPct(earProgress());
    sync();
    window.addEventListener("gomii:ear-load", sync);
    return () => window.removeEventListener("gomii:ear-load", sync);
  }, []);

  useAwake(ear !== "closed" || mood === "talk");

  const load = useCallback((fresh = false) => {
    if (!board.current || fresh)
      board.current = fetch("/api/voice")
        .then((r) => (r.ok ? r.json() : { tasks: [] }))
        .then((d) => d.tasks as ClientTask[])
        .catch(() => []);
    return board.current;
  }, []);

  // ------------------------------------------------------- Talking & listening

  /**
   * Miimii says one of the recorded lines. `show` is what's written, which can
   * name the task. Never waited for: a tap cuts it short.
   */
  function say(id: LineId, o: { show?: string; options?: Option[]; act?: WispMood; keepWords?: boolean; then?: "close" } = {}) {
    const mine = ++turn.current;
    const l = pickLine(id);
    setLine(o.show ?? l.text);
    setOptions(o.options ?? []);
    if (!o.keepWords) setWords("");
    asked.current = stage.current.k === "ready" ? 0 : Date.now();
    chat.current?.pause(stage.current.k === "ready" ? 2_800 : 1_700);
    context();
    chat.current?.speaking(l.text, (o.act ? 350 : 0) + l.long * 1000); // from now on, her own words are ignored
    (async () => {
      if (o.act) {
        setMood(o.act);
        await wait(reducedMotion() ? 0 : 350);
      }
      if (!alive.current || mine !== turn.current) return;
      setMood("talk");
      await Promise.all([speak(l), wait(600)]);
      if (mine !== turn.current && alive.current) return; // the next line has taken over
      chat.current?.speaking(null);
      if (!alive.current) return;
      if (stage.current.k !== "ready") asked.current = Date.now();
      rest();
      if (o.then === "close") {
        await wait(700);
        if (alive.current && mine === turn.current) onClose();
      }
    })();
  }

  /** Tells the ears what to expect: an answer to the question, or one of your tasks. */
  function context() {
    const k = stage.current.k;
    chat.current?.expect({ stage: k });
    load().then((all) => alive.current && chat.current?.expect({ stage: stage.current.k, mine: all.filter((t) => t.custom || t.inDraw).map((t) => t.title) }));
  }

  const rest = () => setMood(earNow.current === "open" ? "listen" : "idle");

  /** Stop Miimii mid-sentence: you're talking. */
  function interrupt() {
    turn.current++;
    hush();
    chat.current?.speaking(null);
  }

  function open() {
    if (!speechSupported()) {
      setTyping(true);
      return;
    }
    lastSaid.current = Date.now();
    chat.current ??= converse({
      onState: (e) => {
        if (!alive.current) return;
        earNow.current = e;
        setEar(e);
        if (e === "open") setMood((m) => (m === "talk" ? m : "listen"));
        if (e === "closed") setMood((m) => (m === "listen" ? "idle" : m));
      },
      onInterim: (t) => {
        if (!alive.current) return;
        lastSaid.current = Date.now();
        idle.current = 0;
        asked.current = 0; // they're answering
        interrupt();
        setMood("listen");
        const nice = fixFront(t);
        if (stage.current.k === "ready" || stage.current.k === "title") setWords(nice);
        else setLine(`“${nice}”`);
      },
      onHeard: (alts) => take(alts),
      onBlocked: (why) => {
        if (!alive.current) return;
        setTyping(true);
        say(why, { act: "shake", keepWords: true });
      },
    });
    chat.current.pause(stage.current.k === "ready" ? 2_800 : 1_700);
    chat.current.open();
    context();
  }

  /** Lines up a sentence, so talking quickly never loses anything. */
  function take(alts: string[]) {
    idle.current = 0;
    lastSaid.current = Date.now();
    asked.current = 0;
    queue.current = queue.current.then(() => (alive.current ? hear.current(alts) : undefined)).catch(() => {
      if (alive.current) say("failed", { act: "shake", keepWords: true });
    });
  }

  /** The same line-up, for things tapped rather than said. */
  function press(run: () => void | Promise<void>) {
    idle.current = 0;
    interrupt();
    asked.current = 0;
    setOptions([]);
    queue.current = queue.current.then(run).catch(() => undefined);
  }

  // ------------------------------------------------------------- Understanding

  const hear = useRef<(alts: string[]) => Promise<void>>(async () => undefined);
  hear.current = async (alts) => {
    const s = stage.current;
    setMood("think");
    setOptions([]);

    const heard = alts[0];

    if (s.k === "yesno") {
      const y = readYesNo(heard);
      stage.current = { k: "ready" };
      if (y !== null) return y ? s.yes() : s.no();
    }

    if (s.k === "repeat") {
      const all = alts.map(readAnswer);
      const a = all[0].kind === "other" || all[0].kind === "no" ? all[0] : all.find((x) => x.kind === "often") ?? all[0];
      if (a.kind === "often") return save(s.draft, a.repeat);
      if (a.kind === "you") return save(s.draft, s.draft.alloc.repeat, true);
      if (a.kind === "unclear") {
        if (misses.current++ < 1) return say("oftenAgain", { act: "peek", keepWords: true, options: often_(s.draft) });
        // Said twice and it's still not a rhythm: they're naming another task.
      }
      // "No", or a different task: the unfinished one is thrown away, never saved.
      stage.current = { k: "ready" };
      misses.current = 0;
      if (a.kind === "no") return a.instead ? begin(a.instead) : fresh();
      if (understand(heard).kind === "cancel") return say("okay", { act: "nod" });
    }

    if (s.k === "title") {
      const h = understand(heard);
      stage.current = { k: "ready" };
      const c = readCorrection(heard);
      if (c !== null || h.kind === "cancel") return c ? begin(c) : say("okay", { act: "nod" });
      // Everything else said here is the task, even "finish my report".
      if (["add", "done", "nothing"].includes(h.kind)) {
        const t = understand(heard, true);
        if (t.kind === "nothing") return fresh("again");
        return t.kind === "add" ? begin(t.title, t.repeat) : begin(heard);
      }
    }

    if (s.k === "pick") {
      const c = readCorrection(heard);
      stage.current = { k: "ready" };
      if (c === "" || understand(heard).kind === "cancel") return say("okay", { act: "nod" });
      const m = find(c || heard, await load());
      // Never remove something on a loose match.
      if (m && s.to === "remove" && m.score < 0.62) return ask("didYouMean", `Remove “${m.task.title}”?`, () => drop(m.task), () => say("okay", { act: "nod" }));
      if (m) return s.to === "edit" ? askChange(m.task) : s.to === "remove" ? drop(m.task) : finish(m.task);
      const h = understand(heard);
      // Not a name on the list. A whole new command is fine; otherwise ask once more.
      if (h.kind === "nothing" || (h.kind === "add" && h.bare) || h.kind === "done") return pick(s.to, "whichOne");
    }

    if (s.k === "change") {
      const c = readCorrection(heard);
      const h = understand(heard);
      stage.current = { k: "ready" };
      if (c === "" || h.kind === "cancel") return say("okay", { act: "nod" });
      if (h.kind === "change" && /^(?:it|that|this|the name|name)$/i.test(h.what)) return change(s.task, h.to);
      if (h.kind === "remove" && /^(?:it|that|this)$/i.test(h.what)) return drop(s.task);
      if (h.kind === "add" && h.bare === false && /^(?:add|new|remind)\b/i.test(fixFront(heard))) return begin(h.title, h.repeat);
      const to = readChange((c || heard).replace(/^(?:to|make it|change it to|call it|rename it(?: to)?|it's|should be)\s+/i, ""));
      return to ? change(s.task, to) : askChange(s.task);
    }

    const tasks = await load();
    if (!alive.current) return;
    const text = best(alts, tasks);
    if (stage.current.k === "ready") setWords(fixFront(text));

    // Right after adding something: "no, I said…" or "that's wrong" replaces it.
    if (justAdded.current && Date.now() - justAdded.current < 25_000) {
      const c = readCorrection(text);
      if (c !== null && (c || /wrong|not|scratch|scrap|start/i.test(text))) {
        justAdded.current = 0;
        await undo.current?.();
        undo.current = null;
        changed();
        await load(true);
        return c ? begin(c) : fresh();
      }
    }
    const h = understand(text);

    // Only a rhythm, with no question open: it's about the task just added, or the task is missing.
    const often = readAnswer(text);
    if (RHYTHM.test(text.trim()) && often.kind === "often") {
      if (it.current && Date.now() - justAdded.current < 25_000) return change(it.current, { repeat: often.repeat });
      return fresh("whatTask");
    }

    switch (h.kind) {
      case "cancel":
        return say("bye", { act: "wave", then: "close" });
      case "start":
        return h.what === "add" ? fresh("whatTask") : pick(h.what);
      case "undo":
        return takeBack();
      case "plan":
        onClose();
        window.dispatchEvent(new Event("gomii:about"));
        return;
      case "list": {
        const open = tasks.filter((t) => t.available && (t.custom || t.inDraw));
        if (!open.length) return say("allDone", { act: "dance" });
        return say("left", { options: open.slice(0, 6).map((t) => ({ label: t.title, run: () => finish(t) })) });
      }
      case "nothing":
        return say("again", { act: "shake" });
      case "remove": {
        const m = find(h.what, tasks);
        if (m) return drop(m.task);
        // "Remove the stains from the sofa" is a job, not a command.
        if (h.what.split(" ").length > 2 || !/^(?:delete|remove)/i.test(h.whole)) return begin(h.whole);
        return say("whichOne", {
          show: `I can't find “${h.what}”. Which one?`,
          act: "shake",
          options: tasks.filter((t) => t.custom).slice(0, 4).map((t) => ({ label: t.title, run: () => drop(t) })),
        });
      }
      case "change": {
        const m = find(h.what, tasks);
        if (!m && /^(?:it|that|this)$/i.test(h.what)) return pick("edit", "whichOne");
        return m ? change(m.task, h.to) : begin(h.whole);
      }
      case "edit": {
        const m = find(h.what, tasks);
        return m ? askChange(m.task) : pick("edit", "whichOne");
      }
      case "done": {
        const all = matchTasks(h.what, tasks);
        const [a] = all.filter((m) => m.task.available);
        if (a && a.score >= (h.sure ? 0.58 : 0.62)) return finish(a.task);
        const gone = all.find((m) => !m.task.available && m.score >= 0.62);
        if (gone) return say("already", { show: `“${gone.task.title}” is already done. Nice work!`, act: "love" });
        if (a && h.sure && a.score >= 0.45) return ask("didYouMean", `Did you mean “${a.task.title}”?`, () => finish(a.task), () => begin(h.whole));
        return begin(h.whole);
      }
      case "add": {
        const twin = h.bare ? matchTasks(h.title, tasks.filter((t) => (t.custom || t.inDraw) && t.available))[0] : null;
        if (twin && twin.score >= 0.9) return ask("didYou", `“${twin.task.title}” is already on your list. Did you do it?`, () => finish(twin.task), () => begin(h.title, h.repeat));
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

  function find(said: string, tasks: ClientTask[]): Match | null {
    const what = said.replace(/^(?:the|my) (.+) (?:one|task)$/i, "$1");
    if (/^(?:it|that|this|that one|this one|the last one|last one)$/i.test(what) && it.current) return { task: it.current, score: 1 };
    const own = matchTasks(what, tasks.filter((t) => t.custom || t.inDraw))[0];
    if (own && own.score >= 0.45) return own;
    const rest = matchTasks(what, tasks)[0];
    return rest && rest.score >= 0.7 ? rest : null;
  }

  /** Ready for a new task. */
  function fresh(id: LineId = "scrap") {
    stage.current = { k: "title" };
    say(id, { act: id === "scrap" ? "nod" : "peek" });
  }

  function pick(to: "edit" | "remove" | "done", id?: LineId) {
    stage.current = { k: "pick", to };
    load().then((all) => {
      const mine = all.filter((t) => (t.custom || (to === "done" && t.inDraw)) && (to !== "done" || t.available)).slice(0, 6);
      say(id ?? ({ edit: "whichEdit", remove: "whichRemove", done: "whichDone" } as const)[to], {
        act: "peek",
        options: mine.map((t) => ({ label: t.title, run: () => { stage.current = { k: "ready" }; return to === "edit" ? askChange(t) : to === "remove" ? drop(t) : finish(t); } })),
      });
    });
  }

  function askChange(t: ClientTask) {
    stage.current = { k: "change", task: t };
    it.current = t;
    setWords(t.title);
    const set = (to: Change) => () => { stage.current = { k: "ready" }; return change(t, to); };
    say("whatChange", {
      act: "peek",
      keepWords: true,
      show: "What should I change? Say a new name, how often, or how hard.",
      options: [
        ...([["Daily", "daily"], ["Weekly", "weekly"], ["Monthly", "monthly"]] as [string, Repeat][]).filter(([, r]) => r !== t.repeat).map(([label, r]) => ({ label, run: set({ repeat: r }) })),
        { label: "Open editor", run: () => { onClose(); onEdit(t); } },
      ],
    });
  }

  function ask(id: LineId, show: string, yes: () => void, no: () => void) {
    stage.current = { k: "yesno", yes, no };
    const pick = (f: () => void | Promise<void>) => () => {
      stage.current = { k: "ready" };
      return f();
    };
    say(id, { show, options: [{ label: "Yes", run: pick(yes) }, { label: "No", run: pick(no) }] });
  }

  // ------------------------------------------------------------------- Actions

  /** Whatever was said becomes a task. The only question is how often. */
  async function begin(title: string, repeat: Repeat | null = null) {
    stage.current = { k: "ready" };
    const u = repeat ? null : understand(title, true);
    const name = u?.kind === "add" ? u.title : title.charAt(0).toUpperCase() + title.slice(1);
    const often = repeat ?? (u?.kind === "add" ? u.repeat : null);
    const alloc: Allocation = (await allocate(name).catch(() => null)) ?? {
      stats: ["SKI"], weights: { SKI: 1 }, difficulty: "medium", repeat: "daily", category: "Custom", icon: "sparkles", basedOn: [], confidence: 0, source: "basic",
    };
    if (!alive.current) return;
    misses.current = 0;
    // Said again, or said while another was unfinished: this one replaces it.
    const draft = { title: name, alloc };
    setWords(name);
    if (often) return save(draft, often);
    stage.current = { k: "repeat", draft };
    say("often", { act: "nod", keepWords: true, options: often_(draft) });
  }

  const often_ = (draft: Draft): Option[] =>
    ([["Daily", "daily"], ["Weekly", "weekly"], ["Monthly", "monthly"], ["Once", "once"]] as [string, Repeat][]).map(([label, r]): Option => ({ label, run: () => save(draft, r) })).concat({ label: "No, scrap it", run: () => { misses.current = 0; return fresh(); } });

  /** `guessed`: they told Miimii to choose how often. */
  async function save(draft: Draft, repeat: Repeat, guessed = false) {
    stage.current = { k: "ready" };
    setMood("think");
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: draft.title, category: draft.alloc.category, difficulty: draft.alloc.difficulty, repeat, icon: draft.alloc.icon, statKeys: draft.alloc.stats }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) {
      sfx("error");
      return say("failed", { show: data?.error, act: "shake" });
    }
    misses.current = 0;
    const key = data.key as string;
    undo.current = () => fetch(`/api/tasks?key=${encodeURIComponent(key)}`, { method: "DELETE" });
    changed();
    it.current = (await load(true)).find((t) => t.key === key) ?? null;
    if (!alive.current) return;
    justAdded.current = Date.now();
    setWords(draft.title);
    celebrate("coin");
    say(guessed ? "guessed" : "added", {
      show: guessed ? `Added, ${OFTEN[repeat]}. Tell me if that's wrong.` : `Added, ${OFTEN[repeat]}. Anything else?`,
      act: any("happy", "spin", "dance") as WispMood,
      keepWords: true,
      options: [{ label: "Undo", run: takeBack }, ...wakeOffer()],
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
      return say("failed", { show: r.error, act: "shake" });
    }
    undo.current = r.undo ?? null;
    changed();
    it.current = (await load(true)).find((x) => x.key === r.key) ?? null;
    celebrate("select");
    setWords(to.title ?? t.title);
    const what = to.title ? `It's now ${to.title}` : to.repeat ? `${t.title} is now ${OFTEN[to.repeat]}` : `${t.title} is now ${DIFFICULTY[patch.difficulty!].label.toLowerCase()}`;
    say("changed", { show: `${what}.`, act: "nod", keepWords: true, options: [{ label: "Undo", run: takeBack }] });
  }

  async function drop(t: ClientTask) {
    const r = await removeTask(t);
    if (!r.ok) {
      sfx("error");
      return say("failed", { show: r.error, act: "shake" });
    }
    undo.current = r.undo ?? null;
    changed();
    await load(true);
    sfx("close");
    setWords(t.title);
    say("removed", { act: "wave", keepWords: true, options: [{ label: "Undo", run: takeBack }] });
  }

  async function takeBack() {
    const u = undo.current;
    if (!u) return say("nothingToUndo", { act: "shake" });
    undo.current = null;
    await u();
    changed();
    await load(true);
    say("undone", { act: "spin" });
  }

  function finish(t: ClientTask) {
    interrupt();
    speak("finished");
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
    return [{ label: "Turn on “Hey Miimii”", run: () => { setWakeEnabled(true); say("wakeOn", { act: "love" }); } }];
  }

  // -------------------------------------------------------------------- Set-up

  useEffect(() => {
    alive.current = true;
    let first: ReturnType<typeof setTimeout> | undefined;
    startAi();
    load();
    if (root.current && !reducedMotion()) {
      gsap.fromTo(root.current, { opacity: 0 }, { opacity: 1, duration: 0.2 });
      if (body.current) gsap.fromTo(body.current, { y: 160, scale: 0.4 }, { y: 0, scale: 1, duration: 0.55, ease: "back.out(1.7)", clearProps: "transform" });
    }
    setMood("wave");
    // Arrive first, then open the microphone, once.
    first = setTimeout(() => {
      open();
      if (start.mode === "say" && start.text) take([start.text]);
    }, 450);

    const clock = setInterval(() => {
      const now = Date.now();
      const s = stage.current;
      // No answer to "how often?": ask once more, then leave the buttons up.
      // Nothing is saved until there's an answer.
      if (s.k === "repeat" && asked.current && now - asked.current > ANSWER_WAIT) {
        asked.current = 0;
        if (misses.current++ < 1) press(() => say("oftenAgain", { act: "peek", keepWords: true, options: often_(s.draft) }));
      }
      // Came when nobody called, or they changed their mind: slip away again.
      if (idle.current && now - idle.current > 12_000 && !document.querySelector(".vs-type")) return onClose();
      // Quiet for a minute: let the microphone, and the screen, rest.
      if (now - lastSaid.current > QUIET_FOR && chat.current) {
        chat.current.end();
        chat.current = null;
        earNow.current = "closed";
        setEar("closed");
        if (s.k === "ready") say("tapMe", { act: "wave" });
      }
    }, 1000);

    return () => {
      clearTimeout(first);
      clearInterval(clock);
      alive.current = false;
      turn.current++;
      chat.current?.end();
      chat.current = null;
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

  /** Tapping Miimii: done talking, be quiet, or start listening again. */
  function tap() {
    idle.current = 0;
    interrupt();
    if (earNow.current === "closed") {
      if (stage.current.k === "ready") setLine("");
      open();
    } else {
      chat.current?.flush();
      rest();
    }
  }

  function send(e: React.FormEvent) {
    e.preventDefault();
    const t = typed.trim();
    if (!t) return;
    interrupt();
    setTyped("");
    if (stage.current.k === "ready") setWords(t);
    take([t]);
  }

  const status = ear === "open" ? "I'm listening" : ear === "opening" ? "One moment…" : speechSupported() ? "Tap me to talk" : "";

  return (
    <Portal>
      <div className="vs" ref={root} role="dialog" aria-modal="true" aria-label="Talk to Miimii">
        <button className="icon-btn vs-close" onClick={leave} aria-label="Close" data-sfx="none">
          <Icon name="close" />
        </button>

        <div className="vs-mid">
          <button className="vs-body" ref={body} onClick={tap} aria-label={ear === "open" ? "I'm done talking" : "Talk"} data-sfx="none">
            <WispSprite mood={mood} size={210} />
          </button>
          <p className="vs-words">{words || "\u00a0"}</p>
          <p className="vs-line" aria-live="polite">{line || status}</p>
          <span className={`vs-ear vs-ear--${ear}`}>{line ? status : ""}</span>
          {pct !== null && pct >= 0 && pct < 100 && <small className="vs-load">Getting better ears, just this once: {pct}%</small>}
          <div className="vs-opts">
            {options.map((o, i) => (
              <button
                key={`${i}:${o.label}`}
                className="voice-opt"
                data-sfx="select"
                onClick={() => press(o.run)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {typing ? (
          <form className="vs-type" onSubmit={send}>
            <input className="input" value={typed} autoFocus onChange={(e) => setTyped(e.target.value)} placeholder="Type to Miimii" aria-label="Type to Miimii" />
            <button className="btn btn--sm" disabled={!typed.trim()}>Send</button>
          </form>
        ) : (
          <button className="btn btn--quiet btn--sm vs-key" onClick={() => setTyping(true)}>Type instead</button>
        )}
      </div>
    </Portal>
  );
}
