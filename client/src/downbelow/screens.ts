import { setGameIdentity } from "@csarkosh/engine/identity";
import { readChoice, writeChoice, pageStorage, parseTierOverride, type TierChoice } from "@csarkosh/engine/game/tierChoice";
import type { Opening } from "@csarkosh/engine/game/pageGame";
import { createLoadProgress } from "@csarkosh/engine/game/loadProgress";
import { flashChoice } from "../game/flashing.js";
import { MINE_WORDS as W } from "../game/forest/mineInside/words.js";
import { FLASHING_CALM, FLASHING_DEVICE, FLASHING_LINE, CREDITS, SETTINGS } from "../game/words.js";
import { tr } from "../i18n/tr.js";

export const identity = { title: "There's something down below", name: "Down Below", session: W.session, player: "Miner", storage: "downbelow", desktop: "DownBelow" };
setGameIdentity(identity);
export const home = import.meta.env.BASE_URL + location.search;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "") {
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

function logo() {
  const h = element("h1", "db-title");
  h.setAttribute("aria-label", identity.title);
  h.append(element("span","", "There’s something"), element("strong","", "Down Below"));
  return h;
}

function film(root: HTMLElement, rails: boolean) {
  const v = element("video", "db-film");
  v.muted = v.defaultMuted = v.loop = v.playsInline = true;
  v.setAttribute("aria-hidden", "true");
  v.poster = rails ? new URL("../../assets/video/below.rails.jpg", import.meta.url).href : new URL("../../assets/video/below.lift.jpg", import.meta.url).href;
  root.append(v);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    v.src = rails ? new URL("../../assets/video/below.rails.mp4", import.meta.url).href : new URL("../../assets/video/below.lift.mp4", import.meta.url).href;
    void v.play().catch(() => undefined);
  }
  return () => {
    v.pause();
    v.removeAttribute("src");
    v.load();
    root.remove();
  };
}

export function title(container: HTMLElement, play: () => void, choose?: (choice: TierChoice) => void) {
  const root = element("main", "db-screen db-menu");
  const stop = film(root, true);
  const panel = element("section", "db-panel");
  const choices = element("nav", "db-choices");
  const start = button(W.play, play);
  const dialog = element("dialog", "db-dialog");
  let disposePanel: (() => void) | undefined;
  const close = () => dialog.close();
  dialog.onclose = () => {
    disposePanel?.();
    disposePanel = undefined;
    dialog.replaceChildren();
  };
  const settings = button(SETTINGS, async () => {
    const { settingsModel, renderSettings } = await import("@csarkosh/engine/game/settings");
    if (!root.isConnected || dialog.open) return;
    const view = () => settingsModel({
      context: "title", ...readChoice(pageStorage()), auto: null, override: parseTierOverride(location.search),
      modes: { modes: [], initial: "walk", key: "downbelow.mode", restarts: "" },
    });
    const ui = renderSettings(dialog, view(), {
      onChoose(choice) {
        if (choose) choose(choice);
        else writeChoice(pageStorage(), choice);
        ui.setView(view());
      },
      onBack: close,
    });
    disposePanel = () => ui.dispose();
    dialog.showModal();
  });
  const credits = button(CREDITS, async () => {
    const [{ renderCredits }, { creditsEntries }] = await Promise.all([import("@csarkosh/engine/game/credits"), import("../game/credits.js")]);
    if (!root.isConnected || dialog.open) return;
    renderCredits(dialog, creditsEntries(), close);
    dialog.showModal();
  });
  choices.append(start, settings, credits);
  const warning = element("footer", "db-note");
  warning.append(element("p", "", tr(FLASHING_LINE)));
  const label = element("label", "");
  const calm = element("input", "");
  calm.type = "checkbox";
  calm.disabled = flashChoice.device();
  calm.checked = flashChoice.calm();
  calm.onchange = () => flashChoice.choose(calm.checked);
  label.append(calm, tr(calm.disabled ? FLASHING_DEVICE : FLASHING_CALM));
  warning.append(label);
  panel.append(logo(), choices, warning);
  root.append(panel, dialog);
  container.append(root);
  return { dispose() { disposePanel?.(); stop(); } };
}

// Resource Timing measures the actual transfers during this visit, including
// lazy chunks. Cached files contribute zero. No global Port Ashford manifest.
export function downloaded(entries: readonly PerformanceResourceTiming[], since: number, base: string) {
  let bytes = 0;
  for (const r of entries) {
    if (r.startTime >= since && r.name.startsWith(base) && r.transferSize > 0) bytes += r.transferSize;
  }
  return bytes;
}

export function loading() {
  const since = performance.now();
  const base = new URL(import.meta.env.BASE_URL, location.href).href;
  const root = element("main", "db-screen db-load");
  const stop = film(root, false);
  const panel = element("section", "db-panel");
  const stats = element("div", "db-stats");
  const stage = element("p", "", tr(W.loading));
  stage.setAttribute("role","status");
  const meter = element("progress", "");
  meter.setAttribute("aria-label", tr(W.loading));
  const numbers = element("div","db-numbers");
  const back = button("Back", () => location.replace(home));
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
  const end = () => {
    if (ended) return;
    ended = true;
    clearInterval(timer);
    release?.();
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
      release = handle.cover();
      void handle.ready.then(() => {
        if (ended) return;
        clearInterval(timer);
        paint();
        meter.value = 1;
        const begin = button(matchMedia("(pointer: coarse)").matches ? "Tap to start" : "Click to start", () => {
          begin.disabled = true;
          void handle.engage().then(end, end);
        });
        stage.replaceWith(begin);
        begin.focus({ preventScroll: true });
      }, failed);
    },
  };
  return { opening, end, failed, finished: () => ended, count(pending: number, size: number) { left = pending; total = size; } };
}

export function finale(returnHome: () => void) {
  const root = element("section", "db-screen db-win");
  root.setAttribute("role","status");
  const card = element("div", "db-card");
  card.append(logo(), element("p", "", tr(W.thanks)));
  root.append(card);
  document.body.append(root);
  if (document.pointerLockElement) document.exitPointerLock();
  const route = location.pathname;
  setTimeout(() => {
    if (location.pathname === route) returnHome();
    root.classList.add("db-out");
    setTimeout(() => root.remove(), 1300);
  }, 5600);
}
