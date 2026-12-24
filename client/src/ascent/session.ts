import "../terrain.js";
import "./assets.js";
import { membership, report, shellEvents } from "../mini/events.js";
import { translateShell } from "../mini/translateShell.js";
import { exitThroughBlack, ghostParty, liftBlack } from "../mini/handBack.js";
import { gameAudio, claimTouch } from "../mini/mobile.js";
import { onLanguageChange } from "../i18n/tr.js";
import { startShell } from "@csarkosh/engine/shell";
import { navigateToGame, replaceWithLanding } from "@csarkosh/engine/game/router";
import { visit } from "./night.js";
import { COLD_LOOK, coldOpenGame } from "../game/coldOpen/coldGame.js";
import { makeColdScare } from "../game/coldOpen/coldScare.js";
import { createLoadHold } from "../game/opening/loadHold.js";
import { creditsEntries } from "./credits.js";
import { createStatusLine } from "../hud.js";
import { WALK_PROTOCOL } from "../net.js";
import { WORLD_WORKERS } from "../worldWorkers.js";
import { createWalkWorld } from "../sim.js";
import type { Lobby } from "./lobby.js";
import { finale, identity, loading, title } from "./screens.js";
import { journey } from "./journey.js";
import { useCaptionTone } from "../game/captionTone.js";
import { ascentCaptionTone } from "./captions.js";

export function launch(first: ReturnType<typeof loading>, run: Lobby | undefined) {
  onLanguageChange(translateShell);
  // Her lines, the creature's and the thoughts take Down Below's framed caption look.
  useCaptionTone(ascentCaptionTone);
  const hold = createLoadHold();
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
  const trip = journey(() => run, report);
  first.waitFor(hold.after);
  const weather = () => {
    const storm=((run?.layout ?? 0)%7)/6;
    return { ...COLD_LOOK.weather, rain:.31+.34*storm, mist:.025+.09*(1-storm), cloudCover:.76+.22*storm };
  };
  // No glow (`LookGlow`): the cold open's halation, a blur 32 quarter-frame texels wide of everything over its threshold, took the lit mist round
  // each lantern and laid it over the memories standing in that light (a black figure came out as light as the mist beside it). The light's gold
  // is the rest filter's (`walkView.ts`), drawn over the picture and not over the figures alone.
  const look={ ...COLD_LOOK, glow:undefined, weather:weather() };
  const cold = coldOpenGame({
    started() { hold.begin(); trip.reset(); },
    stopped: hold.drop, party: () => false, catchBegun() {},
    end: escaped, endBare: escaped, journey: trip,
  }, null, look, makeColdScare, undefined, undefined, undefined, hold.done);
  const game: typeof cold = {
    ...cold,
    audio: () => gameAudio(cold.audio()),
    renderer(canvas,level,forest,options) {
      canvas.addEventListener("touchstart", claimTouch, { passive: false });
      return cold.renderer(canvas,level,forest,{ ...options, wildlife:false });
    },
    side(host) {
      const side = cold.side(host);
      return {
        ...side, progress: trip.progress, matchEnd: trip.end,
        report(state, self, sprinting) {
          side.report(state, self, sprinting);
          run?.update(host.input.engaged);
        },
      };
    },
  };
  exitThroughBlack();
  startShell({
    identity, game, protocol: WALK_PROTOCOL,
    away: { still: () => null, credits: creditsEntries },
    statusLine: createStatusLine,
    worldWorker: () => WORLD_WORKERS.worldWorker(),
    worldWorkers: 2,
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
          screen = loading(hold.after, from);
          Object.assign(look.weather,weather());
          navigateToGame(visit(next.layout));
        }, shell.chooseTier, () => { under?.end(); unghost(); liftBlack(); });
      },
      landingUp: () => !playing,
      repaint() {}, showPanel() {}, left() { hold.drop(); }, played() {}, muteChanged() {}, keepOpening() {}, saveMode() {},
      mode: () => "walk",
      carriesToGame: () => playing && screen !== undefined,
      openingFor() {
        shellEvents(page.telemetry);
        playing = true;
        screen ??= loading(hold.after);
        return screen.opening;
      },
      turnedAway() { screen?.end(); },
    }),
  });
}
