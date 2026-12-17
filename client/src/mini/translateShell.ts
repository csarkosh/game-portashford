import { muteLabel } from "@csarkosh/engine/game/muteButton";
import { pauseMenuModel } from "@csarkosh/engine/game/pauseMenu";
import { tr } from "../i18n/tr.js";

// The shell builds these labels once. Reuse its own models and keep the
// existing controls, focus, unsaved graphics selection and session alive.
export function translateShell() {
  const mute = document.querySelector(".mute");
  mute?.setAttribute("aria-label", muteLabel(mute.getAttribute("aria-pressed") === "true"));
  document.querySelector(".touch .pause")?.setAttribute("aria-label", tr("Pause"));
  const menu = document.querySelector(".pausemenu");
  if (!menu) return;
  const model = pauseMenuModel();
  const heading = menu.querySelector(".main h1");
  if (heading) heading.textContent = model.title;
  const buttons = menu.querySelectorAll(".main button");
  model.buttons.forEach(({ label }, i) => {
    const button = buttons[i];
    if (button) button.textContent = label;
  });
  // A choice repaints Settings. Only the separate Apply action changes tier.
  if (menu.classList.contains("show-settings") && !menu.classList.contains("applying")) {
    menu.querySelector('select[name="graphics"]')?.dispatchEvent(new Event("change"));
  }
}
