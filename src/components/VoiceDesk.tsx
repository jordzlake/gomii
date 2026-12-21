"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MicIcon } from "./AboutYou";
import { allocate, similarTasks, type Allocation } from "@/lib/ai/client";
import { familiar } from "@/lib/ai/lexical";
import { matchTasks, readDifficulty, readRepeat, readYesNo, understand } from "@/lib/voice";
import { listenOnce, setWakeEnabled, speechSupported, wakeEnabled } from "@/lib/speech";
import { DIFFICULTY, STATS, type Difficulty } from "@/lib/stats";
import { REPEAT_LABEL, nextResetLabel, type ClientTask, type Repeat } from "@/lib/taskMeta";
import { burst, burstFrom, centreOf, stream } from "@/lib/fx";
import { sfx } from "@/lib/sound";

// Talking to Miimii. Say a task to add it, or a task you've done to tick it off.
// Anything missing gets asked for, out loud or with a tap.

type Draft = { title: string; alloc: Allocation; repeat: Repeat | null; alts: string[] };
type Stage =
  | { k: "ready" }
  | { k: "repeat"; draft: Draft }
  | { k: "size"; draft: Draft }
  /** Waiting for yes, no, or one of the options. */
  | { k: "choose" };
type Option = { label: string; run: () => void; quiet?: boolean };

export type VoiceMood = "listen" | "think" | "talk" | null;

const HINT = "Say a task to add it, like “stretch every morning”. Or tell me what you've done.";
const WAKE_ASKED = "gomii-wake-asked";

