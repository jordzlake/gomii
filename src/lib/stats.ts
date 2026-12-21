export const STATS = [
  { key: "CHA", name: "Charisma", meaning: "People and personality", colour: "var(--st-cha)", icon: "chat" },
  { key: "CUL", name: "Culture", meaning: "Seeing the world and what it offers", colour: "var(--st-cul)", icon: "globe" },
  { key: "STR", name: "Strength", meaning: "Body and fitness", colour: "var(--st-str)", icon: "dumbbell" },
  { key: "SUC", name: "Success", meaning: "Focus and personal goals", colour: "var(--st-suc)", icon: "trophy" },
  { key: "SKI", name: "Skill", meaning: "Learning and know-how", colour: "var(--st-ski)", icon: "brain" },
  { key: "VIT", name: "Vitality", meaning: "Health and rest", colour: "var(--st-vit)", icon: "heart" },
  { key: "AUR", name: "Aura", meaning: "Looks and presence", colour: "var(--st-aur)", icon: "sparkles" },
  { key: "FIN", name: "Financial", meaning: "Money and security", colour: "var(--st-fin)", icon: "coin" },
] as const;

export type StatKey = (typeof STATS)[number]["key"];
export type StatBlock = Record<StatKey, number>;

export const STAT_KEYS = STATS.map((s) => s.key) as StatKey[];

export const emptyStats = (): StatBlock =>
  STAT_KEYS.reduce((acc, k) => ({ ...acc, [k]: 0 }), {} as StatBlock);

export function addStats(a: StatBlock, b: Partial<StatBlock>): StatBlock {
  const out = { ...a };
  for (const k of STAT_KEYS) out[k] = (out[k] || 0) + (b[k] || 0);
  return out;
}

export function statTotal(s: Partial<StatBlock>) {
  return STAT_KEYS.reduce((n, k) => n + (s[k] || 0), 0);
}

export const DIFFICULTY = {
  easy: { label: "Easy", points: 1, colour: "var(--easy)" },
  medium: { label: "Normal", points: 2, colour: "var(--normal)" },
  hard: { label: "Hard", points: 3, colour: "var(--hard)" },
  veryhard: { label: "Special", points: 4, colour: "var(--special)" },
} as const;

export type Difficulty = keyof typeof DIFFICULTY;

/** A finished long term goal pays 10 points into every stat the user picked. */
export const GOAL_POINTS_PER_STAT = 10;

/** Every stat point is worth this much experience. */
export const XP_PER_POINT = 12;

/** Experience needed to move from `level` to the next one. */
export function xpForNextLevel(level: number) {
  return 80 + (level - 1) * 40;
}

export function applyXp(level: number, xp: number, gained: number) {
  let l = level;
  let x = xp + gained;
  let levelsGained = 0;
  while (l < 100 && x >= xpForNextLevel(l)) {
    x -= xpForNextLevel(l);
    l += 1;
    levelsGained += 1;
  }
  if (l >= 100) x = Math.min(x, xpForNextLevel(100));
  return { level: l, xp: x, levelsGained };
}

/** Coins are the soft reward shown next to experience. */
export function coinsFor(points: number) {
  return points * 3;
}

export function difficultyFromPoints(points: number): Difficulty {
  if (points <= 2) return "easy";
  if (points <= 4) return "medium";
  if (points <= 6) return "hard";
  return "veryhard";
}

/** Every experience point earned so far, shown as a seven digit score. */
export function lifetimeXp(level: number, xp: number) {
  let total = xp;
  for (let l = 1; l < level; l++) total += xpForNextLevel(l);
  return total;
}

export function scoreDigits(n: number, digits = 7) {
  return String(Math.max(0, Math.floor(n))).padStart(digits, "0");
}

/** Bonus for clearing every card in the day's draw. */
export const DECK_BONUS = { xp: 120, coins: 30 };
/** Free swaps each day; after that a swap costs coins. */
export const FREE_SWAPS = 3;
export const SWAP_COST = 15;

/** Fraction of a routine's reward lost for each missed day, week, month or year. */
export const MISS_RATE = 0.5;

/** What one missed period of a routine costs. Level never drops. */
export function missCost(stats: Partial<StatBlock>) {
  const out = emptyStats();
  for (const k of STAT_KEYS) if ((stats[k] ?? 0) > 0) out[k] = Math.max(1, Math.round((stats[k] ?? 0) * MISS_RATE));
  const xp = Math.round(statTotal({ ...emptyStats(), ...stats }) * XP_PER_POINT * MISS_RATE);
  return { stats: out, xp };
}
