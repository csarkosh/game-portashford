/**
 * The talk lines' words (`game/town/talkWords.ts`) in the player's language: a table of their own per language (`tables/talk/<id>.json`),
 * kept out of the main tables because those are fetched before the game starts and these 342 lines about doubled them. It is fetched once, in the
 * background, when the running game asks (`talkSide.ts`, a few seconds into play, in an idle moment), never at import and never when a room is entered.
 * Until it lands a person's line in a language but English is not said (`talkReady`); English needs no table.
 */
import { currentLanguage, addTalkWords, talkWordsIn, type Table } from "./tr.js";
import type { LanguageId } from "./languages.js";

/** Each language's talk table by its address (the same build treatment as the main tables, `load.ts`: a file of data, not code). */
const TALK_URLS = import.meta.glob("./tables/talk/*.json", { query: "?url", import: "default", eager: true }) as Record<string, string>;

/** How long after a failed fetch the one retry waits (ms), and how long an idle callback may wait before it runs anyway (ms). */
export const RETRY_MS = 30_000;
const IDLE_MS = 2_000;

/** The languages whose fetch is under way (with its one retry): asked again, they are not fetched twice. */
const STARTED = new Set<LanguageId>();

/** Whether a person's line may be said now: English always, any other language once its talk table has landed. */
export function talkReady(): boolean {
  return talkWordsIn();
}

const later = (run: () => void, ms: number): void => {
  setTimeout(run, ms);
};

/** Runs `run` when the browser is idle, or after a short timeout where there is no idle callback. */
function whenIdle(run: () => void): void {
  const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (typeof ric === "function") ric(run, { timeout: IDLE_MS });
  else later(run, 250);
}

async function fetchOnce(id: LanguageId): Promise<boolean> {
  try {
    const url = TALK_URLS[`./tables/talk/${id}.json`];
    if (url === undefined) return false;
    const response = await fetch(url);
    if (!response.ok) return false;
    addTalkWords(id, (await response.json()) as Table);
    return true;
  } catch {
    return false;
  }
}

/**
 * Fetches the talk table of `id` (the page's language when none is given) once, in the background. A failed fetch is tried once more later and then given
 * up without a word. English fetches nothing. Calling it again for a language already begun does nothing.
 */
export function loadTalkTable(id: LanguageId = currentLanguage()): void {
  if (id === "en" || STARTED.has(id) || talkWordsIn()) return;
  STARTED.add(id);
  whenIdle(() => {
    void fetchOnce(id).then((ok) => {
      if (ok) STARTED.delete(id);
      else later(() => void fetchOnce(id).then(() => STARTED.delete(id)), RETRY_MS);
    });
  });
}

/** Forgets what has begun (a test's). */
export function resetTalkTable(): void {
  STARTED.clear();
}
