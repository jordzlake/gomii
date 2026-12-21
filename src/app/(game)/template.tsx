"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { reducedMotion } from "@/lib/fx";

/**
 * Re-mounts on every navigation. Sections rise in with CSS (so the first paint
 * is already animated before scripts load); buttons and filters then snap in
 * from the side, quick and springy.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;
    const ctx = gsap.context(() => {
      const near = (e: Element) => e.getBoundingClientRect().top < innerHeight;
      const buttons = gsap.utils.toArray<HTMLElement>(".btn, .filter, .seg, .icon-btn").slice(0, 24).filter(near);
      if (buttons.length) gsap.from(buttons, {
        x: -26,
        opacity: 0,
        duration: 0.36,
        ease: "back.out(2.6)",
        stagger: { each: 0.022, from: "start" },
        delay: 0.14,
        clearProps: "transform,opacity",
      });
      const dias = gsap.utils.toArray<HTMLElement>(".dia").filter((d) => !d.closest(".cluster")).slice(0, 24).filter(near);
      if (dias.length) gsap.from(dias, {
        scale: 0.6,
        rotate: -12,
        duration: 0.6,
        ease: "back.out(2)",
        stagger: 0.012,
        delay: 0.08,
        clearProps: "transform",
      });
    }, el);
    return () => ctx.revert();
  }, []);

  return (
    <main className="page" ref={ref}>
      {children}
    </main>
  );
}
