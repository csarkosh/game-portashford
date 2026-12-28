/**
 * The way back to an episode's title: Back on the loading screen, Exit on the pause menu, the end of a run.
 *
 * - **From the loading screen** the title fades up over the loading film, which stays under it until the fade is over
 *   (`fadeTitleIn`'s `done` ends it): Play's crossfade, run backwards.
 * - **From play** (`exitThroughBlack`) the pause menu's Exit first takes the picture down to black, and the title fades
 *   up out of the black: the session and its canvas go while nothing of them is seen.
 * - **The party box** stands in the same corner on the title as on the loading screen and in play (`titleLayout.ts`),
 *   but each screen makes its own: `ghostParty` keeps a still copy of the one leaving where it was until the title's
 *   own is up, so it does not blink out and back.
 */
import { LOADING_CLASS } from "../game/chrome.js";

/** How long the title takes to fade up when it is come back to (ms): Play's fade out, as `READOUT_OUT_MS` is near it. */
export const HAND_BACK_MS = 450;
/** How long Exit takes the picture down to black before the session goes (ms). */
const TO_BLACK_MS = 300;
/** The black is lifted at the latest after this, should the title never come (ms). */
const BLACK_BOUND_MS = 6000;

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Fades the title up over what is on the screen, then calls `done` (to end what was under it). */
export function fadeTitleIn(root: HTMLElement, done: () => void = () => undefined) {
  // The title's own entrance (`episode-title-in`, titleLayout.ts) is this fade's to make.
  root.style.animation = "none";
  // The mute button stays where it is: 68px down under the loading screen's Back (`game/chrome.ts`), and the same under
  // the title's Games link (`game/titleCorners.ts`).
  document.body.classList.remove(LOADING_CLASS);
  if (reduced()) {
    done();
    return;
  }
  const fade = root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: HAND_BACK_MS, easing: "ease-out" });
  void fade.finished.then(done, done);
}

/** A still copy of the party box on the screen now, where it stands, until the returned function takes it away. */
export function ghostParty(): () => void {
  const box = document.querySelector<HTMLElement>("body > .db-lobby:not([hidden])");
  if (!box) return () => undefined;
  const ghost = box.cloneNode(true) as HTMLElement;
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  ghost.classList.add("db-ghost");
  box.after(ghost);
  return () => ghost.remove();
}

let veil: HTMLElement | undefined;
let bound: number | undefined;

/** Takes away the black Exit left, if any: the title is up over it. */
export function liftBlack() {
  clearTimeout(bound);
  veil?.remove();
  veil = undefined;
}

/**
 * Makes the pause menu's Exit go through black: the press is held, the picture is taken down to black under the mute
 * button, and then the press goes on to the engine, which ends the session and shows the title (`fadeTitleIn` over the
 * black, then `liftBlack`). Installed once a session starts; returns its removal.
 */
export function exitThroughBlack(): () => void {
  let passing = false;
  const listener = (event: MouseEvent) => {
    // Exit is the last of the pause menu's buttons (the engine's `pauseMenuModel`: Resume, Settings, Exit).
    const exit = (event.target as Element | null)?.closest?.(".pausemenu.open .page.main > button:last-of-type");
    if (passing || !(exit instanceof HTMLButtonElement) || exit.disabled || veil || reduced()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    veil = document.createElement("div");
    veil.className = "exit-black";
    // Over the game, its HUD and the pause menu (18), under the mute button (110, `game/chrome.ts`).
    veil.style.cssText = "position:fixed;inset:0;z-index:100;background:#000;pointer-events:auto";
    document.body.append(veil);
    const down = veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: TO_BLACK_MS, easing: "ease-in", fill: "forwards" });
    void down.finished.then(() => {
      bound = window.setTimeout(liftBlack, BLACK_BOUND_MS);
      passing = true;
      try { exit.click(); } finally { passing = false; }
    }, liftBlack);
  };
  window.addEventListener("click", listener, true);
  return () => window.removeEventListener("click", listener, true);
}
