import { partyTab, showGame, takeEntry } from "./partyTab.js";
import "./carousel.css";

export type Direction = -1 | 1;
const games = [
  { path: "redhunt", name: "The Red Hunt" },
  { path: "downbelow", name: "There's Something Down Below" },
  { path: "ascentfromdarkness", name: "The Ascent from Darkness" },
];
function currentGame() {
  const path = location.pathname.split("/")[1];
  return path === "wood" ? "redhunt" : path;
}
const key = "ashford.titleTransfer";
// Solo navigation does not need a persistent document. Only carry the
// display name and animation direction, never the room or the invitation.
export function arrival() {
  const entry = takeEntry();
  if (entry) return entry;
  try {
    const data = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (!data) return;
    const t: { name: string; path: string; expires: number; direction: Direction } = JSON.parse(data);
    if (t.path === currentGame() && t.expires > Date.now() && typeof t.name === "string" &&
        (t.direction === 1 || t.direction === -1)) return t;
  } catch { /* Navigation also works with storage disabled. */ }
}

export function carousel(root: HTMLElement, incoming: Direction | undefined, request: (dir: Direction) => void) {
  const index = games.findIndex(g => g.path === currentGame());
  const adjacent = (dir: Direction) => games[(index + dir + games.length) % games.length]!;
  const nav = document.createElement("nav");
  nav.className = "episode-switch";
  nav.ariaLabel = "Switch game";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let moving = false;
  const enabled = () => !moving && !root.hidden && !root.querySelector(".show-settings,.show-credits");
  if (incoming && !reduced) {
    root.animate([{ transform: "translateX(" + incoming * 100 + "%)" }, { transform: "none" }],
      { duration: 395, easing: "cubic-bezier(.16,.8,.26,1)" });
  }
  for (const dir of [-1, 1] as const) {
    const button = document.createElement("button");
    button.type = "button";
    button.title = adjacent(dir).name;
    button.ariaLabel = (dir === 1 ? "Next game, " : "Previous game, ") + button.title;
    button.onclick = () => { if (enabled()) request(dir); };
    nav.append(button);
  }
  root.append(nav);
  let origin: Touch | undefined;
  function start(e: TouchEvent) {
    origin = e.touches.length === 1 && enabled() && !(e.target as Element).closest(".db-lobby,button,a,input,select")
      ? e.touches[0] : undefined;
  }
  function end(e: TouchEvent) {
    const from = origin;
    origin = undefined;
    const to = e.changedTouches[0];
    if (!enabled() || !from || !to || from.identifier !== to.identifier) return;
    const dx = to.clientX - from.clientX;
    if (Math.abs(dx) > Math.max(55, Math.abs(to.clientY - from.clientY) * 1.7)) request(dx < 0 ? 1 : -1);
  }
  root.addEventListener("touchstart", start, { passive: true });
  root.addEventListener("touchend", end, { passive: true });
  return {
    get moving() { return moving; },
    slide(direction: Direction, name: string, destination = adjacent(direction).path, invitation?: string) {
      if (moving || !games.some(g => g.path === destination) || destination === games[index]?.path) return;
      moving = true;
      root.inert = true;
      const url = "/" + destination + "/";
      const duration = reduced ? 120 : 315;
      if (!reduced) root.animate([{ transform: "none" }, { transform: "translateX(" + direction * -100 + "%)" }],
        { duration, easing: "cubic-bezier(.55,.02,.86,.42)", fill: "forwards" });
      window.setTimeout(() => {
        if (!invitation && partyTab().connection) return showGame(url, direction, name);
        try {
          sessionStorage.setItem(key, JSON.stringify({ path: destination, name, direction, expires: Date.now() + 60000 }));
        } catch { /* Optional for solo slides. */ }
        const target = window.frameElement?.hasAttribute("data-ashford-game") ? window.parent : window;
        target.location.replace(url + (invitation ? "#join=" + invitation : ""));
      }, duration);
    },
    dispose() {
      root.removeEventListener("touchstart", start);
      root.removeEventListener("touchend", end);
      nav.remove();
    },
  };
}
