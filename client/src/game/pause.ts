import { TITLE_CREAM, TITLE_RED } from "./titleColours.js";

/** Called once by the engine's Settings extension, after Language has been added.
 * Keep the engine's actual controls, listeners, live regions and focus targets. */
export function layoutPauseSettings(panel: HTMLElement, back: HTMLElement): void {
  const style = document.createElement("style");
  style.textContent = PAUSE_STYLE;
  const scroll = document.createElement("div");
  scroll.className = "options";
  const actions = document.createElement("div");
  actions.className = "actions";
  for (const child of [...panel.children]) {
    if (child === back || child.classList.contains("apply")) actions.append(child);
    else if (child.tagName !== "STYLE") scroll.append(child);
  }
  panel.append(style, scroll, actions);
}

/**
 * Every layer of play that is stacked at the pause menu's level or over it, as selectors. A new layer of play either stacks under 18 or is
 * added here (the class `play-layer` is for one that has no name of its own), so that the open pause menu is always in front.
 */
export const PLAY_LAYERS = "[data-scare], .play-layer, .cold-card, .walk-hud .mine-thought, .walk-hud .mine-dawn";

/**
 * Play's words: the thoughts, the captions of what is heard and said, the prompt and the flash, an episode's own words and buttons. None is
 * shown while the pause menu is open. A new line of words on the HUD is added here.
 */
export const PLAY_WORDS = ".walk-hud .mine-thought, .walk-hud .heards, .walk-hud .speech, .walk-hud .line.prompt, .walk-hud .line.flash, .play-layer";

