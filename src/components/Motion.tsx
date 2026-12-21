"use client";

import { useEffect } from "react";
import gsap from "gsap";
import { burst, coloursOf, reducedMotion, wisp } from "@/lib/fx";
import { sfx, unlockAudio, type SoundName } from "@/lib/sound";

const PRESS =
  ".btn, .dbtn, .filter, .toggle, .icon-btn, .trow, .card, .nav-item, .cheer, .avatar-opt, .shelf-book, .seg button, .switch, .icon-picker button, .goal, .chip-btn, .gem, .gem-task, .suggest-chip, .voice-opt, .voice-mic, .step-check, .plan-row, .about-card";
/** Things that quietly shed light while they're on screen. */
const GLOWERS = ".card, .hero .dia, .goal > .dia, .empty, .btn--easy, .btn--special, .nav-item[data-active='true'], .wisp-host";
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
      const hot = el.closest(".reward") ? true : undefined;
      const colors = coloursOf(el);
      if (el.matches(".btn, .dbtn, .switch, .voice-mic")) burst(e.clientX, e.clientY, { count: 14, size: 16, speed: 2.5, life: 44, colors, hot });
      else if (el.matches(".card, .goal")) burst(e.clientX, e.clientY, { count: 12, size: 18, speed: 2.2, life: 48, colors });
      else burst(e.clientX, e.clientY, { count: 7, size: 13, speed: 1.7, life: 36, colors });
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

    // A spark or two under the words as you type.
    let keys = 0;
    const onInput = (e: Event) => {
      const el = e.target as HTMLElement;
      if (still || !el.matches?.(".input, .textarea") || ++keys % 2) return;
      const r = el.getBoundingClientRect();
      const text = (el as HTMLInputElement).value ?? "";
      const x = Math.min(r.right - 14, r.left + 16 + (text.length * 8.2) % Math.max(60, r.width - 30));
      wisp(x, el.matches(".textarea") ? r.top + r.height * 0.6 : r.bottom - 10, { size: 13, life: 42 });
    };

    // Every so often something on screen lets go of a wisp.
    const drift = still
      ? 0
      : window.setInterval(() => {
          if (document.hidden || document.querySelector(".sheet, .reward")) return;
          const seen = Array.from(document.querySelectorAll<HTMLElement>(GLOWERS)).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.bottom > 40 && r.top < innerHeight - 40 && r.right > 0 && r.left < innerWidth;
          });
          for (let n = 0; n < Math.min(2, seen.length); n++) {
            const el = seen[(Math.random() * seen.length) | 0];
            const r = el.getBoundingClientRect();
            // Diamonds shed from their edge, everything else from its top.
            const a = Math.random() * Math.PI * 2;
            const dia = el.matches(".card, .dia");
            const k = dia ? 0.5 / (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a))) : 0;
            const x = dia ? r.left + r.width * (0.5 + Math.cos(a) * k * 0.94) : r.left + r.width * Math.random();
            const y = dia ? r.top + r.height * (0.5 + Math.sin(a) * k * 0.94) : r.top + 2;
            wisp(x, y, { size: 13, life: 74, colors: el.matches(".card--done") ? ["#86f5cf", "#7ee0ff", "#ffe38a"] : coloursOf(el) });
          }
        }, 380);

    const onLeaveWindow = () => {
      if (tilted) untilt(tilted);
      tilted = null;
      hovered = null;
    };

    document.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("pointerup", release, { passive: true });
    document.addEventListener("pointercancel", release, { passive: true });
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("input", onInput, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeaveWindow);
    return () => {
      clearInterval(drift);
      document.removeEventListener("input", onInput);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointerup", release);
      document.removeEventListener("pointercancel", release);
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeaveWindow);
    };
  }, []);

  return null;
}
