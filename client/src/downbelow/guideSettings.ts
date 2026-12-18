import { tr, onLanguageChange } from "../i18n/tr.js";
import { MINE_WORDS as W } from "../game/forest/mineInside/words.js";

const modes = ["adaptive", "minimal", "offGuide"] as const;
type Mode = (typeof modes)[number];
const key = "downbelow.guide";
function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Session only. */
  }
}
export const guidance = {
  mode: modes.find((m) => m === read(key)) ?? ("adaptive" as Mode),
  revision: 0,
  remembered(touch: boolean) {
    return new Set((read(key + touch) || "").split(",").filter(Boolean));
  },
  remember(touch: boolean, done: Set<string>) {
    save(key + touch, [...done].join(","));
  },
};

export function guideControl(container: HTMLElement) {
  const label = document.createElement("label");
  label.className = "group";
  label.htmlFor = "mine-guide-" + container.parentElement!.tagName;
  const choice = document.createElement("select");
  choice.id = label.htmlFor;
  choice.className = "choice";
  choice.name = "guidance";
  modes.forEach((m) => choice.add(new Option("", m)));
  const replay = document.createElement("button");
  replay.type = "button";
  const paint = () => {
    label.textContent = tr(W.guidance);
    modes.forEach((m, i) => (choice.options[i]!.textContent = tr(W[m])));
    choice.value = guidance.mode;
    replay.textContent = tr(W.again);
  };
  choice.onchange = () => {
    guidance.mode = modes[choice.selectedIndex]!;
    save(key, guidance.mode);
  };
  replay.onclick = () => {
    save(key + true, "");
    save(key + false, "");
    guidance.revision++;
    choice.selectedIndex = 0;
    choice.dispatchEvent(new Event("change"));
    replay.textContent = "✓ " + tr(W.again);
  };
  container.append(label, choice, replay);
  paint();
  return onLanguageChange(paint);
}
