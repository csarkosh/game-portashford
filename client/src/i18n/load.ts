/**
 * Which language the page starts in, and its table loaded before anything is painted: `?lang=` in the address (for a check),
 * else the language chosen in Settings (kept in the browser), else the browser's own. Each language's table is a file of its
 * own, fetched only by the players who use it: an English player fetches none.
 */
import { PORTASHTON_IDENTITY } from "../identity.js";
import { isLanguage, pickLanguage, type LanguageId } from "./languages.js";
import { setLanguage, type Table } from "./tr.js";

/**
 * Each language's table, a JSON file of its own (machine-drafted: `README.md`), by its address: a file of data the page fetches only when
 * the language is used. Not a module: the engine's load list downloads every code chunk of the build up front, so a table imported as
 * code would reach every player; as data it reaches only those who read it.
 */
const TABLE_URLS = import.meta.glob("./tables/*.json", { query: "?url", import: "default", eager: true }) as Record<string, string>;

function storageKey(): string {
  return import.meta.env.BASE_URL === "/ascentfromdarkness/" ? "ascentfromdarkness.language" : `${PORTASHTON_IDENTITY.storage}.language`;
}

/** The language chosen in Settings, or null for none (the browser's, then). */
export function savedLanguage(): string | null {
  try {
    return localStorage.getItem(storageKey());
  } catch {
    return null;
  }
}

/** Keeps a choice from Settings, or forgets it (null: the browser's language again). */
export function saveLanguage(id: LanguageId | null): void {
  try {
    if (id === null) localStorage.removeItem(storageKey());
    else localStorage.setItem(storageKey(), id);
  } catch {
    // A browser that keeps nothing: the choice lasts this page.
  }
}

/** The language this page starts in, by the order above. */
export function startLanguage(): LanguageId {
  const asked = new URLSearchParams(location.search).get("lang");
  if (isLanguage(asked)) return asked;
  const browser = typeof navigator === "undefined" ? [] : (navigator.languages ?? [navigator.language]);
  return pickLanguage(browser, savedLanguage());
}

async function loadTable(id: LanguageId): Promise<Table | null> {
  if (id === "en") return null;
  const url = TABLE_URLS[`./tables/${id}.json`];
  if (url === undefined) throw new Error(`no table for ${id}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`the ${id} table answered ${response.status}`);
  const table = await response.json() as Table;
  if (!table?.words || typeof table.words !== "object") throw new Error(`invalid ${id} table`);
  return table;
}

/** At startup English is the fallback. A live switch keeps the current
 * language until the requested table is ready, even after a second pick. */
let request = 0;
export async function useLanguage(id: LanguageId, live = false): Promise<void> {
  const token = ++request;
  let table: Table | null;
  try {
    table = await loadTable(id);
  } catch (error) {
    if (token !== request) return;
    if (live) throw error;
    console.error(`i18n: the ${id} words could not be loaded; the page stays in English.`, error);
    id = "en";
    table = null;
  }
  if (token !== request) return;
  setLanguage(id, table);
  document.documentElement.lang = id;
  if (live) {
    saveLanguage(id);
    // A preview URL can pin the initial language. Respect the player's
    // later choice on refresh without changing the room or other options.
    const url = new URL(location.href);
    if (url.searchParams.has("lang")) {
      url.searchParams.set("lang", id);
      history.replaceState(history.state, "", url);
    }
  }
}
