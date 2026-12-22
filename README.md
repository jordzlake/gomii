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
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Optional, for reminders when the app is closed. Make them with `npx web-push generate-vapid-keys` |
| `VAPID_SUBJECT` | `mailto:` address push services can contact |
| `CRON_SECRET` | Long random string that the hourly reminder job must send |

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

## v2.1: sound, light and motion

**Sound.** `src/lib/sound.ts` synthesises every sound live with the Web Audio API: simple waveforms,
pitch drops and a sub-bass thump, pitched an octave down. No audio files. Taps, tab switches, sheets,
card deals, swaps, score counts, coins, clears, level-ups and goals each have their own sound.
Players can mute it on the You page. Buttons choose their sound with a `data-sfx` attribute
(`tap` by default, `none` to stay silent).

**Backdrops.** `src/lib/backdrop.ts` draws large, very light gomii diamonds (soft fills in four
pale gray shades, thin double outlines) that layer where they overlap. Six scenes, none on a grid:
drifters (scattered floating diamonds), bloom (diamonds growing out of wandering seeds), cascade
(diamonds rising like bubbles), and giants (huge half-off-screen diamonds with smaller ones circling).
Each scene is laid out at random every time it appears. The app crossfades to a different scene
on every screen change and on the Quests tabs (`nextBackdrop()`). The reward screen uses white drifters.

**Particles.** `src/lib/fx.ts` adds soft glowing wisps that drift upward from button presses,
filling meters, finished cards and reward bursts.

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

## v2.1: sound, light and motion

**Sound.** `src/lib/sound.ts` synthesises every sound live with the Web Audio API: simple waveforms,
pitch drops and a sub-bass thump, pitched an octave down. No audio files. Taps, tab switches, sheets,
card deals, swaps, score counts, coins, clears, level-ups and goals each have their own sound.
Players can mute it on the You page. Buttons choose their sound with a `data-sfx` attribute
(`tap` by default, `none` to stay silent).

**Light.** `src/lib/fx.ts` draws two things on canvas:
- A slowly zooming field of nested diamonds that breathe between straight edges and petal curves,
  with colour fringing. Faint behind the app (`Ambient` in the root layout), bright behind the
  reward screen.
- Soft, glowing wisps that drift upward: from button presses, along filling meters, off finished
  cards, and in big bursts on rewards. Up to 500 at once, drawn from cached glow sprites.

**Motion.** `Motion.tsx` adds a weighted squash and elastic spring-back to every press, and cards
lean toward the pointer. Buttons snap in on each screen, numbers roll to their new values, the
current screen drops away before the next one rises, and the reward card jolts on impact.
Everything respects reduced-motion settings.

**Content.** About 465 built-in tasks, including new Mind, Digital and Career categories. The
reading list is now its own tab on Quests, and the hero's fifth stat shows tasks done this week.

## v2.4: routines with stakes, goal tasks, reminders, dark mode

**Missed routines.** Repeating tasks you create yourself now cost something when skipped. Each full
day, week, month or year that passes without one takes half its reward: XP and stat points.
Level never drops, XP stops at the start of the current level, and stats stop at zero. At most 7
missed periods are charged per task at once, so a holiday can't wipe you out. Hidden tasks, one-off
tasks and built-in quests are never charged. Charges are settled when the player next opens the
app (`src/lib/penalty.ts`), shown once on Today, and each routine's sheet shows what's at stake.

**Goal tasks.** Goals can carry a list of tasks: add them when creating the goal (one per line) or
later with **Add tasks** (press Enter after each, or paste a list). Ticking the last one completes
the goal and pays the reward automatically. Goals without tasks still use **I did it**.

**Reminders.** Turn them on from the You page. Each reminder only fires when there's something to say:
- 09:00 today's hand
- 13:00 cards left
- 19:00 routines at risk, or the deck bonus
- 21:00 last call for routines that will cost XP

Times are the player's local time.
- *With push (works when gomii is closed):* set the VAPID keys and `CRON_SECRET`, then call
  `GET /api/push/cron?key=<CRON_SECRET>` every hour, from any scheduler (cron-job.org is free). On
  Vercel Pro you can use Vercel Cron instead; it sends the secret as a Bearer token automatically.
  iPhones only receive push once gomii is added to the Home Screen (iOS 16.4+).
- *Without push:* reminders still appear while gomii is open in a tab or as an installed app.

**Dark mode.** Follows the device setting automatically: colours, backdrops, particles, the logo and
the browser theme colour all switch.

## v2.12: on-device AI and Miimii, your coach

Everything runs inside the app. Nothing a player types is sent to an AI service.

**Two layers**
- **Built-in classifier** (`src/lib/ai/lexical.ts`): word matching over the 465 labelled preset tasks, plus synonyms. It works instantly, offline, on any device, and on the server.
- **On-device model** (`public/ai-worker.js`): all-MiniLM-L6-v2 (about 23 MB, quantised) running in a Web Worker through transformers.js. It understands meaning ("get stronger" → push-ups). It loads when the browser is idle, is cached by the service worker and IndexedDB, then works offline. Miimii uses the built-in layer until it's ready, on data saver, or if it's switched off.

