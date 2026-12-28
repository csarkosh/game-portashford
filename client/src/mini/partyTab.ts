import type { openConnection } from "./party.js";

// The party's connection belongs to the page, not to one title or one game: it carries a pair from
// play back to the title, where the next lobby takes it up.
const tab: { connection?: ReturnType<typeof openConnection> } = {};

export function partyTab() {
  return tab;
}
