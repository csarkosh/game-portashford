import { donationLink, fadeTitle, installTitleLayout, titlePanels } from "./titleLayout.js";
import { loadingScreens, stillLoadingFilm, type TitleFrame } from "./loading.js";
import { navigateToLanding } from "@csarkosh/engine/game/router";
import type { lobbyFor, Lobby } from "./lobby.js";
import { report } from "./events.js";
import { fadeTitleIn } from "./handBack.js";
import { setGameIdentity } from "@csarkosh/engine/identity";
import { readChoice, writeChoice, pageStorage, parseTierOverride, type TierChoice } from "@csarkosh/engine/game/tierChoice";
import { flashChoice } from "../game/flashing.js";
import type { Peer } from "./party.js";
import { FLASHING_CALM, FLASHING_DEVICE, FLASHING_HEAD, EPISODE_FLASHING_LINE, CREDITS, NEW_GAME, SETTINGS } from "../game/words.js";
import { onLanguageChange, tr } from "../i18n/tr.js";
import { sayGames, titleCorners, type AccountTitle } from "../game/titleCorners.js";

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

function button(text: string, action: (event: MouseEvent) => void) {
  const b = element("button", "db-action", tr(text));
  b.type = "button";
  b.onclick = action;
  return b;
}

export function screens<P extends Peer>(
  identity: Parameters<typeof setGameIdentity>[0],
  createLobby: ReturnType<typeof lobbyFor<P>>,
  W: { thanks: string; failed: string },
  logo: () => HTMLElement,
  media: () => { title: { still: string; clip?: string }; load: { still: string; clip?: string }; rate?: number },
  donations: string,
  loadCredits: () => Promise<{ creditsEntries(): import("./credits.js").EpisodeCredit[] }>,
  account: AccountTitle,
  victory?: (root: HTMLElement) => void,
) {
  setGameIdentity(identity);
  const loader = loadingScreens(identity.name ?? identity.title, W.failed);
  /** The title. `back`, when it is come back to (from the loading screen or play): it fades up over what is on the
   * screen, and `back` is called once it is up, to end what was under it (`handBack.ts`). */
  function title(container: HTMLElement, play: (run: Lobby<P>, from?: TitleFrame) => void, choose?: (choice: TierChoice) => void,
    back?: () => void) {
    loader.prepare();
    installTitleLayout();
    const root = element("main", "episode-title");
    const landing = element("div", "landing");
    const { title: source, load, rate = 1 } = media();
    loader.prepareFilm({ move: null, drift: load.clip ?? null, still: load.still }, rate);
    const clip = stillLoadingFilm() ? undefined : source.clip;
    const frame = clip ? element("video", "landing-loop") : element("img", "landing-bg");
    frame.setAttribute("aria-hidden", "true");
    if (frame instanceof HTMLVideoElement && clip) {
      frame.muted = frame.defaultMuted = frame.loop = frame.playsInline = true;
      frame.defaultPlaybackRate = frame.playbackRate = rate;
      frame.poster = source.still;
      frame.src = clip;
      void frame.play().catch(() => undefined);
    } else if (frame instanceof HTMLImageElement) frame.src = source.still;
    root.append(frame);
    const panel = element("section", "panel home");
    const settingsPanel = element("section", "panel settings");
    const creditsPanel = element("section", "panel credits");
    const showPanel = titlePanels(landing, panel, settingsPanel, creditsPanel);
    const choices = element("nav", "controls");
    const invitation = new URLSearchParams(location.hash.slice(1)).get("join") ?? "";
    if (invitation) history.replaceState(history.state, "", location.pathname + location.search);
    const start = button(NEW_GAME, () => {});
    start.className = "";
    let opener: HTMLButtonElement | undefined;
    let disposeSettings: (() => void) | undefined;
    const close = () => {
      showPanel("home");
      opener?.focus({ preventScroll: true });
    };
    const settings = button(SETTINGS, async (event) => {
      report("settings_open");
      const { openerOf, settingsModel, renderSettings } = await import("@csarkosh/engine/game/settings");
      if (!root.isConnected || root.inert || panel.inert) return;
      const view = () => settingsModel({
        context: "title", ...readChoice(pageStorage()), auto: null, override: parseTierOverride(location.search),
        modes: { modes: [], initial: "walk", key: identity.storage + ".mode", restarts: "" },
      });
      disposeSettings?.();
      settingsPanel.replaceChildren();
      const ui = renderSettings(settingsPanel, view(), {
        onChoose(choice) {
          if (choose) choose(choice);
          else { writeChoice(pageStorage(), choice); report("settings", { choice }); }
          ui.setView(view());
        },
        onBack: close,
      });
      const unwatch = onLanguageChange(() => ui.setView(view()));
      disposeSettings = () => { unwatch(); ui.dispose(); };
      opener = settings;
      showPanel("settings");
      ui.entry(openerOf(event)).focus({ preventScroll: true });
    });
    settings.className = "secondary settings";
    const credits = button(CREDITS, async () => {
      report("credits");
      const [{ renderEpisodeCredits }, { creditsEntries }] = await Promise.all([import("./credits.js"), loadCredits()]);
      if (!root.isConnected || root.inert || panel.inert) return;
      const creditsHeading = renderEpisodeCredits(creditsPanel, creditsEntries(), close);
      opener = credits;
      showPanel("credits");
      creditsHeading.focus({ preventScroll: true });
    });
    credits.className = "secondary credits";
    choices.append(start, settings, credits);
    const warning = element("section", "flashing");
    const sign = element("span", "sign", "⚠︎");
    sign.setAttribute("aria-hidden", "true");
    const warningText = element("div", "");
    const warningHead = element("h2", "", tr(FLASHING_HEAD));
    const warningLine = element("p", "", tr(EPISODE_FLASHING_LINE));
    const label = element("label", "");
    const calm = element("input", "");
    calm.type = "checkbox";
    calm.disabled = flashChoice.device();
    calm.checked = flashChoice.calm();
    calm.onchange = () => { flashChoice.choose(calm.checked); report("flashing", { calm: calm.checked }); };
    const calmKey = calm.disabled ? FLASHING_DEVICE : FLASHING_CALM;
    const calmText = document.createTextNode(tr(calmKey));
    label.append(calm, calmText);
    const corners = titleCorners(account);
    const unwatch = onLanguageChange(() => {
      sayGames(corners.games);
      start.textContent = tr(NEW_GAME);
      settings.textContent = tr(SETTINGS);
      credits.textContent = tr(CREDITS);
      warningHead.textContent = tr(FLASHING_HEAD);
      warningLine.textContent = tr(EPISODE_FLASHING_LINE);
      calmText.textContent = tr(calmKey);
    });
    warningText.append(warningHead, warningLine, label);
    warning.append(sign, warningText);
    const heading = logo();
    heading.className = "";
    heading.firstElementChild?.classList.add("title-lead");
    heading.lastElementChild?.classList.add("title-name");
    const titleBlock = element("header", "episode-heading");
    titleBlock.append(element("p", "episode-series", "Port Ashford"), heading);
    panel.append(titleBlock, warning, choices);
    // The small pieces come after every button of the panels, so that New Game is the first a controller or Tab reaches.
    landing.append(panel, settingsPanel, creditsPanel, donationLink(donations), corners.games, corners.account);
    root.append(landing);
    root.onkeydown = event => {
      if (event.key === "Escape" && panel.inert) close();
    };
    showPanel("home");
    container.append(root);
    if (back) fadeTitleIn(root, back);
    let started = false;
    const lobby = createLobby({ root, start, invitation, play(run) {
      started = true;
      frame.className = "";
      document.body.append(root);
      fadeTitle(root, () => root.remove());
      play(run, frame);
    } });
    return { dispose() {
      unwatch();
      if (!started) {
        lobby.dispose();
        if (frame instanceof HTMLVideoElement) {
          frame.pause();
          frame.removeAttribute("src");
          frame.load();
        }
      }
      disposeSettings?.();
      if (!started) root.remove();
      loader.discardFilm();
    } };
  }

  function loading(hold?: () => Promise<void> | null, from?: TitleFrame, back = navigateToLanding) {
    const { load, rate } = media();
    let wait = hold;
    const opening = loader.open({
      film: { move: null, drift: load.clip ?? null, still: load.still },
      from, rate,
      hold: () => wait?.() ?? null,
      back: () => back(),
      start: () => report("start_click"),
    });
    return {
      opening, end: opening.end, failed: opening.failed,
      setBack(next: () => void) { back = next; },
      waitFor(next: () => Promise<void> | null) { wait = next; },
      finished: () => !opening.live(),
    };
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