**Setup**: `npm install` runs `npm run ai:setup`, which:
- bundles the library into `public/ai/`,
- copies the ONNX runtime,
- downloads the model into `public/ai/models/`.

If the download fails, run `npm run ai:setup` again. Until then the app fetches the model from Hugging Face on first use. `public/ai/` is generated, so it's git-ignored. Remember to run the setup step on your host's build too (it happens automatically on `npm install`/`npm ci`).

**Where it's used**
- **Create a task**: stats, difficulty, repeat, icon and category fill in as you type (✦). "Let Miimii decide" re-applies them.
- **Edit a task**: Miimii suggests a new allocation when the title changes.
- **Goals**: stat tags and icon come from the goal's title. "✦ Suggest tasks" proposes steps.
- **Quests search**: searches by meaning, not just matching words.
- **Miimii** (the glowing spirit in the corner): next steps on skill ladders, routines at risk, streak savers, goal next steps, neglected stats, and today's culture picks. These come from Wikipedia's featured article and "on this day", plus trending books, with a safety filter. Tips are ranked by what you enjoy.
- You → Settings has toggles for Miimii and for the model.

## v2.13: Miimii, and fair stat picks

- Miimii is the coach now: a glowing spirit drawn in SVG (`WispSprite.tsx`). It has five moods:
  - talking, while its speech bubble types out;
  - happy, when you finish a task;
  - thinking, while the AI works;
  - asleep, after 90 seconds with no activity;
  - idle, the rest of the time.
  Its eyes follow your pointer. It chirps when it speaks up.
- Stats on tasks and goals:
  - Miimii picks up to 2 stats. They're locked (✦) and can't be removed.
  - You can add more, up to 4 in total. The picker says how many you have left.
  - The server rejects more than 4.
- Allocation is fairer. Stats that appear on fewer preset tasks (Aura, Strength, Financial) are weighted up, so common ones like Skill don't crowd them out. Wording such as "posture", "outfit", "deadline" or "promotion" always gets a real say, even when the on-device model is running.

## v2.14: Miimii decides stats, and cheers you on

- Stats are Miimii's call alone. It picks 1 to 3 stats from the task's name, for tasks and goals. The stat grid only displays them; rename the task to change them. If Miimii can't make sense of the name, saving waits for a clearer one. When editing an existing task in that case, it keeps its current stats.
- Quips (`src/lib/quips.ts`): Miimii sometimes says something encouraging when you:
  - type a new task (often about its stat),
  - add a task,
  - finish one,
  - create a goal,
  - switch sections.
  Each kind fires only some of the time. Chatter waits 40 seconds between quips; cheers for something you did wait 10 seconds. It avoids repeating recent lines.

## v2.15: Miimii listens, and lists made for you

- **Name and icon**: the mascot is called Miimii, and is now the app, home-screen and notification icon (`public/icons/wisp-*.png`). The number above its head is gone.
- **Voice** (`VoiceDesk.tsx`, `lib/voice.ts`, `lib/speech.ts`): tap Miimii and talk.
  - "Stretch every morning" adds a daily task. With no rhythm, Miimii asks how often, then how hard.
  - "I went for a run" ticks off the matching task. If several fit, it asks which.
  - "What's left?", "make me a list", "undo" and "never mind" work too.
  - If it didn't catch something, it asks again and offers options. Typing works everywhere.
- **"Hey Miimii"**: off until switched on (You page, or offered after the first spoken task). Works while gomii is open and on screen.
- **Speech and privacy**: speech-to-text is done by the browser, not by gomii. Chrome and Safari may use their own online services; Chrome's on-device recognition is used when it is installed. Needs HTTPS (localhost is fine).
- **Personal lists** (`lib/ai/plan.ts`, `AboutYou.tsx`, `/api/plan`): aims, interests, time and pace become a list to review and add. The same answers, plus what gets finished and hidden, weight the daily draw and sort Quests (`lib/taste.ts`). It fills in hand-written blueprints on the server; no AI service is called.
- **Losing points is opt-in**: each repeating custom task has a "Lose points if I skip it" switch, off by default. Existing tasks are off too. Counting starts from the next full period.
- **Your tasks** use the same diamond cards as the daily draw, grouped by daily, weekly, monthly, yearly and one-off.
- **Particles** (`lib/fx.ts`): bursts on every press, plus `shockwave`, `stream` and `shower` for bigger moments.

## v2.16: a calmer Miimii, and a much faster app

- **Talking to Miimii** (`VoiceScreen.tsx`): a full screen with only Miimii and your words. Miimii assumes a task from whatever it hears and asks one thing, how often. No clear answer after two tries: it picks the likeliest and says so.
  - Listening waits 14 seconds for the first word and allows 2.8-second pauses (`patience` and `pause` in `listen()`). Tap Miimii to finish sooner.
  - "Change guitar to weekly", "make it harder", "rename laundry to wash clothes", "remove Duolingo", "undo".
