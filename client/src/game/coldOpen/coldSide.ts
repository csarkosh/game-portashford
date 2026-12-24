/**
 * The cold open's half of a session: the day's clock's half held at the title's hour (`walkSide(host, true)`), with none of the detective's:
 * no line at a door, no map and no watch, no hand or torch, none of their keys, no lamp, and no press let through; the only captions her
 * lines'. It runs the scene: the visits (`visits.ts`, the scene's `director`) stepped once a frame, after the sync, with the eye as the
 * camera has it, writing the stage the renderer's part draws (`creatureParts.ts`); the beats they bring handed to the scene's listeners
 * (`coldCues.ts`: the motif's cues and the scene's own sounds); and the catch when the last visit's hold ends (`coldCatch.ts`).
 *
 * - **Time** is the scene's own: it counts only frames played (the controls engaged and not held by anything but the catch), each at most
 *   `FRAME_MAX` (a stall, a shader's compile or a render, is not a second played). The opening holds her feet and the sweep has the camera
 *   without holding the controls (`suppressed`), so the clock runs through both; it stops only for a real pause and before "Click to start".
 *   A pause stands all of it still: the waking looks, the sweep, the beam's fade and its shimmer, a turn, the hold, her line (cut, and
 *   spoken again from its start on play, as the drive in's lines are).
 * - **The opening** (the scene's `opening`, `coldWorld.ts`'s `openingFor`), by the scene's played time from her first frame: she stands at
 *   the dock's end, her feet held, and her look is set each frame (`setLook`) on the waking script (`wake.ts`: the sea, then the town's red
 *   windows). From `sweepAt` the sweep (`sweep.ts`) has the camera: its pose is written to the stage each frame (`stage.sweep`, which the
 *   renderer's part flies the camera by) until its end, her arms (the hand, the torch and the watch) kept down meanwhile and given back as
 *   they were at its end, and her own look is held where the sweep will end (her eye facing home), turned by whole turns to lie within a
 *   half turn of the look before it (`yawNear`), so neither the engine's blend between ticks nor the hand-over can spin a full turn. Home's
 *   beam (`stage.beam`) fades in over `BEAM_FADE` from the sweep's `beamAt` (under calm, from her turn to home) and holds at 1 to the
 *   scene's end, the catch and the scare's fade among it, its clock (`stage.beamClock`) the scene's played time, stepped after the catch
 *   too while the scare still shows the game's frame. Her lines (`OPENING_LINES`) at `line1At` and `line2At`. The mouse, the stick and the
 *   keys do nothing until `handOver` (the sweep's end): the look the sweep ended on is then the player's, so the controls come back with
 *   no jump. Under the calm choice there is no sweep: her look turns to home, the beam fades in, then line 2 and the controls.
 * - **A visit** (`visit`): the view is turned to the creature's head over the visit's `turn` (`lookSteer.ts`: by the shorter way, starting
 *   and stopping softly), her feet stopped for it, and the look written each frame; the mouse and the stick do nothing while it turns, and
 *   what they did is dropped, not kept for after (the look is set again each frame). As the turn reaches the head (at once where the
 *   visit has no turn, as under the calm choice where it stands in the frame): whatever of the voices is under way is cut, then the creature's voice (`voice`): its
 *   line (`creatureLines.ts`), then her reaction from the moment its line ends (`herVoice.ts`), each levelled with room for what sounds
 *   with it (`voiceLevel`, `herLevel`, `reserveFor`). Then the controls are the player's again, still facing it.
 * - **The picture's distortion** (`coldScore.ts`'s `seen` sections): each of visits 1 to 6 anchors its own as its figure is stood
 *   (`visitN`; the last's comes with its hold, the `lull`), and the scare's `seen` gate is held open while the figure on the stage is in
 *   the frame (`stage.inView`), shut once it has been out of it for `SEEN_LINGER` of play (so a figure on the frame's edge never flickers
 *   it), and shut as the catch begins. The scare is told whether to split the picture (not on the low tier) and whether the scene is
 *   calm, which the side reads once, as it starts, for the scare and the catch alike.
 * - **The last** (`hold`): after its turn the view follows its head, and the player can neither look away nor move, through any pause,
 *   until the catch; where it had no turn (calm, in the frame) the look held is the one the player has. Her scream is cut by the catch.
 * - **The creature's shaking** (`twitch.ts`, seeded by the world's): stepped each frame by the frame's played time, at the visit whose
 *   voice has come (from that beat, when the view reaches its head, until the figure has left the stage, whatever visit comes meanwhile;
 *   none before it, so nothing shakes or is heard ahead of its voice), calm or not as the visits are (read once), its joints' angles written on the stage for the
 *   renderer's part to pose it by (`stage.joints`), with the head's shift, the parts shaking and the poses kept for the smear
 *   (`stage.shake`); each rattle of a burst the shake hears (at most 3 in any 33 ms of its clock, never two within 8 ms, each at `RATTLE_GAIN` of a snap's level) is played as a dry snap (`coldSnap`)
 *   at the stage's fade, at its own step of the shake's clock a short way ahead (`RATTLE_LEAD` less how long before the frame's end that
 *   step came), so it sounds alike at any frame rate, placed by its bearing from the eye as the player faces (its joint stood where the
 *   figure stands, `jointAt`). At the catch the shake settles: every part at rest and nothing kept for the smear, as the catch holds the
 *   picture. Under calm nothing shakes and nothing is heard. Nothing is heard with nothing on the stage. Her lines are levelled with
 *   room for the rattle at its loudest (`RATTLE_SUM` snaps at the visit's level) where it plays.
 * - **Its smoke** (`smoke.ts`): the stage's smoke is at the size of the visit on the stage (`stage.figure`; where the stage does not say,
 *   the latest come), and its clock runs by played time, at a fraction
 *   of its speed under calm (`stepSmoke`), so the renderer's part draws it drifting slowly and still in a pause (`stage.smoke`).
 * - **The scene's sound** (`coldSound.ts`, worn by the cold open's bus, `coldBus.ts`) is started at the first frame, and the bus unlocked then by the
 *   side itself: the Play click that took the mouse came before the session's bus was made, and the engine unlocks it only at a click in
 *   the session, which a player who walks with the keys may never make. The gutter is placed by the bar (`gutterPlace`), the page's own
 *   audio opened (`coldPageAudio.ts`, the title card's music), and each frame the sound is fed the player's place, facing, footing and
 *   whether the scene is played.
 * - **Every buffer the scene plays** is rendered while the scene loads, from the one render queue (`coldQueue.ts`: the scene's sounds,
 *   the motif's variants and the card's music, what is heard first first), so that playing one costs nothing; nothing runs before the bus
 *   is unlocked. The arithmetic runs in the scene's render worker (`coldRenderWorker.ts`, made as the side is made, asked at the unlock and
 *   ended with the scene, or with a start that fails),
 *   and the page makes and fills the buffers a slice a frame (`renderSlices.ts`: never more than a few milliseconds of a frame); with no
 *   worker the page renders them too, a slice a frame. Once the queue is done its frames are the session's after this one (`scene.spare`: the drive
 *   in's music, a slice a frame), until the catch begins.
 * - **The scare** (`coldScare.ts`, where the clip ships: `scene.scare`, called as the side is made, so its frames are decoded while the
 *   scene is young) is handed the scene's sounds (the tear and the crackle), its held gain (the roar's level), its duck and the game's
 *   canvas; it is told the lull as it begins, where a scene brings one (the build, and the swell under it where it plays its full variant;
 *   the visits bring none, so the scare's first section is the catch's), and each frame
 *   whether the scene is played (its clock stands still in pause, the layers keep their frame); the catch tells it the sting ahead and
 *   as it comes (the finish), and times its end from the finish's; it is let go as the session goes by any road, and at once where the
 *   scene ends for a party; the sting's beat says whether the finish plays (and whether calm) and when its section ends (the blast's fade
 *   is timed from it), and its end is heard as the `black` beat.
 * - **A party** is never played in: on the first frame played once a lobby is there (an Invite from the pause screen; the host is shown the
 *   link while paused, so the end waits for play to resume) the scene ends with no catch, so the flag is not written.
 * - **The console's `coldstate` and `coldnext`** (a development build, or `?cmd=debug`) show the visits' state and bring the next visit.
 *   Under the same rule a measuring tool has the cold open's hook while the session runs (`coldDebug.ts`), with the scene's mix (`mix`),
 *   the page's sound as a stream (`audio`), the scare's readout and score, and the picture as the player sees it (`picture`).
 */
