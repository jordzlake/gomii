// Types and labels shared by the server and the browser. No task data here,
// so client components can import it without shipping the whole pool.
import type { IconName } from "@/data/emoji";
import type { Difficulty, StatBlock } from "./stats";

export type Repeat = "once" | "daily" | "weekly" | "monthly" | "yearly";

export type Task = {
  key: string;
  title: string;
  category: string;
  icon: IconName;
  levelUnlocked: number;
  repeat: Repeat;
  difficulty: Difficulty;
  stats: StatBlock;
  points: number;
  custom: boolean;
  /** Skipping it costs points. Off unless the player turns it on for this task. */
  penalty?: boolean;
  /** One line of how-to. */
  tip?: string;
  /** Link out, used by book recommendations. */
  url?: string;
  /** Cover image, used by book recommendations. */
  cover?: string;
  /** Small print under the title, e.g. the author. */
  byline?: string;
};

/** A task as the browser sees it. */
export type ClientTask = Task & {
  available: boolean;
  unlocked: boolean;
  hidden: boolean;
  done?: boolean;
  inDraw?: boolean;
  /** The weak stat this card grows, when it targets one. */
  focus?: string | null;
  /** How well it suits this player, 0 to 1. */
  fit?: number;
};

export function nextResetLabel(repeat: Repeat) {
  switch (repeat) {
    case "daily":
      return "Back tomorrow";
    case "weekly":
      return "Back next week";
    case "monthly":
      return "Back next month";
    case "yearly":
      return "Back next year";
    default:
      return "Done for good";
  }
}

export const REPEAT_LABEL: Record<Repeat, string> = {
  once: "One off",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
};
