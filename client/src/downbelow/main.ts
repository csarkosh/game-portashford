import { createLobby, type Lobby } from "./lobby.js";
import { membership, report, titleEvents } from "./events.js";
import { setSettingsExtra, setWords } from "@csarkosh/engine/game/words";
import { startLanguage, useLanguage } from "../i18n/load.js";
import { renderLanguageChoice } from "../i18n/settingsWords.js";
import { tr } from "../i18n/tr.js";
import { identity, loading, title } from "./screens.js";
import { renderAudioSettings } from "./audioSettings.js";
import { enableOutput } from "./output.js";
import "./screens.css";

document.documentElement.classList.add("downbelow");
Object.assign(document.documentElement.dataset, { VITE_BUILD_SHA: import.meta.env.VITE_BUILD_SHA ?? "dev" });
document.title = identity.title;
await useLanguage(startLanguage());
setWords(tr);
enableOutput();
setSettingsExtra((panel, back, place) => {
  renderLanguageChoice(panel, back, place, undefined, { stylePause: false, live: true });
  renderAudioSettings(panel, back);
});

// Keep the simulation, WebGPU, audio, and world workers off the title page.
// A stable world contains a known entrance. Each attempt rolls a new layout.
const route = import.meta.env.BASE_URL + "game/qabtrmqem";
const app = document.querySelector<HTMLDivElement>("#app")!;
let menu: ReturnType<typeof title> | undefined;
function play(run: Lobby = createLobby()) {
  const { pair } = run;
  membership(pair);
  report("play", pair ? { party: 2, lobby: pair.lobby, role: pair.host ? "host" : "client" } : { party: 1 });
  menu?.dispose();
  menu = undefined;
  const screen = loading();
  if (location.pathname !== route) history.pushState({}, "", route + location.search);
  const back = () => location.reload();
  window.addEventListener("popstate", back, { once: true });
  void import("./session.js").then(({ launch }) => {
    window.removeEventListener("popstate", back);
    launch(screen, run);
  }).catch(error => {
    run.dispose();
    report("start_fail", { stage: "import" });
    console.error(error);
    screen.failed();
  });
}
const direct = location.pathname.startsWith(import.meta.env.BASE_URL + "game/");
titleEvents(!direct);
const ending=new URLSearchParams(location.search).get("ending");
if((import.meta.env.DEV || import.meta.env.VITE_MINE_CASE==="1") && ending==="A"){
  const {previewEnding}=await import("./victory.js");
  previewEnding(()=>{ menu=title(app,play); });
} else if (direct) play();
else menu = title(app, play);
