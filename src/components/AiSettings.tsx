"use client";

import { useEffect, useState } from "react";
import { aiEnabled, setAiEnabled, useAiStatus } from "@/lib/ai/client";
import { mascotEnabled, setMascotEnabled } from "./Mascot";
import { sfx } from "@/lib/sound";

/** Switches for Wisp and the on-device model, on the You page. */
export default function AiSettings() {
  const ai = useAiStatus();
  const [gem, setGem] = useState(true);
  const [model, setModel] = useState(true);

  useEffect(() => {
    setGem(mascotEnabled());
    setModel(aiEnabled());
  }, []);

  const status =
    ai.status === "ready"
      ? "Loaded and running on this device. Nothing you type leaves it."
      : ai.status === "loading"
        ? ai.progress.stage === "index" || (ai.progress.pct ?? 0) >= 100
          ? "Starting up on this device…"
          : `Loading${ai.progress.pct ? ` · ${ai.progress.pct}%` : "…"} (about 37 MB, once; works offline after)`
        : ai.status === "off"
          ? "Off. Wisp uses the built-in rules instead, which still work offline."
          : "Using the built-in rules. The model loads when the device is idle.";

  return (
    <>
      <div className="track-row panel panel--flat" style={{ marginTop: 10 }}>
        <div>
          <b>Wisp, your coach</b>
          <div className="muted" style={{ fontSize: 14 }}>Suggests what to do next and fills in stats for new tasks.</div>
        </div>
        <button
          className={`switch ${gem ? "switch--on" : ""}`}
          role="switch"
          aria-checked={gem}
          aria-label="Wisp, your coach"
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
