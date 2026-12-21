import { currentUser } from "@/lib/auth";
import { allTasksFor, lastCompletions, userCategories } from "@/lib/queries";
import { bookTask, topBooks } from "@/lib/books";
import { isAvailable, PRESET_CATEGORIES, type ClientTask } from "@/lib/tasks";
import TopBar from "@/components/TopBar";
import TaskList from "@/components/TaskList";
import BookShelf from "@/components/BookShelf";

export const dynamic = "force-dynamic";

export default async function QuestsPage() {
  const user = (await currentUser())!;
  const hiddenKeys = user.hiddenTasks ?? [];
  const [{ preset, custom }, books, last, mine] = await Promise.all([
    allTasksFor(user.id, user.level, hiddenKeys),
    topBooks(),
    lastCompletions(user.id),
    userCategories(user.id),
  ]);

  // Unlocked first, then the next few locked ones so progress feels visible.
  const nextLocked = preset
    .filter((t) => !t.unlocked)
    .sort((a, b) => a.levelUnlocked - b.levelUnlocked)
    .slice(0, 12);

  const all = [...custom, ...preset.filter((t) => t.unlocked), ...nextLocked];
  const visible = all.filter((t) => !t.hidden);
  const hidden = [...custom, ...preset].filter((t) => t.hidden);
  const unlocked = preset.filter((t) => t.unlocked).length;

  const hiddenSet = new Set(hiddenKeys);
  const shelf: ClientTask[] = books
    .slice(0, 14)
    .map(bookTask)
    .filter((b) => !hiddenSet.has(b.key))
    .map((b) => ({ ...b, unlocked: true, hidden: false, available: isAvailable("once", last[b.key] ?? null) }));

  const categories = Array.from(new Set([...mine.map((c) => c.name), ...PRESET_CATEGORIES, "Custom"]));

  return (
    <>
      <TopBar user={user} title="Quests" />

      <p className="muted" style={{ fontSize: 15, margin: "6px 0 0" }}>
        {unlocked} of {preset.length} quests unlocked{custom.length ? `, plus ${custom.length} of your own` : ""}. More open up every level.
      </p>

      <div className="section-head">
        <h2>Reading picks</h2>
        <span>Open Library · Gutenberg</span>
      </div>
      <BookShelf books={JSON.parse(JSON.stringify(shelf))} />

      <div className="section-head">
        <h2>All quests</h2>
        <span>{visible.length}</span>
      </div>
      <TaskList
        tasks={JSON.parse(JSON.stringify(visible))}
        categories={categories}
        showFilters
        limit={40}
        emptyLine="Nothing matches that filter."
      />

      <details className="panel" style={{ marginTop: 24 }}>
        <summary className="label" style={{ cursor: "pointer" }}>Hidden · {hidden.length}</summary>
        <div style={{ marginTop: 14 }}>
          <TaskList
            tasks={JSON.parse(JSON.stringify(hidden))}
            categories={categories}
            emptyLine="Nothing hidden. Open any task and choose Hide to tuck it away."
          />
        </div>
      </details>
    </>
  );
}
