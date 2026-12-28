/**
 * The pieces at the top corners of a title screen: the way back to the page that lists all the games, and the box the
 * account's circle is drawn in. Both go into the title's `.landing` element, after its panels, so that the keyboard and a
 * controller reach every button of the title first. Their sheet stays on the page once a title has been made.
 */
import { tr } from "../i18n/tr.js";
import { TITLE_CREAM } from "./titleColours.js";
import { GAMES } from "./words.js";

/** A title's name at the account site. */
export type AccountTitle = "portashford" | "redhunt" | "downbelow" | "ascentfromdarkness";
/** What the account site's script offers: `mark` draws the circle into `slot` and keeps it current. */
export type AccountScript = { mark(title: string, slot: HTMLElement): void };
export const ACCOUNT_SCRIPT = "https://accounts.csarko.sh/v1/account.js";

/** The rules, exported so a test can read them without a DOM. */
export const TITLE_CORNERS_STYLE = `
  .landing > .games-link, .landing > .acct-slot {
    position: absolute; z-index: 3; top: calc(14px + env(safe-area-inset-top, 0px)); height: 44px; box-sizing: border-box;
    transition: opacity 200ms cubic-bezier(0.05, 0.7, 0.1, 1), visibility 0s, background 80ms ease-out;
  }
  .landing > .games-link {
    left: calc(14px + env(safe-area-inset-left, 0px)); display: flex; align-items: center; gap: 9px; padding: 0 17px 0 15px;
    white-space: nowrap; color: #fff; text-decoration: none; font: 500 15px/1 system-ui, sans-serif; opacity: 0.92;
    background: rgba(16, 16, 20, 0.72); border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 22px; backdrop-filter: blur(4px);
  }
  .games-link .chevron { box-sizing: border-box; width: 8px; height: 8px; border: solid currentColor; border-width: 0 0 2px 2px; transform: rotate(45deg); }
  .landing > .games-link:hover { background: rgba(48, 48, 56, 0.85); }
  .landing > .games-link:focus-visible { outline: 2px solid ${TITLE_CREAM}; outline-offset: 3px; }
  .landing > .acct-slot {
    right: calc(14px + env(safe-area-inset-right, 0px)); display: grid; width: 44px;
    --acct-ink: #fff; --acct-ground: rgba(16, 16, 20, 0.72);
  }
  .landing > .acct-slot:empty { pointer-events: none; }
  /* The sound button's way between its two places crosses the link's, so one waits for the other: the link comes in once the button
     has left, and the button goes up once the link has gone. */
  .landing > .games-link {
    transition: opacity 200ms cubic-bezier(0.05, 0.7, 0.1, 1) 150ms, visibility 0s 150ms, background 80ms ease-out;
    animation: games-arrive 200ms cubic-bezier(0.05, 0.7, 0.1, 1) 150ms backwards;
  }
  @keyframes games-arrive { from { opacity: 0; } }
  @media (prefers-reduced-motion: no-preference) {
    body:has(.landing:is(.show-settings, .show-credits) > .games-link) .mute { transition-delay: 150ms, 0s, 0s; }
  }
  /* Settings and Credits are a title's other panels: both corners leave with the home panel's buttons. */
  .landing:is(.show-settings, .show-credits) > :is(.games-link, .acct-slot) {
    opacity: 0; visibility: hidden;
    transition: opacity 150ms cubic-bezier(0.3, 0, 0.8, 0.15), visibility 0s linear 150ms;
  }
  /* The sound button stands under the link on a title's home panel. It glides there and back by the page's rule for it (chrome.ts). */
  body:has(.landing:not(.show-settings, .show-credits) > .games-link) .mute { top: calc(68px + env(safe-area-inset-top, 0px)); }
  @media (prefers-reduced-motion: reduce) {
    .landing > :is(.games-link, .acct-slot), .landing:is(.show-settings, .show-credits) > :is(.games-link, .acct-slot) { transition: none; }
    .landing > .games-link { animation: none; }
  }
`;

/** The pages that have the sheet, and listen for their own return. */
const sheeted = new WeakSet<Document>();

function installSheet(): void {
  if (sheeted.has(document)) return;
  sheeted.add(document);
  const style = document.createElement("style");
  style.id = "title-corners";
  style.textContent = TITLE_CORNERS_STYLE;
  // The stand-in document of the tests has no head.
  (document.head ?? document.body).append(style);
  window.addEventListener("pageshow", startAfresh);
}

/**
 * The browser's Back or Forward can bring a page back whole from memory, as it was left (by Games, by Back itself, by the address
 * bar), but the party's connection ended when it was left: so a title that comes back so starts afresh. A game in play is left as it is.
 */
function startAfresh(event: PageTransitionEvent): void {
  if (event.persisted && document.body.querySelector("div.landing") !== null) location.reload();
}

/**
 * The page's load event, or at once where it has passed. Safari and Firefox hold that event back for a script asked for before it, and
 * the title's film, the loading film and the world made ahead of New Game all start at it.
 */
const pageLoaded = (): Promise<unknown> =>
  document.readyState === "complete" ? Promise.resolve() : new Promise((loaded) => window.addEventListener("load", loaded, { once: true }));

/** From the account site itself, so that the circle is always the one that site draws. */
const accountScript = (): Promise<AccountScript> => import(/* @vite-ignore */ ACCOUNT_SCRIPT) as Promise<AccountScript>;

/** The link (`a.games-link`) and the account's box (`div.acct-slot`) of one title, and the sheet both need, put into the head once. */
export function titleCorners(title: AccountTitle, load: () => Promise<AccountScript | null> = accountScript): { games: HTMLAnchorElement; account: HTMLDivElement } {
  installSheet();

  const games = document.createElement("a");
  games.className = "games-link";
  games.href = "/";
  // A title shown in a frame still leads the whole window there.
  games.target = "_top";
  const chevron = document.createElement("span");
  chevron.className = "chevron";
  chevron.setAttribute("aria-hidden", "true");
  const word = document.createElement("span");
  word.className = "word";
  games.append(chevron, word);
  sayGames(games);

  const account = document.createElement("div");
  account.className = "acct-slot";
  // Nothing waits for the script. Where it does not come, or fails, the box stays empty and the title is as complete.
  void pageLoaded()
    .then(load)
    .then((script) => script?.mark(title, account))
    .catch(() => undefined);

  return { games, account };
}

/** Says the word again after a change of language. */
export function sayGames(games: HTMLAnchorElement): void {
  const word = games.querySelector<HTMLElement>("span.word")!;
  const text = tr(GAMES);
  if (word.textContent !== text) word.textContent = text;
}
