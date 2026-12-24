import { yardSolids } from "../game/redhunt/yard.js";
import "../terrain.js";
import "./assets.js";
import redLevel from "../../levels/redhunt.json" with { type: "json" };
import { membership, report, shellEvents } from "../mini/events.js";
import { translateShell } from "../mini/translateShell.js";
import { exitThroughBlack, ghostParty, liftBlack } from "../mini/handBack.js";
import { gameAudio, claimTouch } from "../mini/mobile.js";
import { onLanguageChange } from "../i18n/tr.js";
import { afterNextPaint } from "@csarkosh/engine/game/paint";
import { startShell } from "@csarkosh/engine/shell";
import { detectTier } from "@csarkosh/engine/game/quality";
import { createLiteRenderer } from "@csarkosh/engine/game/lite/renderer";
import type { NoPartsApi } from "@csarkosh/engine/game/lite/noParts";
import { createClientSession } from "@csarkosh/engine/net/client";
import { createHostSession } from "@csarkosh/engine/net/host";
import { navigateToGame, replaceWithLanding } from "@csarkosh/engine/game/router";
import { EMPTY_GAME } from "../game.js";
import { creditsEntries } from "./credits.js";
import { createStatusLine } from "../hud.js";
import { WALK_PROTOCOL } from "../net.js";
import { WORLD_WORKERS } from "../worldWorkers.js";
import { createWalkWorld, type Walker, type WalkState } from "../sim.js";
import { pushHour } from "../game/redhunt/ending.js";
import { RED_WALK, createRedWorld, redLink } from "../game/redhunt/redWorld.js";
import type { CameraPose } from "@csarkosh/engine/game/lite/cameraPose";
import { RED_LOOK, redPart } from "../game/redhunt/renderer.js";
import { redLookFor } from "../game/redhunt/redLook.js";
import { createRedSide } from "../game/redhunt/side.js";
import { prepareRedSound, redAudio } from "../game/redhunt/redSound.js";
import { Run } from "../wood/world/run.js";
import { redRun } from "../game/redhunt/run.js";
import { RISE_SECONDS } from "../game/redhunt/sextonPose.js";
import { nearSexton, viewsOf } from "../game/redhunt/views.js";
import "../mini/guide.css";
import { machineSolids, mount } from "../game/redhunt/works.js";
import { expedition } from "../wood/world/expedition.js";
import { actionsFor, doorsOf, end } from "../wood/world/progress.js";
import { SCENES, parseScene, sceneBuild, worksEntry } from "../game/redhunt/link.js";
import { useCaptionTone } from "../game/captionTone.js";
import { redCaptionTone } from "./captions.js";
import { clear } from "./clear.js";
import { createLobby, type Lobby } from "./lobby.js";
import { finale, identity, loading, title } from "./screens.js";

/**
 * Makes the run's world from the lobby's layout and hands it to the walking rule. Called where a play begins, before the session spawns its
 * player (the walker is stood at `link.start` by `RED_RULES.spawn`, which reads `redLink`), never from a frame hook.
 */
