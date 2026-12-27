/** The title page, in Day Hike's visual language: the same dark ground, type and button slabs. */
import { TITLE_CREAM, TITLE_RED } from "./titleColours.js";

export { TITLE_CREAM, TITLE_RED };

/** The warning's amber: a caution sign's, which the title page uses for nothing else. */
export const WARNING_AMBER = "#e2ac45";
/** The amber of the warning's edge line, let through to the film. */
export const WARNING_LINE = "rgba(226, 172, 69, 0.55)";

/** The page's stylesheet, exported so a test can read it without a DOM. */
export const LANDING_STYLE = `
  .landing {
    /* The positioning context for the panels below; they carry the layout and the scrolling,
       because each panel is the box that holds the content a short viewport has to scroll. */
    position: relative; height: 100%;
    /* A soft vignette over the still and the film behind it (and over the flat #101014 where there
       is none), darkening towards the edges so the buttons keep their contrast over a bright frame. */
    z-index: 1;
    background: radial-gradient(
      ellipse at center,
      rgba(16, 16, 20, 0.35) 0%,
      rgba(16, 16, 20, 0.78) 100%
    );
    font-family: ui-monospace, monospace; color: #fff;

    /* The title's cream, which every control on this screen is drawn in. */
    --btn-sheen: linear-gradient(rgba(245, 238, 221, 0.16), rgba(237, 228, 204, 0));
    --btn-fill: rgba(237, 228, 204, 0.10);
    --btn-fill-lit: rgba(241, 233, 212, 0.20);
    --btn-fill-hit: rgba(246, 240, 225, 0.32);
    --btn-edge: rgba(237, 228, 204, 0.30);
    --btn-edge-lit: rgba(241, 233, 212, 0.58);
    --btn-rim: inset 0 1px 0 rgba(245, 238, 221, 0.30);
    --btn-bloom: rgba(237, 228, 204, 0.24);
    /* The filled slab every button is: the title's cream itself, lighter under the pointer and the press. */
    --btn-solid: rgb(237, 228, 204);
    --btn-solid-lit: rgb(246, 239, 221);
    --btn-solid-hit: rgb(251, 247, 236);
    /* The dark slab the secondary buttons are: Play's label colour, lifted a step under the pointer and the press. */
    --btn-dark: rgb(12, 15, 17);
    --btn-dark-lit: rgb(30, 31, 32);
    --btn-dark-hit: rgb(44, 44, 42);
  }
  /* The film and its still cover the page behind the title, centred and cropped, never stretched.
     The still fades out (class gone) once the film can play through. */
  .landing-loop, .landing-bg {
    position: fixed; inset: 0; width: 100%; height: 100%; z-index: 0;
    object-fit: cover; object-position: center; pointer-events: none;
  }
  .landing-bg { transition: opacity 0.6s ease; }
  .landing-bg.gone { opacity: 0; }
  /* Three panels in the same box: home slides out to the left as a panel slides in from the
     right, and back reverses it. All are absolutely positioned so the swap never shifts layout. */
  /* Each panel scrolls itself. index.html hides the document's overflow, so a viewport too short
     for a panel's content (a phone held sideways) would clip it with nothing to scroll. A panel is
     exactly one viewport tall (inset: 0 on a full-height parent) and takes the overflow, and the
     safe keyword keeps the centred layout wherever there is room while falling back to flex-start
     when there is not, so the top stays reachable rather than scrolled off. */
  .landing .panel {
    position: absolute; inset: 0;
    display: flex; flex-direction: column; align-items: center;
    justify-content: safe center; gap: 0.75rem;
    overflow-y: auto; box-sizing: border-box; padding: 1rem 0;
    transition: opacity 240ms ease-out, transform 240ms ease-out;
  }
  /* The home panel holds two groups, the title and the controls under it at the panel's gap. The title stands a quarter of the free
     height down (where space-around between the two groups put it) and the rest of the free height is below the controls: the two
     spacers share it one to three. Where the panel is too short for them, the spacers shrink to nothing and the panel scrolls. */
  .landing .panel.home { justify-content: flex-start; }
  .landing .panel.home::before { content: ""; flex: 1 1 0; }
  .landing .panel.home::after { content: ""; flex: 3 1 0; }
  /* The controls stand 4rem under the title: 2rem of their own, the panel's 0.75rem gap and Play's 1.25rem. */
  /* The warning's width, which the party box under it takes on a narrow window. A short, wide window (a phone held sideways) has
     only what is left of the corner beside the buttons. */
  body { --warning-width: min(17rem, calc(100vw - 1.5rem)); }
  @media (max-height: 560px) and (min-width: 560px) { body { --warning-width: min(17rem, calc(50vw - 5.5rem)); } }
  /* The warning, small in the bottom left corner of the title panel, off the film's skyline and streets: the sign in the margin beside
     its words, an amber line down the left edge. It stands before Play in the page, for the keyboard and a screen reader. The panel is a
     faint shade that thins to nothing at its right, so it sits in the film, and the letters carry a shadow so they read over any frame. */
  .landing .flashing {
    position: absolute; left: 0.75rem; bottom: 0.75rem;
    box-sizing: border-box; width: fit-content; max-width: var(--warning-width);
    padding: 0.35rem 1.1rem 0.3rem 0.5rem; display: flex; gap: 0.45rem; align-items: flex-start;
    background: linear-gradient(90deg, rgba(12, 15, 17, 0.38), rgba(12, 15, 17, 0.26) 65%, rgba(12, 15, 17, 0)); border-left: 2px solid ${WARNING_LINE};
    color: rgba(237, 228, 204, 0.82); font-size: 0.68rem; line-height: 1.3; text-align: left;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9), 0 0 8px rgba(0, 0, 0, 0.6);
  }
  .landing .flashing .sign { flex: none; opacity: 0.85; color: ${WARNING_AMBER}; font-size: 0.95rem; line-height: 1; }
  .landing .flashing h2 { margin: 0; font-size: 0.68rem; letter-spacing: 0.12em; text-transform: uppercase; color: ${WARNING_AMBER}; }
  .landing .flashing p { margin: 0; max-width: none; text-align: left; color: inherit; text-wrap: pretty; }
  .landing .flashing label { display: flex; gap: 0.4rem; align-items: center; min-height: 1.5rem; cursor: pointer; }
  .landing .flashing input { flex: none; width: 0.8rem; height: 0.8rem; margin: 0; color-scheme: dark; accent-color: ${WARNING_AMBER}; opacity: 0.75; cursor: pointer; }
  .landing .flashing input:focus-visible { outline: 2px solid #fff; outline-offset: 3px; opacity: 1; }
  /* The party box (the engine's roster, on the page's body, where the build has a server) over the title page: small, and soft as the
     warning is, in the opposite corner: no frame, a faint shade that thins to nothing leftwards, a cream line down its right edge. These
     rules are the title page's stylesheet, so the game's own looks of it (map/partyLook.ts) are not touched. */
  body .roster {
    right: 0.75rem; left: auto; bottom: 0.75rem; min-width: 11rem; max-width: 15rem; padding: 0.35rem 0.5rem 0.35rem 1.1rem;
    font-size: 0.68rem; line-height: 1.3; color: rgba(237, 228, 204, 0.82);
    background: linear-gradient(270deg, rgba(12, 15, 17, 0.38), rgba(12, 15, 17, 0.26) 65%, rgba(12, 15, 17, 0));
    border: none; border-right: 2px solid rgba(237, 228, 204, 0.35); border-radius: 0; box-shadow: none; backdrop-filter: none;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9), 0 0 8px rgba(0, 0, 0, 0.6);
  }
  body .roster .head { margin-bottom: 0.15rem; font-size: 0.62rem; color: rgba(237, 228, 204, 0.75); }
  body .roster button {
    font-size: 0.62rem; padding: 0.1rem 0.45rem; min-height: 1.5rem; text-shadow: none; box-shadow: none; color: rgb(237, 228, 204);
    background-image: none; background-color: rgba(237, 228, 204, 0.12); border-color: rgba(237, 228, 204, 0.3);
  }
  body .roster button:hover:not([disabled]), body .roster button:active:not([disabled]) { background-color: rgba(237, 228, 204, 0.24); border-color: rgba(237, 228, 204, 0.58); box-shadow: none; }
  /* Invite is words alone, underlined so it still reads as something to press; its box stays, unseen, for a finger. */
  body .roster button.create, body .roster button.create:hover:not([disabled]), body .roster button.create:active:not([disabled]) {
    background: none; border-color: transparent; padding-left: 0.2rem; padding-right: 0.2rem; color: rgba(237, 228, 204, 0.82);
    text-decoration: underline; text-decoration-color: rgba(237, 228, 204, 0.35); text-underline-offset: 0.25em; text-shadow: inherit;
  }
  body .roster button.create:hover:not([disabled]), body .roster button.create:active:not([disabled]) { color: rgb(246, 239, 221); text-decoration-color: currentColor; }
  body .roster li { padding: 0.05rem 0.2rem; gap: 0.35rem; }
  body .roster li.self { background: rgba(237, 228, 204, 0.07); }
  body .roster .invite { margin-bottom: 0.2rem; gap: 0.25rem; }
  body .roster .invite input { font-size: 0.62rem; }
  body .roster .bar, body .roster .stalled { margin-bottom: 0.2rem; }
  /* A narrow window: the two stand in one column at the left, the warning above the party box, their lines one under the other. */
  @media (max-width: 599px) {
    .landing .flashing { width: var(--warning-width); bottom: calc(var(--roster-height, 0px) + 0.75rem + 10px); }
    /* The page's own box alone: an episode's box stands in a frame of its own width. */
    body > .roster { box-sizing: border-box; width: var(--warning-width); min-width: 0; max-width: none; }
    body .roster {
      left: 0.75rem; right: auto; padding: 0.35rem 1.1rem 0.35rem 0.5rem; border-right: none; border-left: 2px solid rgba(237, 228, 204, 0.35);
      background: linear-gradient(90deg, rgba(12, 15, 17, 0.38), rgba(12, 15, 17, 0.26) 65%, rgba(12, 15, 17, 0));
    }
    body .roster li { padding-left: 0; }
  }
  .landing .home .controls { display: flex; flex-direction: column; align-items: center; gap: 0.75rem; margin-top: 2rem; }
  .landing .panel.home { opacity: 1; transform: translateX(0); }
  .landing.show-credits .panel.home, .landing.show-settings .panel.home {
    opacity: 0; transform: translateX(-24px); pointer-events: none;
  }
  .landing .panel.credits, .landing .panel.settings {
    opacity: 0; transform: translateX(24px); pointer-events: none;
  }
  .landing.show-credits .panel.credits, .landing.show-settings .panel.settings {
    opacity: 1; transform: translateX(0); pointer-events: auto;
  }
  .landing .panel.credits h2, .landing .panel.settings h2 {
    margin: 0; font-size: 1.4rem; letter-spacing: 0.1em; text-transform: uppercase;
  }
  /* The credits list scrolls, and shows part of itself at a time. The soft fade at the bottom edge
     reads as "this continues"; the trailing padding is what it eats when the list is scrolled to
     its end, so the last credit is never the thing being faded out. */
  .landing ul.credits {
    list-style: none; margin: 0; padding: 0 1rem 1.5rem; max-width: 40rem; max-height: 60vh;
    overflow-y: auto; font-size: 0.85rem; line-height: 1.6; color: rgba(255, 255, 255, 0.75);
    scrollbar-width: thin; scrollbar-gutter: stable;
    scrollbar-color: rgba(255, 255, 255, 0.35) transparent;
    -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 1.5rem), transparent 100%);
    mask-image: linear-gradient(to bottom, #000 calc(100% - 1.5rem), transparent 100%);
  }
  .landing ul.credits a { color: rgba(255, 255, 255, 0.9); text-decoration: underline; text-underline-offset: 0.2em; }
  /* The list is a tab stop (the engine's credits screen sets tabIndex) so it can be scrolled from
     the keyboard; that stop has to be visible when it is reached. */
  .landing ul.credits:focus-visible { outline: 1px solid rgba(255, 255, 255, 0.5); outline-offset: 4px; }
  /* Secondary: a dark slab with a cream label and a faint cream edge, so Play is the only light
     shape on the screen; it lightens under the pointer and the press. */
  .landing button.secondary {
    margin-top: 0.25rem; padding: 0.4rem 1.25rem; font-size: 0.85rem; color: ${TITLE_CREAM};
    background-image: none; background-color: var(--btn-dark);
    border-color: var(--btn-edge);
    box-shadow: var(--btn-rim), 0 0 0 rgba(237, 228, 204, 0);
  }
  .landing button.secondary:hover:not(:disabled) {
    background-color: var(--btn-dark-lit); border-color: var(--btn-edge-lit);
    box-shadow: var(--btn-rim), 0 0 14px var(--btn-bloom);
  }
  .landing button.secondary:active:not(:disabled) {
    background-color: var(--btn-dark-hit); border-color: var(--btn-edge-lit);
    box-shadow: var(--btn-rim), 0 0 6px var(--btn-bloom);
  }
  /* The title in two parts, set as a horror poster's headline is: the heaviest wide sans there is
     on the machine (Arial Black on macOS and Windows; elsewhere the heaviest sans), italic, in
     capitals, letter-spaced tight and leaded tighter, in one saturated red. The lead is smaller and
     on one line above the name. No font is fetched for it: nothing is loaded before Play but the
     title's still and film. */
  .landing h1 {
    margin: 0 0 0.25rem; display: flex; flex-direction: column; align-items: center;
    font-family: "Arial Black", "Helvetica Neue", Arial, sans-serif;
    font-weight: 900; font-style: italic; line-height: 0.88; color: ${TITLE_RED};
    text-align: center; text-transform: uppercase;
    /* The stretched letters' boxes reach past the heading: a press there is meant for the button under it. */
    pointer-events: none;
  }
  .landing h1 .title-lead {
    font-size: clamp(1.1rem, 3vw, 2rem); letter-spacing: -0.03em; white-space: nowrap;
  }
  /* The name is drawn tall: stretched 2 times by a transform, which leaves its layout box as it
     was, so its margins give the stretch its room, (2 - 1) / 2 of its 0.88em line above and below. */
  .landing h1 .title-name {
    display: block; margin: 0.44em 0; font-size: clamp(2.6rem, 9vw, 6rem);
    letter-spacing: -0.05em; overflow-wrap: anywhere;
    transform: scaleY(2); transform-origin: center;
  }
  .landing p {
    margin: 0; max-width: 32rem; text-align: center;
    /* Alpha lives in the colour rather than in the opacity property, so a parent opacity does not cap what is inside it. */
    color: rgba(255, 255, 255, 0.62);
    /* Display copy: balance the rag rather than filling line one greedily. */
    text-wrap: balance;
  }
  /* The primary button: filled with the subtitle's colour, held below its alpha, so the slab does
     not outshout the title. The label takes the page's ground colour to stay legible on it, and
     the border matches the fill so the shape reads as a slab rather than an outline with
     something inside. The rim-light along its top edge is what stops a flat slab reading as a
     sticker. */
  .landing button {
    margin-top: 1.25rem; padding: 0.6rem 2rem; font: inherit; font-size: 1rem;
    cursor: pointer; color: #0c0f11;
    /* The title's vocabulary, carried down onto the controls. */
    letter-spacing: 0.12em; text-transform: uppercase;
    /* A fixed gradient over an animated flat colour: only background-color moves between states,
       which interpolates cleanly and costs nothing, while the sheen keeps the slab from reading as
       a flat wash. */
    background-image: linear-gradient(rgba(255, 255, 255, 0.20), rgba(237, 228, 204, 0));
    background-color: var(--btn-solid);
    border: 1px solid var(--btn-solid); border-radius: 4px;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45), 0 0 0 rgba(237, 228, 204, 0);
    transition:
      background-color 160ms ease-out, border-color 160ms ease-out,
      box-shadow 160ms ease-out, transform 160ms ease-out;
  }
  .landing button:hover:not(:disabled) {
    background-color: var(--btn-solid-lit); border-color: var(--btn-solid-lit);
    /* Mist-light caught on the slab: a pale bloom. */
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.5), 0 0 22px var(--btn-bloom);
    transform: translateY(-1px);
  }
  /* A finger gets no hover: the press itself has to show, and so does the wait that follows it.
     Faster than the rise, so the press reads as mechanical rather than soft. */
  .landing button:active:not(:disabled) {
    background-color: var(--btn-solid-hit); border-color: var(--btn-solid-hit);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.5), 0 0 8px var(--btn-bloom);
    transform: translateY(1px);
    transition-duration: 70ms;
  }
  /* Every control here is keyboard-reachable and shows focus. */
  .landing button:focus-visible { outline: 2px solid var(--btn-edge-lit); outline-offset: 3px; }
  .landing button:disabled {
    cursor: default; color: rgba(12, 15, 17, 0.7);
    background-color: rgba(237, 228, 204, 0.45); border-color: rgba(237, 228, 204, 0.45);
    box-shadow: none; transform: none;
  }
  /* Sits below the button rules on purpose: a media query carries no extra specificity, so these
     overrides win on source order alone. */
  @media (prefers-reduced-motion: reduce) {
    .landing .panel { transition: none; }
    /* Colour still moves under the pointer; the slab no longer does. */
    .landing button:hover:not(:disabled), .landing button:active:not(:disabled) { transform: none; }
  }
  /* New Game under Resume: a full-size slab, dark with a cream label and edge, so the light
     slab above it stays the one action the eye goes to. Close under the slab above it. */
  .landing button.second {
    margin-top: 0; color: ${TITLE_CREAM};
    background-image: none; background-color: var(--btn-dark); border-color: var(--btn-edge-lit);
    box-shadow: var(--btn-rim), 0 0 0 rgba(237, 228, 204, 0);
  }
  .landing button.second:hover:not(:disabled) {
    background-color: var(--btn-dark-lit); border-color: var(--btn-edge-lit);
    box-shadow: var(--btn-rim), 0 0 14px var(--btn-bloom);
  }
  .landing button.second:active:not(:disabled) {
    background-color: var(--btn-dark-hit); border-color: var(--btn-edge-lit);
    box-shadow: var(--btn-rim), 0 0 6px var(--btn-bloom);
  }
  /* A follower's wait, in Play's place. Settings follows Play (or the wait) as Credits follows Settings. */
  .landing .waiting { margin-top: 1.25rem; }
  /* Phone widths: the title, copy and buttons scale to a 400 px screen with 16 px gutters and
     nothing wider than the viewport. */
  @media (max-width: 480px) {
    /* The roster is a fixed full-width panel at the bottom here (the engine's roster), and
       publishes its height; leaving that much room keeps every panel's last control (Back, the
       last credit) above it however big the party. */
    .landing .panel { padding: 1rem 1rem calc(var(--roster-height, 0px) + 1.5rem + 1.0625rem + 0.5rem); gap: 0.6rem; }
    /* The title keeps its size on a narrow screen: the home panel's sides are half the other panels', and the name runs nearly
       from edge to edge (its width is about 8.4 of its size: 11.25vw leaves about 5 % of the width spare). */
    .landing .panel.home { padding-left: 0.5rem; padding-right: 0.5rem; }
    .landing h1 .title-lead { font-size: clamp(0.9rem, 5.3vw, 1.5rem); }
    .landing h1 .title-name { font-size: clamp(2rem, 11.25vw, 3.6rem); }
    .landing p { font-size: 0.85rem; max-width: 100%; }
    .landing button { width: 100%; max-width: 20rem; margin-top: 0.75rem; }
    .landing button.secondary { width: auto; }
  }
  /* A title with its corners (titleCorners.ts): Games at the top left, the sound button under it down to 112 px, the account's circle at
     the top right. Narrower than 760 px the name reaches under the sound button, so there it starts below it. */
  @media (max-width: 759px) and (min-height: 481px) {
    .landing:has(> .games-link) .panel.home::before { min-height: calc(5.5rem + env(safe-area-inset-top, 0px)); }
  }
  /* A short phone: the panel itself begins under the sound button, so that what scrolls is cut there, and ends over the party box. The
     warning takes its place in the flow at the foot of it, and the controls close up. */
  @media (max-width: 599px) and (min-height: 481px) and (max-height: 729px) {
    .landing:has(> .games-link) .panel.home {
      top: calc(112px + env(safe-area-inset-top, 0px)); bottom: calc(var(--roster-height, 0px) + 0.75rem + 10px);
      padding: 0.25rem 0.5rem 0; gap: 0.4rem;
    }
    .landing:has(> .games-link) .panel.home::before { min-height: 0; }
    .landing:has(> .games-link) .panel.home .flashing { position: static; flex: none; order: 1; align-self: flex-start; margin-left: 0.25rem; }
    .landing:has(> .games-link) .home .controls { margin-top: 0.25rem; gap: 0.4rem; }
    .landing:has(> .games-link) .home .controls > button { margin-top: 0; }
  }
  /* A short window a little wider than a phone: the name still spans it, so the panel begins under the sound button here too, and closes
     up so that it need not scroll. */
  @media (min-width: 600px) and (max-width: 759px) and (min-height: 481px) and (max-height: 560px) {
    .landing:has(> .games-link) .panel.home { top: calc(112px + env(safe-area-inset-top, 0px)); padding: 0.25rem 0 0.5rem; gap: 0.4rem; }
    .landing:has(> .games-link) .panel.home::before { min-height: 0; }
    .landing:has(> .games-link) .home .controls { margin-top: 0.25rem; gap: 0.4rem; }
    .landing:has(> .games-link) .home .controls > button { margin-top: 0; }
    /* The controls stand higher for it, beside the party box: the box keeps to its side of them. */
    body:has(.landing > .games-link) > .roster { box-sizing: border-box; min-width: 0; max-width: var(--warning-width); }
  }
  /* A low window (a phone held sideways): the name is as small as lets it stand between the corners and leaves the buttons their room. */
  @media (max-height: 480px) {
    .landing:has(> .games-link) .panel.home { gap: 0.5rem; padding-top: 0.5rem; padding-bottom: 0.5rem; }
    .landing:has(> .games-link) h1 .title-lead { font-size: min(2rem, 3vw, 7vh); }
    /* 244 px: the wider corner and a little air, on both sides. The name is about 8.4 times its size wide. */
    .landing:has(> .games-link) h1 .title-name { font-size: min(6rem, 14vh, calc((100vw - 244px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)) / 8.4)); }
    .landing:has(> .games-link) .home .controls { margin-top: 0.25rem; gap: 0.35rem; }
    .landing:has(> .games-link) .home .controls > button { margin-top: 0; padding-top: 0.35rem; padding-bottom: 0.35rem; }
  }
  /* A low, narrow window has the warning and the party box in one column under the sound button (its foot 112 px down) and the name,
     which reaches over the column: the box takes what the warning leaves there and scrolls, so that neither climbs into them as the party
     grows. watchColumn (below) says how tall the warning is and where the name ends. */
  @media (max-width: 599px) and (max-height: 480px) {
    body:has(.landing > .games-link) > .roster {
      max-height: calc(100% - max(112px + env(safe-area-inset-top, 0px), var(--title-foot, 0px)) - var(--warning-height, 8rem) - 10px - 0.75rem - 4px);
      overflow-y: auto;
    }
  }
  /* A wider low window has the box alone in the right corner, under the account's circle and the name: grown, it scrolls there too, and
     keeps to what is left of the corner beside the buttons. */
  @media (min-width: 600px) and (max-height: 480px) {
    body:has(.landing > .games-link) > .roster {
      box-sizing: border-box; min-width: 0; max-width: min(17rem, calc(50vw - 7rem)); overflow-y: auto;
      max-height: calc(100% - max(58px + env(safe-area-inset-top, 0px), var(--title-foot, 0px)) - 0.75rem - 4px);
    }
  }
  /* A low window too narrow for the party box to stand beside Settings and Credits: they end over it. (Narrower than 481 px every
     panel's foot already leaves it room.) */
  @media (min-width: 481px) and (max-width: 599px) and (max-height: 480px) {
    .landing:has(> .games-link) .panel:is(.settings, .credits) { bottom: calc(var(--roster-height, 0px) + 0.75rem); }
  }
`;

