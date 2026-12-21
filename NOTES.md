# Notes

- Streak and the daily draw use the server's local calendar day (`dayKey` in `src/lib/draw.ts`).
  Deploy in the timezone most players live in, or set `TZ` on the server.
- The database connects lazily on first use, so `next build` never opens a connection.
- Overlays (task sheet, reward screen, toasts) render through a portal on `<body>`; page entrance
  animations use `animation-fill-mode: backwards` so finished animations don't trap fixed elements.
- Tuning knobs: `DRAW_SIZE` and `BOOK_CHANCE` in `src/lib/draw.ts`; `DECK_BONUS`, `FREE_SWAPS`,
  `SWAP_COST` in `src/lib/stats.ts`.
