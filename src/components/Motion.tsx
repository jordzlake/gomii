"use client";

import { useEffect } from "react";
import gsap from "gsap";
import { burst, reducedMotion, wisp } from "@/lib/fx";
import { sfx, unlockAudio, type SoundName } from "@/lib/sound";

const PRESS =
  ".btn, .dbtn, .filter, .toggle, .icon-btn, .trow, .card, .nav-item, .cheer, .avatar-opt, .shelf-book, .seg button, .switch, .icon-picker button, .goal, .chip-btn, .gem, .gem-task, .suggest-chip";
const CLICKABLE = "button, a[href], [role='button'], summary, label.toggle";
const HOVER = ".card, .trow, .shelf-book, .avatar-opt, .goal";

/**
 * One set of listeners for the whole app: every press squashes and springs back,
 * makes a sound and puffs a few wisps; cards lean toward the pointer.
 */
export default function Motion() {
  useEffect(() => {
    const still = reducedMotion();
    let pressed: HTMLElement | null = null;
    let tilted: HTMLElement | null = null;
    let hovered: Element | null = null;
    let moves = 0;

    const onDown = (e: PointerEvent) => {
      unlockAudio();
      const t = e.target as HTMLElement;

      const clickable = t.closest<HTMLElement>(CLICKABLE);
      if (clickable && !(clickable as HTMLButtonElement).disabled) {
        const tagged = t.closest<HTMLElement>("[data-sfx]");
        const name = (tagged?.dataset.sfx ?? "tap") as SoundName | "none";
        if (name !== "none") sfx(name);
      }

      const el = t.closest<HTMLElement>(PRESS);
      if (!el || still || (el as HTMLButtonElement).disabled) return;
      pressed = el;
      gsap.to(el, { scale: el.matches(".card") ? 0.95 : 0.92, duration: 0.08, ease: "power2.out", overwrite: "auto" });
      if (el.matches(".btn, .dbtn, .switch")) {
        burst(e.clientX, e.clientY, { count: 9, size: 15, speed: 1.9, life: 40, hot: el.closest(".reward") ? true : undefined });
      }
    };

    const release = () => {
      if (!pressed) return;
      gsap.to(pressed, { scale: 1, duration: 0.6, ease: "elastic.out(1, 0.35)", clearProps: tilted === pressed ? "" : "transform" });
      pressed = null;
    };

    const untilt = (el: HTMLElement) => {
      gsap.to(el, { rotateX: 0, rotateY: 0, y: 0, scale: 1, duration: 0.7, ease: "elastic.out(1, 0.5)", clearProps: "transform" });
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const t = e.target as HTMLElement;

      const h = t.closest(HOVER);
      if (h && h !== hovered) sfx("hover");
      hovered = h;

      if (still) return;
      const card = t.closest<HTMLElement>(".card");
      if (tilted && tilted !== card) {
        untilt(tilted);
        tilted = null;
      }
      if (!card) return;
      tilted = card;
      const r = card.getBoundingClientRect();
      const dx = (e.clientX - r.left) / r.width - 0.5;
      const dy = (e.clientY - r.top) / r.height - 0.5;
      gsap.to(card, { rotateX: -dy * 14, rotateY: dx * 16, y: -8, transformPerspective: 700, duration: 0.45, ease: "power3.out", overwrite: "auto" });
      if (++moves % 7 === 0) wisp(e.clientX, e.clientY, { size: 10, life: 40 });
    };

    const onLeaveWindow = () => {
      if (tilted) untilt(tilted);
      tilted = null;
      hovered = null;
    };

    document.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("pointerup", release, { passive: true });
    document.addEventListener("pointercancel", release, { passive: true });
    document.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeaveWindow);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointerup", release);
      document.removeEventListener("pointercancel", release);
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeaveWindow);
    };
  }, []);

  return null;
}