/**
 * The opening's stylesheet (`opening/opening.ts`): the footage over the page, and the readout as style A, film
 * captions: typewritten lines at the bottom left in the title's cream, the current step marked by a small light in
 * the title's red, one 2 px bar under them for the whole load. The opening carries it in its own overlay, which
 * outlives the title page's stylesheet. Opacity is all the opening animates (its fades are transitions set inline),
 * and the bar moves by a scale, never by its width, so neither costs a layout while the world is built.
 */
export const OPENING_STYLE = `
  .opening {
    position: fixed; inset: 0; z-index: 40; overflow: hidden; background: #000;
  }
  .opening .opening-layer { position: absolute; inset: 0; opacity: 0; }
  /* The page's party box is under the loading screen, unseen: nor does the keyboard reach it there. The class goes as the dissolve
     begins, so the box comes back into view with the game. */
  body.opening-up > .roster { visibility: hidden; }
  /* The loading screen's two buttons, in Material Design's motion: each comes in decelerating (300 ms) and goes accelerating (200 ms).
     Back stands at the top left, above the page's mute, which moves down for it (chrome.ts). */
  .opening-back {
    position: absolute; z-index: 1; pointer-events: auto; touch-action: manipulation;
    top: calc(14px + env(safe-area-inset-top, 0px)); left: calc(14px + env(safe-area-inset-left, 0px));
    display: grid; place-items: center; width: 44px; height: 44px; padding: 0;
    color: #fff; background: rgba(16, 16, 20, 0.72); border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 50%;
    backdrop-filter: blur(4px); cursor: pointer;
    animation: opening-back-in 300ms cubic-bezier(0.05, 0.7, 0.1, 1) both;
    transition: opacity 200ms cubic-bezier(0.3, 0, 0.8, 0.15), transform 200ms cubic-bezier(0.3, 0, 0.8, 0.15), background 80ms ease-out;
  }
  .opening-back .chevron { width: 9px; height: 9px; margin-left: 4px; border: solid currentColor; border-width: 0 0 2px 2px; transform: rotate(45deg); }
  .opening-back:hover { background: rgba(48, 48, 56, 0.85); }
  .opening.started .opening-back { animation: none; opacity: 0; transform: translateY(-12px); }
  .opening-start {
    position: absolute; z-index: 1; left: 50%; top: 50%; translate: -50% -50%; white-space: nowrap; cursor: pointer;
    padding: 0.85rem 1.9rem; border: 2px solid ${TITLE_RED}; border-radius: 3px; background: rgba(10, 8, 8, 0.78); color: ${TITLE_CREAM};
    font: 900 italic 1.25rem/1 "Arial Black", "Helvetica Neue", Arial, sans-serif; letter-spacing: 0.02em; text-transform: uppercase;
    animation: opening-start-in 300ms cubic-bezier(0.05, 0.7, 0.1, 1) both;
    transition: background 100ms cubic-bezier(0.2, 0, 0, 1), box-shadow 100ms cubic-bezier(0.2, 0, 0, 1), opacity 200ms cubic-bezier(0.3, 0, 0.8, 0.15);
  }
  .opening-start:hover, .opening-start:focus-visible { background: ${TITLE_RED}; box-shadow: 0 0 24px rgba(188, 7, 8, 0.6); }
  .opening-start:focus-visible, .opening-back:focus-visible { outline: 2px solid ${TITLE_CREAM}; outline-offset: 3px; }
  .opening.started .opening-start { animation: none; opacity: 0; }
  @keyframes opening-back-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  @keyframes opening-start-in { from { opacity: 0; scale: 0.92; } to { opacity: 1; scale: 1; } }
  @media (prefers-reduced-motion: reduce) {
    @keyframes opening-back-in { from { opacity: 0; } to { opacity: 1; } }
    @keyframes opening-start-in { from { opacity: 0; } to { opacity: 1; } }
    .opening.started .opening-back { transform: none; }
  }
  .opening .opening-layer > video, .opening .opening-layer > img {
    position: absolute; inset: 0; width: 100%; height: 100%; z-index: 0;
    object-fit: cover; object-position: center; pointer-events: none;
  }
  .opening-readout {
    position: absolute; left: clamp(16px, 4vw, 3rem); bottom: clamp(16px, 7vh, 4.5rem);
    max-width: calc(100% - 32px); opacity: 0;
    font-family: "Courier New", Courier, "Nimbus Mono PS", ui-monospace, monospace;
    font-size: 0.95rem; letter-spacing: 0.04em; color: ${TITLE_CREAM};
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.75);
  }
  .opening-line {
    display: grid; grid-template-columns: 1.1rem minmax(0, 15rem) auto; align-items: center;
    column-gap: 0.75rem; line-height: 1.75; white-space: nowrap;
  }
  .opening-line .light { width: 6px; height: 6px; border-radius: 50%; background: transparent; }
  .opening-line.now .light { background: ${TITLE_RED}; box-shadow: 0 0 6px rgba(188, 7, 8, 0.85); }
  .opening-stages .opening-readout { color: var(--menu-paper, ${TITLE_CREAM}); }
  .opening-stages .opening-line.now .light {
    background: var(--menu-accent, ${TITLE_RED});
    box-shadow: 0 0 6px var(--menu-accent, #bc0708d9);
  }
  .opening-stages .opening-start {
    color: var(--menu-paper, ${TITLE_CREAM});
    background: var(--menu-night, #0a0808db);
    border-color: var(--menu-accent, ${TITLE_RED});
  }
  .opening-stages .opening-start:is(:hover,:focus-visible) {
    background: color-mix(in srgb, var(--menu-accent, ${TITLE_RED}) 25%, var(--menu-night, #0a0808));
    box-shadow: 0 0 24px color-mix(in srgb, var(--menu-accent, ${TITLE_RED}) 45%, transparent);
  }
  .opening-line.done { opacity: 0.7; }
  /* The hold past the engine's ready: its light breathes where motion is allowed, so a still under a finished load never reads as
     a frozen screen; under reduced motion it stands lit, the step plainly not done. */
  @keyframes opening-hold { from { opacity: 1; } to { opacity: 0.25; } }
  @media (prefers-reduced-motion: no-preference) {
    .opening-line.settle.now .light { animation: opening-hold 0.9s ease-in-out infinite alternate; }
  }
  .opening-line.waiting { opacity: 0.5; }
  .opening-line .label, .opening-line .detail { overflow: hidden; text-overflow: ellipsis; }
  .opening-line .detail { font-variant-numeric: tabular-nums; }
  .opening-bar { margin-top: 0.7rem; height: 2px; background: rgba(237, 228, 204, 0.2); }
  .opening-fill {
    height: 100%; background: ${TITLE_CREAM};
    transform-origin: left center; transform: scaleX(0); transition: transform 0.3s linear;
  }
  .opening-stages .opening-readout { min-width: min(26rem, calc(100vw - 32px)); }
  .opening-line .opening-phase {
    grid-column: 2 / -1; width: 100%; height: 2px; margin: 0.05rem 0 0.45rem;
    border: 0; appearance: none; color: ${TITLE_CREAM}; background: #ede4cc33;
  }
  .opening-phase::-webkit-progress-bar { background: transparent; }
  .opening-phase::-webkit-progress-value { background: var(--menu-paper, ${TITLE_CREAM}); }
  .opening-phase::-moz-progress-bar { background: var(--menu-paper, ${TITLE_CREAM}); }
  .opening-live { background: rgba(0, 0, 0, .35); }
  .opening-failure {
    position: absolute; top: 43%; left: 50%; translate: -50% 0; max-width: 84vw; width: max-content;
    margin: 0; padding: 1rem 1.4rem; color: ${TITLE_CREAM}; background: #101014e8; text-align: center;
  }
  .opening.failed .opening-readout { visibility: hidden; }
  @media (max-width: 480px) {
    .opening-readout { font-size: 0.8rem; right: 16px; }
    .opening-line { grid-template-columns: 1rem minmax(0, 1fr) auto; column-gap: 0.5rem; }
  }
`;

