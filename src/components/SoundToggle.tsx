"use client";

import { useEffect, useState } from "react";
import { setSoundEnabled, sfx, soundEnabled } from "@/lib/sound";

export default function SoundToggle() {
  const [on, setOn] = useState(true);
  useEffect(() => setOn(soundEnabled()), []);

  function flip() {
    const next = !on;
    setSoundEnabled(next);
    setOn(next);
    if (next) sfx("select");
  }

  return (
    <div className="track-row panel panel--flat" style={{ marginTop: 14 }}>
      <div>
        <b>Sound</b>
        <div className="muted" style={{ fontSize: 14 }}>Synth sounds on taps, cards and rewards.</div>
      </div>
      <button className={`switch ${on ? "switch--on" : ""}`} role="switch" aria-checked={on} aria-label="Sound" onClick={flip} data-sfx="none">
        <span />
      </button>
    </div>
  );
}