import type { AmbientAudio } from "@csarkosh/engine/game/ambientAudio";
import type { SessionHost, SessionSide } from "@csarkosh/engine/game/sessionGame";
import type { WalkClient, WalkHost, WalkRenderer } from "../../game.js";
import type { WalkHud } from "../../hud.js";
import { INTERACT_BIT, LAMP_BIT } from "../../sim/car/tuning.js";
import type { WalkState, WalkWorld, Walker } from "../../sim.js";
import { COLD_DEBUG_DEV_ONLY } from "../words.js";
import { resetHand } from "../hand/handSwitch.js";
import { resetWatch } from "../hand/watchSeen.js";
import type { GameSoundApi } from "../sound.js";
import { flashChoice } from "../flashing.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { footGround } from "../../sim/footGround.js";
import { CatchPicture } from "../scare/catchPicture.js";
import { EyeDeath, showsEyes } from "./eyeScare.js";
import { createEyeFrames, noFootage } from "./eyeFrames.js";
import { eyeFiles } from "./eyeClipFiles.js";
import type { ScareState } from "../scare/score.js";
import { gazeState } from "./gazeLook.js";
import { CAUGHT_S } from "../forest/mineInside/stealth.js";
import { WalkHome } from "./walkHome.js";
import { WalkView } from "./walkView.js";
import { createCatch } from "./coldCatch.js";
import { coldDebug, installColdDebug, nextLine, sceneLine, type ColdSeenLook, type ColdSoundEntry } from "./coldDebug.js";
import type { ColdBeat, ColdBeatListener, SceneBeat } from "./coldCues.js";
import { COLD_MIX, RATTLE_GAIN, RATTLE_SUM, SWELL_PEAK, bearingPan, dbGain, herLevel, overLevels, snapDb, swellLevel, voiceLevel, type VoiceReserve } from "./coldMix.js";
import { MoveButton } from "@csarkosh/engine/sim/core";
import { HAND_SWITCH } from "../hand/handSwitch.js";
import { WATCH_SEEN } from "../hand/watchSeen.js";
import type { HerLineId } from "./herLines.js";
import { sweepEnd, sweepPoseAt, type CameraPose } from "./sweep.js";
import { SWEEP_AT, wakeLookAt } from "./wake.js";
import type { ColdOpening } from "./coldWorld.js";
import { createHerVoice, creatureTable, visitSeconds, type HerFiles } from "./herVoice.js";
import { SEEN_GATE } from "./coldScore.js";
import { VISITS } from "./visits.js";
import { aimAt, createLookSteer, type LookTarget } from "./lookSteer.js";
import type { VisitsInput, VisitsState } from "./visits.js";
import type { ColdPageAudio } from "./coldPageAudio.js";
import { createRenderQueue, sceneRunner, WALK_RENDERS } from "./coldQueue.js";
import { FINISH, catchFinish, splitsHere, type ColdScareMaker } from "./coldScare.js";
import { coldSoundOf, type ColdFeed } from "./coldSound.js";
import { jointAt } from "./creatureSkeleton.js";
import { createTwitch } from "./twitch.js";
import { stepSmoke } from "./smoke.js";
import { homeLight, type HomeLightKnob, type HomeLightValues } from "./coldLight.js";
import type { ColdMix } from "./coldMix.js";
import { COLD_NEXT_COMMAND, COLD_STATE_COMMAND } from "./coldOpenCommand.js";
import { awayMark } from "../town/away.js";
import { modelsAhead } from "../town/modelsAhead.js";
import type { ColdOpenHooks } from "./coldOpen.js";
import type { DirectorView, Placed, Stage } from "./director.js";
import { homeFor, measuringRoute } from "./home.js";
import { setSolids } from "../solidBoxes.js";
import { createSceneAir, OPENING_MIST } from "../sceneAir.js";

type ColdSide = SessionSide<WalkWorld, WalkState, Walker, WalkRenderer, WalkHost, WalkClient>;
type ColdHost = SessionHost<WalkWorld, WalkRenderer, AmbientAudio & GameSoundApi, WalkHud>;

/** The interact and lamp bits, which nothing in the cold open answers. */
const PRESSES = INTERACT_BIT | LAMP_BIT;

/** How long a console line stands, ms. */
const FLASH_MS = 4000;

/** How long after a party is first seen the scene waits for the host to play again, before it ends for the party without the card (ms). */
export const PARTY_WAIT_MS = 20_000;

/** How many screen frames the measuring hook's log of the scare's sound keeps. */
const SOUND_LOG = 300;

/** The most time one frame hands the scene, seconds. */
export const FRAME_MAX = 0.1;

/** How long home's beam takes to fade in, seconds of play (a smoothstep from nothing to whole). */
export const BEAM_FADE = 1.2;
/** Seconds of play for the window shafts and roadside fog to settle in after the camera returns. */
const STREET_FADE = 2.4;
/**
 * Her two lines of the opening, by the keys her voice has: line 2's words ("Why are the windows red? ...") are those of the line her voice
 * keys `opening`; line 1 ("Where... How did I get out here?") has no file or words under a key of its own yet (null: nothing said at its time).
 */
export const OPENING_LINES: Readonly<{ line1: HerLineId | null; line2: HerLineId | null }> = Object.freeze({ line1: null, line2: "opening" });
/** With no turn (calm, in the frame), how long after the visit comes its voice is: her breath held first, s. */
export const BREATH_CATCH = 0.12;
/** How far ahead of now a rattle is played at its own step of the shake's clock, s: longer than a frame at 30 a second. */
export const RATTLE_LEAD = 0.05;
/** No two rattles sound within this of each other, s. */
export const RATTLE_MIN_GAP = 0.008;
/** How long the distortion's gate stays open once the figure has left the frame, s of play: never more than a few opens a second. */
export const SEEN_LINGER = 0.4;

/** `yaw` turned by whole turns to lie within a half turn of `near`: a look kept with no full turn in it, so no blend or ease from `near` spins round. */
export function yawNear(near: number, yaw: number): number {
  return near + Math.atan2(Math.sin(yaw - near), Math.cos(yaw - near));
}