import { renderCredits } from "@csarkosh/engine/game/credits";
import { openerOf, renderSettings, type Opener } from "@csarkosh/engine/game/settings";
import type { TierChoice } from "@csarkosh/engine/game/tierChoice";
import { creditsEntries } from "./credits.js";
import { landingPanelFocus, type LandingPanel, type LandingView } from "./landingModel.js";
import { sayGames, titleCorners } from "./titleCorners.js";
import { TITLE_LEAD, TITLE_NAME } from "./words.js";

export type { LandingPanel } from "./landingModel.js";

/**
 * For the column of a low, narrow window (the sheet's rules): the warning's height and the name's foot, which bound the party box, and the
 * box's height as it is now, which the warning stands on. The engine measures the box only as it paints it, and a turned phone or a new
 * bound paints nothing. Says all three until the returned call.
 */
function watchColumn(panel: HTMLElement, title: HTMLElement, warning: HTMLElement): () => void {
  if (typeof ResizeObserver === "undefined") return () => undefined;
  // The engine's party box: on the page before any title is, and only where the build has a server.
  const party = document.body.querySelector<HTMLElement>("aside.roster");
  const say = (name: string, px: number): void => document.documentElement.style.setProperty(name, `${px}px`);
  const watch = new ResizeObserver(() => {
    say("--title-foot", title.offsetTop + title.offsetHeight);
    say("--warning-height", warning.offsetHeight);
    if (party !== null) say("--roster-height", party.offsetHeight);
  });
  // The panel is the window's size, so the name's place is read again when only that changes.
  for (const el of [panel, title, warning, party]) if (el !== null) watch.observe(el, { box: "border-box" });
  return () => watch.disconnect();
}

