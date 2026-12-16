import "../terrain.js";
import { membership, report, shellEvents } from "./events.js";
import { createLobby, type Lobby } from "./lobby.js";
import { mineTrace } from "./trace.js";
import "./assets.js";
import { onLanguageChange, tr } from "../i18n/tr.js";
import { muteLabel } from "@csarkosh/engine/game/muteButton";
import { pauseMenuModel } from "@csarkosh/engine/game/pauseMenu";
import { startShell } from "@csarkosh/engine/shell";
import { createLiteRenderer } from "@csarkosh/engine/game/lite/renderer";
import type { NoPartsApi } from "@csarkosh/engine/game/lite/noParts";
import { navigateToGame, replaceWithLanding } from "@csarkosh/engine/game/router";
import { EMPTY_GAME, walkSide } from "../game.js";
import { gameAudio, claimTouch } from "./mobile.js";
import { paceLowLoop } from "../game/lowPace.js";
import { SNEAK } from "../game/forest/mineInside/stealth.js";
import { createCapeSide } from "../game/car/side.js";
import { creditsEntries } from "../game/credits.js";
import { installChrome } from "../game/chrome.js";
import { createStatusLine } from "../hud.js";
import { WALK_PROTOCOL } from "../net.js";
import { WORLD_WORKERS } from "../worldWorkers.js";
import { createWalkWorld, type Walker, type WalkState } from "../sim.js";
import { underground } from "./renderer.js";
import { finale, identity, loading, title } from "./screens.js";

// The shell builds these labels once. Reuse its own models and keep the
// existing controls, focus, unsaved graphics selection and session alive.
function translateShell() {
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

export function launch(first: ReturnType<typeof loading>, run: Lobby | undefined) {
  installChrome();
  onLanguageChange(translateShell);
  let screen: typeof first | undefined = first;
  let playing = true;
  const leave = () => {
    run?.dispose();
    run = undefined;
    membership();
  };
  window.addEventListener("pagehide", leave);
  const escaped = () => {
    // Let the last frame finish before releasing the session and its GPU.
    queueMicrotask(() => finale(() => {
      replaceWithLanding();
      window.dispatchEvent(new PopStateEvent("popstate"));
    }));
  };
  const game: typeof EMPTY_GAME = {
    ...EMPTY_GAME,
    audio: () => gameAudio(EMPTY_GAME.audio()),
    side: host => {
      const trace = mineTrace(report);
      const roster = run ??= createLobby();
      const side = createCapeSide(host, walkSide(host, true), undefined, { escaped, run: roster, ready: () => screen?.finished() === true });
      return {
        ...side, progress: trace.progress, matchEnd: trace.end,
        report(state, self, sprinting) {
          side.report(state, self, sprinting);
          roster.update(host.input.engaged);
          trace.step(state.tick, self?.yaw ?? 0, sprinting || SNEAK.sprintHeld);
        },
      };
    },
    renderer: (canvas, level, forest, options) => {
      // The stick and look area both receive pointer events on this canvas.
      canvas.addEventListener("touchstart", claimTouch, { passive: false });
      // A short Safari callback after a touch must not halve the next
      // several frames. Use the game's median cadence as the only limiter.
      const paced = options.paced === true && options.tier === "low";
      const view = createLiteRenderer<WalkState, Walker, NoPartsApi>(
        canvas, level, null, { ...options, wildlife: false, ...(paced ? { paced: false } : {}) },
        underground(forest?.seed ?? 0, (left, total) => screen?.count(left, total), run ??= createLobby()));
      if (!paced) return view;
      return paceLowLoop(view, () => {
        const now = canvas.ownerDocument.timeline?.currentTime;
        return typeof now === "number" ? now : performance.now();
      });
    },
  };
  startShell({
    identity, game, protocol: WALK_PROTOCOL,
    away: { still: () => null, credits: creditsEntries },
    statusLine: createStatusLine,
    worldWorker: WORLD_WORKERS.worldWorker,
    worldWorkers: 1,
    scene: () => ({ dispose: () => undefined }),
    probeState: (_level, _seed, forest) => createWalkWorld(forest, false).state,
    side: page => ({
      showLanding(container, _route, shell) {
        leave();
        playing = false;
        screen?.end();
        screen = undefined;
        return title(container, next => {
          run = next;
          const { pair } = run;
          membership(pair);
          report("play", {party: pair ? 2 : 1});
          playing = true;
          screen = loading();
          navigateToGame("qabtrmqem");
        }, shell.chooseTier);
      },
      landingUp: () => !playing,
      repaint() {}, showPanel() {}, left() {}, played() {}, muteChanged() {}, keepOpening() {}, saveMode() {},
      mode: () => "walk",
      carriesToGame: () => playing && screen !== undefined,
      openingFor() {
        shellEvents(page.telemetry);
        playing = true;
        screen ??= loading();
        return screen.opening;
      },
      turnedAway() { screen?.end(); },
    }),
  });
}
