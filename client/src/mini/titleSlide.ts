/**
 * The slide from one game's title to the next as one strip: the two titles move flush side by side, with no blank
 * screen between them, while the pieces that are the same on every title (the mute button, "Buy me tokens", the
 * flashing warning, the party box and the switch's arrows) stay where they are.
 *
 * Each game is its own page, so this is a cross-document view transition. The leaving page names the fixed pieces
 * (`slide-leaving`) and goes; the arriving page holds the slide, its own title off screen to the side, until that title
 * is built and its picture is decoded (`settle`), then lets it run. The leaving page's fixed pieces are drawn, still,
 * over both titles for the whole slide, and hand over to the arriving page's own, which stand in the same places
 * (`titleLayout.ts`), in the frame the slide ends.
 *
 * Where the browser has no cross-document view transitions (or the player asks for reduced motion, or the page is a
 * party's frame), the carousel slides the title out, loads the next page and slides it in, as before.
 *
 * This module is imported for its side effect before the first render (the episode's entry script is render-blocking,
 * `vite.config.ts` and `wood/index.html`): the arriving page's `pagereveal` must be heard.
 */
import type { Direction } from "./carousel.js";

export const TRANSFER_KEY = "ashford.titleTransfer";
export type Transfer = { name: string; path: string; expires: number; direction: Direction };

export function currentGame() {
  const path = location.pathname.split("/")[1];
  return path === "wood" ? "redhunt" : path;
}

/** The transfer a slide left for this page, without taking it (`arrival` in `carousel.ts` takes it). */
export function peekTransfer(): Transfer | undefined {
  try {
    const data = sessionStorage.getItem(TRANSFER_KEY);
    if (!data) return;
    const t: Transfer = JSON.parse(data);
    if (t.path === currentGame() && t.expires > Date.now() && typeof t.name === "string" &&
        (t.direction === 1 || t.direction === -1)) return t;
  } catch { /* Navigation also works with storage disabled. */ }
}

/** The slide's length and easing: one motion, the same for both titles, so they stay flush. */
const SLIDE_MS = 520;
const SLIDE_EASE = "cubic-bezier(.62,.04,.3,1)";
/** How long the arriving page holds the slide for its title at most, from its reveal. */
const HOLD_MS = 2500;
/** How long the arriving title waits for its picture to decode at most. */
const PICTURE_MS = 900;

const FIXED = [
  ["title-mute", "body > .mute"],
  ["title-tokens", ".episode-title .landing > .tokens"],
  ["title-warning", ".episode-title .flashing"],
  ["title-party", ".episode-title > .db-lobby"],
  ["title-switch", ".episode-title .episode-switch"],
] as const;

const SLIDE_STYLE = `
  @view-transition { navigation: auto; }
  @media (prefers-reduced-motion: reduce) { @view-transition { navigation: none; } }
  ::view-transition-old(root), ::view-transition-new(root) {
    animation-duration: ${SLIDE_MS}ms; animation-timing-function: ${SLIDE_EASE};
    animation-fill-mode: both; mix-blend-mode: normal;
  }
  html.slide-next::view-transition-old(root), html.slide-prev::view-transition-new(root) { animation-name: title-slide-left; }
  html.slide-next::view-transition-new(root) { animation-name: title-slide-from-right; }
  html.slide-prev::view-transition-old(root) { animation-name: title-slide-right; }
  html.slide-prev::view-transition-new(root) { animation-name: title-slide-from-left; }
  html:not(.slide-go)::view-transition-old(root), html:not(.slide-go)::view-transition-new(root) { animation-play-state: paused; }
  @keyframes title-slide-left { from { transform: none; } to { transform: translateX(-100%); } }
  @keyframes title-slide-right { from { transform: none; } to { transform: translateX(100%); } }
  @keyframes title-slide-from-right { from { transform: translateX(100%); } to { transform: none; } }
  @keyframes title-slide-from-left { from { transform: translateX(-100%); } to { transform: none; } }
  ${FIXED.map(([name]) => `::view-transition-old(${name})`).join(", ")} { animation: none; }
  ${FIXED.map(([name, selector]) => `html.slide-leaving ${selector} { view-transition-name: ${name}; }`).join("\n  ")}
  html.slide-in :is(${FIXED.map(([, selector]) => selector).join(", ")}) { visibility: hidden; }
  /* The title arrived on the slide: its own fade-in is not played, then or once the slide is over. */
  html.slide-in .episode-title, .episode-title.slid-in { animation: none !important; }
`;

