"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
  const idx = Math.max(0, ITEMS.findIndex((i) => path.startsWith(i.href)));

  return (
    <nav className="nav" aria-label="Main">
      <div className="nav-inner" style={{ ["--idx" as string]: idx }}>
        <span className="nav-glider" aria-hidden="true" />
        {ITEMS.map((i, n) => (
          <Link key={i.href} href={i.href} className="nav-item" data-active={n === idx} aria-current={n === idx ? "page" : undefined}>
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
