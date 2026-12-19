import { afterNextPaint } from "@csarkosh/engine/game/paint";
import { navigateToLanding } from "@csarkosh/engine/game/router";
import { visit } from "./night.js";
import { createLobby, type Lobby } from "./lobby.js";
import { membership, report, titleEvents } from "../mini/events.js";
import { setSettingsExtra, setWords } from "@csarkosh/engine/game/words";
import { startLanguage, useLanguage } from "../i18n/load.js";
import { layoutPauseSettings } from "../game/pause.js";
import { renderLanguageChoice } from "../i18n/settingsWords.js";
import { tr } from "../i18n/tr.js";
import { loadingMute, type TitleFrame } from "../mini/loading.js";
import { ghostParty } from "../mini/handBack.js";
import { identity, loading, title } from "./screens.js";
import { renderAudioSettings } from "../mini/audioSettings.js";
import { enableOutput } from "../mini/output.js";
import "../mini/screens.css";
// The title answers a controller before the engine's shell has started.
import { startPadMenu } from "@csarkosh/engine/game/padMenu";
startPadMenu();
import "./screens.css";

document.documentElement.classList.add("downbelow","ascent");
Object.assign(document.documentElement.dataset, { VITE_BUILD_SHA: import.meta.env.VITE_BUILD_SHA ?? "dev" });
document.title = identity.title;
await useLanguage(startLanguage());
setWords(tr);
enableOutput();
setSettingsExtra((panel, back, place) => {
  renderLanguageChoice(panel, back, place, undefined, { stylePause: false, live: true });
  renderAudioSettings(panel, back);
  if (place === "pause") layoutPauseSettings(panel, back);
});

// Keep the simulation, WebGPU, audio, and world workers off the title page.
const mute = loadingMute();
const app = document.querySelector<HTMLDivElement>("#app")!;
let menu: ReturnType<typeof title> | undefined;
function play(run: Lobby = createLobby(), from?: TitleFrame) {
  const { pair } = run;
  const route = import.meta.env.BASE_URL + "game/" + visit(run.layout);
  membership(pair);
  report("play", pair ? { party: 2, lobby: pair.lobby, role: pair.host ? "host" : "client" } : { party: 1 });
  let cancelled = false;
  const back = () => {
    if (cancelled) return;
    cancelled = true;
    window.removeEventListener("popstate", back);
    // The title fades up over the loading screen, which goes once it is up (handBack.ts).
    const unghost = ghostParty();
    run.dispose();
    membership();
    history.replaceState(history.state, "", import.meta.env.BASE_URL + location.search);
    menu = title(app, play, undefined, () => { screen.end(); unghost(); });
  };
  const screen = loading(undefined, from, back);
  menu?.dispose();
  menu = undefined;
  if (location.pathname !== route) history.pushState({}, "", route + location.search);
  window.addEventListener("popstate", back, { once: true });
  const session = import("./session.js");
  void Promise.all([session, new Promise<void>(afterNextPaint)]).then(([{ launch }]) => {
    if (cancelled) return;
    window.removeEventListener("popstate", back);
    screen.setBack(navigateToLanding);
    mute.dispose();
    launch(screen, run);
  }).catch(error => {
    if (cancelled) return;
    run.dispose();
    report("start_fail", { stage: "import" });
    console.error(error);
    screen.failed();
  });
}
const direct = location.pathname.startsWith(import.meta.env.BASE_URL + "game/");
titleEvents(!direct);
if (import.meta.env.VITE_ASCENT_PREVIEW === "1" && new URLSearchParams(location.search).get("ending") === "1") {
  const { endingPreview } = await import("./endingPreview.js");
  history.replaceState({}, "", import.meta.env.BASE_URL);
  endingPreview(() => { menu = title(app, play); });
} else if (direct) play();
else menu = title(app, play);
