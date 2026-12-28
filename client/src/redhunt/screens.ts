import { element, screens } from "../mini/screens.js";
import { RED_FAILED, RED_SESSION } from "../game/redhunt/words.js";
import { createLobby } from "./lobby.js";

export const identity = {
  title: "The Red Hunt", name: "The Red Hunt", session: RED_SESSION,
  player: "Walker", storage: "redhunt", desktop: "RedHunt",
};

function logo() {
  const h = element("h1","db-title");
  h.setAttribute("aria-label",identity.title);
  h.append(element("span","","The Red"), element("strong","","Hunt"));
  return h;
}

export const { title, loading, finale } = screens(identity, createLobby, {
  failed:RED_FAILED, thanks:"Thanks for playing",
},logo,media,"/redhunt",() => import("./credits.js"),"redhunt", root => {
  root.prepend(element("div", "rh-dust"));
});

function media() {
  return {
    title: {
      still: new URL("../../assets/video/redhunt.belfry.jpg", import.meta.url).href,
      clip: new URL("../../assets/video/redhunt.belfry.mp4", import.meta.url).href,
    },
    load: {
      still: new URL("../../assets/video/redhunt.trail.jpg", import.meta.url).href,
      clip: new URL("../../assets/video/redhunt.trail.mp4", import.meta.url).href,
    },
  };
}
