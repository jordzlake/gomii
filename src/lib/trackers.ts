// Meal, workout and book trackers. Shared by the server and the browser.
// Which ones someone sees follows what they told Miimii they care about; they
// can switch any of them on or off themselves.

import type { IconName } from "@/data/emoji";
import type { Profile } from "./ai/plan";

export type TrackerKind = "meals" | "workouts" | "books";
export const TRACKERS: { kind: TrackerKind; label: string; icon: IconName; blurb: string }[] = [
  { kind: "meals", label: "Meals", icon: "salad", blurb: "Note what you eat and how varied it is." },
  { kind: "workouts", label: "Workouts", icon: "dumbbell", blurb: "Log sessions and beat your last time." },
  { kind: "books", label: "Books", icon: "books", blurb: "Track what you're reading and find the next one." },
];

const FROM: Record<TrackerKind, { interests: string[]; aims: RegExp }> = {
  meals: { interests: ["eating", "food"], aims: /\b(eat\w*|diet|health(?:y|ier)|nutrition|vegetables?|meals?|cook\w*|food)\b/i },
  workouts: { interests: ["fitness"], aims: /\b(work(?:ing)? ?out\w*|gym|fit|fitness|strong\w*|strength|muscles?|exercis\w+|run\w*|jog\w*|marathon|\d+ ?k|lift\w*|yoga|swim\w*|cycl\w+|push-?ups?)\b/i },
  books: { interests: ["reading"], aims: /\b(read\w*|books?|novels?|literature)\b/i },
};

export function trackersFor(profile: Profile | null | undefined, chosen: Partial<Record<TrackerKind, boolean>> = {}): TrackerKind[] {
  return TRACKERS.map((t) => t.kind).filter((k) => chosen[k] ?? Boolean(profile && (profile.interests.some((i) => FROM[k].interests.includes(i)) || profile.aims.some((a) => FROM[k].aims.test(a)))));
}

export const MEALS = ["Breakfast", "Lunch", "Dinner", "Snack"] as const;
export type MealName = (typeof MEALS)[number];
export const MEAL_TAGS: { id: string; label: string; icon: IconName }[] = [
  { id: "veg", label: "Veg or fruit", icon: "broccoli" },
  { id: "protein", label: "Protein", icon: "cooking" },
  { id: "grains", label: "Whole grains", icon: "bread" },
  { id: "water", label: "Water with it", icon: "water" },
  { id: "home", label: "Home-made", icon: "house" },
];

export const WORKOUTS: { id: string; label: string; icon: IconName }[] = [
  { id: "strength", label: "Strength", icon: "dumbbell" },
  { id: "run", label: "Run", icon: "shoe" },
  { id: "walk", label: "Walk", icon: "tree" },
  { id: "cycle", label: "Cycle", icon: "bicycle" },
  { id: "yoga", label: "Yoga", icon: "lotus" },
  { id: "swim", label: "Swim", icon: "beach" },
  { id: "sport", label: "Sport", icon: "trophy" },
  { id: "other", label: "Other", icon: "sparkles" },
];
export const EFFORT = ["Easy", "Good", "Tough"] as const;

export type Move = { name: string; sets: number; reps: number; weight: number };
export type MealLog = { id: string; kind: "meals"; at: string; meal: MealName; text: string; tags: string[] };
export type WorkoutLog = { id: string; kind: "workouts"; at: string; type: string; minutes: number; effort: number; moves: Move[]; km: number };
export type BookStatus = "want" | "reading" | "done";
export type BookLog = { id: string; kind: "books"; at: string; bookKey: string; title: string; author: string; cover: string | null; status: BookStatus; page: number; pages: number; rating: number };
export type Log = MealLog | WorkoutLog | BookLog;

export const GENRES = ["Fiction", "Fantasy", "Science fiction", "Mystery", "Romance", "Self-improvement", "History", "Biography", "Business", "Science", "Health", "Classics"] as const;
export type Genre = (typeof GENRES)[number];
export type GenreBook = { key: string; title: string; author: string; cover: string | null; pages: number };
