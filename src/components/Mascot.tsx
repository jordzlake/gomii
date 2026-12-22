"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import gsap from "gsap";
import { useTaskFlow } from "./useTaskFlow";
import { startAi } from "@/lib/ai/client";
import { useTips } from "@/lib/tips";
import { sfx } from "@/lib/sound";
import { burstFrom, centreOf, reducedMotion, shockwave } from "@/lib/fx";
import WispSprite, { type WispMood } from "./WispSprite";
import { quip } from "@/lib/quips";
import { earState, onWake, type EarState } from "@/lib/speech";
import { wakeVoice } from "@/lib/speak";

// Loaded the first time it's needed, so it costs nothing until then.
const loadScreen = () => import("./VoiceScreen");
const VoiceScreen = dynamic(loadScreen, { ssr: false });

// Miimii: a small glowing friend at the bottom of the screen. Tap to talk, or
// say "Hey Miimii". Speaks up in a silent bubble now and then, cheers when you
// finish a task, does little tricks when idle and dozes off if you leave it be.
// Toggle it on the You page. (Storage keys still say "gem" so settings carry over.)

const MASCOT_KEY = "gomii-mascot";
const SEEN_KEY = "gomii-gem-seen";
const SLEEP_AFTER = 90_000;

/** Little tricks for quiet moments, and how long each takes. */
const TRICKS: [WispMood, number][] = [["wave", 2200], ["spin", 1900], ["peek", 2600], ["dance", 3300], ["sing", 3400], ["stretch", 2400], ["yawn", 2400], ["love", 2200], ["nod", 1300], ["surprise", 900]];

const EAR: Record<EarState, string> = {
  off: "",
  warming: "Getting ready to listen",
  on: "Listening for “Hey Miimii”",
  resting: "Tap to talk",
};

const PAGE_TIPS: Record<string, string> = {
  "/create": "Type a task and I'll pick its stats, difficulty and how often it repeats.",
  "/goals": "Open a goal and press Suggest tasks. I'll break it into steps for you.",
  "/quests": "Search by idea, not just words. Try “get stronger” or “calm down”.",
};

function load<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") as T;
  } catch {
    return fallback;
  }
}