let warnedScene = false;
function stand(layout: number) {
  const base = new Run({ seed: layout }, undefined, expedition(layout));
  const { world } = base;
  let run = base;
  let start = world.start;
  // The generated approach may bend away from the church. Frame the first
  // walkable stretch so the ringing phone and the trail agree at spawn.
  const first = base.target;
  let yaw = Math.atan2(first.x - start.x, first.z - start.z);
  // A `?scene=` link (development or preview builds) puts the game at the scene's beat, reached by play on this world (`link.ts`); a world it cannot be made on starts as a game does.
  const scene = parseScene(location.search, sceneBuild());
  if (scene !== null) {
    try {
      const made = new URLSearchParams(location.search).get("works")==="1" ? worksEntry(scene,world) : SCENES[scene].at(world);
      run = made.run;
      start = made.pos;
      yaw = made.yaw;
      if(scene==="mill" && new URLSearchParams(location.search).get("power")==="1"){
        // Preview the switch with the mill puzzle solved, leaving the actual
        // splice, light change, checkpoint and bell to the normal interaction.
        run.progress.records|=1;
        run.progress.stages[0]=end(world,0)-1;
        const switchAt=actionsFor(world,run.progress).find(a=>a.area===0 && a.kind==="splice")!;
        start={...switchAt.at};
        run.player={...start};
        const face=mount(world,switchAt).f;
        yaw=Math.atan2(face.x,face.z);
      }
    } catch (error) {
      // Said once in the console (development and preview builds, the builds that honour `?scene=`), so a link that did not land is not a silent normal game.
      if (!warnedScene) {
        warnedScene = true;
        console.warn("scene " + scene + " cannot be made on world " + world.seed + ": " + String(error));
      }
    }
  }
  if (sceneBuild() && new URLSearchParams(location.search).get("ending") === "1") {
    restoreLines(run);
    const phone = actionsFor(world, run.progress).find(a => a.kind === "phone");
    if (phone) {
      start = { ...phone.at };
      run.player = { ...start };
      yaw = Math.atan2(world.tower.x - start.x, world.tower.z - start.z);
    }
  }
  // A preview can start on the final return trail immediately before the toll.
  if (sceneBuild() && new URLSearchParams(location.search).get("hunt") === "3") {
    const trail = world.paths.filter(p => p.kind === "main" && p.site === 0).sort((a,b) => b.length-a.length)[0];
    if (trail) {
      restoreLines(run);
      start = { ...trail.line[Math.floor(trail.line.length / 2)]! };
      run = new Run({ ...run.save, checkpoint: start }, undefined, world);
      run.bell.splice(3);
      const ahead = run.target;
      yaw = Math.atan2(ahead.x - start.x, ahead.z - start.z);
    }
  }
  redRun.current = run;
  const hand = { at: { x: 0, z: 0 }, exposure: 0 };
  redLink.current = {
    world, doors: () => doorsOf(world, (redRun.current ?? run).progress), start, yaw, solids: [...yardSolids(world),...machineSolids(world)],
    // The hand that holds the walker, read by the walking rule each tick (one record, rewritten).
    crowd: () => redRun.current?.phase === "walk" ? redRun.current.crowd : [],
    hand: () => {
      const now = redRun.current ?? run;
      const pulling = now.phase === "walk" ? now.pulling : null;
      if (pulling === null) return null;
      hand.at.x = pulling.x; hand.at.z = pulling.z; hand.exposure = now.exposure;
      return hand;
    },
  };
}

/** Development only: every area mended and the phone lifted, so the next thing to do is to answer it. */
const mendAll = import.meta.env.DEV ? () => {
  const run = redRun.current;
  if (run) restoreLines(run);
} : undefined;

function restoreLines(run: Run) {
  const { world } = run;
  run.progress = { ...run.progress, read: true, stages: [end(world, 0), end(world, 1), end(world, 2)], records: 7, tools: 3, gates: 3, last: 2 };
}

