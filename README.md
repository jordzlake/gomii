# gomii 2

A gamified self-improvement app. Every day you're dealt a fresh hand of small, real tasks (sew a button,
cook a classic dinner, set up a savings transfer, read a trending book) that grow eight stats.

Next.js 14 (App Router) · TypeScript · plain CSS · MongoDB · GSAP · installable PWA.

## Run it

```bash
npm install
copy .env.local.example .env.local   # then fill in the three values
npm run dev                          # http://localhost:3000
```

| Key | What it is |
| --- | --- |
| `MONGODB_URI` | Your Atlas connection string |
| `MONGODB_DB` | Database name, `gomii` by default |
| `AUTH_SECRET` | Any long random string |

## What changed in v2

**Look.** Light, geometric, rhythm-game inspired: thin double-outlined diamonds, Exo 2 numerals, a
seven-digit score, a results-screen cluster for your stats. No pixel art anywhere. Characters, task
icons and reward art are Noto animated emoji (`src/data/emoji.ts`), loaded from Google Fonts; if an
animation can't load, the same emoji is drawn with the Noto Color Emoji font instead.

**Motion.** Screens slide in on navigation (`(game)/template.tsx`), cards are dealt and reshuffled with
GSAP, the reward screen counts up your score and bursts, meters fill, the nav indicator glides.
Everything respects `prefers-reduced-motion`.

**Task pool.** `src/data/tasks.ts` replaces `tasks.json`: about 230 general self-improvement tasks
across 14 categories (Kitchen, Life skills, Fitness, Money, Style & care…), each with a one-line how-to.
Nothing location-specific or unsafe. Add rows freely; keys come from the title, so order doesn't matter.

**Daily draw.** `src/lib/draw.ts` deals five cards a day, seeded per player and day:
- two cards always target your two weakest stats, so every stat keeps growing;
- the rest are weighted toward weak stats, with a penalty for repeating a category;
- about one day in three, one card is a book;
- 3 free swaps or reshuffles a day, then 15 coins each (coins finally have a use);
- clearing the whole hand pays +120 XP and +30 coins once a day.

**Books.** `src/lib/books.ts` pulls Open Library's weekly trending list and Project Gutenberg's most
downloaded (via Gutendex), cached for a day, with a built-in list of free classics as a fallback. Books
show on the Quests shelf and in the draw. Every book shown is saved to a `books` collection so it can
still be completed later.

**Compatibility.** Existing users, tasks, goals and completions keep working. Old icon names map to
emoji, old pixel character ids map to the new animal companions, and the `users.draw` field is created
on first visit. Old preset completions stay in the history with their original titles.
