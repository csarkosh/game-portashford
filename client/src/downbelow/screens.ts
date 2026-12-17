import { createLobby } from "./lobby.js";
import { watchFilmFrames } from "@csarkosh/engine/game/filmFrames";
import { MINE_WORDS as W } from "../game/forest/mineInside/words.js";
import { element, screens } from "../mini/screens.js";

export const identity = { title: "There's something down below", name: "Down Below", session: W.session, player: "Miner", storage: "downbelow", desktop: "DownBelow" };
export function logo() {
  const h = element("h1", "db-title");
  h.setAttribute("aria-label", identity.title);
  h.append(element("span","", "There’s something"), element("strong","", "Down Below"));
  return h;
}

function film(root: HTMLElement, rails: boolean) {
  const v = element("video", "db-film");
  v.muted = v.defaultMuted = v.loop = v.playsInline = true;
  v.setAttribute("aria-hidden", "true");
  v.poster = rails ? new URL("../../assets/video/below.rails.jpg", import.meta.url).href : new URL("../../assets/video/below.lift.jpg", import.meta.url).href;
  root.append(v);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    v.src = rails ? new URL("../../assets/video/below.rails.mp4", import.meta.url).href : new URL("../../assets/video/below.lift.mp4", import.meta.url).href;
    // Both silent loops were shot at 60 fps. Let each frame linger for
    // two refreshes at 60 Hz, including after the media element reloads.
    v.defaultPlaybackRate = v.playbackRate = 0.5;
    void v.play().catch(() => undefined);
  }
  const watch = rails ? undefined : watchFilmFrames(v);
  const stop = () => {
    watch?.stop();
    v.pause();
    v.removeAttribute("src");
    v.load();
    root.remove();
  };
  return { stop, probe: watch?.read };
}

export const { title, loading, finale } = screens(identity,createLobby,W,logo,film);
