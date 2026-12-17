import type { lobbyFor, Lobby } from "./lobby.js";
import { report } from "./events.js";
import type { watchFilmFrames } from "@csarkosh/engine/game/filmFrames";
import { downloaded } from "./transfers.js";
import { setGameIdentity } from "@csarkosh/engine/identity";
import { readChoice, writeChoice, pageStorage, parseTierOverride, type TierChoice } from "@csarkosh/engine/game/tierChoice";
import type { Opening } from "@csarkosh/engine/game/pageGame";
import { createLoadProgress } from "@csarkosh/engine/game/loadProgress";
import { flashChoice } from "../game/flashing.js";
import type { Peer } from "./party.js";
import { FLASHING_CALM, FLASHING_DEVICE, FLASHING_LINE, CREDITS, SETTINGS } from "../game/words.js";
import { onLanguageChange, tr } from "../i18n/tr.js";

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

function button(text: string, action: () => void) {
  const b = element("button", "db-action", tr(text));
  b.type = "button";
  b.onclick = action;
  return b;
}

export function screens<P extends Peer>(
  identity: Parameters<typeof setGameIdentity>[0],
  createLobby: ReturnType<typeof lobbyFor<P>>,
  W: { play: string; thanks: string; loading: string; transferred: string; textures: string; failed: string },
  logo: () => HTMLElement,
  film: (root: HTMLElement, title: boolean) => { stop(): void; probe?: ReturnType<typeof watchFilmFrames>["read"] | undefined },
  victory?: (root: HTMLElement) => void,
) {
  setGameIdentity(identity);
  function title(container: HTMLElement, play: (run: Lobby<P>) => void, choose?: (choice: TierChoice) => void) {
    const root = element("main", "db-screen db-menu");
    const { stop } = film(root, true);
    const panel = element("section", "db-panel");
    const choices = element("nav", "db-choices");
    const invitation = new URLSearchParams(location.hash.slice(1)).get("join") ?? "";
    // Never carry an invite into the route, crash reports or a replay.
    if (invitation) history.replaceState(history.state, "", location.pathname + location.search);
    const start = button(W.play, () => {});
    const dialog = element("dialog", "db-dialog");
    let disposePanel: (() => void) | undefined;
    const close = () => dialog.close();
    dialog.onclose = () => {
      disposePanel?.();
      disposePanel = undefined;
      dialog.replaceChildren();
    };
    const settings = button(SETTINGS, async () => {
      report("settings_open");
      const { settingsModel, renderSettings } = await import("@csarkosh/engine/game/settings");
      if (!root.isConnected || dialog.open) return;
      const view = () => settingsModel({
        context: "title", ...readChoice(pageStorage()), auto: null, override: parseTierOverride(location.search),
        modes: { modes: [], initial: "walk", key: identity.storage + ".mode", restarts: "" },
      });
      const ui = renderSettings(dialog, view(), {
        onChoose(choice) {
          if (choose) choose(choice);
          else { writeChoice(pageStorage(), choice); report("settings", { choice }); }
          ui.setView(view());
        },
        onBack: close,
      });
      const unwatch = onLanguageChange(() => ui.setView(view()));
      disposePanel = () => { unwatch(); ui.dispose(); };
      dialog.showModal();
    });
    const credits = button(CREDITS, async () => {
      report("credits");
      const [{ renderCredits }, { creditsEntries }] = await Promise.all([import("@csarkosh/engine/game/credits"), import("../game/credits.js")]);
      if (!root.isConnected || dialog.open) return;
      renderCredits(dialog, creditsEntries(), close);
      dialog.showModal();
    });
    choices.append(start, settings, credits);
    const warning = element("footer", "db-note");
    const warningLine = element("p", "", tr(FLASHING_LINE));
    warning.append(warningLine);
    const label = element("label", "");
    const calm = element("input", "");
    calm.type = "checkbox";
    calm.disabled = flashChoice.device();
    calm.checked = flashChoice.calm();
    calm.onchange = () => { flashChoice.choose(calm.checked); report("flashing", { calm: calm.checked }); };
    const calmKey = calm.disabled ? FLASHING_DEVICE : FLASHING_CALM;
    const calmText = document.createTextNode(tr(calmKey));
    label.append(calm, calmText);
    const unwatch = onLanguageChange(() => {
      start.textContent = tr(W.play);
      settings.textContent = tr(SETTINGS);
      credits.textContent = tr(CREDITS);
      warningLine.textContent = tr(FLASHING_LINE);
      calmText.textContent = tr(calmKey);
    });
    warning.append(label);
    panel.append(logo(), choices, warning);
    root.append(panel, dialog);
    container.append(root);
    let started = false;
    const lobby = createLobby({ root, start, invitation, play(run) { started = true; play(run); } });
    return { dispose() { unwatch(); if (!started) lobby.dispose(); disposePanel?.(); stop(); } };
  }

  function loading(hold?: () => Promise<void> | null) {
    const since = performance.now();
    const base = new URL(import.meta.env.BASE_URL, location.href).href;
    const root = element("main", "db-screen db-load");
    const { stop, probe } = film(root, false);
    const panel = element("section", "db-panel");
    const stats = element("div", "db-stats");
    const stage = element("p", "", tr(W.loading));
    stage.setAttribute("role","status");
    const meter = element("progress", "");
    meter.setAttribute("aria-label", tr(W.loading));
    const numbers = element("div","db-numbers");
    const back = button("Back", () => location.replace(import.meta.env.BASE_URL + location.search));
    stats.append(stage, meter, numbers);
    panel.append(logo(), stats, back);
    root.append(panel);
    document.body.append(root);
    const progress = createLoadProgress();
    let total = 0, left = 0, ended = false;
    let release: (() => void) | undefined;
    const paint = () => {
      const bytes = downloaded(performance.getEntriesByType("resource") as PerformanceResourceTiming[], since, base);
      const decoded = total ? tr(W.textures) + " " + (total - left) + " / " + total : "";
      numbers.textContent = tr(W.transferred) + " " + (bytes / 1048576).toFixed(1) + " MB    " + decoded;
      if (total) meter.value = (total - left) / total;
      if (total && !left) stage.textContent = tr("Preparing the first scene");
    };
    const timer = setInterval(paint, 180);
    const uncover = () => {
      const lift = release;
      release = undefined;
      lift?.();
    };
    const end = () => {
      if (ended) return;
      ended = true;
      clearInterval(timer);
      uncover();
      stop();
    };
    const failed = () => {
      clearInterval(timer);
      stage.textContent = tr(W.failed);
      meter.hidden = true;
      numbers.hidden = true;
    };
    const opening: Opening = {
      progress,
      beforeEngine: async () => undefined,
      beforeBuild: async () => undefined,
      failed,
      connectPanel: end,
      launched(handle) {
        if (ended) return;
        release = handle.cover(probe);
        void handle.ready.then(() => hold?.()).then(() => {
          if (ended) return;
          clearInterval(timer);
          paint();
          meter.value = 1;
          const begin = button(matchMedia("(pointer: coarse)").matches ? "Tap to start" : "Click to start", () => {
            begin.disabled = true;
            report("start_click");
            // Request input and unlock audio inside the gesture. Let the
            // renderer return to full cadence behind the film before the
            // reveal. The case clock waits for end(), including on touch.
            const engaged = handle.engage();
            back.disabled = true;
            root.inert = true;
            uncover();
            void engaged.then(() => {
              if (ended || matchMedia("(prefers-reduced-motion: reduce)").matches) {
                end();
                return;
              }
              requestAnimationFrame(() => requestAnimationFrame(() => {
                if (ended) return;
                panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, fill: "forwards" });
                const reveal = root.animate([{ opacity: 1 }, { opacity: 0 }], {
                  delay: 160, duration: 900, easing: "ease-in-out", fill: "forwards",
                });
                void reveal.finished.then(end, end);
              }));
            }, end);
          });
          stage.replaceWith(begin);
          begin.focus({ preventScroll: true });
        }, failed);
      },
    };
    return { opening, end, failed, waitFor(next: () => Promise<void> | null) { hold = next; }, finished: () => ended, count(pending: number, size: number) { left = pending; total = size; } };
  }

  function finale(returnHome: () => void) {
    const root = element("section", "db-screen db-win");
    root.setAttribute("role","status");
    const card = element("div", "db-card");
    card.append(logo(), element("p", "", tr(W.thanks)));
    root.append(card);
    victory?.(root);
    document.body.append(root);
    if (document.pointerLockElement) document.exitPointerLock();
    const route = location.pathname;
    setTimeout(() => {
      if (location.pathname === route) returnHome();
      root.classList.add("db-out");
      setTimeout(() => root.remove(), 1300);
    }, victory ? 7400 : 5600);
  }
  return { title, loading, finale };
}
