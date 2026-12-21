"use client";

import type { StatKey } from "@/lib/stats";

// Little encouraging things Miimii says when you do something. Only sometimes:
// each kind has a chance, and there's a cooldown between any two quips.

export type QuipKind = "typing" | "added" | "done" | "goal" | "nav";

const CHANCE: Record<QuipKind, number> = {
  typing: 0.4,
  added: 0.7,
  done: 0.5,
  goal: 0.85,
  nav: 0.2,
};
// Chatter (typing, switching sections) waits longer than cheering for something you did.
const COOLDOWN: Record<QuipKind, number> = { typing: 40_000, nav: 40_000, added: 10_000, done: 10_000, goal: 10_000 };

const LINES: Record<Exclude<QuipKind, "nav">, string[]> = {
  typing: [
    "Ooh, I like where this is going.",
    "That sounds like a great one.",
    "Future you is going to thank you for this.",
    "Nice, that's a real step forward.",
    "Love it. Small tasks add up to big things.",
  ],
  added: [
    "Added! You've got this.",
    "On the board. One step at a time.",
    "That's a good one. Go get it!",
    "Saved. I believe in you!",
    "Look at you, planning ahead!",
  ],
  done: [
    "You did it! So proud of you.",
    "Another one down. You're on a roll!",
    "Look at you go!",
    "That's how it's done!",
    "Every task counts. That one counted.",
  ],
  goal: [
    "A new goal! Big things ahead.",
    "Dream big, step small. I'll help.",
    "I can't wait to see you get there.",
  ],
};

const BY_STAT: Record<StatKey, string[]> = {
  STR: ["A Strength task! Your muscles are cheering already.", "Getting stronger, one rep at a time."],
  CHA: ["People skills! Love that for you.", "Connecting with others is a superpower."],
  CUL: ["Ooh, culture. Very worldly of you.", "Curious minds go far."],
  SUC: ["Goal-getter energy. I see you.", "That's how big plans get done."],
  SKI: ["A new skill in the making!", "Learning something new? Love that."],
  VIT: ["Taking care of yourself. That's the good stuff.", "Your body says thank you."],
  AUR: ["Aura boost incoming!", "You're going to shine."],
  FIN: ["Future you's wallet says thanks.", "Smart money moves!"],
};

const BY_PAGE: Record<string, string[]> = {
  "/today": ["Ready for today? Let's make it count.", "Hey, welcome back!", "One task at a time. You've got this."],
  "/quests": ["So many quests. Pick one that sounds fun!", "Something new today?"],
  "/create": ["Got an idea? Let's turn it into a task.", "What's next on your adventure?"],
  "/goals": ["Big dreams live here.", "Every goal starts with one small step."],
  "/friends": ["Cheering each other on makes it easier.", "Growing together is the best."],
  "/character": ["Look how far you've come!", "Every stat here is something you earned."],
};

let lastAt = 0;
const recent: string[] = [];

function pick(list: string[]): string {
  const fresh = list.filter((l) => !recent.includes(l));
  const line = (fresh.length ? fresh : list)[Math.floor(Math.random() * (fresh.length || list.length))];
  recent.push(line);
  if (recent.length > 8) recent.shift();
  return line;
}

/** Ask Miimii to maybe say something. Most calls stay quiet, on purpose. */
export function quip(kind: QuipKind, ctx: { stat?: StatKey; path?: string } = {}) {
  if (typeof window === "undefined") return;
  const now = Date.now();
  if (now - lastAt < COOLDOWN[kind] || Math.random() > CHANCE[kind]) return;
  let list: string[] | undefined;
  if (kind === "nav") list = BY_PAGE[ctx.path ?? ""];
  else if (kind === "typing" && ctx.stat && Math.random() < 0.6) list = BY_STAT[ctx.stat];
  else list = LINES[kind];
  if (!list?.length) return;
  lastAt = now;
  window.dispatchEvent(new CustomEvent("gomii:quip", { detail: pick(list) }));
}