- **Miimii's voice** (`lib/speak.ts`): the device's own voices, pitched up. Only used on the talking screen. Switch on the You page.
- **Edit and remove anything**: from a task's sheet or by voice, with undo (`lib/taskActions.ts`). Editing a built-in quest makes your own version. Removed custom tasks are kept in a `trash` collection (latest 20 per player) so undo restores them.
- **Suggestions** moved to a strip on Today (`Suggestions.tsx`).
- **Speed**:
  - no live blurs; Miimii is drawn as layers the graphics chip animates; the background redraws 12 times a second (it moves very slowly);
  - ambient sparks are plain elements, and the particle canvas switches off when empty;
  - the on-device model loads only on Create, Goals, Quests and when you talk to Miimii;
  - tabs are fetched ahead and kept for a short while; Quests sends about a quarter of the data;
  - slow book sites no longer hold up the first page load.
- Run `npm run build` then `npm start` for real use. `npm run dev` is always several times slower.

## v2.17

- The microphone opens once. "Hey Miimii" waits 4 seconds after the app loads (`WARM_UP` in `lib/speech.ts`), then keeps one listener open. Phones that close it early are not reopened in a loop; it rests until you return to the app or talk to Miimii.
- The light by Miimii: pulsing grey while getting ready, green while listening, still grey while resting.
- No particles on touch or under the pointer. Rewards, new tasks and ambient sparks are unchanged.
- `VoiceDesk.tsx` is an empty leftover and can be deleted.

## v2.18: one conversation, one microphone

- **Conversation**: the microphone opens once and stays open while Miimii's screen is up. Answer, interrupt or say the next task at any time; say "that's all" to finish. Sentences are handled in order, and Miimii's own words are filtered out (`converse()` in `lib/speech.ts`).
- **Phones** that close the microphone after each sentence reopen it only when something was actually said, or on a tap. "Hey Miimii" rests after a conversation there until the app is next opened.
- **Voice**: 40 recorded lines in `public/voice/miimii.mp3` (Kokoro-82M, Apache 2.0), indexed by `data/miimiiLines.ts`. It says fixed lines; task names appear on screen.
- **Screen stays on** while Miimii is listening (`useAwake.ts`). After a quiet minute the microphone and screen can rest.
- **Your tasks**: daily ones are diamond cards; weekly, monthly, yearly and one-offs are lists.

## v2.19: "Hey Miimii" every time, clearer commands, trackers

- **"Hey Miimii" works again and again.** The name is now recognised on the device itself (`public/hey`), so the microphone opens silently and listening resumes after every conversation. Say it, wait for the chirp, then speak. Sound is never sent anywhere until the chirp. Browsers that can't run it fall back to the old way.
- **Commands.** "Add", "Add a task", "Edit", "Edit a task", "Remove" and "Done" work on their own; Miimii then asks for the rest. Misheard starts such as "Adidas" are read as "Add a task".
- **"No" means no.** While Miimii asks how often, "no" or a new task drops the unfinished one and starts again. "No, I said..." replaces a task just added. Nothing is saved until you choose how often.
- **Trackers** (`/track`): meals, workouts, and books with top lists for 12 genres from Open Library (built-in lists when that can't be reached). They appear on Today when eating, exercise or reading is among your interests or aims. Turn any on or off from You > Trackers. Entries live in the `logs` collection.
- The listener uses openWakeWord's melspectrogram model and Google's speech_embedding model (both Apache-2.0) with ONNX Runtime Web (MIT). The part that knows the name (`name.bin`) was trained on synthetic voices.

## v2.20: Miimii has her own ears

- **Hears you properly.** Speech is now recognised by a model inside gomii (`public/ear`) instead of the browser. It's helped along by what makes sense at that moment: her commands, the answer to her question, your own tasks and ordinary words.
- **Doesn't stop.** One microphone stays open for "Hey Miimii" and the whole conversation, through long silences. If a call or the phone takes it away, it's opened again by itself.
- **All in one go.** "Hey Miimii, add a task to buy new shoes tomorrow" works without a pause.
- **Private.** Once her ears have downloaded (about 95 MB, once, kept across updates), no speech leaves the device. Until then, and on devices too slow for it, the browser's speech recognition is used as before.
- When changing any script in `public/ear`, raise the `?v=` numbers in `src/lib/ear.ts` and `public/ear/worker.js`.

Models: NVIDIA parakeet-tdt_ctc-110m, CC-BY-4.0 (4-bit weights, shortened position table); Silero VAD, MIT; openWakeWord melspectrogram and Google speech_embedding, Apache-2.0. Word list from wordfreq, CC-BY-SA 4.0. Runtime: ONNX Runtime Web, MIT.

## v2.21: Miimii doesn't hear herself, and waits to be called

- While Miimii is speaking, whatever the microphone picks up counts as silence. If you start talking before she's done, gomii looks back and keeps your part. Tap her to cut her short.
- "Hey Miimii" now takes three things: the sound of it, the words when read, and a pause just before. In 2.4 hours of ordinary (computer-made) speech, false calls went from 12 to 1.
- If she does come when nobody called, she leaves by herself after 12 quiet seconds.