function fadeIn(t: number, duration: number): number {
  const u = Math.min(1, Math.max(0, t / duration));
  return u * u * (3 - 2 * u);
}

export function beamLevel(t: number): number {
  return fadeIn(t, BEAM_FADE);
}

/** What steps the scene each frame (`visits.ts`, made at the first frame with a player): its beats, the stage it writes, its state, and the console's `coldnext`. */
export type SceneDirector = {
  step(input: VisitsInput): readonly SceneBeat[];
  readonly stage: Stage;
  state(): VisitsState;
  next(): void;
};

/** What the scene is made with: what steps it (made at the first frame with a player), and who hears its beats. */
export type ColdScene = {
  director(): SceneDirector;
  /** The opening (`coldWorld.ts`'s `openingFor`, read at the first frame with a player); none: the controls are the player's from the first frame. */
  opening?: () => ColdOpening | null;
  /** Her lines' files, fetched and decoded as the side is made, a null for one that did not arrive; none: she is not heard (her captions still come). */
  voice?: (signal: AbortSignal) => Promise<HerFiles>;
  listeners: readonly ColdBeatListener[];
  /** Home's light's knob, shared with the renderer part (`creatureParts.ts`), for the measuring hook's `light`. */
  light?: HomeLightKnob;
  /** Which look the scene was made with, for the measuring hook (absent: the built one). */
  look?: ColdSeenLook;
  /** The page's own audio, which outlives the session: the title card's music, and the measuring hook's stream. */
  page?: ColdPageAudio | null;
  /** Where the gutter runs (the bar's downpipe), or null where the town has no bar. */
  gutter?: () => { x: number; z: number } | null;
  /** Makes the session's scare as the side is made; none, or null made: the black alone. */
  scare?: ColdScareMaker | null;
  /** The scene has all its own files and its scare's clip: the page may fetch what the session after it will read. Told once. */
  filesIn?: () => void;
  /**
   * The scene's own loading is done: nothing it needs is still loading or baking (the renderer's items, the town's build and textures among
   * them, none waiting; the forest's first fill drawn and its bakes landed; the scare's clip decoded, or failed; its own render queue done). Told once,
   * looked at with the files (`FILES_LOOK_FRAMES`): the loading screen waits for it (`opening/loadHold.ts`).
   */
  loaded?: () => void;
  /** A slice of work for the session after it, in each frame once the scene's own render queue is done, until the catch: whether there is more. */
  spare?: () => boolean;
  /**
   * Asks the page to make the next session's world ahead, off the page's thread (the engine's `PageHost.nextWorld`). Asked once, on the first frame
   * where its own render queue is done (so that the render worker is up and through before a second worker starts beside it) and the scare's clip is
   * ready, whatever the renderer still waits for and whatever is still fetched ahead, and at the latest on the first frame of the catch
   * (`worldAskedLate` in `__portAshtonAway()`); never in a party, nor once the scene has ended for one.
   */
  askWorld?: () => void;
};

/** How many frames apart the scene looks whether its files are in. */
export const FILES_LOOK_FRAMES = 30;

/**
 * The way home on foot the scene plans for world `seed` (`homeFor`), as the route's flat list of x and z, or null where there is no home:
 * what the measuring hook reads (`measuringRoute`): walkable from its first point, the dock's start, to its last.
 */
export function routeOf(seed: number): readonly number[] | null {
  return measuringRoute(seed);
}

/**
 * The eye as the camera has it after this frame's sync: its place, and whether a point is on the canvas (`margin`: that share of the
 * canvas's width and height more on each side). Nothing is in the frame of a canvas with no size.
 */
export function cameraView(renderer: Pick<WalkRenderer, "project" | "cameraPosition">, canvas: Pick<HTMLCanvasElement, "clientWidth" | "clientHeight">): DirectorView {
  const p = { x: 0, y: 0, z: 0 };
  return {
    eye: renderer.cameraPosition(),
    inFrame(x, y, z, margin) {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!(w > 0 && h > 0)) return false;
      p.x = x;
      p.y = y;
      p.z = z;
      const at = renderer.project(p);
      if (at === null) return false;
      return at.x >= -margin * w && at.x <= (1 + margin) * w && at.y >= -margin * h && at.y <= (1 + margin) * h;
    },
  };
}

