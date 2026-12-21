import { currentUser } from "@/lib/auth";
import { allTasksFor, lastCompletions, userCategories } from "@/lib/queries";
import { bookTask, topBooks } from "@/lib/books";
import { isAvailable, PRESET_CATEGORIES, type ClientTask } from "@/lib/tasks";
import TopBar from "@/components/TopBar";
import QuestsView from "@/components/QuestsView";

export const dynamic = "force-dynamic";

export default async function QuestsPage({ searchParams }: { searchParams: { tab?: string } }) {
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
    .slice(0, 24)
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

      <QuestsView
        visible={JSON.parse(JSON.stringify(visible))}
        hidden={JSON.parse(JSON.stringify(hidden))}
        books={JSON.parse(JSON.stringify(shelf))}
        categories={categories}
        initialTab={searchParams.tab === "reading" ? "reading" : "quests"}
      />
    </>
  );
}
