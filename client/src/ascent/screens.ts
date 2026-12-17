import { element, screens } from "../mini/screens.js";
import { createLobby } from "./lobby.js";
import { watchFilmFrames } from "@csarkosh/engine/game/filmFrames";

export const identity = {
  title: "The Ascent from Darkness", name: "The Ascent from Darkness", session: "Journey",
  player: "Walker", storage: "ascentfromdarkness", desktop: "AscentFromDarkness",
};

function logo() {
  const h = element("h1","db-title");
  h.setAttribute("aria-label",identity.title);
  h.append(element("span","","The Ascent"), element("strong","","from Darkness"));
  return h;
}

export const { title, loading, finale } = screens(identity, createLobby, {
  play:"Walk home", loading:"Finding the way home…", failed:"The town could not load.",
  transferred:"Downloaded", textures:"Surfaces", thanks:"Thanks for playing",
},logo,film,root => {
  root.prepend(element("div","as-dust"));
});

const movies = import.meta.glob("../../assets/video/ascent.{street,dock}.mp4", {
  query: "?url", import: "default", eager: true,
}) as Record<string,string>;

function film(root: HTMLElement, menu: boolean) {
  const name = menu ? "street" : "dock";
  const v = element("video", "db-film");
  v.muted = v.defaultMuted = v.loop = v.playsInline = true;
  v.setAttribute("aria-hidden", "true");
  v.poster = menu ? new URL("../../assets/video/ascent.street.jpg", import.meta.url).href
    : new URL("../../assets/video/ascent.dock.jpg", import.meta.url).href;
  root.append(v);
  const url = movies["../../assets/video/ascent."+name+".mp4"];
  const motion = url && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (motion) {
    v.src = url;
    void v.play().catch(() => undefined);
  }
  const watch = motion && !menu ? watchFilmFrames(v) : undefined;
  return {
    probe: watch?.read,
    stop() {
      watch?.stop();
      v.pause();
      v.removeAttribute("src");
      v.load();
      root.remove();
    },
  };
}
