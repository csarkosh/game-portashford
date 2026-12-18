/**
 * The credits the Credits screen and the page for those turned away show: the game's own, the
 * repository's CREDITS.md imported at build time (none yet: the game has no third-party work of
 * its own), and the engine's (`ENGINE_CREDITS`, the `CREDITS.md` of the package), the works the
 * engine ships. The two lists are merged in the order of their ids, a stable sort by plain
 * comparison of the ids; then the display pass (`creditsRows`) runs over the whole.
 */
import credits from "../../../CREDITS.md?raw";
import { creditsModel, creditsRows, type CreditEntry } from "@csarkosh/engine/game/credits";
import { ENGINE_CREDITS } from "@csarkosh/engine/game/engineCredits";

/** Two credits files' text as the one list the screen shows. */
export function mergeCredits(own: string, engine: string): CreditEntry[] {
  const merged = [...creditsModel(own), ...creditsModel(engine)];
  return creditsRows(merged.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)));
}

export function creditsEntries(): CreditEntry[] {
  return mergeCredits(credits, ENGINE_CREDITS);
}


/** Filter before deduplication so an episode keeps its own source IDs and adaptation notes. */
export function episodeCredits(ids: readonly string[], also: (id: string) => boolean = () => false) {
  const used = new Set(ids);
  const wanted = (entry: CreditEntry) => used.has(entry.id) || also(entry.id);
  const entries = [...creditsModel(credits), ...creditsModel(ENGINE_CREDITS)].filter(wanted);
  const changes = new Map<string, string>();
  let id = "";
  for (const line of `${credits}\n${ENGINE_CREDITS}`.split("\n")) {
    if (line.startsWith("## ")) id = line.slice(3).trim();
    const note = /^- \*\*Modified:\*\* (.+)$/.exec(line)?.[1]?.trim();
    if (note && note !== "no") changes.set(id, note);
  }
  // Keep the notes when several files share an identical source or licence row.
  const key = (entry: CreditEntry) => JSON.stringify([entry.source, entry.author, entry.url, entry.license, entry.modified]);
  const notes = new Map<string, Set<string>>();
  for (const entry of entries) {
    const note = changes.get(entry.id);
    if (!note) continue;
    const matching = notes.get(key(entry)) ?? new Set<string>();
    matching.add(note);
    notes.set(key(entry), matching);
  }
  return creditsRows(entries).map(entry => ({ ...entry, notes: [...notes.get(key(entry)) ?? []] }));
}
