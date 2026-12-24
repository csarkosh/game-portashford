import "../terrain.js";
import { createGuide } from "./guide.js";
import "../mini/guide.css";
import { membership, report, shellEvents } from "./events.js";
import { createLobby, type Lobby } from "./lobby.js";
import { mineTrace } from "./trace.js";
import "./assets.js";
import { onLanguageChange } from "../i18n/tr.js";
import { translateShell } from "../mini/translateShell.js";
import { exitThroughBlack, ghostParty, liftBlack } from "../mini/handBack.js";
import { startShell } from "@csarkosh/engine/shell";
import { createLiteRenderer } from "@csarkosh/engine/game/lite/renderer";
import type { NoPartsApi } from "@csarkosh/engine/game/lite/noParts";
import { navigateToGame, replaceWithLanding } from "@csarkosh/engine/game/router";
import { EMPTY_GAME, walkSide } from "../game.js";
import { gameAudio, claimTouch } from "./mobile.js";
import { paceLowLoop } from "../game/lowPace.js";
import { SNEAK } from "../game/forest/mineInside/stealth.js";
import { createCapeSide } from "../game/car/side.js";
import { creditsEntries } from "./credits.js";
import { createStatusLine } from "../hud.js";
import { WALK_PROTOCOL } from "../net.js";
import { WORLD_WORKERS } from "../worldWorkers.js";
import { createWalkWorld, type Walker, type WalkState } from "../sim.js";
import { underground } from "./renderer.js";
import { MINE_AIR_ROUTE } from "../game/forest/mineInside/mineAirRoute.js";
import { RACE, RIDE } from "../game/forest/mineInside/race.js";
import { Victory } from "./victory.js";
import { identity, loading, title } from "./screens.js";

export function launch(first: ReturnType<typeof loading>, run: Lobby | undefined) {
  onLanguageChange(translateShell);
  let screen: typeof first | undefined = first;
  let playing = true;
  let guide: ReturnType<typeof createGuide> | undefined;
  let victory:Victory|undefined;
  const leave = () => {
    guide?.close();
    guide=undefined;
    victory?.dispose();
    victory=undefined;
    run?.dispose();
    run = undefined;
    membership();
  };
  window.addEventListener("pagehide", leave);
  const escaped = () => {
    // Let the last frame finish before releasing the session and its GPU.
    queueMicrotask(() => void (victory??=new Victory()).play(MINE_AIR_ROUTE.out,() => {
      replaceWithLanding();
      window.dispatchEvent(new PopStateEvent("popstate"));
    }));
  };
  const game: typeof EMPTY_GAME = {
    ...EMPTY_GAME,
    audio: () => gameAudio(EMPTY_GAME.audio()),
    side: host => {
      const trace = mineTrace(report);
      const localGuide = guide = createGuide(!!host.touchStart);
      const roster = run ??= createLobby();
      const side = createCapeSide(host, walkSide(host, true), undefined, { escaped, run: roster, ready: () => screen?.finished() === true });
      return {
        ...side, progress: trace.progress, matchEnd: trace.end,
        dispose() {
          localGuide.close();
          side.dispose();
        },
        report(state, self, sprinting) {
          side.report(state, self, sprinting);
          if(RACE.phase===RIDE) (victory??=new Victory()).prepare(MINE_AIR_ROUTE.ctx);
          roster.update(host.input.engaged);
          localGuide.step(self?.yaw ?? 0, sprinting || SNEAK.sprintHeld, host.input.engaged);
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
        underground(forest?.seed ?? 0, run ??= createLobby(), (pose, fov) => guide?.project(pose, fov)));
      if (!paced) return view;
      return paceLowLoop(view, () => {
        const now = canvas.ownerDocument.timeline?.currentTime;
        return typeof now === "number" ? now : performance.now();
      });
    },
  };
  exitThroughBlack();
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
        // The title fades up over what is left of the screen (the loading screen, or Exit's black), which goes once it is up.
        const unghost = ghostParty();
        leave();
        playing = false;
        const under = screen;
        screen = undefined;
        return title(container, (next, from) => {
          run = next;
          const { pair } = run;
          membership(pair);
          report("play", {party: pair ? 2 : 1});
          playing = true;
          screen = loading(undefined, from);
          navigateToGame("qabtrmqem");
        }, shell.chooseTier, () => { under?.end(); unghost(); liftBlack(); });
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