export default function VoiceDesk({
  start,
  onMood,
  onDone,
  onClose,
}: {
  /** What to do on opening: listen, act on words already heard, or wait. */
  start: { mode: "listen" | "say" | "quiet"; text?: string };
  onMood: (m: VoiceMood) => void;
  /** Finish a task: shows the usual reward. */
  onDone: (t: ClientTask) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [say, setSay] = useState(HINT);
  const [options, setOptions] = useState<Option[]>([]);
  const [heard, setHeard] = useState("");
  const [typed, setTyped] = useState("");
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mic, setMic] = useState(true);
  const stage = useRef<Stage>({ k: "ready" });
  const misses = useRef(0);
  const stop = useRef<(() => void) | null>(null);
  const again = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tasks = useRef<Promise<ClientTask[]> | null>(null);
  const added = useRef<string | null>(null);
  const alive = useRef(true);
  const micBtn = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);

  const board = useCallback((fresh = false) => {
    if (!tasks.current || fresh)
      tasks.current = fetch("/api/voice")
        .then((r) => (r.ok ? r.json() : { tasks: [] }))
        .then((d) => d.tasks as ClientTask[])
        .catch(() => []);
    return tasks.current;
  }, []);

  // ---------------------------------------------------------------- Listening

  const listen = useCallback(() => {
    clearTimeout(again.current);
    if (!speechSupported()) {
      setMic(false);
      field.current?.focus();
      return;
    }
    stop.current?.();
    setHeard("");
    setOn(true);
    onMood("listen");
    stop.current = listenOnce({
      onInterim: (t) => {
        setHeard(t);
        if (micBtn.current) burstFrom(micBtn.current, { count: 2, size: 14, speed: 2.4, life: 36 });
      },
      onHeard: (alts, confidence) => {
        if (!alive.current) return;
        setOn(false);
        onMood("think");
        setHeard(alts[0]);
        act.current(alts, confidence);
      },
      onEnd: (why) => {
        if (!alive.current) return;
        setOn(false);
        onMood(null);
        if (why === "blocked") {
          setMic(false);
          tell("I can't reach the microphone. Allow it in your browser's site settings, or type below.", keepOptions.current);
        } else if (why === "offline") {
          tell("Listening needs a connection in this browser. You can type below instead.", keepOptions.current);
        } else if (why === "silent") missed.current(null);
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onMood]);

  const keepOptions = useRef<Option[]>([]);

  function tell(text: string, opts: Option[] = [], thenListen = false) {
    if (!alive.current) return;
    setSay(text);
    setOptions(opts);
    keepOptions.current = opts;
    setBusy(false);
    onMood("talk");
    setTimeout(() => alive.current && onMood(null), 1100);
    if (thenListen && speechSupported()) again.current = setTimeout(() => alive.current && listen(), 900);
  }

  // ------------------------------------------------------------ Understanding

  /** Nothing usable was heard: ask again, then offer things to tap. */
  const missed = useRef<(alts: string[] | null) => void>(() => undefined);
  missed.current = async (alts) => {
    misses.current++;
    sfx("boop");
    const s = stage.current;
    if (s.k === "repeat") return askRepeat(s.draft, alts ? "Sorry, how often was that?" : "No rush. How often should it repeat?");
    if (s.k === "size") return askSize(s.draft, alts ? "Sorry, how hard is it?" : "How hard is it for you? I can decide too.");
    const list = await board();
    const open = list.filter((t) => t.available && (t.custom || t.inDraw)).slice(0, 3);
    const guesses = (alts ?? []).filter((a) => a.length > 2).slice(0, 2);
    tell(
      misses.current > 1 ? "Still not clear, sorry. Say it another way, or pick one:" : "I didn't catch that. Say it again, or pick one:",
      [
        ...guesses.map((g) => ({ label: `“${g}”`, run: () => act.current([g], 1) })),
        ...open.map((t) => ({ label: `✓ ${t.title}`, run: () => finish(t) })),
        { label: "Make me a list", run: plan },
      ],
      misses.current < 2
    );
  };

  const act = useRef<(alts: string[], confidence: number) => void>(() => undefined);
  act.current = async (alts, confidence) => {
    clearTimeout(again.current);
    const text = alts[0];
    const s = stage.current;

    if (/^(?:cancel|never ?mind|stop|forget it)$/i.test(text.trim())) {
      stage.current = { k: "ready" };
      if (s.k === "ready") return onClose();
      return tell("Okay, forgotten. What else?");
    }

    // Mid-question, a clear new request wins over the question.
    if (s.k === "repeat" || s.k === "size") {
      const n = understand(text);
      const fresh = n.kind === "list" || n.kind === "plan" || n.kind === "undo" || (n.kind === "done" && n.sure) || (n.kind === "add" && !n.bare && /^(?:add|new|remind|i )/i.test(text.trim()));
      if (fresh && !readRepeat(text)) {
        stage.current = { k: "ready" };
        return act.current(alts, 1);
      }
    }

    if (s.k === "repeat") {
      for (const a of alts) {
        const r = readRepeat(a);
        if (r === "odd") return askRepeat(s.draft, "I can do daily, weekly, monthly or yearly. Which is closest?");
        if (r) return askSize({ ...s.draft, repeat: r });
      }
      return missed.current(alts);
    }
    if (s.k === "size") {
      for (const a of alts) {
        const d = readDifficulty(a);
        if (d) return save(s.draft, d === "you" ? s.draft.alloc.difficulty : d);
      }
      return missed.current(alts);
    }
    if (s.k === "choose") {
      const yes = readYesNo(text);
      const opts = keepOptions.current;
      if (yes === true && opts[0]) return opts[0].run();
      if (yes === false) {
        stage.current = { k: "ready" };
        return tell("Okay. Say it another way?", [], true);
      }
      // They read one of the options out.
      const near = matchTasks(text, opts.map((o, i) => ({ title: o.label.replace(/^[^\w“]+/, ""), key: String(i), custom: true }) as ClientTask))[0];
      if (near && near.score >= 0.6) return opts[+near.task.key].run();
      stage.current = { k: "ready" };
    }

    if (confidence < 0.4 && alts.length > 1) {
      stage.current = { k: "choose" };
      return tell("Did you say one of these?", alts.slice(0, 3).map((a) => ({ label: `“${a}”`, run: () => { stage.current = { k: "ready" }; act.current([a], 1); } })), true);
    }

    const h = understand(text);
    if (h.kind === "nothing") return missed.current(alts);
    if (h.kind === "cancel") return onClose();
    if (h.kind === "undo") return undo();
    if (h.kind === "plan") return plan();
    if (h.kind === "list") return show();

    setBusy(true);
    const list = await board();
    if (h.kind === "done") {
      const all = matchTasks(h.what, list);
      const open = all.filter((m) => m.task.available);
      const [a, b] = open;
      if (a && a.score >= 0.62 && (!b || a.score - b.score >= 0.12)) return finish(a.task);
      if (a) {
        // Weak guesses for "finish the report" probably mean a new task.
        if (!h.sure && a.score < 0.5) return begin(h.whole, null, false, alts);
        stage.current = { k: "choose" };
        return tell("Which one did you do?", [
          ...open.slice(0, 4).map((m) => ({ label: `✓ ${m.task.title}`, run: () => finish(m.task) })),
          { label: "None of these", quiet: true, run: () => { stage.current = { k: "ready" }; tell("Okay. Say it another way?", [], true); } },
        ], true);
      }
      const gone = all.find((m) => !m.task.available && m.score >= 0.62);
      if (gone) return tell(`“${gone.task.title}” is already done. ${nextResetLabel(gone.task.repeat)}.`);
      if (!h.sure) return begin(h.whole, null, false, alts);
      const mine = list.filter((t) => t.available && (t.custom || t.inDraw)).slice(0, 4);
      stage.current = { k: "choose" };
      return tell(`I can't find “${h.what}” on your board. Was it one of these?`, [
        ...mine.map((t) => ({ label: `✓ ${t.title}`, run: () => finish(t) })),
        { label: `+ Add “${h.whole}”`, run: () => begin(h.whole, null, false, alts) },
      ], true);
    }

    // The bare name of something already on the board: tick it, or add another?
    if (h.bare) {
      const hit = matchTasks(h.title, list.filter((t) => t.custom || t.inDraw)).find((m) => m.task.available);
      if (hit && hit.score >= 0.7) {
        stage.current = { k: "choose" };
        return tell(`“${hit.task.title}” is on your board. Have you done it?`, [
          { label: "✓ Yes, tick it off", run: () => finish(hit.task) },
          { label: "+ Add a new task", run: () => begin(h.title, h.repeat, h.odd, alts) },
        ], true);
      }
    }
    return begin(h.title, h.repeat, h.odd, alts);
  };

  // ------------------------------------------------------------------ Adding

  async function begin(title: string, repeat: Repeat | null, odd: boolean, alts: string[], anyway = false) {
    setBusy(true);
    const twin = (await board()).find((t) => t.custom && t.available && t.title.toLowerCase() === title.toLowerCase());
    if (twin && !anyway) {
      stage.current = { k: "choose" };
      return tell(`“${twin.title}” is already on your board. Have you done it?`, [
        { label: "✓ Yes, tick it off", run: () => finish(twin) },
        { label: "+ Add it again", quiet: true, run: () => begin(title, repeat, odd, alts, true) },
      ], true);
    }
    const found = await allocate(title).catch(() => null);
    const alloc: Allocation | null =
      found ??
      (anyway
        ? { stats: ["SKI"], weights: { SKI: 1 }, difficulty: "medium", repeat: "once", category: "Custom", icon: "sparkles", basedOn: [], confidence: 0, source: "basic" }
        : null);
    if (!alloc || (!anyway && familiar(title) === 0 && alloc.confidence < 0.45)) {
      // Heard words, but not a task it can place. Offer the closest things it knows.
      const near = await similarTasks(title, 3).catch(() => []);
      const others = alts.slice(1, 3).map((a) => understand(a)).flatMap((h) => (h.kind === "add" ? [h.title] : []));
      const picks = Array.from(new Set([...others, ...near.map((n) => n.task.title)])).slice(0, 4);
      stage.current = { k: "ready" };
      misses.current++;
      sfx("boop");
      return tell(
        `I heard “${title}”, but I'm not sure what that is. Can you say it another way?${picks.length ? " Or did you mean:" : ""}`,
        [
          ...picks.map((p) => ({ label: `+ ${p}`, run: () => begin(p, repeat, false, []) })),
          { label: `It's right, add “${title}”`, quiet: true, run: () => begin(title, repeat, odd, [], true) },
        ],
        misses.current < 2
      );
    }
    misses.current = 0;
    const draft: Draft = { title, alloc, repeat, alts };
    if (odd) return askRepeat(draft, `“${title}”. I can do daily, weekly, monthly or yearly. Which is closest?`);
    if (!repeat) return askRepeat(draft, `“${title}”. How often?`);
    return save(draft, alloc.difficulty);
  }

  function askRepeat(draft: Draft, text: string) {
    stage.current = { k: "repeat", draft };
    const choices: [string, Repeat][] = [["Every day", "daily"], ["Every week", "weekly"], ["Every month", "monthly"], ["Every year", "yearly"], ["Just once", "once"]];
    tell(text, choices.map(([label, r]) => ({ label, run: () => askSize({ ...draft, repeat: r }) })), misses.current < 2);
  }

  function askSize(draft: Draft, text = "And how hard is it for you?") {
    stage.current = { k: "size", draft };
    misses.current = 0;
    tell(
      text,
      [
        ...(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => ({ label: DIFFICULTY[d].label, run: () => save(draft, d) })),
        { label: "You decide", run: () => save(draft, draft.alloc.difficulty) },
      ],
      true
    );
  }

  async function save(draft: Draft, difficulty: Difficulty) {
    stop.current?.();
    clearTimeout(again.current);
    setBusy(true);
    const repeat = draft.repeat ?? draft.alloc.repeat;
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: draft.title, category: draft.alloc.category, difficulty, repeat, icon: draft.alloc.icon, statKeys: draft.alloc.stats }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    stage.current = { k: "ready" };
    if (!res?.ok) {
      sfx("error");
      return tell(data?.error ?? "I couldn't save that. Try again in a moment.");
    }
    misses.current = 0;
    added.current = data.key;
    sfx("coin");
    const from = micBtn.current;
    if (from) {
      burstFrom(from, { count: 26, size: 18, speed: 4 });
      const nav = document.querySelector('.nav-item[href="/today"]');
      if (nav) stream(centreOf(from), centreOf(nav), { count: 18 });
    }
    const stats = draft.alloc.stats.map((k) => STATS.find((s) => s.key === k)?.name).join(" and ");
    tell(`Added “${draft.title}”. ${REPEAT_LABEL[repeat]}, ${DIFFICULTY[difficulty].label.toLowerCase()}, grows ${stats}.`, [
      { label: "Add another", run: () => { tell("What's next?"); listen(); } },
      { label: "Undo", quiet: true, run: undo },
      ...wakeOffer(),
    ]);
    board(true);
    router.refresh();
    window.dispatchEvent(new Event("gomii:coach"));
  }

  /** Once the microphone has worked, offer hands-free, one time. */
  function wakeOffer(): Option[] {
    try {
      if (!speechSupported() || wakeEnabled() || localStorage.getItem(WAKE_ASKED)) return [];
      localStorage.setItem(WAKE_ASKED, "1");
    } catch {
      return [];
    }
    return [
      {
        label: "Turn on “Hey Miimii”",
        run: () => {
          setWakeEnabled(true);
          tell("Done. While gomii is open, just say “Hey Miimii” and then your task.");
        },
      },
    ];
  }

  async function undo() {
    if (!added.current) return tell("There's nothing to undo yet.");
    await fetch(`/api/tasks?key=${encodeURIComponent(added.current)}`, { method: "DELETE" }).catch(() => null);
    added.current = null;
    sfx("close");
    tell("Removed it.");
    board(true);
    router.refresh();
  }

  // ----------------------------------------------------------- Ticking & lists

  function finish(t: ClientTask) {
    stop.current?.();
    clearTimeout(again.current);
    stage.current = { k: "ready" };
    onDone(t);
    onClose();
  }

  async function show() {
    const open = (await board(true)).filter((t) => t.available && (t.custom || t.inDraw));
    if (!open.length) return tell("Nothing left for now. You've done it all!");
    stage.current = { k: "choose" };
    tell(`${open.length} still open. Tap or say one you've done.`, open.slice(0, 8).map((t) => ({ label: `✓ ${t.title}`, run: () => finish(t) })), true);
  }

  function plan() {
    onClose();
    window.dispatchEvent(new Event("gomii:about"));
  }

  // ------------------------------------------------------------------- Set-up

  useEffect(() => {
    alive.current = true;
    setMic(speechSupported());
    board();
    if (start.mode === "listen") listen();
    if (start.mode === "say" && start.text) {
      setHeard(start.text);
      act.current([start.text], 1);
    }
    return () => {
      alive.current = false;
      clearTimeout(again.current);
      stop.current?.();
      onMood(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function send(e: React.FormEvent) {
    e.preventDefault();
    const t = typed.trim();
    if (!t) return;
    stop.current?.();
    setTyped("");
    setHeard(t);
    act.current([t], 1);
  }

  return (
    <div className="voice">
      <div className="voice-row">
        {mic && (
          <button
            type="button"
            ref={micBtn}
            className={`voice-mic ${on ? "voice-mic--on" : ""}`}
            aria-pressed={on}
            aria-label={on ? "Stop listening" : "Talk to Miimii"}
            onClick={() => (on ? stop.current?.() : listen())}
            data-sfx="none"
          >
            <MicIcon size={22} />
          </button>
        )}
        <div className="voice-text">
          <p aria-live="polite">{say}</p>
          {(on || heard) && <span className="voice-heard">{on && !heard ? "Listening…" : `“${heard}”`}</span>}
          {busy && !on && <span className="voice-heard">Thinking…</span>}
        </div>
      </div>

      {options.length > 0 && (
        <div className="voice-opts">
          {options.map((o, i) => (
            <button
              type="button"
              key={`${i}:${o.label}`}
              className={`voice-opt ${o.quiet ? "voice-opt--quiet" : ""}`}
              onClick={(e) => {
                stop.current?.();
                clearTimeout(again.current);
                burst(e.clientX || centreOf(e.currentTarget)[0], e.clientY || centreOf(e.currentTarget)[1], { count: 10 });
                o.run();
              }}
              data-sfx="select"
            >
              {o.label}
            </button>
          ))}
        </div>
      )}

      <form className="voice-type" onSubmit={send}>
        <input
          ref={field}
          className="input"
          value={typed}
          onFocus={() => { clearTimeout(again.current); stop.current?.(); }}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={mic ? "Or type it" : "Type a task, or what you've done"}
          aria-label="Type to Miimii"
        />
        <button className="btn btn--sm" disabled={!typed.trim()}>Send</button>
      </form>
    </div>
  );
}