const supported = typeof window !== "undefined" && "CSSViewTransitionRule" in window && "onpagereveal" in window;
let leaving = false;
let arrived: (vt: ViewTransition | null) => void = () => undefined;
/** Resolves at this page's reveal: with the slide it arrived by, or null. */
const reveal = new Promise<ViewTransition | null>(resolve => { arrived = resolve; });

function go() {
  document.documentElement.classList.add("slide-go");
}

if (!supported) arrived(null);
else {
  const style = document.createElement("style");
  style.id = "title-slide";
  style.textContent = SLIDE_STYLE;
  document.head.append(style);
  // Only the carousel's own navigation slides; any other (a Back to the town, a link) is a plain load.
  addEventListener("pageswap", e => { if (e.viewTransition && !leaving) e.viewTransition.skipTransition(); });
  // Read now: the title may take the transfer (`arrival`) before the reveal.
  const pending = peekTransfer();
  // A page first painted before this module ran has had its reveal: there is nothing to wait for.
  if (performance.getEntriesByType("paint").length > 0) arrived(null);
  else addEventListener("pagereveal", e => {
    const vt = e.viewTransition;
    const transfer = vt ? pending : undefined;
    if (!vt || !transfer) {
      vt?.skipTransition();
      return arrived(null);
    }
    const html = document.documentElement;
    html.classList.add("slide-in", transfer.direction === 1 ? "slide-next" : "slide-prev");
    const hold = window.setTimeout(go, HOLD_MS);
    void vt.finished.finally(() => {
      clearTimeout(hold);
      html.classList.remove("slide-in", "slide-go", "slide-next", "slide-prev");
    });
    arrived(vt);
  }, { once: true });
}

/** Whether a slide from this page can be the browser's: then `leave` before navigating, and do not animate. */
export function slidesAcross() {
  return supported && !matchMedia("(prefers-reduced-motion: reduce)").matches &&
    !window.frameElement?.hasAttribute("data-ashford-game");
}

/** Marks the navigation about to start as the carousel's, and names the fixed pieces so they stay put. */
export function leave() {
  leaving = true;
  document.documentElement.classList.add("slide-leaving");
  // A page kept in the back-forward cache comes back as it was before the slide.
  addEventListener("pageshow", () => {
    leaving = false;
    document.documentElement.classList.remove("slide-leaving");
  }, { once: true });
}

/** Whether this page arrived by a slide the browser is running (it waits for `settle`). */
export function arrivedBySlide(): Promise<boolean> {
  return reveal.then(vt => vt !== null);
}

/** Lets the held slide run once the arriving title's picture is decoded (or `PICTURE_MS` has passed). */
export function settle(root: HTMLElement) {
  root.classList.add("slid-in");
  const frame = root.querySelector<HTMLImageElement | HTMLVideoElement>(".landing-bg, .landing-loop");
  // The Red Hunt's picture is its title's own background (wood.css).
  const drawn = /url\("?([^")]+)"?\)/.exec(getComputedStyle(root, "::before").backgroundImage)?.[1];
  const still = frame instanceof HTMLVideoElement ? frame.poster : frame?.src ?? drawn;
  const picture = still ? Object.assign(new Image(), { src: still }).decode().catch(() => undefined) : Promise.resolve();
  const wait = new Promise(resolve => window.setTimeout(resolve, PICTURE_MS));
  void Promise.race([picture, wait]).then(() => requestAnimationFrame(go));
}
