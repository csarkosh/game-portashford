import { invitationOf } from "./readyRoom.js";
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
export type PartyTransfer = { room: string; lobby: string; host: boolean; paired: boolean };
type Transfer = {
  path: string; direction: Direction; expires: number; name: string; party?: PartyTransfer;
};

// Consume once in the destination tab. Never put the invitation into a
// request, referrer, analytics field or cross-tab local storage.
export function arrival(): Transfer | undefined {
  let data = "";
  if (location.hash.startsWith("#transfer=")) {
    data = location.hash.slice(10);
    history.replaceState(history.state, "", location.pathname + location.search);
  }
  try {
    const saved = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (!data && saved) data = saved;
  } catch { /* Private browsing uses a fragment. */ }
  if (!data) return;
  try {
    const t: Transfer = JSON.parse(decodeURIComponent(data));
    if (t.path !== currentGame() || !(t.expires > Date.now()) ||
        (t.direction !== 1 && t.direction !== -1) || typeof t.name !== "string") return;
    if (t.party && (!invitationOf(t.party.room) || !invitationOf(t.party.lobby))) return;
    return t;
  } catch { return; }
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
    slide(direction: Direction, name: string, party?: PartyTransfer, destination = adjacent(direction).path) {
      if (moving || !games.some(g => g.path === destination) || destination === games[index]?.path) return;
      moving = true;
      root.inert = true;
      const transfer: Transfer = { path: destination, name, direction, expires: Date.now() + 60000, ...(party && { party }) };
      const data = encodeURIComponent(JSON.stringify(transfer));
      let url = "/" + destination + "/";
      try { sessionStorage.setItem(key, data); } catch { url += "#transfer=" + data; }
      const duration = reduced ? 120 : 315;
      if (!reduced) root.animate([{ transform: "none" }, { transform: "translateX(" + direction * -100 + "%)" }],
        { duration, easing: "cubic-bezier(.55,.02,.86,.42)", fill: "forwards" });
      window.setTimeout(() => location.replace(url), duration);
    },
    dispose() {
      root.removeEventListener("touchstart", start);
      root.removeEventListener("touchend", end);
      nav.remove();
    },
  };
}
