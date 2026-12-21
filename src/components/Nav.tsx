"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import gsap from "gsap";
import { reducedMotion } from "@/lib/fx";
import { sfx } from "@/lib/sound";
import Icon, { IconKey } from "./Icons";

const ITEMS: { href: string; label: string; icon: IconKey }[] = [
  { href: "/today", label: "Today", icon: "today" },
  { href: "/quests", label: "Quests", icon: "quests" },
  { href: "/create", label: "Create", icon: "create" },
  { href: "/goals", label: "Goals", icon: "goals" },
  { href: "/friends", label: "Friends", icon: "friends" },
  { href: "/character", label: "You", icon: "you" },
];

export default function Nav({ friendAlerts = 0 }: { friendAlerts?: number }) {
  const path = usePathname();
  const router = useRouter();
  // The marker jumps to the tab you tapped straight away, before the page arrives.
  const [going, setGoing] = useState<string | null>(null);
  useEffect(() => setGoing(null), [path]);
  const at = going ?? path;
  const idx = Math.max(0, ITEMS.findIndex((i) => at.startsWith(i.href)));

  const warm = useCallback(
    (href: string) => {
      // Opening Friends marks its news as seen, so never load that one early.
      if (href !== "/friends") router.prefetch(href, { kind: "full" } as never);
    },
    [router]
  );

  // Once the screen is settled, fetch the main tabs so switching feels instant.
  useEffect(() => {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    const timers = ["/today", "/quests", "/create", "/goals", "/character"].map((h, i) => setTimeout(() => warm(h), 2500 + i * 700));
    return () => timers.forEach(clearTimeout);
  }, [warm]);

  // The current screen drops away before the next one rises in.
  function go(e: React.MouseEvent, href: string) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (path === href) return;
    sfx("nav");
    setGoing(href);
    const page = document.querySelector<HTMLElement>(".page");
    if (!page || reducedMotion()) {
      router.push(href);
      return;
    }
    router.push(href);
    gsap.to(page, {
      opacity: 0,
      y: 10,
      duration: 0.12,
      ease: "power2.in",
      onComplete: () => {
        // If navigation is slow or fails, never leave a blank screen.
        setTimeout(() => {
          if (page.isConnected) gsap.to(page, { opacity: 1, y: 0, scale: 1, duration: 0.2, clearProps: "all" });
        }, 1500);
      },
    });
  }

  return (
    <nav className="nav" aria-label="Main">
      <div className="nav-inner" style={{ ["--idx" as string]: idx }}>
        <span className="nav-glider" aria-hidden="true" />
        {ITEMS.map((i, n) => (
          <Link
            key={i.href}
            href={i.href}
            className="nav-item"
            data-active={n === idx}
            data-sfx="none"
            aria-current={n === idx ? "page" : undefined}
            onClick={(e) => go(e, i.href)}
            onPointerDown={() => warm(i.href)}
            prefetch={false}
          >
            <Icon name={i.icon} />
            {i.label}
            {i.href === "/friends" && friendAlerts > 0 && (
              <span className="badge" aria-label={`${friendAlerts} new friend achievements`}>
                {friendAlerts > 9 ? "9+" : friendAlerts}
              </span>
            )}
          </Link>
        ))}
      </div>
    </nav>
  );
}
