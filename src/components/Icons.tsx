// Thin line icons for the interface chrome. Emoji are kept for content.

const PATHS = {
  today: "M12 3 21 12 12 21 3 12Z M12 8l4 4-4 4-4-4Z",
  quests: "M8 6h12M8 12h12M8 18h12M3.5 6h.01M3.5 12h.01M3.5 18h.01",
  create: "M12 3 21 12 12 21 3 12Z M12 8.5v7M8.5 12h7",
  goals: "M5 21V4M5 4h11l-2 4 2 4H5",
  friends: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5M18.5 14.8c1.6.8 2.7 2.6 3 5.2",
  you: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c.8-4 4-6.5 8-6.5s7.2 2.5 8 6.5",
  shuffle: "M3 7h4.5c5 0 5 10 10 10H21M3 17h4.5c1.6 0 2.7-1 3.5-2.4M14 9.4c.8-1.4 1.9-2.4 3.5-2.4H21M18 4l3 3-3 3M18 14l3 3-3 3",
  swap: "M4 9h15l-4-4M20 15H5l4 4",
  check: "M5 12.5 10 17.5 19 7",
  close: "M6 6l12 12M18 6 6 18",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  eyeOff: "M3 3l18 18M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3.1 3.9M6.3 7.4A16.6 16.6 0 0 0 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.3-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2",
  edit: "M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4",
  trash: "M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13",
  back: "M15 5l-7 7 7 7",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4",
  logout: "M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  plus: "M12 5v14M5 12h14",
  fire: "M12 21c-4 0-6.5-2.6-6.5-6.2 0-3.4 2.6-5.3 3.6-8.8 2.4 1.4 3.2 3.6 3.2 5.4.9-.7 1.6-1.9 1.7-3.3 2.4 1.9 4.5 4.3 4.5 6.9C18.5 18.4 16 21 12 21Z",
  coin: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 7.5 16.5 12 12 16.5 7.5 12Z",
  book: "M4 5.5C6.8 4.2 9.5 4.4 12 6c2.5-1.6 5.2-1.8 8-.5V19c-2.8-1.3-5.5-1.1-8 .5-2.5-1.6-5.2-1.8-8-.5V5.5ZM12 6v13.5",
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6",
} as const;

export type IconKey = keyof typeof PATHS;

export default function Icon({ name, size = 20, className = "" }: { name: IconKey; size?: number; className?: string }) {
  return (
    <svg className={`ico ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
