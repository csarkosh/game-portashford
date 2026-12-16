import "../terrain.js";
import "./assets.js";
import { startShell } from "@csarkosh/engine/shell";
import { createLiteRenderer } from "@csarkosh/engine/game/lite/renderer";
import type { NoPartsApi } from "@csarkosh/engine/game/lite/noParts";
import { navigateToGame, replaceWithLanding } from "@csarkosh/engine/game/router";
import { EMPTY_GAME, walkSide } from "../game.js";
import { createCapeSide } from "../game/car/side.js";
import { creditsEntries } from "../game/credits.js";
import { installChrome } from "../game/chrome.js";
import { createStatusLine } from "../hud.js";
import { WALK_PROTOCOL } from "../net.js";
import { WORLD_WORKERS } from "../worldWorkers.js";
import { createWalkWorld, type Walker, type WalkState } from "../sim.js";
import { underground } from "./renderer.js";
import { finale, identity, loading, title } from "./screens.js";

export function launch(first: ReturnType<typeof loading>) {
  installChrome();
  let screen: typeof first | undefined = first;
  let playing = true;
  const escaped = () => {
    // Let the last frame finish before releasing the session and its GPU.
    queueMicrotask(() => finale(() => {
      replaceWithLanding();
      window.dispatchEvent(new PopStateEvent("popstate"));
    }));
  };
  const game: typeof EMPTY_GAME = {
    ...EMPTY_GAME,
    // No detective saves, needs, scripted introduction or multiplayer.
    side: host => createCapeSide(host, walkSide(host, true), undefined, { escaped, ready: () => screen?.finished() === true }),
    renderer: (canvas, level, forest, options) => createLiteRenderer<WalkState, Walker, NoPartsApi>(
      canvas, level, null, { ...options, wildlife: false }, underground(forest?.seed ?? 0, (left, total) => screen?.count(left, total))),
  };
  startShell({
    identity, game, protocol: WALK_PROTOCOL,
    away: { still: () => null, credits: creditsEntries },
    statusLine: createStatusLine,
    worldWorker: WORLD_WORKERS.worldWorker,
    worldWorkers: 1,
    scene: () => ({ dispose: () => undefined }),
    probeState: (_level, _seed, forest) => createWalkWorld(forest, false).state,
    side: () => ({
      showLanding(container, _route, shell) {
        playing = false;
        screen?.end();
        screen = undefined;
        return title(container, () => {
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
        playing = true;
        screen ??= loading();
        return screen.opening;
      },
      turnedAway() { screen?.end(); },
    }),
  });
}
