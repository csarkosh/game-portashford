import { guideControl } from "./guideSettings.js";
import { pageStorage } from "@csarkosh/engine/game/tierChoice";
import { readMuted } from "@csarkosh/engine/game/muteButton";
import { onLanguageChange, tr, trf } from "../i18n/tr.js";
import { audioWords as w } from "./audioWords.js";
import { chooseOutput, currentMix, hasSurround, isOutput, onOutput, OUTPUTS, refreshOutput, selection } from "./output.js";
import { report } from "./events.js";

let serial = 0;
class AudioSettings extends HTMLElement {
  private dispose?: () => void;

  connectedCallback() {
    const panel = this.parentElement!;
    const select = document.createElement("select");
    select.className = "choice";
    select.id = "mine-audio-" + ++serial;
    select.name = "audio-output";
    for (const value of OUTPUTS) select.add(new Option("", value));
    const label = document.createElement("label");
    label.className = "group";
    label.htmlFor = select.id;
    const status = document.createElement("p");
    status.className = "line";
    status.id = select.id + "-state";
    status.setAttribute("aria-live", "polite");
    select.setAttribute("aria-describedby", status.id);
    const test = document.createElement("button");
    test.type = "button";
    const paint = () => {
      label.textContent = tr(w.label);
      OUTPUTS.forEach((key, i) => { select.options[i]!.textContent = tr(w[key]); });
      select.value = selection();
      const mix = currentMix();
      const layout = mix === "surround" ? (hasSurround() ? " · 5.1" : " · 2.0") : "";
      status.textContent = trf(w.current, { mix: tr(w[mix]) + layout });
      test.textContent = tr(stop ? w.stop : w.test);
    };
    select.onchange = () => {
      if (!isOutput(select.value)) return;
      chooseOutput(select.value);
      report("audio_output", { choice: selection(), mix: currentMix() });
    };
    let stop: (() => void) | undefined;
    const finish = () => {
      stop?.();
      stop = undefined;
      paint();
    };
    test.onclick = async () => {
      if (stop) return finish();
      if (readMuted(pageStorage())) {
        status.textContent = tr(w.muted);
        return;
      }
      let owned: AudioContext | undefined;
      try {
        // iOS requires creation and resume during the original click. The
        // pause page reuses the running game's context and its master mute.
        if (panel instanceof HTMLDialogElement) {
          owned = new AudioContext();
          void owned.resume().catch(finish);
        }
        const pending = () => { if (owned) void owned.close(); };
        stop = pending;
        paint();
        const { audition } = await import("./audition.js");
        if (stop !== pending) return;
        stop = audition(owned, finish);
        report("audio_test", { mix: currentMix() });
      } catch {
        finish();
        status.textContent = tr(w.unavailable);
      }
    };
    this.replaceChildren(label, select, status, test);
    const clearGuide = guideControl(this);
    const observer = new MutationObserver(() => {
      if (panel.inert) finish();
      else void refreshOutput();
    });
    observer.observe(panel, { attributes: true, attributeFilter: ["inert"] });
    const unwatch = onOutput(paint);
    const untranslate = onLanguageChange(paint);
    this.dispose = () => { clearGuide(); observer.disconnect(); unwatch(); untranslate(); finish(); };
    paint();
    if (!panel.inert) void refreshOutput();
  }
  disconnectedCallback() { this.dispose?.(); }
}

export function renderAudioSettings(panel: HTMLElement, back: HTMLElement) {
  if (!customElements.get("mine-output")) customElements.define("mine-output", AudioSettings);
  panel.insertBefore(document.createElement("mine-output"), back);
}
