// Noto animated emoji (https://googlefonts.github.io/noto-emoji-animation/).
// Every code below is one of the animated set. The same names the old sprite
// map used are kept, so icons already saved on tasks, goals and categories still
// resolve after the upgrade.

export const EMOJI_BASE = "https://fonts.gstatic.com/s/e/notoemoji/latest";

export const ICONS = {
  // Learning
  book: "1f4da",
  graduation: "1f393",
  school: "1f393",
  books: "1f4da",
  novel: "1f4da",
  notebook: "270f_fe0f",
  laptop: "1f4bb",
  brain: "1f9e0",
  idea: "1f4a1",
  flask: "1f52e",
  microscope: "1f50e",
  telescope: "1fa90",
  code: "1f4bb",
  // Creative
  palette: "1fadf",
  music: "1f3b6",
  mic: "1f5e3_fe0f",
  lipstick: "1f485",
  camera: "1f4f8",
  pencil: "270f_fe0f",
  wand: "1fa84",
  guitar: "1f3b8",
  film: "1f3ac",
  theatre: "1f3ad",
  // Achievement
  trophy: "1f3c6",
  medal: "1f947",
  target: "1f3af",
  checklist: "2705",
  calendar: "23f3",
  alarm: "23f0",
  hourglass: "23f3",
  search: "1f50e",
  rocket: "1f680",
  briefcase: "1f4ca",
  chart: "1f4c8",
  crown: "1f451",
  // Money
  moneybag: "1f4b8",
  coin: "1fa99",
  piggybank: "1f48e",
  gem: "1f48e",
  scales: "2696_fe0f",
  cart: "1f6d2",
  // People
  house: "1f3e0",
  people: "1f91d",
  care: "1faf6",
  celebrate: "1f389",
  chat: "1f4ac",
  giftbox: "1f381",
  heart: "2764_fe0f",
  letter: "1f48c",
  globe: "1f30d",
  kindness: "1f917",
  wave: "1f44b",
  clap: "1f44f",
  // Health
  firstaid: "1fa7a",
  shield: "1f6df",
  lotus: "1fab7",
  moon: "1f31b",
  water: "1f4a7",
  apple: "1f34e",
  salad: "1f957",
  soup: "1f35c",
  dumbbell: "1f4aa",
  shoe: "1f45f",
  bicycle: "1f6b2",
  sleep: "1f634",
  leaf: "1f343",
  // Kitchen
  cooking: "1f373",
  pasta: "1f35d",
  bread: "1f35e",
  pancakes: "1f95e",
  taco: "1f32e",
  cookie: "1f36a",
  tea: "1f375",
  coffee: "2615",
  avocado: "1f951",
  broccoli: "1f966",
  // Home and tools
  tools: "1f6e0_fe0f",
  gear: "2699_fe0f",
  scissors: "2702_fe0f",
  broom: "1f9f9",
  package: "1f4e6",
  bulb: "1f4a1",
  socks: "1f9e6",
  plug: "1f50c",
  // Outdoors and world
  mountain: "1f3de_fe0f",
  plant: "1f331",
  clover: "1f340",
  blossom: "1f338",
  tree: "1f332",
  dog: "1f415",
  plane: "2708_fe0f",
  map: "1f30e",
  beach: "1f30a",
  camp: "1f3d5_fe0f",
  sunrise: "1f305",
  sunset: "1f307",
  rainbow: "1f308",
  planet: "1fa90",
  meditate: "1f343",
  // Feelings and sparkle
  confetti: "1f38a",
  fire: "1f525",
  sparkles: "2728",
  star: "1f31f",
  bolt: "26a1",
  hundred: "1f4af",
  party: "1f973",
  cool: "1f60e",
  smile: "1f60a",
  nerd: "1f913",
  thinking: "1f914",
  hug: "1f917",
  dice: "1f3b2",
  chess: "265f_fe0f",
  balloon: "1f388",
  lock: "1f512",
  bell: "1f514",
} as const;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

/** Icons offered in the pickers: no duplicates of the same picture. */
export const PICKER_ICONS: IconName[] = (() => {
  const seen = new Set<string>();
  return ICON_NAMES.filter((n) => {
    const c = ICONS[n];
    if (seen.has(c)) return false;
    seen.add(c);
    return true;
  });
})();

export function isIcon(name: unknown): name is IconName {
  return typeof name === "string" && name in ICONS;
}

export function codeToChar(code: string) {
  return code
    .split("_")
    .map((h) => String.fromCodePoint(parseInt(h, 16)))
    .join("");
}

export function animatedSrc(code: string) {
  return `${EMOJI_BASE}/${code}/512.webp`;
}

// ---------------------------------------------------------------------------
// Avatars: 24 animated animals, one for each old character slot, so a stored
// `charN_rR` id still lands on a picture.

