"use client";

// Suggested steps for a long-term goal: a hand-written plan when the goal is a
// familiar kind (running, languages, saving…), plus the closest built-in tasks.

import { similarTasks } from "./client";

type Plan = { test: RegExp; steps: (title: string) => string[] };

function km(title: string) {
  const m = title.toLowerCase().match(/(\d+(?:\.\d+)?)\s*(k\b|km|kilomet)/);
  if (/half marathon/i.test(title)) return 21;
  if (/marathon/i.test(title)) return 42;
  return m ? +m[1] : 10;
}

const PLANS: Plan[] = [
  {
    test: /\b(run|running|jog|marathon|\d+\s*k\b|\d+\s*km)\b/i,
    steps: (t) => {
      const target = km(t);
      const ladder = [3, 5, 8, 10, 15, 21, 30, 42].filter((d) => d < target);
      return [
        "Run or jog for 15 minutes, three times this week",
        ...ladder.slice(-3).map((d) => `Run ${d} km without stopping`),
        `Run ${target} km`,
      ];
    },
  },
  {
    test: /\b(spanish|french|german|italian|japanese|chinese|mandarin|korean|portuguese|arabic|russian|hindi|language|fluent|speak)\b/i,
    steps: () => [
      "Choose a course or app and finish the first lesson",
      "Learn the 100 most common words",
      "Learn to introduce yourself out loud",
      "Watch a show in the language with subtitles",
      "Hold a 5-minute conversation",
    ],
  },
  {
    test: /\b(save|saving|savings|emergency fund|money|debt|pay off)\b/i,
    steps: () => [
      "Track every expense for one week",
      "Write a monthly budget",
      "Set up an automatic transfer to savings",
      "Reach a quarter of the target",
      "Reach half of the target",
      "Reach the full target",
    ],
  },
  {
    test: /\b(read|books?|novels?)\b/i,
    steps: () => [
      "Choose your first three books",
      "Read 20 minutes a day for a week",
      "Finish the first book",
      "Finish the second book",
      "Write a short review of your favourite so far",
    ],
  },
  {
    test: /\b(guitar|piano|ukulele|violin|drums|instrument|songs?|sing)\b/i,
    steps: () => [
      "Learn three chords or notes",
      "Practise 10 minutes a day for a week",
      "Play your first full song",
      "Learn two more songs",
      "Play a song for someone",
    ],
  },
  {
    test: /\b(cook|cooking|recipes?|dinners?|meals?|bake|baking)\b/i,
    steps: () => ["Write a list of 10 dishes to learn", "Cook three of them", "Cook seven of them", "Cook all ten", "Host a dinner with your favourites"],
  },
  {
    test: /\b(fit|fitness|strong|stronger|strength|muscle|gym|weight|lose|pull-?ups?|push-?ups?)\b/i,
    steps: () => [
      "Do three workouts this week",
      "Keep a workout log for a month",
      "Add one rep or a little weight each week for a month",
      "Repeat your first workout and compare",
    ],
  },
  {
    test: /\b(code|coding|program|programming|app|website|developer|python|javascript)\b/i,
    steps: () => ["Finish a beginner tutorial", "Build something tiny that works", "Build a small project you'd use", "Share it with someone"],
  },
  {
    test: /\b(meditat|calm|stress|anxiety|mindful)\w*/i,
    steps: () => ["Meditate 5 minutes a day for a week", "Try three different techniques", "Meditate 10 minutes a day for two weeks", "Notice and write down what changed"],
  },
];

const GENERIC = [
  "Write down what 'done' looks like",
  "Do the smallest first step today",
  "Block time for it every week",
  "Check your progress at the halfway point",
  "Finish and celebrate",
];

/** Steps for a goal: a plan if the goal is familiar, then related built-in tasks. */
export async function suggestSteps(goalTitle: string, existing: string[] = []): Promise<string[]> {
  const have = new Set(existing.map((s) => s.toLowerCase()));
  const plan = PLANS.find((p) => p.test.test(goalTitle));
  const base = plan ? plan.steps(goalTitle) : GENERIC;
  const near = await similarTasks(goalTitle, 6).catch(() => []);
  const related = near.filter((n) => n.sim > (plan ? 0.25 : 0.1)).map((n) => n.task.title);
  return Array.from(new Set([...base, ...related])).filter((s) => !have.has(s.toLowerCase())).slice(0, 8);
}
