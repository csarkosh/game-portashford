import { tokensLink } from "@csarkosh/engine/game/tokens";
import { LANDING_STYLE } from "../game/landing.js";
import { READOUT_OUT_MS } from "../game/opening/openingModel.js";

/** The episodes' own rules, over the title page's (`LANDING_STYLE`); exported so a test can read them without a DOM. */
export const EPISODE_TITLE_STYLE = `
  .episode-title {
    position: fixed; inset: 0; overflow: hidden; z-index: 10000;
    background: #101014; isolation: isolate;
    --title-top: max(.75rem, env(safe-area-inset-top));
    --title-bottom: max(.75rem, env(safe-area-inset-bottom));
    --party-clearance: 0px;
  }
  .episode-title .landing .panel {
    padding-top: max(1rem, env(safe-area-inset-top));
  }
  /* "Buy me tokens": a small faint line at the bottom middle, under the warning and the party box. */
  .episode-title .landing > .tokens {
    position: absolute; z-index: 1; left: 50%; translate: -50%; bottom: calc(10px + env(safe-area-inset-bottom, 0px));
    color: rgba(255, 255, 255, .72); font-size: 12px; font-weight: normal; line-height: 16px;
    text-decoration: none; text-shadow: 0 1px 3px #000; white-space: nowrap;
    transition: opacity 200ms cubic-bezier(0.05, 0.7, 0.1, 1), visibility 0s;
  }
  /* A finger's 44 px, most of it under the line, where nothing else stands. What reaches above lies under the warning, the buttons
     and the party box. On a window narrower than 720px the box's foot is 36 px up (below), so a finger has 36 px of the line there.
     For that the first two stand over the link, which they can only while their panel makes no layer of its own:
     hence no transform on the home panel while it is the one shown (none moves it the same as 0 px). */
  .episode-title .landing > .tokens::after { content: ""; position: absolute; inset: -18px -8px -10px; }
  .episode-title .landing:not(.show-settings, .show-credits) .panel.home { transform: none; }
  .episode-title .landing .panel.home :is(.flashing, .controls) { z-index: 2; }
  /* Settings and Credits are the title's other panels: the line leaves with the home panel's buttons, as the corners do. */
  .episode-title .landing:is(.show-settings, .show-credits) > .tokens {
    opacity: 0; visibility: hidden;
    transition: opacity 150ms cubic-bezier(0.3, 0, 0.8, 0.15), visibility 0s linear 150ms;
  }
  @media (prefers-reduced-motion: reduce) {
    .episode-title .landing > .tokens, .episode-title .landing:is(.show-settings, .show-credits) > .tokens { transition: none; }
  }
  .episode-title .landing > .tokens:hover { text-decoration: underline; text-underline-offset: .2em; }
  .episode-title .landing > .tokens:focus-visible { outline: 2px solid var(--btn-edge-lit); outline-offset: 3px; }
  .episode-title .tokens-icon {
    width: calc(1em * 32 / 22); height: 1em; vertical-align: -.12em; margin-right: .35em;
  }
  .episode-title .landing {
    --btn-solid: var(--episode-action, #ede4cc);
    --btn-solid-lit: var(--episode-action-hover, color-mix(in srgb, var(--btn-solid), white 18%));
    --btn-solid-hit: var(--episode-action-press, color-mix(in srgb, var(--btn-solid), white 35%));
    --btn-dark: var(--episode-secondary, #0c0f11);
    --btn-dark-lit: color-mix(in srgb, var(--btn-dark), white 12%);
    --btn-dark-hit: color-mix(in srgb, var(--btn-dark), white 20%);
  }
  .episode-title .episode-heading { text-align: center; flex-shrink: 0; }
  .episode-title .landing .episode-series {
    display: flex; align-items: center; justify-content: center; gap: 1em;
    margin: 0 auto .95rem; color: var(--episode-button-text, #ede4cc);
    font: 500 clamp(.62rem, 1.65vw, .81rem)/1.2 system-ui, sans-serif;
    letter-spacing: .34em; text-transform: uppercase;
  }
  .episode-title .episode-series::before, .episode-title .episode-series::after {
    content: ""; width: 2.5em; height: 1px; background: currentColor; opacity: .65;
  }
  .episode-title .settings:has(select.mode:empty) .mode { display: none; }
  .episode-title .landing .settings .back { flex-shrink: 0; }
  .episode-title .landing button,
  .episode-title .landing button:is(.secondary, :disabled),
  .db-lobby.db-framed .db-roster button,
  .db-lobby.db-framed .db-roster button:is(:hover, :active, :focus-visible) {
    color: var(--episode-button-text, #0c0f11);
  }
  .episode-title .landing button:disabled { opacity: .55; }
  .episode-title .landing .controls > button:first-child:enabled {
    background-image: linear-gradient(#ffffff16, transparent);
  }
  .episode-title .panel.credits { padding-inline: clamp(1rem, 5vw, 3rem); }
  .episode-title .episode-creator { flex: none; text-align: center; padding-block: .25rem .65rem; }
  .episode-title .episode-creator p {
    color: var(--episode-button-text, #ede4cc);
    opacity: .75; font-size: .72rem; letter-spacing: .14em; text-transform: uppercase;
  }
  .episode-creator strong {
    display: block; margin-top: .35rem; font: 700 clamp(1.45rem, 4vw, 2rem)/1.1 system-ui, sans-serif;
  }
  .episode-title .episode-creator a {
    color: inherit; text-decoration: underline; text-decoration-color: #e7edf37a; text-underline-offset: .2em;
  }
  .episode-title .episode-creator a:hover { text-decoration-color: currentColor; }
  .episode-title .episode-credit-scroll {
    width: min(100%, 42rem); min-height: 0; max-height: 58dvh;
    overflow-y: auto; overscroll-behavior-y: contain;
    box-sizing: border-box; padding: .65rem .65rem .75rem;
    background: #080d14b3; border: 1px solid #dce6ee33; border-radius: 4px;
    scrollbar-color: #b9c8d26b transparent; color: #e7ecf4;
    font: .95rem/1.45 system-ui, sans-serif;
  }
  .episode-title .episode-credit-scroll h3 {
    margin: .2rem .3rem .75rem; font: 600 .8rem/1.3 ui-monospace, monospace;
    letter-spacing: .13em; text-transform: uppercase; color: #c9d3df;
  }
  .episode-title .episode-citations {
    padding: 0 0 0 2.65rem; margin: 0; list-style-type: decimal;
  }
  .episode-title .episode-citations li {
    padding: .6rem .3rem .7rem .12rem; border-top: 1px solid #dce6ee26;
    margin: 0; overflow-wrap: anywhere;
  }
  .episode-title .episode-citations li::marker {
    content: "[" counter(list-item) "]  "; color: #aebfce;
    font: .8rem/1.5 ui-monospace, monospace;
  }
  .episode-title .episode-citations cite { font-style: normal; font-weight: 650; }
  .episode-title .episode-credit-scroll a { color: #f3f7fc; text-underline-offset: .18em; }
  .episode-title .credit-author { margin: .15rem 0; color: #c5cfdc; }
  .episode-title .credit-license { display: flex; gap: .35rem .8rem; flex-wrap: wrap; font-size: .8rem; }
  .episode-title .credit-modified { color: #bac7d4; }
  .episode-title .credit-notes, .episode-title .credit-notices { margin-top: .35rem; font-size: .8rem; color: #c5cfdc; }
  .episode-title .credit-notices { margin-left: .35rem; }
  .episode-title :is(.credit-notes, .credit-notices) summary {
    min-height: 36px; display: list-item; align-content: center; cursor: pointer;
  }
  .episode-title .episode-credit-scroll .credit-notes p {
    text-align: left; text-wrap: wrap; max-width: none; color: inherit; margin: .2rem 0;
  }
  .episode-title .panel.credits > .back { flex: none; margin-top: .35rem; }
  .episode-title .landing h1 { color: var(--episode-ink, #ede4cc); }
  .episode-title .landing h1 .title-name {
    font-size: clamp(1.8rem, 7.4vw, 6rem);
    max-width: 96vw;
  }
  .episode-title .landing .flashing {
    left: max(.75rem, env(safe-area-inset-left));
    bottom: calc(var(--title-bottom) + var(--party-clearance));
  }
  .episode-title .landing .home { padding-bottom: 7rem; }
  /* The party box, on the title and through loading (lobby.ts moves it to the
     body for the load and keeps db-framed until play begins): one look, one place,
     which is the bottom right corner, or on a narrow window the bottom left (below). */
  .db-lobby.db-framed {
    --title-bottom: max(.75rem, env(safe-area-inset-bottom));
    position: absolute; right: max(.75rem, env(safe-area-inset-right));
    bottom: var(--title-bottom);
    width: min(16rem, calc(50vw - 1rem)); box-sizing: border-box;
    z-index: 2; max-height: 33vh; overflow: auto;
    margin: 0; padding: .35rem .5rem .35rem 1.1rem;
    background: linear-gradient(270deg, #0c0f1188, #0c0f1100);
    border: none; border-right: 2px solid #ede4cc59; box-shadow: none;
    font: .78rem/1.3 ui-monospace, monospace;
  }
  /* A wide window's title has the room for an invite link and Leave party whole, where a third of its height has not. */
  @media (min-width: 900px) and (min-height: 600px) {
    .episode-title > .db-lobby.db-framed { max-height: max(33vh, 17.25rem); }
  }
  .db-lobby.db-framed p { font: inherit; }
  .db-lobby.db-framed .db-roster { font: inherit; }
  /* Loading included, it stays in its corner, over the loading screen (40, landing.ts). */
  body > .db-lobby.db-framed { position: fixed; z-index: 60; }
  /* Narrower than this the tokens line would share the row of the warning and the party box, so both stand 24 px higher, through
     loading too. Where the loading screen's progress lines would run under the box, they stand above it; --party-height is the box's
     own height (lobby.ts). */
  @media (max-width: 719px) {
    .episode-title, .db-lobby.db-framed { --title-bottom: calc(36px + env(safe-area-inset-bottom, 0px)); }
    body.opening-up:has(> .db-lobby.db-framed) .opening-readout {
      bottom: calc(36px + env(safe-area-inset-bottom, 0px) + var(--party-height, 0px) + 1rem);
    }
  }
  .episode-title:has(.show-settings, .show-credits) > .db-lobby { visibility: hidden; }
  html.downbelow body:has(.episode-title:not([hidden]):not(.leaving)) .mute { z-index: 10001; }
  .episode-title.leaving { background: transparent; pointer-events: none; }
  .episode-title.live-title { background: transparent; }
  @media (max-height: 600px) {
    .episode-title .landing h1 .title-name { font-size: clamp(1.55rem, 7.5vh, 4.5rem); }
    .episode-title .landing .home .controls { margin-top: .7rem; }
    .episode-title .landing .home { padding-bottom: 1rem; }
  }
  @media (max-width: 599px) {
    .episode-title { --party-clearance: calc(var(--roster-height, 0px) + 10px); }
    .episode-title .landing .panel.home { padding-bottom: calc(6rem + var(--party-clearance)); }
    .episode-title .landing .panel { padding-top: calc(var(--title-top) + 1.5rem); }
    /* The box stands in the warning's column, with its width, edge and line. */
    .db-lobby.db-framed {
      right: auto; left: max(.75rem, env(safe-area-inset-left)); width: min(17rem, calc(100vw - 1.5rem));
      padding: .35rem 1.1rem .35rem .5rem; background: linear-gradient(90deg, #0c0f1188, #0c0f1100);
      border-left: 2px solid #ede4cc59; border-right: none;
    }
  }
  /* A short window nearly 600 px wide: the warning keeps to the corner beside the buttons (landing.ts), and the box to its width. */
  @media (min-width: 560px) and (max-width: 599px) and (max-height: 560px) {
    .db-lobby.db-framed { width: var(--warning-width); }
  }
  /* A low, wide window (a phone on its side): the box keeps to the corner beside the buttons, whose words are longer in some
     languages. */
  @media (min-width: 600px) and (max-height: 480px) {
    .db-lobby.db-framed { width: min(16rem, calc(50vw - 6.5rem)); }
  }
  /* In play the party box has no Leave button. On touch it is given a top edge only: screens.css's bottom
     holds too, and the box, aligned to its end, stands in the bottom right corner. */
  html.downbelow body > .db-hud .db-detail { display: none; }
  @media (pointer: coarse) {
    html.downbelow body > .db-lobby.db-hud { top: max(4rem,env(safe-area-inset-top)); }
  }
  /* On short phones let the controls and warning scroll above the party. A title with a party box has with-lobby (lobby.ts), for good:
     the rules keyed on it must hold while the title fades, when New Game has already taken the box out of it. */
  @media (max-width: 599px) and (max-height: 729px) {
    .episode-title.with-lobby .landing .panel.home {
      bottom: calc(var(--title-bottom) + var(--party-clearance));
      padding-bottom: 0;
      gap: .4rem;
    }
    .episode-title .landing .panel.home .episode-heading { order: -2; }
    .episode-title .landing .panel.home .controls { order: -1; gap: .35rem; margin-top: .35rem; }
    .episode-title .landing .panel.home .controls > button:first-child { margin-top: .15rem; }
    .episode-title .landing .panel.home .flashing { position: static; flex-shrink: 0; }
  }
  @media (max-height: 600px) and (max-width: 599px) {
    .episode-title .landing .panel.home { padding-bottom: calc(1rem + var(--party-clearance)); }
    .episode-title .landing .panel.home .flashing { position: static; margin-top: .8rem; }
    .episode-title .landing .panel.home .controls { order: -1; }
    .episode-title .landing .panel.home .episode-heading { order: -2; }
    .episode-title .landing .panel.home .controls > button:first-child { margin-top: .3rem; }
  }
  /* A tall phone. Without a party box the name keeps its old place where that is clear of the sound button (its foot 112 px
     down), and else the series line is held 6 px under it, not as far down as the title page's taller red name wants. */
  @media (max-width: 599px) and (min-height: 730px) {
    .episode-title .landing .panel.home::before {
      min-height: calc(118px + env(safe-area-inset-top, 0px) - max(.75rem, env(safe-area-inset-top)) - 2.25rem);
    }
    /* With a party box, which keeps its third of the height and never less than an invite link and Leave party take: the warning
       stands in the panel's flow, at its foot, 10 px over the box, and scrolls there once the box has grown. The panel begins under
       the sound button, so that what scrolls is cut there; its series line is 6 px under the button, and lower on a phone with
       height to spare. Loading keeps the box's own third. */
    .episode-title > .db-lobby.db-framed { max-height: max(33vh, 17.25rem); }
    .episode-title.with-lobby .landing .panel.home {
      top: calc(112px + env(safe-area-inset-top, 0px)); bottom: calc(var(--title-bottom) + var(--party-clearance));
      padding: max(6px, 25vh - 13rem) .5rem 0;
    }
    .episode-title.with-lobby .landing .panel.home::before,
    .episode-title.with-lobby .landing .panel.home::after { display: none; }
    .episode-title.with-lobby .landing .panel.home .flashing {
      position: static; flex: none; order: 1; align-self: flex-start; margin: auto 0 0 .25rem;
    }
  }
  /* A short phone: the series line stands 8 px under the sound button. */
  @media (max-width: 599px) and (min-height: 481px) and (max-height: 729px) {
    .episode-title.with-lobby .landing .panel.home { padding-top: .375rem; }
  }
  /* A narrow window up to 640 px tall, a phone with its browser's bars showing among them: a smaller name (7.5vh, above, is larger
     there than a taller phone's name) and closer spacing, the party box's and the warning's own included, so that the warning is
     whole above the party box. Up to 640 and not only 600: the longer German words are cut until then. The box keeps this through
     loading. */
  @media (max-width: 599px) and (max-height: 640px) {
    .episode-title .landing h1 { margin-bottom: 0; }
    .episode-title .landing h1 .title-lead { font-size: .9rem; }
    .episode-title .landing h1 .title-name { font-size: 1.55rem; }
    .episode-title .landing .episode-series { margin-bottom: .05rem; }
    .episode-title.with-lobby .landing .panel.home { gap: .15rem; padding-top: .375rem; }
    .episode-title .landing .panel.home::before,
    .episode-title .landing .panel.home::after { display: none; }
    .episode-title .landing .panel.home .controls { margin-top: 0; gap: .2rem; }
    .episode-title .landing .panel.home .controls > button:first-child { margin-top: 0; }
    .episode-title .landing .panel.home .flashing { margin-top: auto; padding-block: .15rem; }
    /* No room is left for a ring outside the buttons: at the box's edge it would be cut. */
    .db-lobby.db-framed { padding-block: 0; }
    .db-lobby.db-framed button:focus-visible { outline-offset: -2px; }
    .db-lobby.db-framed .db-roster .head { margin-bottom: 0; }
  }
  /* A low window: the series line closes up, so that the last button stays above the tokens line. */
  @media (max-height: 480px) {
    .episode-title .landing .episode-series { margin-bottom: .35rem; }
  }
  /* A phone on its side, under 600 px: the warning and the party box stand in their column beside the buttons, not under them, between
     the sound button and the tokens line. The box keeps its head, with Invite, and scrolls for the rest; a warning longer than the
     room scrolls too. A party, or a join that failed, has more to show: then the box takes the column, and the warning keeps
     3.5rem of it to scroll in; the column is narrow enough there to stand beside the longer German and Russian buttons. */
  @media (min-width: 560px) and (max-width: 599px) and (max-height: 480px) {
    .episode-title { --warning-width: min(17rem, calc(50vw - 6.5rem)); }
    .episode-title.with-lobby .landing .panel.home { bottom: 0; padding-bottom: 2.75rem; }
    .episode-title .landing .panel.home .flashing {
      position: absolute; margin: 0; overflow-y: auto;
      max-height: calc(100% - 112px - env(safe-area-inset-top, 0px) - var(--title-bottom) - var(--party-clearance));
    }
    .episode-title > .db-lobby.db-framed { max-height: 3.5rem; }
    .episode-title > .db-lobby.db-framed:has(.db-detail > *) {
      max-height: max(3.5rem, 100% - 112px - env(safe-area-inset-top, 0px) - var(--title-bottom) - 3.5rem - 10px);
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .episode-title:not(.leaving) { animation: episode-title-in 240ms ease-out both; }
    @keyframes episode-title-in { from { opacity: 0; } to { opacity: 1; } }
  }
`;

