import { element, screens } from "../mini/screens.js";
import { createLobby } from "./lobby.js";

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
  failed:"The town could not load.", thanks:"Thanks for playing",
},logo,media,"/ascentfromdarkness",() => import("./credits.js"),"ascentfromdarkness",root => {
  root.prepend(element("div","as-dust"));
});

const movies = import.meta.glob("../../assets/video/ascent.{street,dock}.mp4", {
  query: "?url", import: "default", eager: true,
}) as Record<string,string>;

function media() {
  return {
    title: { still: new URL("../../assets/video/ascent.street.jpg", import.meta.url).href, clip: movies["../../assets/video/ascent.street.mp4"] },
    load: { still: new URL("../../assets/video/ascent.dock.jpg", import.meta.url).href, clip: movies["../../assets/video/ascent.dock.mp4"] },
  };
}
