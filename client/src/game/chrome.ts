/**
 * The page's buttons as this game places them over the engine's: the mute button (`.mute`, the engine's, on the body) is on every
 * page and state, and stays put or glides to its new place.
 *
 * - It stands above the engine's veil, so a change of page never takes it away.
 * - While the loading screen is up (`LOADING_CLASS` on the body, the opening's: `opening/opening.ts`) it moves down for the screen's
 *   Back button, which takes the corner, and is plain rather than as faint as it sits over play.
 * - Its moves are Material Design's standard easing over 300 ms.
 */

/** The class the body carries from Play until the game is started (or the loading screen goes by any road). */
export const LOADING_CLASS = "opening-up";

/** The rules, exported so a test can read them without a DOM. */
export const CHROME_STYLE = `
  /* WebKit can select the entire game on the second tap, even when
     the canvas has touch-action: none. Leave both taps for the game. */
  html:has(.touch.on), body:has(.touch.on) {
    -webkit-user-select: none;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
  }
  body:has(.touch.on) :is(input, textarea, [contenteditable]) {
    -webkit-user-select: text;
    user-select: text;
    -webkit-tap-highlight-color: initial;
  }
  body .mute {
    z-index: 110;
    transition: top 300ms cubic-bezier(0.2, 0, 0, 1), opacity 200ms cubic-bezier(0.2, 0, 0, 1), background 80ms ease-out;
  }
  body.${LOADING_CLASS} .mute { top: calc(68px + env(safe-area-inset-top, 0px)); opacity: 0.85; }
  body.${LOADING_CLASS} .mute.on, body.${LOADING_CLASS} .mute:hover { opacity: 1; }
  @media (prefers-reduced-motion: reduce) { body .mute { transition: opacity 200ms linear, background 80ms ease-out; } }
`;

/** Puts the rules on the page, once for its life. */
export function installChrome(doc: Pick<Document, "body" | "createElement"> | undefined = globalThis.document): void {
  if (doc === undefined) return;
  const style = doc.createElement("style");
  style.textContent = CHROME_STYLE;
  doc.body.append(style);
}
