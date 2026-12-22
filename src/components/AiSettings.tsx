"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { aiEnabled, setAiEnabled, useAiStatus } from "@/lib/ai/client";
import { mascotEnabled, setMascotEnabled } from "./Mascot";
import { earProgress } from "@/lib/ear";
import { setWakeEnabled, speechSupported, wakeEnabled } from "@/lib/speech";
import { setVoiceOn, speak, voiceOn } from "@/lib/speak";
import { sfx } from "@/lib/sound";

/** Switches for Miimii and the on-device model, on the You page. */
export default function AiSettings() {
  const ai = useAiStatus();
  const [gem, setGem] = useState(true);
  const [model, setModel] = useState(true);
  const [talks, setTalks] = useState(true);
  const [wake, setWake] = useState(false);
  const [canHear, setCanHear] = useState(false);
  const [ears, setEars] = useState<number | null>(null);
  useEffect(() => {
    const sync = () => setEars(earProgress());
    sync();
    window.addEventListener("gomii:ear-load", sync);
    return () => window.removeEventListener("gomii:ear-load", sync);
  }, []);

  useEffect(() => {
    setGem(mascotEnabled());
    setModel(aiEnabled());
    setTalks(voiceOn());
    setCanHear(speechSupported());
    const sync = () => setWake(wakeEnabled());
    sync();
    window.addEventListener("gomii:wake", sync);
    return () => window.removeEventListener("gomii:wake", sync);
  }, []);

  const status =
    ai.status === "ready"
      ? "Loaded and running on this device. Nothing you type leaves it."
      : ai.status === "loading"
        ? ai.progress.stage === "index" || (ai.progress.pct ?? 0) >= 100
          ? "Starting up on this device…"
          : `Loading${ai.progress.pct ? ` · ${ai.progress.pct}%` : "…"} (about 37 MB, once; works offline after)`
        : ai.status === "off"
          ? "Off. Miimii uses the built-in rules instead, which still work offline."
          : "Using the built-in rules. The model loads when the device is idle.";

  return (
    <>
      <div className="track-row panel panel--flat" style={{ marginTop: 10 }}>
        <div>
          <b>Miimii, your coach</b>
          <div className="muted" style={{ fontSize: 14 }}>Adds, changes and ticks off tasks when you talk, suggests what to do next, and picks stats.</div>
        </div>
        <button
          className={`switch ${gem ? "switch--on" : ""}`}
          role="switch"
          aria-checked={gem}
          aria-label="Miimii, your coach"
          data-sfx="none"
          onClick={() => {
            const next = !gem;
            setGem(next);
            setMascotEnabled(next);
            sfx(next ? "select" : "close");
          }}
        >
          <span />
        </button>
      </div>
      <div className="track-row panel panel--flat" style={{ marginTop: 10 }}>
        <div>
          <b>Miimii&apos;s voice</b>
          <div className="muted" style={{ fontSize: 14 }}>Answers out loud, only while you&apos;re talking to Miimii.</div>
        </div>
        <button
          className={`switch ${talks ? "switch--on" : ""}`}
          role="switch"
          aria-checked={talks}
          aria-label="Miimii's voice"
          data-sfx="none"
          onClick={() => {
            const next = !talks;
            setTalks(next);
            setVoiceOn(next);
            if (next) speak("hello");
            else sfx("close");
          }}
        >
          <span />
        </button>
      </div>
      <div className="track-row panel panel--flat" style={{ marginTop: 10 }}>
        <div>
          <b>“Hey Miimii”</b>
          <div className="muted" style={{ fontSize: 14 }}>
            {!canHear
              ? "This browser can't listen. You can still type to Miimii."
              : `Say it, then what you want, in one go if you like. ${
                  ears === 100
                    ? "Everything is heard and understood on this device."
                    : ears === -1
                      ? "This device can't run Miimii's own ears, so your browser turns speech into text, and may use its own online service to do it."
                      : `Miimii's own ears download once, about 95 MB${ears ? ` (${ears}% so far)` : ""}. Until then your browser turns speech into text, and may use its own online service.`
                }`}
          </div>
        </div>
        <button
          className={`switch ${wake ? "switch--on" : ""}`}
          role="switch"
          aria-checked={wake}
          aria-label="Hey Miimii"
          disabled={!canHear || !gem}
          data-sfx="none"
          onClick={() => {
            setWakeEnabled(!wake);
            sfx(wake ? "close" : "select");
          }}
        >
          <span />
        </button>
      </div>
      <div className="track-row panel panel--flat" style={{ marginTop: 10 }}>
        <div>
          <b>What Miimii knows about you</b>
          <div className="muted" style={{ fontSize: 14 }}>Your aims, interests and pace. They shape your lists and daily draw.</div>
        </div>
        <button className="btn btn--ghost btn--sm" onClick={() => window.dispatchEvent(new Event("gomii:about"))}>Update</button>
      </div>
      <div className="track-row panel panel--flat" style={{ marginTop: 10 }}>
        <div>
          <b>Trackers</b>
          <div className="muted" style={{ fontSize: 14 }}>Meals, workouts and books. Choose which ones show on Today.</div>
        </div>
        <Link href="/track" className="btn btn--ghost btn--sm">Open</Link>
      </div>
      <div className="track-row panel panel--flat" style={{ marginTop: 10 }}>
        <div>
          <b>On-device AI</b>
          <div className="muted" style={{ fontSize: 14 }}>{status}</div>
        </div>
        <button
          className={`switch ${model ? "switch--on" : ""}`}
          role="switch"
          aria-checked={model}
          aria-label="On-device AI"
          data-sfx="none"
          onClick={() => {
            const next = !model;
            setModel(next);
            setAiEnabled(next);
            sfx(next ? "select" : "close");
          }}
        >
          <span />
        </button>
      </div>
    </>
  );
}