export function mascotEnabled() {
  try {
    return localStorage.getItem(MASCOT_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setMascotEnabled(on: boolean) {
  try {
    localStorage.setItem(MASCOT_KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event("gomii:mascot"));
}

export default function Mascot() {
  const path = usePathname();
  const flow = useTaskFlow();
  const tips = useTips();
  const [on, setOn] = useState(false);
  const [talk, setTalk] = useState<{ mode: "listen" | "say"; text?: string; called?: boolean; n: number } | null>(null);
  const [bubble, setBubble] = useState<string | null>(null);
  const [mood, setMood] = useState<WispMood>("idle");
  const [ear, setEar] = useState<EarState>("off");
  const btn = useRef<HTMLButtonElement>(null);
  const lastActive = useRef(Date.now());
  const busy = useRef(false); // in the middle of an act
  const moodTimer = useRef<ReturnType<typeof setTimeout>>();
  const bubbleTimer = useRef<ReturnType<typeof setTimeout>>();
  const open = talk !== null;

  /** Plays one mood for a while, then settles. */
  const act = useCallback((m: WispMood, ms: number) => {
    clearTimeout(moodTimer.current);
    busy.current = true;
    setMood(m);
    moodTimer.current = setTimeout(() => {
      busy.current = false;
      setMood("idle");
    }, ms);
  }, []);

  /** A silent speech bubble. Miimii only talks out loud when you're talking to it. */
  const chat = useCallback(
    (text: string) => {
      lastActive.current = Date.now();
      clearTimeout(bubbleTimer.current);
      setBubble(text);
      sfx("chirp");
      act("talk", Math.min(2600, 700 + text.length * 26));
      if (btn.current) burstFrom(btn.current, { count: 10, size: 15, speed: 2.2 });
      bubbleTimer.current = setTimeout(() => setBubble(null), 3600 + text.length * 45);
    },
    [act]
  );

  useEffect(() => {
    const sync = () => setOn(mascotEnabled());
    sync();
    window.addEventListener("gomii:mascot", sync);
    return () => window.removeEventListener("gomii:mascot", sync);
  }, []);

  // The on-device model is heavy, so it only loads on screens that use it.
  useEffect(() => {
    if (!["/create", "/goals", "/quests"].includes(path)) return;
    const t = setTimeout(startAi, 4000);
    return () => clearTimeout(t);
  }, [path]);

  // Fetch the talking screen while nothing else is going on.
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(loadScreen, 5000);
    return () => clearTimeout(t);
  }, [on]);

  // Speak up about the most important new thing, at most once every few minutes.
  useEffect(() => {
    if (!on || open) return;
    const seen = load<string[]>(SEEN_KEY, []);
    if (Date.now() - Number(sessionStorage.getItem("gomii-gem-spoke") ?? 0) < 4 * 60_000) return;
    const fresh = tips.find((t) => t.score >= 0.6 && !seen.includes(t.id));
    const page = PAGE_TIPS[path] && !seen.includes(`page:${path}`) ? PAGE_TIPS[path] : null;
    const say = page ?? (path === "/today" ? null : fresh?.text); // Today already shows the suggestions
    if (!say) return;
    const t = setTimeout(() => {
      chat(say);
      sessionStorage.setItem("gomii-gem-spoke", String(Date.now()));
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, page ? `page:${path}` : fresh!.id].slice(-200)));
    }, 1800);
    return () => clearTimeout(t);
  }, [tips, on, open, path, chat]);

  // Encouraging quips from around the app (see lib/quips: they only come sometimes).
  useEffect(() => {
    if (!on) return;
    const say = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      if (text && !open) chat(text);
    };
    window.addEventListener("gomii:quip", say);
    return () => window.removeEventListener("gomii:quip", say);
  }, [on, open, chat]);

  // Now and then, say hi when the player switches section.
  const prevPath = useRef(path);
  useEffect(() => {
    if (prevPath.current === path) return;
    prevPath.current = path;
    if (on) quip("nav", { path });
  }, [path, on]);

  // Celebrate finished tasks.
  useEffect(() => {
    if (!on) return;
    let t: ReturnType<typeof setTimeout>;
    const party = () => {
      lastActive.current = Date.now();
      act(Math.random() < 0.5 ? "happy" : "dance", 3400);
      if (btn.current) burstFrom(btn.current, { count: 24, size: 18, speed: 3.4 });
      sfx("chirp", 0.35);
      // Let the reward screen finish before saying anything.
      clearTimeout(t);
      t = setTimeout(() => quip("done"), 2600);
    };
    window.addEventListener("gomii:cheer", party);
    return () => {
      window.removeEventListener("gomii:cheer", party);
      clearTimeout(t);
    };
  }, [on, act]);

  // Quiet moments: a trick every so often, then sleep. Any touch wakes Miimii.
  useEffect(() => {
    if (!on || open) return;
    let asleep = false;
    let next = Date.now() + 7000;
    const wake = () => {
      lastActive.current = Date.now();
      if (!asleep) return;
      asleep = false;
      act("surprise", 900);
      next = Date.now() + 9000;
    };
    const evs = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    evs.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    const id = setInterval(() => {
      const now = Date.now();
      if (document.hidden || busy.current || asleep) return;
      if (now - lastActive.current > SLEEP_AFTER) {
        asleep = true;
        setMood("sleep");
      } else if (now > next && !reducedMotion()) {
        // Yawns only once things have been quiet for a while.
        const pool = TRICKS.filter(([m]) => m !== "yawn" || now - lastActive.current > SLEEP_AFTER * 0.6);
        act(...pool[Math.floor(Math.random() * pool.length)]);
        next = now + 9000 + Math.random() * 9000;
      }
    }, 1500);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, wake));
      clearInterval(id);
    };
  }, [on, open, act]);

  // "Hey Miimii": opens the screen and acts on whatever came after the name.
  useEffect(() => {
    if (!on) return;
    const sync = () => setEar(earState());
    sync();
    window.addEventListener("gomii:ear", sync);
    const off = onWake((rest) => {
      setBubble(null);
      sfx("chirp");
      if (btn.current) shockwave(...centreOf(btn.current), { count: 22, speed: 5 });
      setTalk((t) => ({ mode: rest.length > 2 ? "say" : "listen", text: rest, called: true, n: (t?.n ?? 0) + 1 }));
    });
    return () => {
      window.removeEventListener("gomii:ear", sync);
      off();
    };
  }, [on]);

  function start() {
    setBubble(null);
    lastActive.current = Date.now();
    wakeVoice();
    sfx("chirp");
    if (btn.current) {
      if (!reducedMotion()) gsap.fromTo(btn.current, { scale: 0.85 }, { scale: 1, duration: 0.5, ease: "elastic.out(1.2, 0.4)", clearProps: "transform" });
    }
    setTalk((t) => ({ mode: "listen", n: (t?.n ?? 0) + 1 }));
  }

  if (!on) return flow.ui;

  return (
    <>
      {!open && (
        <div className="gem-dock">
          {bubble && (
            <button className="gem-bubble anim-pop" onClick={() => setBubble(null)} data-sfx="close">
              {bubble}
            </button>
          )}
          <button ref={btn} className="gem wisp-host" onClick={start} aria-label="Talk to Miimii" data-sfx="none">
            <WispSprite mood={mood} size={70} track />
            {ear !== "off" && <span className={`gem-ear gem-ear--${ear}`} title={EAR[ear]} />}
          </button>
        </div>
      )}

      {talk && <VoiceScreen key={talk.n} start={talk} onDone={flow.complete} onEdit={flow.edit} onClose={() => setTalk(null)} />}

      {flow.ui}
    </>
  );
}
