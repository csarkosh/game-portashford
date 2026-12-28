import { createLobby } from "./lobby.js";
import { MINE_WORDS as W } from "../game/forest/mineInside/words.js";
import { element, screens } from "../mini/screens.js";

export const identity = { title: "There's something down below", name: "Down Below", session: W.session, player: "Miner", storage: "downbelow", desktop: "DownBelow" };
export function logo() {
  const h = element("h1", "db-title");
  h.setAttribute("aria-label", identity.title);
  h.append(element("span","", "There’s something"), element("strong","", "Down Below"));
  return h;
}

function media() {
  return {
    title: { still: new URL("../../assets/video/below.rails.jpg", import.meta.url).href, clip: new URL("../../assets/video/below.rails.mp4", import.meta.url).href },
    load: { still: new URL("../../assets/video/below.lift.jpg", import.meta.url).href, clip: new URL("../../assets/video/below.lift.mp4", import.meta.url).href },
    rate: 0.5,
  };
}
export const { title, loading, finale } = screens(identity,createLobby,W,logo,media,"/downbelow",() => import("./credits.js"),"downbelow");