export type Avatar = { id: string; name: string; blurb: string; code: string; tint: string };

export const AVATARS: Avatar[] = [
  { id: "fox", name: "Fox", blurb: "Clever about everything", code: "1f98a", tint: "#f08a4b" },
  { id: "owl", name: "Owl", blurb: "Reads first, decides second", code: "1f989", tint: "#9a7b5c" },
  { id: "panda", name: "Panda", blurb: "Calm, steady, unbothered", code: "1f43c", tint: "#5b5e7e" },
  { id: "octopus", name: "Octopus", blurb: "Eight things at once", code: "1f419", tint: "#e8679a" },
  { id: "turtle", name: "Turtle", blurb: "Slow and never stops", code: "1f422", tint: "#4cba6a" },
  { id: "unicorn", name: "Unicorn", blurb: "Makes the rare look easy", code: "1f984", tint: "#a07cf0" },
  { id: "lion", name: "Lion", blurb: "Walks in like they belong", code: "1f981", tint: "#f0b429" },
  { id: "penguin", name: "Penguin", blurb: "Dresses well in any weather", code: "1f427", tint: "#3d3f5c" },
  { id: "frog", name: "Frog", blurb: "Leaps before overthinking", code: "1f438", tint: "#6cc04a" },
  { id: "otter", name: "Otter", blurb: "Better with someone beside them", code: "1f9a6", tint: "#b07a4f" },
  { id: "hedgehog", name: "Hedgehog", blurb: "Small, careful, unstoppable", code: "1f994", tint: "#c08a5a" },
  { id: "dolphin", name: "Dolphin", blurb: "Moves through anything", code: "1f42c", tint: "#2fa6d8" },
  { id: "butterfly", name: "Butterfly", blurb: "Always becoming something", code: "1f98b", tint: "#3f7fe0" },
  { id: "bee", name: "Bee", blurb: "Busy in a good way", code: "1f41d", tint: "#f0b429" },
  { id: "sloth", name: "Sloth", blurb: "Rests on purpose", code: "1f9a5", tint: "#8c7a66" },
  { id: "dragon", name: "Dragon", blurb: "Big goals, bigger fire", code: "1f409", tint: "#2bb3a6" },
  { id: "trex", name: "T-Rex", blurb: "Short arms, huge heart", code: "1f996", tint: "#4cba6a" },
  { id: "phoenix", name: "Phoenix", blurb: "Comes back stronger", code: "1f426_200d_1f525", tint: "#e8564f" },
  { id: "wolf", name: "Wolf", blurb: "Loyal to the pack", code: "1f43a", tint: "#7d8196" },
  { id: "bear", name: "Bear", blurb: "Strong and soft", code: "1f43b", tint: "#9a6b45" },
  { id: "rabbit", name: "Rabbit", blurb: "Quick starts", code: "1f407", tint: "#c9a7a0" },
  { id: "raccoon", name: "Raccoon", blurb: "Fixes what others throw away", code: "1f99d", tint: "#6b6e8f" },
  { id: "flamingo", name: "Flamingo", blurb: "Balance, on one leg", code: "1f9a9", tint: "#ef6f9a" },
  { id: "whale", name: "Whale", blurb: "Thinks in long horizons", code: "1f433", tint: "#3f7fe0" },
];

const LEGACY_ORDER = [
  "char1_r0", "char1_r1", "char1_r2", "char1_r3", "char1_r4", "char1_r5",
  "char2_r0", "char2_r1", "char2_r2", "char2_r3", "char2_r4", "char2_r5",
  "char3_r0", "char3_r1", "char3_r2", "char3_r3", "char3_r4", "char3_r5",
  "char4_r0", "char4_r1", "char4_r2", "char4_r3", "char4_r4", "char4_r5",
];

/** Resolves any stored id, including the old pixel character ids. */
export function getAvatar(id: string | undefined | null): Avatar {
  const direct = AVATARS.find((a) => a.id === id);
  if (direct) return direct;
  const legacy = id ? LEGACY_ORDER.indexOf(id) : -1;
  return legacy >= 0 ? AVATARS[legacy % AVATARS.length] : AVATARS[0];
}

/** Category icons for the built-in task pool. */
export const CATEGORY_ICONS: Record<string, IconName> = {
  Kitchen: "cooking",
  Fitness: "dumbbell",
  Wellbeing: "leaf",
  Learning: "graduation",
  "Life skills": "tools",
  Social: "chat",
  Culture: "theatre",
  Money: "coin",
  "Style & care": "lipstick",
  Home: "house",
  Focus: "target",
  Outdoors: "tree",
  Creative: "palette",
  Books: "books",
  Mind: "brain",
  Digital: "laptop",
  Career: "briefcase",
  Custom: "sparkles",
  "Long term goal": "mountain",
};
