// Made by the recording script: where each of Miimii's lines sits in public/voice/miimii.mp3.
// [what is said, start in seconds, length in seconds]

export const LINES = {
  often: [
    ["Nice one! How often?", 0.28, 1.374],
    ["Love it! How often?", 1.944, 1.178],
    ["Great idea! How often should we do it?", 3.412, 2.302],
    ["Okay! How often?", 6.004, 1.207],
  ],
  oftenAgain: [
    ["Sorry, how often was that?", 7.501, 1.579],
    ["Hmm, how often should it be?", 9.371, 1.5],
  ],
  added: [
    ["Added! You've got this!", 11.161, 1.429],
    ["Done! It's on your list.", 12.879, 1.34],
    ["Got it! What's next?", 14.509, 1.282],
    ["Added! Anything else?", 16.081, 1.429],
  ],
  guessed: [
    ["Added! I picked how often. Tell me if that's wrong.", 17.801, 2.776],
  ],
  changed: [
    ["Okay, I changed it.", 20.867, 1.308],
    ["Done! I updated it.", 22.465, 1.3],
  ],
  removed: [
    ["Okay, it's gone.", 24.055, 1.068],
    ["Okay, I removed it.", 25.413, 1.479],
  ],
  undone: [
    ["Okay, I put it back.", 27.182, 1.3],
    ["Back how it was.", 28.772, 1.141],
  ],
  nothingToUndo: [
    ["There's nothing to undo.", 30.203, 1.302],
  ],
  finished: [
    ["Yes! You did it!", 31.795, 1.038],
    ["Amazing work!", 33.124, 0.978],
    ["I'm so proud of you!", 34.392, 1.165],
    ["Woohoo! Well done!", 35.847, 1.147],
  ],
  again: [
    ["Sorry, say that once more?", 37.284, 1.493],
    ["I missed that. One more time?", 39.068, 1.843],
  ],
  whichOne: [
    ["I can't find that one. Which one did you mean?", 41.2, 2.688],
  ],
  didYou: [
    ["That's already on your list. Did you do it?", 44.178, 2.312],
  ],
  didYouMean: [
    ["Did you mean this one?", 46.78, 1.105],
  ],
  already: [
    ["That one's already done. Nice work!", 48.175, 2.039],
  ],
  left: [
    ["Here's what's left.", 50.504, 1.033],
  ],
  allDone: [
    ["Nothing left. You've done it all!", 51.827, 1.799],
  ],
  okay: [
    ["Okay! What would you like to do?", 53.916, 1.59],
    ["No problem! What else?", 55.796, 1.553],
  ],
  bye: [
    ["Okay! See you soon!", 57.639, 1.25],
    ["Bye for now!", 59.178, 0.807],
  ],
  tapMe: [
    ["Tap me when you're ready.", 60.275, 1.209],
  ],
  blocked: [
    ["I can't hear you. Could you allow the microphone?", 61.774, 2.564],
  ],
  offline: [
    ["I need the internet to hear you. You can type instead.", 64.629, 3.085],
  ],
  failed: [
    ["I couldn't do that. Let's try again in a moment.", 68.004, 2.775],
  ],
  wakeOn: [
    ["Now just say “Hey Miimii”, any time!", 71.069, 2.097],
  ],
  whatTask: [
    ["Okay! What's the task?", 73.456, 1.357],
    ["Sure! What should I add?", 75.103, 1.177],
  ],
  scrap: [
    ["Okay, scrap that. What's the task?", 76.57, 2.24],
    ["No problem, I'll forget it. What should I add?", 79.1, 2.647],
  ],
  whichEdit: [
    ["Okay! Which one should I change?", 82.037, 1.765],
  ],
  whichRemove: [
    ["Okay! Which one should I remove?", 84.092, 1.742],
  ],
  whichDone: [
    ["Yay! Which one did you finish?", 86.124, 1.674],
  ],
  whatChange: [
    ["Got it! What should I change?", 88.088, 1.532],
  ],
  hello: [
    ["Hi! I'm Miimii!", 89.91, 1.06],
  ],
} satisfies Record<string, [string, number, number][]>;

export type LineId = keyof typeof LINES;