export function installTitleLayout() {
  if (document.getElementById("episode-title-layout")) return;
  const style = document.createElement("style");
  style.id = "episode-title-layout";
  style.textContent = LANDING_STYLE.replaceAll("body .roster", ".db-framed .roster") + EPISODE_TITLE_STYLE;
  document.head.append(style);
}

export function donationLink(page: string) {
  const origin = import.meta.env.VITE_DONATIONS_ORIGIN || "https://donate.csarko.sh";
  return tokensLink(new URL(page, origin).href);
}

export function titlePanels(landing: HTMLElement, home: HTMLElement, settings: HTMLElement, credits: HTMLElement) {
  return (panel: "home" | "settings" | "credits") => {
    landing.classList.toggle("show-settings", panel === "settings");
    landing.classList.toggle("show-credits", panel === "credits");
    home.inert = panel !== "home";
    settings.inert = panel !== "settings";
    credits.inert = panel !== "credits";
  };
}

/** Retire the title controls as the opening takes over the picture. */
export function fadeTitle(root: HTMLElement, finish: () => void): () => void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    finish();
    return () => undefined;
  }
  root.classList.add("leaving");
  root.inert = true;
  let cancelled = false;
  const fade = root.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: READOUT_OUT_MS, easing: "ease-out", fill: "forwards",
  });
  void fade.finished.then(() => {
    if (!cancelled) finish();
    fade.cancel();
  }, () => undefined);
  return () => {
    cancelled = true;
    fade.cancel();
    root.classList.remove("leaving");
    root.inert = false;
  };
}