const PAUSE_STYLE = `
body .pausemenu {
  --paper: ${TITLE_CREAM};
  --ink: #101415;
  --btn-edge-lit: var(--paper);
  --settle: cubic-bezier(.2, 0, 0, 1);
  --leave: cubic-bezier(.3, 0, 1, 1);
  background: linear-gradient(100deg, rgba(6,11,13,.96), rgba(9,15,17,.68) 50%, rgba(8,13,15,.46));
  color: var(--paper);
  max-height: 100dvh;
  overflow: hidden;
  transition-timing-function: var(--leave);
}
body .pausemenu.open { transition-timing-function: var(--settle); }
/* Nothing of play stands in front of the pause menu, which the engine stacks at 18. The layers of play that stack at or over that (a
   scare's picture, a thought or a caption, the dawn, a title card, an episode's words: \`PLAY_LAYERS\`) go under it for as long as it is open. */
body:has(.pausemenu.open) :is(${PLAY_LAYERS}) { z-index: 17 !important; }
/* The menu's ground lets the world show through, so play's words under it would still be read across its buttons: they are not shown
   while it is open (\`PLAY_WORDS\`). The pictures stay, dimmed, as the world does. */
body:has(.pausemenu.open) :is(${PLAY_WORDS}) { visibility: hidden !important; }
body .pausemenu .panel {
  position: absolute; inset: 0; display: block;
  transition-timing-function: var(--leave);
}
body .pausemenu.open .panel { transition-timing-function: var(--settle); }
body .pausemenu .panel .page {
  position: absolute; box-sizing: border-box; min-width: 0;
  transition: opacity 160ms var(--leave), transform 250ms var(--settle);
}
body .pausemenu:not(.show-settings) .page.main, body .pausemenu.show-settings .page.settings {
  transition: opacity 220ms var(--settle) 60ms, transform 300ms var(--settle);
}
body .pausemenu .page.main {
  inset: 0 auto auto 0; width: var(--menu-width, 100%); height: var(--menu-height, 100%);
  align-items: center; overflow-y: auto; gap: 8px;
  padding: max(14px, env(safe-area-inset-top)) 16px 14px max(16px, env(safe-area-inset-left));
}
body .pausemenu .main > * { width: min(100%, 20rem); flex: none; }
body .pausemenu .main h1 { margin-block: auto 12px; }
body .pausemenu .main button:last-child { margin-bottom: auto; }
body .pausemenu :is(h1,h2) {
  color: var(--paper); text-align: left; font: 900 clamp(32px, 5vw, 64px)/1 "Helvetica Neue", Arial, sans-serif;
  letter-spacing: -.045em; overflow-wrap: anywhere;
}
body .pausemenu :is(h1,h2)::before {
  content: ""; display: inline-block; height: .75em; width: .23em; margin-right: .23em;
  background: linear-gradient(to right, ${TITLE_RED} 38%, transparent 38% 62%, ${TITLE_RED} 62%);
}
body .pausemenu .page button {
  min-height: 48px; padding: 10px 16px; text-align: left; font-weight: 600;
  letter-spacing: .06em; overflow-wrap: anywhere; border-radius: 3px;
  color: var(--paper); background: #ede4cc12; border: 1px solid #ede4cc40; box-shadow: none;
  transition: background-color 160ms var(--settle), color 160ms var(--settle), transform 160ms var(--settle);
}
body .pausemenu .page button:is(:first-of-type,.apply):enabled {
  background: var(--paper); color: var(--ink);
}
body .pausemenu .page button:disabled { opacity: .5; }
body .pausemenu .page button:is(:hover,:focus-visible):enabled {
  background: #fff8e7; color: var(--ink); box-shadow: none; transform: none;
}
body .pausemenu .page button:active:enabled { transform: scale(.98); background: #d4c7ac; }
body .pausemenu .page.settings button {
  color: var(--episode-button-text, var(--paper));
}
body .pausemenu .page.settings button:is(:first-of-type,.apply):enabled {
  background: var(--episode-action, var(--paper));
  color: var(--episode-button-text, var(--ink));
}
body .pausemenu .page.settings button:is(:hover,:focus-visible):enabled {
  background: var(--episode-action-hover, #fff8e7);
  color: var(--episode-button-text, var(--ink));
}
body .pausemenu .page.settings button:active:enabled {
  background: var(--episode-action-press, #d4c7ac);
}
body .pausemenu .panel .page.settings {
  inset: 0; width: 100%; height: 100%; max-width: none; background: rgba(9,14,16,.94); gap: 0;
  padding: env(safe-area-inset-top) max(12px, env(safe-area-inset-right)) env(safe-area-inset-bottom) max(12px, env(safe-area-inset-left));
}
body .pausemenu .settings :is(.options,.actions) { width: min(100%, 36rem); box-sizing: border-box; }
body .pausemenu .options {
  min-height: 0; overflow-y: auto; overscroll-behavior-y: contain; touch-action: pan-y pinch-zoom;
  margin-block: auto; padding: 24px 8px;
}
body .pausemenu .options h2 { font-size: clamp(30px, 5vw, 46px); margin: 0 0 24px; }
body .pausemenu .options .group { display: block; margin: 20px 0 8px; color: var(--paper); }
body .pausemenu .options select.choice { width: 100%; min-width: 0; min-height: 48px; font-size: 16px; }
body .pausemenu .options .line { margin: 6px 0; max-width: none; text-align: left; color: #d3d2ca; font: 15px/1.45 system-ui, sans-serif; }
body .pausemenu .options .caution { color: #efbd73; }
body .pausemenu .settings .actions {
  flex: none; display: flex; gap: 12px; padding: 12px 8px; border-top: 1px solid #ede4cc40;
}
body .pausemenu .page.settings .actions button { flex: 1; min-width: 0; text-align: center; }
body:has(.pausemenu.open.show-settings) :is(.capephone,.roster) {
  opacity: 0; visibility: hidden; pointer-events: none; transition-delay: 0s, 180ms;
}
@media (max-width: 719px), (max-height: 520px) {
  body .pausemenu .main h1 { font-size: 30px; margin-bottom: 2px; text-align: center; }
  body .pausemenu .page.main { gap: 5px; }
  body .pausemenu .options { margin-top: 60px; padding-top: 8px; }
}
@media (min-width: 480px) and (max-height: 520px) and (orientation: landscape) {
  body .pausemenu .page.main { padding-top: 62px; }
}
@media (prefers-reduced-motion: reduce) {
  body .pausemenu, body .pausemenu *, body .pausemenu::before { transition: none !important; }
  body .pausemenu .page button:active:enabled { transform: none; }
}
`;
