// Progression ladders: built-in tasks in the order they build on each other.
// When a player finishes one rung, the coach offers the next. Titles must match
// src/data/tasks.ts exactly (a check in scripts keeps them honest).

export const LADDERS: { name: string; rungs: string[] }[] = [
  { name: "running", rungs: ["Go for a 20-minute brisk walk", "Walk 8,000 steps", "Run or jog for 15 minutes", "Walk 10 km in one go", "Run 5 km without stopping", "Run 10 km"] },
  { name: "push-ups", rungs: ["Learn to do a proper push-up", "Do three sets of push-ups", "Do 10 slow, controlled push-ups", "Do 10 pull-ups in one session"] },
  { name: "core", rungs: ["Hold a plank for 30 seconds", "Hold a side plank for 30 seconds each side", "Hold a plank for 2 minutes"] },
  { name: "squats", rungs: ["Learn a proper squat with good form", "Do 20 bodyweight squats", "Do 50 squats in one day", "Learn the hip hinge with a light weight"] },
  { name: "flexibility", rungs: ["Stretch your neck and shoulders for 5 minutes", "Do a full-body stretch before bed", "Follow a beginner yoga session", "Touch your toes with straight legs"] },
  { name: "eggs to dinner party", rungs: ["Boil an egg exactly how you like it", "Cook perfect scrambled eggs", "Make a fluffy omelette", "Cook a full breakfast for someone"] },
  { name: "home cooking", rungs: ["Cook rice on the stove", "Make spaghetti with a simple tomato sauce", "Cook a vegetable stir-fry", "Cook a curry from scratch", "Host a homemade dinner for friends or family"] },
  { name: "baking", rungs: ["Make pancakes from scratch", "Bake chocolate chip cookies and share them", "Bake banana bread", "Make pizza dough from scratch", "Bake a loaf of bread"] },
  { name: "pasta", rungs: ["Make spaghetti with a simple tomato sauce", "Make pasta carbonara", "Make fresh pasta by hand"] },
  { name: "savings", rungs: ["Track every expense today", "Learn the 50/30/20 budget rule", "Write a monthly budget", "Set a savings goal and give it a name", "Set up an automatic transfer to savings", "Start an emergency fund", "Save one month of expenses in your emergency fund"] },
  { name: "debt", rungs: ["Write down your three biggest monthly costs", "List your debts with their interest rates", "Pay off one small debt completely"] },
  { name: "investing", rungs: ["Learn how compound interest works", "Learn what inflation is", "Learn the difference between stocks, bonds and index funds", "Learn what a pension or retirement account is"] },
  { name: "language", rungs: ["Learn 10 words in a new language", "Learn three new words a day in a new language for a week", "Learn to say hello and thank you in five languages", "Hold a 5-minute conversation in a new language"] },
  { name: "coding", rungs: ["Learn 5 keyboard shortcuts you will actually use", "Do a touch-typing lesson", "Learn spreadsheet basics: SUM, AVERAGE and IF", "Learn the basics of a programming language", "Learn how to make a basic website"] },
  { name: "reading", rungs: ["Read 10 pages before bed", "Read for 20 minutes", "Read a non-fiction chapter and take notes", "Finish a book", "Write a short review of a book you finished", "Join or start a book club"] },
  { name: "music", rungs: ["Listen to a full album from a genre you rarely play", "Learn three chords on a guitar, ukulele or keyboard", "Learn to play a simple song on an instrument", "Learn to play a song by ear", "Write and record a short song or beat"] },
  { name: "drawing", rungs: ["Doodle for 5 minutes", "Draw something for 15 minutes", "Learn to draw a simple face in proportion", "Start a sketchbook or journal you add to weekly"] },
  { name: "speaking", rungs: ["Practise a 2-minute introduction about yourself", "Speak slowly and clearly in one conversation", "Prepare a short pitch about what you do", "Give a short speech or toast"] },
  { name: "focus", rungs: ["Write tomorrow's top three priorities", "Do one 25-minute focus session", "Plan your week on Sunday", "Work for 90 minutes on one thing", "Keep a new habit for 30 days in a row"] },
  { name: "calm", rungs: ["Try box breathing for 2 minutes", "Meditate for 5 minutes", "Try a body-scan relaxation", "Spend 10 minutes doing nothing at all"] },
  { name: "friendship", rungs: ["Message a friend you have not talked to in a while", "Make plans with a friend and keep them", "Host a game night", "Make a new friend through a shared interest"] },
  { name: "fixing things", rungs: ["Change a light bulb safely", "Sew a button back on", "Learn to use a basic toolkit", "Unclog a sink with a plunger", "Patch a small hole in a wall"] },
  { name: "career", rungs: ["Write down three things you are good at", "Update your CV", "Practise answering a common interview question", "Learn a skill that is in demand in your field"] },
];
