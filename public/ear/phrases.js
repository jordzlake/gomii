// The things people say to Miimii, as [sentence, weight]. This is what lets her
// tell "add a task" from "Adidas".

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const OFTEN = [
  "every day", "every week", "every month", "every year", "every morning", "every evening", "every night", "every weekend", "every single day", "daily", "weekly", "monthly", "yearly",
  "once", "just once", "only once", "one time", "once a day", "once a week", "once a month", "once a year", "twice a week", "three times a week", "four times a week", "five times a week", "every other day", "on weekdays",
  "make it weekly", "make it daily", "make it monthly", "make it yearly", ...DAYS.flatMap((d) => [`every ${d}`, `on ${d}`]),
];
const NO = ["no", "nope", "no no", "no not that", "no not that one", "that's wrong", "that's not right", "scrap it", "scrap that", "forget it", "cancel", "stop", "never mind", "not that one"];
const OTHER = ["yes", "yeah", "okay", "done", "i'm done", "that's all", "that's it", "undo", "undo that", "put it back", "thank you", "thanks", "help", "bye", "add", "edit", "remove", "delete", "finish", "make it easy", "make it hard", "make it medium", "change it", "change it to weekly", "change it to daily", "change it to monthly", "hey miimii"];
const TIMES = ["every day", "every week", "every month", "every morning", "every night", "tomorrow", "today", "tonight", "once a week", ...DAYS.map((d) => `on ${d}`), ...DAYS.map((d) => `every ${d}`)];

/**
 * pool: titles of gomii's own quests. mine: your tasks. stage: what Miimii just asked.
 */
export function phrases({ pool = [], mine = [], stage = "idle", line = "" }) {
  const s = [];
  const put = (list, n) => list.forEach((t) => s.push([t, n]));
  const command = stage === "repeat" ? 0.5 : 1;
  put(["add a task", "add a task", "add a task", "add a new task", "add task", "add a task to"], 60 * command);
  put(["edit a task", "edit task", "edit my task", "remove a task", "delete a task", "finish a task", "change a task"], 35 * command);
  put(OFTEN, stage === "repeat" ? 40 : stage === "change" ? 12 : 3);
  put(NO, stage === "repeat" || stage === "change" ? 14 : 6);
  put(OTHER, 6);
  put(["undo", "undo that", "no", "that's all"], 20);
  for (const t of pool) s.push([t, 1]);
  pool.forEach((t, i) => {
    s.push([`add ${t}`, 0.3], [`add a task to ${t}`, 0.3], [`${t} ${TIMES[i % TIMES.length]}`, 0.4], [`no i said ${t}`, 0.15], [`i meant ${t}`, 0.05]);
  });
  // Little words people start with, which sound like others on their own.
  put(["buy a", "buy some", "buy the", "i said buy", "do my", "do the", "do some", "do a", "go to the", "call my", "fix the", "read a", "write a", "finish my", "clean the", "pay the", "take the", "take my", "water the", "learn to", "make a"], 2);
  put(["hey miimii", "hey mimi", "hey mimi add a task", "hey mimi edit a task"], 5);
  // Her own voice, so it's recognised as hers and left out.
  if (line) put([line], 20);
  const pick = stage === "pick" ? 40 : 4;
  for (const t of mine) {
    put([t], pick);
    put([`edit ${t}`, `remove ${t}`, `delete ${t}`, `finish ${t}`, `change ${t} to weekly`, `i finished ${t}`, `i did ${t}`, `the ${t} one`, `rename ${t} to`, `call it ${t}`], 1.5);
  }
  return s;
}