export function createColdOpenSide(
  host: ColdHost,
  base: ColdSide,
  hooks: ColdOpenHooks,
  scene: ColdScene,
  later: (ms: number, fn: () => void) => () => void = (ms, fn) => {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  },
): ColdSide {
  /** The scene ended for a party, with no catch. */
  let left = false;
  /** What cancels the wait for the host to play again, once a party has been seen. */
  let partyWait: (() => void) | null = null;
  /** The scene ends for a party: with the title card where the host has played again, and straight to the detective's session otherwise. */
  const endFor = (card: boolean): void => {
    if (left || caught.begun) return;
    left = true;
    partyWait?.();
    partyWait = null;
    // Never played now: its frames are freed and its layers taken off.
    scare?.dispose();
    // Her line and its caption go with the scene.
    voice.end();
    if (card) hooks.end();
    else hooks.endBare();
  };
  /** Whether the session has had a frame: the console's words are answered only then (an address that carries them is not acted on). */
  let framed = false;
  let filesTold = false;
  /** Whether the scene's loading has been said to be done (`scene.loaded`): once. */
  let loadedTold = false;
  /** The renderer whose forest is watched, and whether its first fill is drawn (`forestReady`): looked at again for a renderer made anew. */
  let forestOf: object | null = null;
  let forestIn = false;
  const forestDrawn = (): boolean => {
    const r = host.renderer;
    if (r !== forestOf) {
      forestOf = r;
      forestIn = false;
      void Promise.resolve(r.forestReady).then(
        () => {
          if (forestOf === r) forestIn = true;
        },
        () => undefined,
      );
    }
    return forestIn;
  };
  /** Whether the next session's world has been asked for (`scene.askWorld`): once. */
  let worldAsked = false;
  let spare = scene.spare !== undefined;
  let filesLook = 0;
  let director: SceneDirector | null = null;
  let walk: WalkHome | null = null;
  let viewHome: WalkView | null = null;
  let inside = false;
  let deathPicture: CatchPicture | null = null;
  /** The opening, once read (undefined before the first frame with a player); whether it is over; whether each of her lines has been said. */
  let opening: ColdOpening | null | undefined = undefined;
  let opened = false;
  let streetFrom: number | null = null;
  let line1Said = false;
  let line2Said = false;
  /** When home's beam begins to fade in, in played time (null: no beam: no home, or no opening). */
  let beamFrom: number | null = null;
  /** The sweep's pose as written to the stage (one record, in place), and her look held through it: where the sweep ends (null before it). */
  const sweepPose: CameraPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  let handLook: LookTarget | null = null;
  /** Her arms as they were when the sweep took the camera, given back at its end (null: not put away). */
  let armsKept: { readonly on: boolean; readonly forced: boolean; readonly watch: boolean } | null = null;
  /** Seconds of play, the scene's: when the last's hold began (null before). */
  let playedT = 0;
  let holdAt: number | null = null;
  /** The view as steered (`lookSteer.ts`), and the look written this frame (null: the player's). */
  const steer = createLookSteer();
  let lookNow: LookTarget | null = null;
  /**
   * The visit whose voice is still to come, how long its turn has to run (s of play), and whether the view reached the head on the frame
   * before (the voice then, on the frame that look is drawn); and whether the last's hold has begun.
   */
  let due: { n: number; left: number; reached: boolean } | null = null;
  let holding = false;
  /** Her lines' files as they arrive, and her voice. */
  const loading = new AbortController();
  let lines: HerFiles = { lines: [], parts: [] };
  void scene.voice?.(loading.signal).then(
    (got) => {
      lines = got;
    },
    () => undefined,
  );
  const soundOf = coldSoundOf(host.ambient);
  const voice = createHerVoice(
    {
      speak: (buffer, level) => host.ambient.speak(buffer, level),
      cut: () => host.ambient.cutSpeech(),
      caption: (words) => host.hud.setHeard(words),
      // The creature's caption on its own line, over hers.
      captionThey: (words) => host.hud.setHeardThey?.(words),
      // The creature's on the scene's own bus, so hers can come in over it and each be cut.
      ...(soundOf === null ? {} : { creature: { play: (buffer: AudioBuffer, level: number) => soundOf.coldVoice(buffer, level), to: (level: number) => soundOf.coldVoiceTo(level), cut: () => soundOf.coldVoiceCut() } }),
    },
    () => lines,
  );
  /** This frame's seconds, as the frame's first point was handed them (at most `FRAME_MAX`), and whole (her voice's: it plays on through a stall). */
  let frameDt = 0;
  let wholeDt = 0;
  /** The scene's sound, where the session's bus wears it, and what it is fed each frame (one record, written in place). */
  const sound = coldSoundOf(host.ambient);
  const page = scene.page ?? null;
  const feed: ColdFeed = { dt: 0, playing: false, x: 0, z: 0, yaw: 0, grounded: false };
  let soundOn = false;
  /** Whether the scene is calm: read once, as the scene starts, for the scare and the catch alike. */
  const calmAtStart = flashChoice.calm();
  /** The session's scare, where the clip ships. */
  const scare =
    scene.scare?.({
      calm: () => calmAtStart,
      // No split on the low tier, nor where the browser is not Chromium-based: the tear, the static and the edges only.
      split: host.tier !== "low" && splitsHere(),
      sounds: { tear: (level) => sound?.coldTear(level), crackle: (level) => sound?.coldCrackle(level) },
      gains: { roar: (level, cut) => sound?.coldRoar(level, cut) },
      gainPlans: { roar: (steps) => sound?.coldRoarPlan(steps) },
      duck: (share, holdFor) => sound?.coldDuck(share, holdFor),
      game: host.canvas,
    }) ?? null;
  /** The Ascent's eye death (the lock's): its footage decoded a frame at a time while the scene loads and waited for by it; none in the main game, or where the page cannot draw it (where the files do not ship it has no footage). */
  const eyes = ((): EyeDeath | null => {
    if (!hooks.journey) return null;
    const files = eyeFiles();
    try {
      // Where the files do not ship the footage is none and failed: the lock shows its red and edges, and the death is the stare's.
      return new EyeDeath(files === null ? noFootage() : createEyeFrames(files, { doc: document }), {
        sounds: {
          tear: (level) => sound?.coldTear(level),
          crackle: (level) => sound?.coldCrackle(level),
          crack: (level) => sound?.coldCrack(level),
          impact: (_, calm) => sound?.coldImpact(calm),
        },
        duck: (share, holdFor) => sound?.coldDuck(share, holdFor),
      });
    } catch {
      return null;
    }
  })();
  // The render worker is made here, with the scene, so that its module loads while the world does; asked at the queue's first job (the
  // bus unlocked) and ended with the scene.
  const runner = sceneRunner({ sound, motif: host.ambient, page, list: WALK_RENDERS });
  // A start that fails after this has no `dispose`: the engine undoes what was made, and the worker, where there is one, is ended with it.
  if (runner.holds()) host.made(() => runner.end());
  const queue = createRenderQueue(runner, WALK_RENDERS);
  /** The creature's shaking, by played time; the visit whose voice has come and is still on the stage (0: none); whether the scene is calm (read once). */
  const twitch = createTwitch(host.seed);
  // The shafts now draw in the world on every tier. A second copy in the
  // post-process would paint the red light back over the black banks.
  const air = createSceneAir(() => ({ mist: OPENING_MIST * 1.6, lights: null }));
  /** Whether the air is set: a measuring tool's `air(false)` (`coldDebug.ts`) clears it to time it, and `air(true)` has it set again. */
  let airOn = true;
  let twitchOn = 0;
  let twitchCalm: boolean | null = null;
  /** The figure the shake was last stepped for: another (a visit cut and the next stood in one frame) starts it over. */
  let twitchFigure: Placed | null = null;
  /** When the last rattle was set to sound, in played time. */
  let rattleLast = -Infinity;
  /** The visit whose voice came last (0: none yet). */
  let voiced = 0;
  /** The visit the smoke is drawn at: the one on the stage. */
  let smokeVisit = 1;
  /** The distortion's gate as told the scare, and how much longer it stays open with the figure out of the frame (s of play). */
  let gateOpen = false;
  let gateLeft = 0;
  /** The visit whose distortion was last anchored (as its figure is stood). */
  let anchored = 0;
  /** Whether the Ascent's looking count is shown through the scare (`gazeLook.ts`): the scare is told of it, and told it is over, only then. */
  let liveOn = false;
  const liveStep = (state: ScareState | null): void => {
    if (state === null && !liveOn) return;
    liveOn = state !== null;
    scare?.live(state);
  };
  /** The player and the eye as the last frame stepped the director with them, for a measuring tool. */
  let player: { x: number; y: number; z: number; yaw: number } | null = null;
  let eye = { x: 0, y: 0, z: 0 };
  const hear = (beat: ColdBeat): void => {
    for (const listen of scene.listeners) listen(beat);
  };
  const caught = createCatch({
    markSeen: () => hooks.catchBegun(),
    reducedMotion: () => calmAtStart,
    hold: () => host.input.setSuppressed(true),
    dark: () => host.hud.setDark(true),
    finish: scare === null ? null : catchFinish(scare),
    // The finish's end with it (how long after the sting its section ends, as the scare's score has it): the blast's fade is timed from it.
    sting: (finish) => {
      const end = scare?.endsIn(FINISH) ?? null;
      hear(finish ? { kind: "sting", finish: true, ...(scare?.calm === true ? { calm: true } : {}), ...(end === null ? {} : { end }) } : { kind: "sting" });
    },
    black: () => hear({ kind: "black" }),
    later,
    // The scene's end is the title card's beat: whatever of the finish's sound is left (the blast's last of its fade, where the page's
    // time and the audio's differ by a frame) is cut there at once, so nothing of it sounds under the card.
    end: () => {
      sound?.coldRoar(0, true);
      hooks.end();
    },
  });
  /**
   * Whether the scene is played now: the player has the controls, and nothing holds them. A touch player is engaged from the session's first
   * frame, so under the loading cover only the hold (`suppressed`) says it is not play yet. From the catch on the hold is the scene's own.
   */
  const played = (): boolean => host.input.engaged && (caught.begun || !host.input.suppressed);
  /** The detective's things put away: the hand and the watch down, and nothing of theirs on the HUD. */
  const bare = (): void => {
    resetHand();
    resetWatch();
    host.hud.setPrompt(null);
    host.hud.setMap(null);
    host.hud.setLampKind(null);
    host.hud.setSpeech([]);
    host.hud.setHeard(null);
    host.hud.setHeardThey?.(null);
  };
  const debugOn = (): boolean => import.meta.env.DEV || host.debugOn;
  /** The scare's sound log, while a measuring tool asks for it: the last `SOUND_LOG` screen frames, oldest first once full. */
  let soundLog: ColdSoundEntry[] | null = null;
  let soundAt = 0;
  const logged = (): ColdSoundEntry[] => (soundLog === null ? [] : [...soundLog.slice(soundAt), ...soundLog.slice(0, soundAt)].map((e) => ({ ...e, sounds: e.sounds.map((x) => ({ ...x })) })));
  const sounds = (on?: boolean): ColdSoundEntry[] => {
    if (on === true && soundLog === null && scare !== null) {
      soundLog = [];
      soundAt = 0;
      scare.trace((f) => {
        if (soundLog === null) return;
        const levels = sound?.coldLevels?.() ?? { audio: 0, swell: 0, roar: 0 };
        const entry: ColdSoundEntry = { t: f.t, audio: levels.audio, section: f.section, frame: f.frame, passed: f.passed, sounds: f.sounds.map((x) => ({ name: x.name, level: x.level })), duck: f.duck, swell: levels.swell, roar: levels.roar };
        if (soundLog.length < SOUND_LOG) soundLog.push(entry);
        else {
          soundLog[soundAt] = entry;
          soundAt = (soundAt + 1) % SOUND_LOG;
        }
      });
      return [];
    }
    const kept = logged();
    if (on === false) {
      scare?.trace(null);
      soundLog = null;
    }
    return kept;
  };
  const unhook = debugOn()
    ? installColdDebug(
        coldDebug({
          director: () => director,
          caught: () => caught.begun,
          player: () => player,
          eye: () => eye,
          home: () => homeFor(host.seed)?.porch ?? null,
          route: () => routeOf(host.seed),
          look: () => scene.look ?? "built",
          walk: () => walk,
          ...(scene.light === undefined ? {} : { light: (values?: Partial<HomeLightValues>) => homeLight(scene.light!, values) }),
          air: (on?: boolean) => {
            if (on !== undefined && on !== airOn) {
              airOn = on;
              if (!on) air.end();
            }
            return airOn;
          },
          ...(sound === null ? {} : { mix: (values?: Partial<ColdMix>) => sound.coldMix(values), audio: () => page?.stream(sound.coldMaster()) ?? null }),
          ...(scare === null ? {} : { scare: () => scare.readout(), picture: (on: boolean) => scare.picture(on), sounds }),
        }),
      )
    : () => undefined;
  /**
   * The opening read, once: on the first command or the first frame with a player, whichever comes first, so that the keys and the mouse
   * reach her on no frame before the hand-over. Home's beam from the sweep's `beamAt` (under calm, from her turn to home); none with no home.
   */
  const readOpening = (): void => {
    if (opening !== undefined) return;
    opening = scene.opening?.() ?? null;
    opened = opening === null;
    if (opening !== null && opening.home !== null) beamFrom = opening.sweep !== null && opening.sweepAt !== null ? opening.sweepAt + opening.sweep.beamAt : SWEEP_AT;
  };
  /** Whether the scene has her feet: the opening, a turn under way, the last's hold. */
  const feetHeld = (): boolean => opening !== undefined && (!opened || due !== null || holding || walk?.won === true || walk?.frozen === true);
  /** Her arms put away while the sweep has the camera (the cold open never raises them; the console's `hand on` or `watch on` might): kept as they were, once. */
  const armsAway = (): void => {
    armsKept ??= { on: HAND_SWITCH.on, forced: HAND_SWITCH.forced, watch: WATCH_SEEN.on };
    HAND_SWITCH.on = false;
    HAND_SWITCH.forced = false;
    WATCH_SEEN.on = false;
  };
  /** Her arms given back as they were when the sweep took the camera. */
  const armsBack = (): void => {
    if (armsKept === null) return;
    HAND_SWITCH.on = armsKept.on;
    HAND_SWITCH.forced = armsKept.forced;
    WATCH_SEEN.on = armsKept.watch;
    armsKept = null;
  };
  /** The opening over: the camera hers again and her arms given back; the controls the player's, from the look it left (written once more, so nothing moved meanwhile is kept). */
  const endOpening = (stage: Stage): void => {
    if (opened) return;
    opened = true;
    streetFrom = playedT;
    stage.sweep = null;
    // The sweep's way is let go by the town's streamed parts (`townParts.ts`'s `heldWhile`): the camera is hers from now.
    stage.wayHeld = false;
    armsBack();
    if (lookNow !== null) {
      if (walk) walk.dockLook = { ...lookNow };
      host.input.setLook(lookNow.yaw, lookNow.pitch);
    }
    lookNow = null;
  };
  /** Both fades use played time so pausing holds the scene in place. */
  const lightStep = (stage: Stage): void => {
    stage.streetReveal = !opened ? 0 : streetFrom === null ? 1 : fadeIn(playedT - streetFrom, STREET_FADE);
    if (walk) walk.lights.reveal = stage.streetReveal;
    stage.beamClock = playedT;
    if (beamFrom !== null) stage.beam = beamLevel(playedT - beamFrom);
  };
  /**
   * A frame of the opening at the scene's played time: her lines at their times; her look on the waking script, or, from `sweepAt` to the
   * sweep's end, the sweep's pose on the stage and her look held where it ends (each look kept within a half turn of the one before it,
   * `yawNear`); and the controls the player's at `handOver`.
   */
  const stepOpening = (o: ColdOpening, stage: Stage, yaw: number): void => {
    const t = playedT;
    stage.wayHeld = true;
    if (!line1Said && t >= o.line1At) {
      line1Said = true;
      if (OPENING_LINES.line1 !== null) voice.say(OPENING_LINES.line1);
    }
    const sweep = o.sweepAt === null ? null : o.sweep;
    const sweepAt = o.sweepAt ?? Infinity;
    if (sweep !== null && t >= sweepAt && t < sweepAt + sweepEnd(sweep) && t < o.handOver) {
      if (handLook === null) {
        // Her look from now to the hand-over: where the sweep ends, her eye facing home, by the shorter way from the look she had.
        const end = sweepPoseAt(sweep, sweepEnd(sweep), { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 });
        handLook = { yaw: yawNear(lookNow?.yaw ?? yaw, end.yaw), pitch: end.pitch };
      }
      stage.sweep = sweepPoseAt(sweep, t - sweepAt, sweepPose);
      lookNow = handLook;
      armsAway();
    } else {
      // Before the sweep (or with none, under calm): the waking script. After it, the look it ends on until the hand-over.
      stage.sweep = null;
      armsBack();
      const look = handLook ?? wakeLookAt(o.keys, t);
      lookNow = { yaw: yawNear(lookNow?.yaw ?? yaw, look.yaw), pitch: look.pitch };
    }
    if (!line2Said && t >= o.line2At) {
      line2Said = true;
      if (!walk && OPENING_LINES.line2 !== null) voice.say(OPENING_LINES.line2);
    }
    if (t >= o.handOver) endOpening(stage);
  };
  /** A visit: the view turned to its head over its turn and her feet stopped for it, its voice to come as the turn reaches it. */
  const visitCame = (n: number, head: { x: number; y: number; z: number }, turn: number, current: LookTarget): void => {
    if (director !== null) endOpening(director.stage);
    const from = lookNow ?? current;
    // She holds her breath from now to her reaction's end, so the creature's voice and her reaction have their room.
    const turning = turn > 0 && Number.isFinite(turn);
    const wait = turning ? turn : BREATH_CATCH;
    sound?.coldHoldBreath(wait + FRAME_MAX + visitSeconds(n));
    if (turning) steer.turn(from, aimAt(eye, head), turn);
    // With no turn (calm, in the frame), the voice after she has caught her breath.
    due = { n, left: wait, reached: false };
  };
  /** The last's hold: after its turn, its head followed until the catch; with no turn under way, the look the player has, held. */
  const holdOn = (head: { x: number; y: number; z: number }, current: LookTarget): void => {
    holding = true;
    holdAt = playedT;
    if (steer.busy()) {
      steer.follow(() => aimAt(eye, head));
      return;
    }
    // No turn before it: held where it is (a follow with no look of its own would start on its target, a snap).
    const here = lookNow ?? current;
    const held = { yaw: here.yaw, pitch: here.pitch };
    steer.turn(held, held, 0);
    steer.follow(() => held);
  };
  /** The shake stepped by `dt` of play at the visit on the stage, its poses on the stage and its rattles heard where its joints are. */
  const twitchStep = (stage: Stage, dt: number, yaw: number): void => {
    // Calm or not as the scene was made, asked once (a scene that says nothing of its state is not).
    twitchCalm ??= (director?.state() ?? null)?.calm === true;
    const calm = twitchCalm;
    // Once the figure has left, or another stands in its place, nothing shakes until that one's voice (where its voice has come, from now).
    if (stage.creature !== twitchFigure) {
      twitchFigure = stage.creature;
      twitchOn = typeof stage.figure === "number" && stage.figure === voiced ? voiced : 0;
    }
    const tw = twitch.step(dt, twitchOn, calm);
    stage.joints = tw.angles;
    stage.shake = tw;
    const c = stage.creature;
    if (c === null || sound === null || !(stage.fade > 0)) return;
    const level = Math.min(1, stage.fade) * RATTLE_GAIN;
    for (let i = 0; i < tw.rattled.length; i++) {
      if (tw.rattleHeard[i] !== true) continue;
      const at = jointAt(tw.rattled[i]!, c);
      // At its own step of the shake's clock.
      const after = Math.max(0, RATTLE_LEAD - (tw.rattleAge[i] ?? 0));
      // Never two within `RATTLE_MIN_GAP`: on a long frame, those its clamp would bunch are dropped.
      if (playedT + after < rattleLast + RATTLE_MIN_GAP - 1e-9) continue;
      rattleLast = playedT + after;
      sound.coldSnap(level, bearingPan(at.x - eye.x, at.z - eye.z, yaw), after);
    }
  };
  /**
   * What sounds with visit `n`'s voices, at its loudest, until `until` seconds from now (the creature's line's end, or her reaction's): under
   * the last's hold the build's frames and the swell at its loudest by then (nothing of either voice sounds past the catch, which cuts
   * them); and the creature's rattle at its loudest, while it shakes (never under calm).
   */
  const reserveFor = (n: number, until: number): VoiceReserve => {
    const mix = sound?.coldMix() ?? COLD_MIX;
    const swell = holdAt === null ? 0 : SWELL_PEAK * swellLevel(Math.min(playedT - holdAt + until, (VISITS[VISITS.length - 1] as { seen: number }).seen), null, mix);
    // Under the last's hold the build plays: a frame's tear and crackle together, at most the burst's ceiling (from visit 6, whose voices
    // may still sound as the hold begins).
    const build = holdAt === null && n < VISITS.length - 1 ? 0 : dbGain(mix.burst);
    const rattle = twitchCalm === true ? 0 : RATTLE_SUM * dbGain(snapDb(n, mix));
    return { swell, build, rattle };
  };
  /** The distortion's gate: open while the figure on the stage is in the frame, shut `SEEN_LINGER` of play after it leaves it. */
  const gateStep = (stage: Stage, dt: number): void => {
    if (stage.creature !== null && stage.inView === true) gateLeft = SEEN_LINGER;
    else if (stage.creature === null) gateLeft = 0;
    else gateLeft = Math.max(0, gateLeft - dt);
    const open = gateLeft > 1e-9;
    if (open === gateOpen) return;
    gateOpen = open;
    scare?.gate(SEEN_GATE, open);
  };
  resetHand();
  resetWatch();
  hooks.started();
  /**
   * Asks for the next session's world (`scene.askWorld`), once: when its own render queue is done and the scare's clip is ready (not the renderer's
   * items: the town's textures can come a minute after the rest, or not before the catch; nor the models fetched ahead, one after another for most of the
   * scene: the network is not what the render worker shares), or, failing that, as the catch begins; never in a party, nor once the scene has ended for one.
   */
  const askNext = (): void => {
    if (worldAsked || scene.askWorld === undefined || left || hooks.party()) return;
    const settled = queue.done() && (scare === null || scare.readout().ready);
    if (!settled && !caught.begun) return;
    worldAsked = true;
    if (!settled) awayMark("worldAskedLate");
    scene.askWorld();
  };

  return {
    ...base,
    atRest() {
      base.atRest();
      bare();
    },
    worldIn(world) {
      base.worldIn(world);
      bare();
    },
    // No press is let through, and nobody pushes the player: the streets are empty. While the scene has her (the opening, a turn, the
    // last's hold), her look is the scene's and her feet are stopped.
    command: (sample) => {
      const out = { ...sample, buttons: sample.buttons & ~PRESSES };
      if (left) return out;
      readOpening();
      // Before the opening has written a look (its first command), the waking script's own at this moment: the mouse moves nothing.
      const look = lookNow ?? (opening && !opened ? wakeLookAt(opening.keys, playedT) : null);
      if (look !== null) {
        out.yaw = lookNow === null ? yawNear(sample.yaw, look.yaw) : look.yaw;
        out.pitch = look.pitch;
      }
      if (!feetHeld()) {
        if (walk) {
          if (!played()) walk.controls.cancel();
          walk.controls.move(out,walk.final,!!hooks.journey && host.touchStart && (sample.buttons & MoveButton.Sprint) !== 0);
        }
        return out;
      }
      out.buttons &= ~(MoveButton.Jump | MoveButton.Sprint);
      out.moveX = 0;
      out.moveZ = 0;
      return out;
    },
    beforeSync(world, state, localId, dt) {
      base.beforeSync(world, state, localId, dt);
      if (walk) {
        if (!played() || feetHeld()) walk.controls.cancel();
        else walk.controls.step(dt,performance.now());
        walk.stage.eyeDrop = walk.controls.drop;
      }
      framed = true;
      frameDt = Math.min(dt, FRAME_MAX);
      wholeDt = dt > 0 ? dt : 0;
      if (!soundOn && sound !== null) {
        soundOn = true;
        sound.coldStart();
        host.ambient.unlock();
        if (sound.coldUnlocked()) page?.open();
        const at = scene.gutter?.() ?? null;
        if (at !== null) sound.coldGutterAt(at.x, at.z);
      }
      const looking = (!filesTold && (scene.filesIn !== undefined || scene.askWorld !== undefined)) || (!loadedTold && scene.loaded !== undefined);
      if (looking && ++filesLook % FILES_LOOK_FRAMES === 0) {
        // Each thing the files wait on, read once a look; when each was first in is marked for a measuring tool (`away.ts`, `AWAY_TIMES`).
        const items = host.renderer.waitingItems() === 0;
        const models = modelsAhead.loading() === 0;
        const clip = scare === null || scare.readout().ready;
        if (items) awayMark("coldItemsIn");
        if (models) awayMark("coldModelsIn");
        if (clip) awayMark("coldScareIn");
        if (queue.done()) awayMark("coldQueueDone");
        if (!filesTold && items && models && clip) {
          filesTold = true;
          scene.filesIn?.();
        }
        // The scene's own loading, which the loading screen waits for: the files the scene reads (not the next session's models), with the
        // forest's first fill and its bakes, and the render queue.
        // The forest is watched from the first look (its promise heard from then), and its bakes read only where the rest is in.
        const forest = !loadedTold && scene.loaded !== undefined && forestDrawn();
        // A clip whose file failed will decode no more: for the scene's own loading it is in, since nothing more of it is coming.
        const clipSettled = clip || scare?.readout().failed === true;
        if (clipSettled && !clip) awayMark("coldScareFailed");
        if (!loadedTold && scene.loaded !== undefined && items && clipSettled && queue.done() && (eyes === null || eyes.ready) && forest && host.renderer.baking() === 0) {
          loadedTold = true;
          awayMark("coldLoaded");
          scene.loaded();
        }
      }
      // Every buffer the scene plays rendered while the scene loads, a slice a frame.
      eyes?.load();
      if (queue.step() === null && spare && queue.done() && !caught.begun) spare = scene.spare!();
      // The next session's world, once its own queue is done and the scare's clip is in.
      askNext();
      if (left || caught.begun) return;
      if (!hooks.party()) return;
      // A lobby is made from the pause screen (Invite), where the link is shown. The scene ends, with no catch and no flag, on the first of:
      // the host plays again (the card goes up over a screen the host has left); a peer in the session, which is the session's own record of
      // the players (not the lobby alone); or `PARTY_WAIT_MS` after the party was first seen. The last two end it with no card and no black,
      // under the pause screen the host is looking at: the detective's session's own opening covers its load.
      if (played()) return endFor(true);
      if (state.players.size > 1) return endFor(false);
      partyWait ??= later(PARTY_WAIT_MS, () => endFor(false));
    },
    lampOn: () => false,
    afterSync(world, state, localId, self, cmd) {
      base.afterSync(world, state, localId, self, cmd);
      // Whether the catch had begun as the frame began: the frame it begins in is stepped by the scene's own block, not again after it.
      const caughtBefore = caught.begun;
      if (!left && !caught.begun && self !== undefined) {
        // The post-process mist reads opaque depth, including the shore
        // behind a translucent draw. Fade it out in step with the banks
        // just drawn by shot(), before advancing the stage again.
        if (airOn) air.frame(host.renderer, 1 - (director?.stage.streetReveal ?? 0));
        if (!director) {
          director = scene.director();
          if (director instanceof WalkHome) {
            walk = director;
            feed.surfaceAt = walk.surfaceAt;
            viewHome = new WalkView((line, muffled) => host.hud.setHeard(line, false, muffled), walk, host.touchStart, host.canvas,
              () => !left && !caught.begun && played() && !feetHeld(), hooks.journey?.score(), !!hooks.journey, eyes ?? undefined);
          }
        }
        readOpening();
        const playing = played();
        const dt = frameDt;
        if (playing) playedT += dt;
        // Her voice on its own clock, by the frame's whole time: it plays on through a stall.
        voice.step(wholeDt, playing);
        // The voice, on the frame the look that reached the head is drawn: what is under way cut first, then the creature's line, then her
        // reaction as its line ends.
        if (due !== null && due.reached && playing) {
          const n = due.n;
          due = null;
          voice.cut();
          hear({ kind: "voice", n });
          voiced = n;
          // The visit shakes from its voice, when the view reaches its head (the figure on the stage, where the stage says, its own).
          const on = director.stage.figure;
          if (on === undefined || on === n) twitchOn = n;
          const theirs = (creatureTable()[n - 1] ?? { seconds: 0 }).seconds;
          voice.visit(n, {
            creature: (peak) => voiceLevel(n, peak, sound?.coldMix() ?? COLD_MIX, reserveFor(n, theirs)),
            // As its line ends; or over it (visits 5 to 7), the creature's line brought down for her where both would not fit.
            her: (peak, _lead, over) => {
              const mix = sound?.coldMix() ?? COLD_MIX;
              const reserve = reserveFor(n, visitSeconds(n));
              return over === null ? { level: herLevel(n, peak, mix, { ...reserve, voiceAfter: 0 }) } : overLevels(n, peak, over, mix, reserve);
            },
          });
        }
        // Time counts only while the player plays: not before "Click to start", not paused.
        const view = cameraView(host.renderer, host.canvas);
        player = { x: self.pos.x, y: self.pos.y, z: self.pos.z, yaw: self.yaw };
        eye = view.eye;
        if (!opened) stepOpening(opening as ColdOpening, director.stage, self.yaw);
        if (walk) walk.opened = opened;
        const beats = director.step({ dt, playing, x: self.pos.x, z: self.pos.z, yaw: self.yaw, view });
        if (walk && viewHome) {
          hooks.journey?.frame(walk, self, playing, state.tick);
          if (walk.frozen) {
            // The lock's death (the Ascent only, its footage whole) is the eye's own scare, picture and sound from one score; every other death is shown as it was.
            if (eyes !== null && eyes.plays && showsEyes(true, walk.killer)) {
              if (playing) eyes.step(walk.death ? walk.blackoutFrom - walk.blackout : -1, walk.calm);
            } else {
              if (playing && dt > 0 && walk.blackout === walk.blackoutFrom) sound?.coldImpact(walk.calm);
              if (scare?.clipFrames) deathPicture ??= new CatchPicture(scare.clipFrames, walk.calm);
              deathPicture?.step(playing && walk.death ? Math.max(0, CAUGHT_S - (walk.blackoutFrom - walk.blackout)) : 0);
            }
            if (walk.blackout < .75 && !walk.returned) {
              const at = walk.recover();
              const y = (world.ground ?? footGround(host.seed)).heightAt(at.x, at.z) + PLAYER_HALF.y;
              const actor = world.state.players.get(localId) ?? self;
              actor.pos = { x: at.x, y, z: at.z };
              actor.vel = { x: 0, y: 0, z: 0 };
              actor.yaw = at.yaw;
              actor.pitch = at.pitch;
              actor.grounded = true;
              host.input.setLook(at.yaw, at.pitch);
            }
          } else {
            deathPicture?.step(0);
            eyes?.step(-1);
          }
          if (walk.won && !inside) {
            inside = true;
            host.ambient.fadeWorld(hooks.journey ? 2.6 : .95);
          }
          const done = viewHome.frame(walk, playing ? dt : 0, sound?.coldMaster() ?? null, beamFrom);
          if (done) {
            hooks.catchBegun();
            viewHome.stop();
            endFor(true);
            return;
          }
          if (walk.hunt.body || walk.stalk?.body) twitchOn = voiced = director.stage.figure ?? 1;
        }
        for (const beat of beats) {
          if (beat.kind === "lull") {
            scare?.anchor("lull");
            // The swell under the build, where the scare plays its full variant (read as the build starts).
            if (scare?.calm === false) sound?.coldSwell();
          }
          hear(beat);
          if (beat.kind === "visit") {
            // The game's picture asked for from the visit's coming (its turn's start), so a fresh frame is in as its figure comes in view.
            scare?.prime?.();
            // A visit come: its distortion anchored (the last's comes with its hold); the figure on the stage keeps its shake and its smoke
            // until it goes (where the stage does not say which it is, the smoke at the visit come).
            // Where the stage does not say which figure stands, the distortion is anchored as the visit comes, and the smoke at it.
            if (director.stage.figure === undefined) {
              if (beat.n < VISITS.length && beat.n > anchored) {
                anchored = beat.n;
                scare?.anchor(`visit${beat.n}`);
              }
              smokeVisit = beat.n;
            }
            visitCame(beat.n, beat.head, beat.turn, { yaw: self.yaw, pitch: self.pitch });
          } else if (beat.kind === "hold") {
            holdOn(beat.head, { yaw: self.yaw, pitch: self.pitch });
            // The finale's build, as the old lull began it: the scare's first section and the swell under it, and the lull heard.
            scare?.anchor("lull");
            if (scare?.calm === false) sound?.coldSwell();
            hear({ kind: "lull" });
          }
          else if (beat.kind === "catch") {
            viewHome?.stop();
            // Her scream is cut by the finale, and the distortion ends: from the catch on, the finale as it was. The gate is shut though
            // it never opened (the last out of the frame), so the picture's frames asked for from the visit's coming stop here too.
            voice.end();
            liveStep(null);
            gateOpen = false;
            scare?.gate(SEEN_GATE, false);
            caught.begin();
            // The next session's world, at the latest now: the card and its black are all the time it has left.
            askNext();
            // The shake settles: stepped once more below with no visit, every part at rest and nothing kept for the smear.
            twitchOn = 0;
            // The bright swell from the catch to the silence, where the scare plays its full variant (read as its first section starts:
            // the lull, or the catch's expectation of the sting just now).
            if (scare?.calm === false) sound?.coldZip();
          }
        }
        // The smoke at the size of the figure on the stage, and its distortion anchored as it is stood (the last's comes with its hold);
        // the distortion's gate by whether it is in the frame.
        const stood = director.stage.figure;
        if (typeof stood === "number") {
          smokeVisit = stood;
          if (stood < VISITS.length && stood > anchored && !caught.begun) {
            anchored = stood;
            scare?.anchor(`visit${stood}`);
          }
        }
        if (!caught.begun) {
          // The stalker's monster has no figure on the stage to gate the distortion by: its looking count is the picture's, live.
          if (!walk?.stalk) gateStep(director.stage, playing ? dt : 0);
          // Cleared once the walk is frozen (dead, in the blackout) or won, and with no count.
          liveStep(walk?.gaze && !walk.frozen && !walk.won ? gazeState(walk.gaze.level, Math.floor(playedT * 30), walk.calm, { seen: walk.gaze.seen, burst: walk.burst }) : null);
        }
        // The shake after the beats: a visit stood in this frame has put its predecessor's shake away first.
        twitchStep(director.stage, playing ? dt : 0, self.yaw);
        // The smoke by played time, calm as the shake is (read in it).
        director.stage.smoke ??= { visit: smokeVisit, clock: 0 };
        stepSmoke(director.stage.smoke, playing ? dt : 0, smokeVisit, twitchCalm === true);
        // Home's beam: its fade, and its shimmer, motes and rain by played time too: still in a pause.
        lightStep(director.stage);
        if (opened && !caught.begun) {
          const was = lookNow;
          lookNow = steer.step(dt, playing);
          // The view handed back: from the look the scene left, written once more, so nothing moved meanwhile is kept.
          if (lookNow === null && was !== null) host.input.setLook(was.yaw, was.pitch);
        }
        // The turn's time spent: the view is on the head in this frame's look, and the voice comes with the next frame.
        if (due !== null && playing && !caught.begun) {
          due.left -= dt;
          if (due.left <= 1e-9) due.reached = true;
        }
        if (lookNow !== null) host.input.setLook(lookNow.yaw, lookNow.pitch);
      }
      // From the catch on, while the scare still shows the game's frame, the beam's clock runs on by played time (held at its fade).
      if (!left && caughtBefore && director !== null) {
        if (played()) playedT += frameDt;
        lightStep(director.stage);
      }
      if (sound !== null) {
        feed.dt = frameDt;
        feed.playing = played() && self !== undefined && !left;
        if (self !== undefined) {
          feed.x = self.pos.x;
          feed.z = self.pos.z;
          feed.yaw = self.yaw;
          feed.grounded = self.grounded && !walk?.frozen;
        }
        sound.coldFrame(feed);
      }
      frameDt = 0;
      host.hud.setDark(caught.dark || !!walk?.frozen && walk.blackout < .88);
      // The scare's frame: its clock stands still while the scene is paused.
      scare?.step(played());
    },
    // From the catch on, the frame is the scene's: no renderer is swapped under it.
    holdsFrame: () => caught.begun || base.holdsFrame(),
    applyOwnView(name, args) {
      if (name !== COLD_STATE_COMMAND && name !== COLD_NEXT_COMMAND) return base.applyOwnView(name, args);
      if (!framed) return true;
      if (!debugOn()) {
        host.hud.flash(COLD_DEBUG_DEV_ONLY, FLASH_MS);
        return true;
      }
      if (name === COLD_NEXT_COMMAND) {
        const line = nextLine(director?.state() ?? null, caught.begun);
        director?.next();
        host.hud.flash(line, FLASH_MS);
        return true;
      }
      const state = director?.state() ?? null;
      console.info("coldstate", JSON.stringify(state));
      host.hud.flash(sceneLine(state, caught.begun), FLASH_MS);
      return true;
    },
    dispose() {
      air.end();
      deathPicture?.dispose();
      eyes?.dispose();
      viewHome?.dispose();
      unhook();
      loading.abort();
      voice.end();
      // Nothing of the opening left on the game's stage for a session after this one, and her arms as they were.
      if (director !== null) {
        director.stage.sweep = null;
        director.stage.streetReveal = 0;
        director.stage.beam = null;
        director.stage.beamClock = 0;
        director.stage.eyeDrop = 0;
      }
      armsBack();
      // The Ascent's cover is solid only for its own night: none left standing for a session after this one.
      setSolids([]);
      // The catch first, so the scare's last word ends no scene; the scare before the scene's sound ends, so a duck it
      // holds is given back.
      caught.dispose();
      scare?.dispose();
      sound?.coldEnd();
      runner.end();
      page?.release();
      partyWait?.();
      partyWait = null;
      hooks.stopped();
      base.dispose();
      resetHand();
      resetWatch();
    },
  };
}
