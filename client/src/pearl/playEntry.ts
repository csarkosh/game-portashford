// Dedicated local entry. The production page never imports this module.
import "../game/town/walkers.js";
import "../assets.js";
import "../terrain.js";
import { startShell } from "@csarkosh/engine/shell";
import { PORTASHTON_PAGE } from "../page.js";
import { startLanguage, useLanguage } from "../i18n/load.js";
import { renderLanguageChoice } from "../i18n/settingsWords.js";
import { tr } from "../i18n/tr.js";
import { setSettingsExtra, setWords } from "@csarkosh/engine/game/words";
import { playGame } from "./play.js";

await useLanguage(startLanguage());
setWords(tr);
setSettingsExtra(renderLanguageChoice);
const enabled=new URLSearchParams(location.search).get("pearl")==="1";
startShell({
  ...PORTASHTON_PAGE,
  get game(){return playGame(PORTASHTON_PAGE.game,enabled);}
});
