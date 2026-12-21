"use client";

import { useEffect, useRef, useState } from "react";
import Emoji from "./Emoji";
import { useTaskFlow } from "./useTaskFlow";
import type { ClientTask } from "@/lib/taskMeta";

/** Reading picks from Open Library and Project Gutenberg. */
export default function BookShelf({ books, grid = false }: { books: ClientTask[]; grid?: boolean }) {
  const flow = useTaskFlow();

  if (books.length === 0) {
    return (
      <div className="empty">
        <Emoji name="books" size={44} animated />
        <p>The book lists could not be reached right now. They will be back on the next visit.</p>
      </div>
    );
  }

  return (
    <>
      <div className={`shelf stagger ${grid ? "shelf--grid" : ""}`}>
        {books.map((b) => {
          const [author, source] = (b.byline ?? "").split(" · ");
          return (
            <button key={b.key} className={`shelf-book ${b.available ? "" : "shelf-book--done"}`} onClick={() => flow.open(b)} data-sfx="none">
              <span className="shelf-cover">
                <Emoji name="books" size={40} />
                {b.cover && <Cover src={b.cover} />}
                <span className="tag">{b.available ? (source === "Project Gutenberg" ? "Free classic" : "Trending") : "Read"}</span>
              </span>
              <span className="shelf-title">{b.title.replace(/^Read “|”$/g, "")}</span>
              <span className="shelf-author">{author}</span>
            </button>
          );
        })}
      </div>
      {flow.ui}
    </>
  );
}

/** A cover that quietly disappears if it cannot load, even before hydration. */
function Cover({ src }: { src: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth === 0) setFailed(true);
  }, []);
  if (failed) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} src={src} alt="" loading="lazy" onError={() => setFailed(true)} />;
}