export type LandingHandle = {
  setView(view: LandingView): void;
  /** Swaps panels in place. The shell calls this (through the page) instead of rebuilding the page,
   * because a rebuild would replace the nodes mid-transition and kill it. */
  setPanel(panel: LandingPanel): void;
  dispose(): void;
};

/**
 * Built with DOM APIs rather than innerHTML on purpose: textContent makes injection structurally
 * impossible instead of depending on every future caller remembering to escape.
 *
 * Paints a `LandingView` and repaints on `setView`: the page changes while it is showing (Play
 * becomes Loading…, a lobby makes a follower). Everything below the title is rebuilt each time; the
 * title is not, so they never flicker.
 */
export function renderLanding(
  container: HTMLElement,
  view: LandingView,
  handlers: {
    /** New Game: a new game, in place of any the browser keeps. */
    onCreate(): void;
    /** Resume: the kept game, where it was left. */
    onResume(): void;
    /** "Play the opening again" in Settings: the cold open is due at the next Play. */
    onReplay(): void;
    onSettings(): void;
    /** A choice picked on the Settings panel: kept at once, for the world Play starts. */
    onChooseTier(choice: TierChoice): void;
    onChooseMode(mode: string): void;
    onCredits(): void;
    onBack(): void;
    /** The calm version of what flashes was chosen, or not. */
    onCalmFlashing(on: boolean): void;
  },
  panel: LandingPanel = "home",
): LandingHandle {
  // Appends rather than clearing: the shell owns the container.
  const style = document.createElement("style");
  style.textContent = LANDING_STYLE;

  const root = document.createElement("div");
  root.className = "landing";

  const title = document.createElement("h1");
  const lead = document.createElement("span");
  lead.className = "title-lead";
  lead.textContent = TITLE_LEAD;
  const name = document.createElement("span");
  name.className = "title-name";
  name.textContent = TITLE_NAME;
  // The space between keeps the heading's text the whole title for a screen reader and a copy.
  title.append(lead, " ", name);

  // The controls as one group, so the home panel spaces the title and them as two (`.landing .home`), each control as it was within it.
  const dynamic = document.createElement("div");
  dynamic.className = "controls";

  // The warning of flashing images, built once: it comes before Play whatever the controls become.
  const warning = document.createElement("section");
  warning.className = "flashing";
  warning.setAttribute("aria-labelledby", "flashing-head");
  // A shape beside the words: it is not colour alone that says this is a warning.
  const sign = document.createElement("span");
  sign.className = "sign";
  sign.setAttribute("aria-hidden", "true");
  sign.textContent = "\u26a0\ufe0e";
  const head = document.createElement("h2");
  head.id = "flashing-head";
  const line = document.createElement("p");
  line.id = "flashing-line";
  const offer = document.createElement("label");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.setAttribute("aria-describedby", "flashing-line");
  box.addEventListener("change", () => handlers.onCalmFlashing(box.checked));
  const offerText = document.createElement("span");
  offer.append(box, offerText);
  const already = document.createElement("p");
  const said = document.createElement("div");
  said.append(head, line, offer, already);
  warning.append(sign, said);

  const home = document.createElement("div");
  home.className = "panel home";
  home.append(title, warning, dynamic);

  // Built once, up front: the entries come from a build-time import, so there is nothing to wait
  // for, and having the panel already in the DOM is what lets the class toggle animate rather
  // than pop.
  const credits = document.createElement("div");
  credits.className = "panel credits";
  renderCredits(credits, creditsEntries(), handlers.onBack);

  // The Settings panel, painted by the engine's Settings screen and repainted with the view: Auto's
  // pick lands once the GPU's signals are in.
  const settings = document.createElement("div");
  settings.className = "panel settings";
  const settingsUi = renderSettings(settings, view.settingsPage, {
    onChoose: handlers.onChooseTier,
    onChooseMode: handlers.onChooseMode,
    onBack: handlers.onBack,
  });

  // The cold open's row, made once and kept as the buttons are: it stands after the mode's select and before Apply and Back, in the panel's keyboard order.
  // Its wrapper is `display: contents` (as the engine's lines are) so the button and its line are the panel's own rows; shown by that style, hidden by `none`.
  const replayRow = document.createElement("div");
  const replayButton = document.createElement("button");
  replayButton.type = "button";
  replayButton.className = "secondary replay";
  replayButton.addEventListener("click", () => handlers.onReplay());
  const replayLine = document.createElement("p");
  replayLine.className = "line replay-line";
  // A live region from the start, as the engine's caution is, so the line is announced when it fills.
  replayLine.setAttribute("aria-live", "polite");
  replayRow.append(replayButton, replayLine);
  replayRow.hidden = true;
  replayRow.style.display = "none";
  const inSettings = Array.from(settings.children as ArrayLike<Element>);
  const beforeApply = inSettings.findIndex((el) => el.classList.contains("apply"));
  if (beforeApply >= 0) settings.replaceChildren(...(inSettings.slice(0, beforeApply) as Element[]), replayRow, ...(inSettings.slice(beforeApply) as Element[]));
  else settings.append(replayRow);

  // The corners are made once and come last, after every button in the keyboard's order.
  const corners = titleCorners("portashford");
  root.append(home, settings, credits, corners.games, corners.account);
  // How the Settings button was last pressed, taken once by the panel's opening: the panel is
  // reached otherwise too (the browser's Forward), and with no press to go by it opens as for a
  // pointer.
  let settingsOpener: Opener = "pointer";
  const takeSettingsOpener = (): Opener => {
    const how = settingsOpener;
    settingsOpener = "pointer";
    return how;
  };
  const panels: Record<LandingPanel, HTMLElement> = { home, settings, credits };
  /** Where focus lands inside each panel as it opens. */
  const into: Record<LandingPanel, () => HTMLElement | null> = {
    home: () => null,
    settings: () => settingsUi.entry(takeSettingsOpener()),
    credits: () => credits.querySelector<HTMLElement>("ul.credits"),
  };
  let showing: LandingPanel | null = null;
  function showPanel(next: LandingPanel): void {
    root.classList.toggle("show-settings", next === "settings");
    root.classList.toggle("show-credits", next === "credits");
    const moved = landingPanelFocus(showing, next);
    showing = next;
    for (const name of Object.keys(panels) as LandingPanel[]) panels[name].inert = moved.inert.includes(name);
    if (moved.focus === null) return;
    if ("into" in moved.focus) into[moved.focus.into]()?.focus();
    else home.querySelector<HTMLElement>(`button.secondary.${moved.focus.entry}`)?.focus();
  }
  showPanel(panel);

  // The buttons are made once and kept: the shell repaints the page while it stands (the GPU's signals coming in, about 2 s into a first
  // visit), and a press begun on a button a repaint takes out of the page is never a click, so a Play pressed then did nothing.
  const playButton = document.createElement("button");
  playButton.id = "create";
  playButton.type = "button";
  playButton.addEventListener("click", () => handlers.onCreate());
  // Resume, kept the same way.
  const keptButton = (id: string, onClick: () => void, className = ""): HTMLButtonElement => {
    const b = document.createElement("button");
    b.id = id;
    b.type = "button";
    b.className = className;
    b.addEventListener("click", () => onClick());
    return b;
  };
  const resumeButton = keptButton("resume", () => handlers.onResume());
  const waiting = document.createElement("p");
  waiting.className = "waiting";
  // Beneath the primary action, set apart from it: Settings, then Credits.
  const settingsButton = document.createElement("button");
  settingsButton.type = "button";
  settingsButton.className = "secondary settings";
  settingsButton.addEventListener("click", (e) => {
    settingsOpener = openerOf(e);
    handlers.onSettings();
  });
  const creditsButton = document.createElement("button");
  creditsButton.type = "button";
  creditsButton.className = "secondary credits";
  creditsButton.addEventListener("click", () => handlers.onCredits());

  function paint(v: LandingView): void {
    // The warning's nodes stay, as the buttons do, and its words are written only when they change.
    const say = (el: HTMLElement, text: string): void => {
      if (el.textContent !== text) el.textContent = text;
    };
    say(head, v.flashing.head);
    say(line, v.flashing.line);
    const choice = v.flashing.choice;
    offer.hidden = choice === undefined;
    offer.style.display = choice === undefined ? "none" : "";
    say(offerText, choice?.label ?? "");
    const on = choice?.on === true;
    if (box.checked !== on) box.checked = on;
    already.hidden = v.flashing.device === undefined;
    say(already, v.flashing.device ?? "");
    const parts: Node[] = [];

    if (v.resume !== undefined) {
      say(resumeButton, v.resume.label);
      resumeButton.disabled = v.resume.busy === true;
      parts.push(resumeButton);
    }
    if (v.play !== undefined) {
      if (playButton.textContent !== v.play.label) playButton.textContent = v.play.label;
      playButton.disabled = v.play.busy === true;
      playButton.className = v.play.second === true ? "second" : "";
      parts.push(playButton);
    }
    if (v.waiting !== undefined) {
      if (waiting.textContent !== v.waiting) waiting.textContent = v.waiting;
      parts.push(waiting);
    }
    if (settingsButton.textContent !== v.settings.label) settingsButton.textContent = v.settings.label;
    parts.push(settingsButton);
    if (creditsButton.textContent !== v.credits.label) creditsButton.textContent = v.credits.label;
    parts.push(creditsButton);
    sayGames(corners.games);

    // The page's nodes are moved only when what it shows changes: a node taken out and put back mid-press loses the press too.
    const now = Array.from(dynamic.children as ArrayLike<Node>);
    if (now.length !== parts.length || parts.some((node, i) => now[i] !== node)) dynamic.replaceChildren(...parts);
    settingsUi.setView(v.settingsPage);
    const offered = v.replay !== undefined;
    replayRow.hidden = !offered;
    replayRow.style.display = offered ? "contents" : "none";
    if (v.replay !== undefined && replayButton.textContent !== v.replay.label) replayButton.textContent = v.replay.label;
    say(replayLine, v.replay?.line ?? "");
  }

  paint(view);
  container.append(style, root);
  const unwatch = watchColumn(home, title, warning);

  return {
    setView: paint,
    setPanel(next) {
      showPanel(next);
    },
    dispose() {
      unwatch();
      root.remove();
      style.remove();
    },
  };
}
