/**
 * The cold open's chrome: the page's mute (`../chrome.ts`, on every page and state) and the game's own Pause button (`pause` in its HUD,
 * `walk-hud`, `hud.ts`, with "Esc") both show in the cold open, on every device, as in play. Nothing else of the HUD shows, as its side has
 * it (no map, watch, torch, gauges or door line; her captions do).
 *
 * The body still carries `COLD_BARE_CLASS` in the cold open's session and under its card, as a hook for a rule scoped to the scene, and the
 * style it puts on holds none now (`COLD_BARE_STYLE`). The page puts it on when the cold open's session starts (`coldOpen.ts`) and takes it
 * off when the card has let go, on Back and on every other road the hand-off already handles.
 */

/** The class the body carries while the cold open or its card is up. */
export const COLD_BARE_CLASS = "cold-open-bare";

/** The scene's own style, scoped to the class where it holds a rule: none, so every button of the page and the game shows. */
export const COLD_BARE_STYLE = "";

export type ColdChrome = {
  /** The class and its rule are on the page. Idempotent. */
  on(): void;
  /** Off the page. Idempotent. */
  off(): void;
};

/** The page's own, or `doc`: the document is read when the class is changed, not when this is made. */
export function createColdChrome(doc?: Pick<Document, "body" | "createElement">): ColdChrome {
  let style: HTMLStyleElement | null = null;
  let bare = false;
  const page = (): Pick<Document, "body" | "createElement"> => doc ?? document;
  return {
    on() {
      bare = true;
      const doc = page();
      doc.body.classList.add(COLD_BARE_CLASS);
      if (style !== null) return;
      style = doc.createElement("style");
      style.textContent = COLD_BARE_STYLE;
      doc.body.append(style);
    },
    off() {
      // Nothing was put on: the page's document is not touched (a page with no DOM goes back to its title as readily).
      if (!bare) return;
      bare = false;
      const doc = page();
      doc.body.classList.remove(COLD_BARE_CLASS);
      style?.remove();
      style = null;
    },
  };
}