export function launch(first: ReturnType<typeof loading>, run: Lobby | undefined) {
  onLanguageChange(translateShell);
  let screen: typeof first | undefined = first;
  let playing = true;
  let pointing: ((pose: CameraPose, fov: number) => void) | undefined;
  let place: ((x: number, z: number, yaw: number, pitch?: number) => void) | undefined;
  run ??= createLobby();
  // The voices, the effects and the score's instruments, behind the loading screen: it holds until they are made, so the first ring, the bell and the strike exist when they are wanted.
  // Bounded: a sound that does not come in 20 s is played without.
  const ready = Promise.race([prepareRedSound(), new Promise<void>((resolve) => { window.setTimeout(resolve, 20000); })]);
  const waitForSound = () => ready;
  first.waitFor(waitForSound);
  // The world is made first: the loading screen is already up (`main.ts` makes it before it imports this). Mum's and the shadows' lines then take
  // Down Below's framed caption look, so a world that fails to build leaves no tone behind.
  stand(run.layout);
  useCaptionTone(redCaptionTone);
  const leave = () => {
    run?.dispose();
    run = undefined;
    membership();
    clear();
  };
  const escaped = () => {
    // Let the last frame finish before releasing the session and its GPU.
    queueMicrotask(() => finale(() => {
      replaceWithLanding();
      window.dispatchEvent(new PopStateEvent("popstate"));
    }));
  };
  window.addEventListener("pagehide", leave);
  const game: typeof EMPTY_GAME = {
    ...EMPTY_GAME,
    // The episode's own level: one tiny brush 12 m under the floor. The empty game's level is a 16 m slab with its top at y 0 (`levels/yard.json`), which the renderer draws
    // under any world with no forest (engine `lite/renderer.ts:1487`) and which z-fought the floor. Only `lite/renderer.ts:1487` (draws the brushes) and `:1518` (the start, when none
    // is given: the episode always gives one) read the level here; the walk's ground is the world's, and the level id is the forest's (`sim/forest.ts:372`), so peers meet as before.
    level: redLevel as unknown,
    // The shell reads this one look once (`app.ts:300`, `gameLook(game.look)`) for what does not change with the tier: the starting hour (`app.ts:364`), the base weather and its name
    // (`app.ts:512-517`), the ambient bed (`app.ts:529`). The tier's own exposure, haze, lift and the palette's warm values are given to the renderer (`renderer` below: `redLookFor(tier)`), the only reader of them,
    // so the tiers share every field the shell reads (`night.test.mjs`, "one look a tier").
    look: RED_LOOK,
    // Where the player's look starts: the walker's own start, facing the church (the input's first yaw is this one, not the spawn's).
    startOf: seed => {
      const link = redLink.current;
      return link === null ? EMPTY_GAME.startOf(seed) : { x: link.start.x, z: link.start.z, yaw: link.yaw };
    },
    audio: () => gameAudio(redAudio()),
    side: host => {
      const side = createRedSide(host, escaped);
      pointing = side.project;
      place = side.place;
      return {
        ...side,
        report(state, self, sprinting) {
          side.report(state, self, sprinting);
          run?.update(host.input.engaged);
          // Development only: where the walker stands, the hunt's run and the bell's own call to bring a hunt on (`tollIn`), for a measuring script.
          if (import.meta.env.DEV && self) (globalThis as { __redHunt?: unknown }).__redHunt = { x: self.pos.x, y: self.pos.y, z: self.pos.z, yaw: self.yaw, tower: redLink.current?.world.tower, start: redLink.current?.start, run: redRun.current, toll: (seconds = 1) => redRun.current?.bell.tollIn(seconds), hour: host.appliedHour, setHour: (hour: number) => pushHour(host, hour, true), mend: mendAll, catch: () => redRun.current?.caught(), place, views: () => (redRun.current === null ? [] : viewsOf(redRun.current.world)), nearSexton: (away?: number) => { const r = redRun.current; const m = r?.monsters.find((q) => q.age >= RISE_SECONDS); return r === null || r === undefined || m === undefined ? null : nearSexton(r.world, m, r.player, away); } };
        },
      };
    },
    renderer: (canvas, level, _forest, options) => {
      // The stick and look area both receive pointer events on this canvas.
      canvas.addEventListener("touchstart", claimTouch, { passive: false });
      // No forest: the engine's sky and air over the scene's one ground.
      return createLiteRenderer<WalkState, Walker, NoPartsApi>(canvas, level, null, { ...options, look: redLookFor(options.tier ?? detectTier(globalThis.navigator)), wildlife: false }, redPart((pose, fov) => pointing?.(pose, fov)));
    },
    host: (_level, _seed, clock, o) => createHostSession(RED_WALK, createRedWorld(o.forest, true), clock, { levelId: o.forest.levelId, hostPeerId: o.hostPeerId }),
    join: (_level, _seed, transport, clock, o) => createClientSession(RED_WALK, createRedWorld(o.forest, false), transport, clock, { expectedLevelId: o.expectedLevelId }),
  };
  exitThroughBlack();
  startShell({
    identity, game, protocol: WALK_PROTOCOL,
    away: { still: () => null, credits: creditsEntries },
    statusLine: createStatusLine,
    // The worker still builds the engine's town for the fixed token, which the episode does not draw.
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
          report("play", { party: pair ? 2 : 1 });
          playing = true;
          // The loading screen first, painted, and only then the world's build (0.2 to 1 s on a laptop, several seconds on a phone): the title does not freeze.
          const mine = loading(undefined, from);
          mine.waitFor(waitForSound);
          screen = mine;
          void new Promise<void>(afterNextPaint).then(() => {
            if (screen !== mine) return;
            try {
              stand(next.layout);
              // `leave` (the title is up) let the tone go; a new play takes it again before its HUD is made.
              useCaptionTone(redCaptionTone);
              navigateToGame("qabtrmqem");
            } catch (error) {
              leave();
              report("start_fail", { stage: "world" });
              console.error(error);
              mine.failed();
            }
          });
        }, shell.chooseTier, () => { under?.end(); unghost(); liftBlack(); });
      },
      landingUp: () => !playing,
      repaint() {}, showPanel() {}, left() {}, played() {}, muteChanged() {}, keepOpening() {}, saveMode() {},
      mode: () => "walk",
      carriesToGame: () => playing && screen !== undefined,
      openingFor() {
        shellEvents(page.telemetry);
        playing = true;
        if (screen === undefined) {
          screen = loading();
          screen.waitFor(waitForSound);
        }
        return screen.opening;
      },
      turnedAway() { screen?.end(); },
    }),
  });
}
