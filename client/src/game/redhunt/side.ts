/**
 * The Red Hunt's half of a session: the walk's (`walkSide(host, true)`, the clock held), not the town's `createCapeSide`, so no map, no
 * places and no car, need or room captions are made. The lamp is a torch that F flips (`hand/torchKey.ts`) and the renderer reads
 * (`HAND_SWITCH`).
 *
 * - **The rules tick here**, once a frame, in `report`: the hunt's `Run` (`run.ts`, `redRun`) is handed the walker's place (the walking rule,
 *   `RED_RULES.move`, has already moved it, so the run takes the body and steps none) and the command the frame ended on (`frame.ts`), by the
 *   frame's own seconds as `beforeSync` was given them, while the controls are the player's (engaged, not suppressed: a pause or the loading
 *   cover stands the rules still). With no run it does nothing.
 * - **The prompt** is the label of the one thing within reach (`promptFor`), set when it changes; a touch player's press is the shell's interact.
 * - **The press**: one click at the thing in reach does it (`press.ts` keeps the use down until the run has), and the phone's handset comes up in the hand (`handset.ts`).
 * - **The sound**: the lines are spoken as they are captioned, the score follows the hunt and the world's effects sound as the run says (`redSound.ts`, on the session's bus), the phone rings as the scheduler's clock says; a pause holds all of it. The capture's silence, strike and cut are the sound's too.
 * - **The pointer** (`mini/pointer.ts`) shows the goal line and points at the objective, projected by the renderer's shot (`project`).
 * - **The hunt**: the red cast follows the bell (`castFor`, written to `hunt.cast` in `beforeSync`, after a respawn, so every reader of the frame sees the one number); the crowd and the Sextons are drawn by the
 *   renderer from the run it reads through the same holder.
 * - **Caught**: no step, no press and no sprint reach the walker (the feet are held); the run's own phase says so. The capture scare
 *   (`capture.ts`) begins the frame the run is caught, with the camera dragged round to the killer, and the run is not ticked while it plays.
 *   When it is over `respawn` (`death.ts`) makes the run's next one, which is put in the holder (every reader goes through it), and the walker
 *   is stood at its player, facing where it goes next, in `afterSync`: no screen and no click.
 * - **Captions**: the story's lines (`speech.ts`, a pure scheduler fed the drained cues and the frame's seconds) are shown through the shell's
 *   captions (`setHeard` for Mum and the thoughts, `setHeardThey` for the shadows' whispers), keyed by the English line, which the HUD translates.
 *   A new game (a new world) resets the scheduler; a death (the same world, a new run) does not, so nothing already said is said again.
 * - **Clues**: what the run says of a thing done (`Run.line`: a record's words, a mechanism's result; `clue.ts`) is shown on the HUD's thought line,
 *   the one Down Below's thoughts and readings use (`mineThought`), not on the heard-voice captions: it is read, not heard, and a spoken line
 *   falling with it does not cover it.
 * - **The ending**: the phone answered (`phase` "won"), the hunts are over and the cast is 0; the call's lines are captioned at their offsets
 *   (`speech.ts`), the sky goes from night to dawn through the renderer's own hour (`ending.ts`, pushed as the day's clock pushes it), the
 *   walker stays held (as the live game holds it), and `FINISH_SECONDS` after the answer `over` is called once: the shared finale and the
 *   return to the title (`redhunt/session.ts`).
 * - **Leaving** (`dispose`): what this side made it undoes: the torch, the captions, the clues, the pointer, the capture, the cast, the speech
 *   scheduler and the sky's hour. The session undoes what it made (the holders, the caption tone).
 * - **Once a frame**: the engine calls `beforeSync`, `afterSync` and `report` exactly once each per drawn frame (`app.ts`, `frame`), so the
 *   tick in `report` happens once; the stored `dt` is set to 0 after it as well, so a second `report` in a frame could not tick twice.
 */
import { createVeil, dangerVeil, graspVeil } from "./veil.js";
import { MoveButton } from "@csarkosh/engine/sim/core";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { CameraPose } from "@csarkosh/engine/game/lite/cameraPose";
import { walkSide, type WalkSessionHost } from "../../game.js";
import { INTERACT_BIT, LAMP_BIT } from "../../sim/car/tuning.js";
import { createPointer, POINTER_NEAR, type PointerFeed } from "../../mini/pointer.js";
import { HAND_SWITCH, resetHand } from "../hand/handSwitch.js";
import { createTorchKey } from "../hand/torchKey.js";
import { flashChoice } from "../flashing.js";
import { createCapture, faceKiller, preparePortraits, type Killer } from "./capture.js";
import { respawn } from "./death.js";
import { pinScale, pointerFeed, promptFor, runInput } from "./frame.js";
import { castFor } from "./hunt.js";
import { hunt } from "./look.js";
import { GROUND_Y } from "./redWorld.js";
import { redRun } from "./run.js";
import { CREATURE_LINES } from "../coldOpen/creatureLines.js";
import { Direction } from "./direction.js";
import { createPress } from "./press.js";
import { createHandset, handset } from "./handset.js";
import { redSoundOf } from "./redSound.js";
import { actionAt } from "../../wood/world/progress.js";
import { mineThought } from "../forest/mineInside/thoughts.js";
import { createClues } from "./clue.js";
import { createSpeech } from "./speech.js";
import { FINISH_SECONDS, NIGHT_HOUR, createDawn, pushHour } from "./ending.js";
import { redLine, WARN_CHURCH, WARN_CLOSE, WARN_PULLED } from "./words.js";

/** The empty feed: no goal line and no pin. */
const NO_POINTER: PointerFeed = { title: "", detail: "", target: null };

type Held = { moveX: number; moveZ: number; buttons: number };

export function createRedSide(host: WalkSessionHost, over: () => void = () => undefined) {
  const base = walkSide(host, true);
  // F flips the torch while the mouse is captured: the page's own pointer lock, as the walk's keys are read.
  const unkey = createTorchKey(window, () => document.pointerLockElement !== null, () => true);
  const pointer = createPointer(pinScale);
  const use = createPress();
  const receiver = createHandset();
  const direction = new Direction();
  const sound = redSoundOf(host.ambient);
  // A trackpad's tap goes down and up between two samples of the command: the press itself is heard, while the mouse is captured.
  const tap = (event: MouseEvent): void => { if (event.button === 0 && document.pointerLockElement !== null) use.tap(); };
  window.addEventListener("mousedown", tap);
  // The last command a tick took (the walker's step and keys), and this frame's seconds.
  let last: Held = { moveX: 0, moveZ: 0, buttons: 0 };
  let frameDt = 0;
  let line: string | null = null;
  // Where the player stands to use the phone, once they have: the handset's cord is measured from it.
  let hook: { x: number; z: number } | null = null;
  // What is said: the scheduler (made for a world's seed, reset when a new world is stood), and the two caption lines with their seconds left.
  let speech = createSpeech(0);
  let spoken: object | null = null;
  const clues = createClues();
  let clueLeft = 0;
  // Seconds since the phone was answered, and whether the sky has been moved off the night's hour and the finale called.
  let wonFor = 0;
  let sunrise = 0;
  let skyMoved = false;
  const sky = createDawn(host);
  let finished = false;
  const heard = { me: null as string | null, meLeft: 0, they: null as string | null, theyLeft: 0 };
  // The capture: made once the session has a canvas, started as a catch is seen, and the body to stand once it is over.
  void preparePortraits();
  // The scare's score names three sounds (`wood/score.ts`); the strike is the killer's own (the Sexton's or the shadows').
  const sounds = {
    silence: () => sound?.scare.silence(),
    strike: (level: number) => sound?.scare.strike(capture.killer()?.kind ?? "sexton", level),
    cut: () => sound?.scare.cut(),
  };
  const capture = createCapture({ canvas: host.canvas, calm: () => flashChoice.calm(), sounds }, () => redRun.current);
  let held: { t: number; killer: Killer | null; from: { yaw: number; pitch: number } } | null = null;
  // The veils over the picture, the seconds played (the grasp's beat), and when a Sexton was last called close.
  const veil = createVeil(host.canvas);
  let played = 0;
  let closeSaid = -Infinity;
  let wake: { x: number; z: number; yaw: number; pitch?: number } | null = null;
  const press = { down: () => host.touchModel.interactDown(), up: () => host.touchModel.interactUp() };
  const setLine = (next: string | null): void => {
    if (next === line) return;
    line = next;
    host.hud.setPrompt(next, next !== null && host.touchStart ? press : undefined);
  };
  /** The walker stood at the place it wakes at, facing where it goes next, the look set to match. */
  const standAt = (actor: { pos: { x: number; y: number; z: number }; vel: { x: number; y: number; z: number }; yaw: number; pitch: number; grounded: boolean }, at: { x: number; z: number; yaw: number; pitch?: number }): void => {
    actor.pos = { x: at.x, y: GROUND_Y + PLAYER_HALF.y, z: at.z };
    actor.vel = { x: 0, y: 0, z: 0 };
    actor.yaw = at.yaw;
    actor.pitch = at.pitch ?? 0;
    actor.grounded = true;
    host.input.setLook(at.yaw, at.pitch ?? 0);
  };
  const side: typeof base & { project(pose: CameraPose, fov: number): void; place?(x: number, z: number, yaw: number, pitch?: number): void } = {
    ...base,
    lampOn: () => HAND_SWITCH.on,
    command(sample, me, world) {
      const out = base.command(sample, me, world);
      const run = redRun.current;
      if (out.moveX || out.moveZ) direction.steer();
      if (run !== null && (run.phase !== "walk" || direction.holding)) {
        // Held where it stands: no step, no jump or sprint, and no press or lamp.
        const held = { ...out, moveX: 0, moveZ: 0, buttons: out.buttons & ~(MoveButton.Jump | MoveButton.Sprint | INTERACT_BIT | LAMP_BIT) };
        last = held;
        return held;
      }
      last = out;
      return out;
    },
    beforeSync(world, state, localId, dt) {
      base.beforeSync(world, state, localId, dt);
      frameDt = dt;
      const directed = redRun.current;
      if (directed && direction.holding && host.input.engaged && !host.input.suppressed) {
        const aim=direction.step(directed,dt);
        if(aim) host.input.setLook(aim.yaw,aim.pitch);
      }
      if (held !== null) {
        const self = state.players.get(localId);
        const playing = host.input.engaged && !host.input.suppressed;
        if (playing) held.t += dt;
        const run = redRun.current;
        if (self !== undefined && held.killer !== null) {
          const look = faceKiller(self.pos, held.killer, held.t, held.from);
          host.input.setLook(look.yaw, look.pitch);
        }
        if (playing && capture.frame(dt).done && run !== null) {
          // Awake again: the run's next one is the holder's, and the walker is stood at its player.
          const woke = respawn(run);
          redRun.current = woke.run;
          const to = woke.run.target;
          wake = { x: woke.pos.x, z: woke.pos.z, yaw: to === null ? Math.atan2(woke.run.world.tower.x - woke.pos.x, woke.run.world.tower.z - woke.pos.z) : Math.atan2(to.x - woke.pos.x, to.z - woke.pos.z) };
          held = null;
          capture.stop();
          // Stood now, before the renderer's sync (which runs next and reads the walker for the camera), so the first frame awake is drawn from the new place.
          const actor = world.state.players.get(localId) ?? self;
          if (actor !== undefined) standAt(actor, wake);
        }
      }
      // The hunt's one strength for this frame, after a respawn has replaced the run and before the renderer's sync reads it.
      hunt.cast = castFor(redRun.current, flashChoice.calm());
      host.hud.setMap(null);
      host.hud.setLampKind("lamp");
    },
    afterSync(world, state, localId, self, cmd) {
      base.afterSync(world, state, localId, self, cmd);
      if (wake === null) return;
      const actor = world.state.players.get(localId) ?? self;
      if (actor !== undefined) standAt(actor, wake);
      wake = null;
    },
    report(state, self, sprinting) {
      base.report(state, self, sprinting);
      const run = redRun.current;
      if (run === null || self === undefined) {
        hunt.cast = 0;
        setLine(null);
        pointer.show(NO_POINTER);
        return;
      }
      const live = host.input.engaged && !host.input.suppressed;
      const input = runInput(last, self.yaw, sprinting);
      const at = run.phase === "walk" && run.pulling === null ? actionAt(run.world, run.progress, run.player) : null;
      input.use = use.step(input.use, live && !direction.holding, at, run.lines);
      if (!live) sound?.hold();
      if (live) {
        const before = run.lines;
        run.tick(input, frameDt, { x: self.pos.x, z: self.pos.z });
        const phone = at !== null && at.kind === "phone" ? at : null;
        if (phone !== null) hook = phone.at;
        if (phone !== null && run.lines !== before) receiver.took(phone.part);
        if (at && run.lines!==before && !run.cues.includes("wrong")) {
          // Place the eye on the open side of the post for the call.
          if(phone && phone.part!==1) {
            run.player={...phone.at};
            wake={...phone.at,yaw:self.yaw,pitch:self.pitch};
          }
          direction.begin(run,at,self);
        }
        handset.lift = receiver.step(frameDt, input.use && phone !== null, hook === null ? 0 : Math.hypot(hook.x - self.pos.x, hook.z - self.pos.z));
        if (spoken !== run.world) {
          // A new game: the scheduler starts over with its seed. A death keeps the world, and so what was said.
          if (spoken === null) speech = createSpeech(run.world.seed);
          else speech.reset(run.world.seed);
          spoken = run.world;
          heard.me = heard.they = null;
          clues.reset();
        }
        const said = speech.feed(run.cues, run, frameDt);
        handset.ring = speech.rang() ? 2 : Math.max(0, handset.ring-frameDt);
        if(handset.lift>0 || run.phase!=="walk")handset.ring=0;
        const clue = clues.feed(run.cues, run);
        heard.meLeft -= frameDt;
        heard.theyLeft -= frameDt;
        for (const cue of said) {
          const {key, seconds}=cue;
          if(key==="sexton"){[heard.they,heard.theyLeft]=[CREATURE_LINES[cue.clip-1]!.caption,seconds];continue}
          if (key.startsWith("shadow")) [heard.they, heard.theyLeft] = [redLine(key), seconds];
          else [heard.me, heard.meLeft] = [redLine(key), seconds];
        }
        if (heard.meLeft <= 0) heard.me = null;
        if (heard.theyLeft <= 0) heard.they = null;
        if (run.phase === "caught") heard.me = heard.they = null;
        // What the player reads or does: the HUD's thought line (Down Below's own, `mineThought`), apart from the heard voices above.
        if (clue !== null) [mineThought.line, clueLeft] = [clue.text, clue.seconds];
        else if (clueLeft > 0 && (clueLeft -= frameDt) <= 0) mineThought.line = null;
        if (run.phase === "caught") mineThought.line = null;
        host.hud.setHeard(heard.me);
        host.hud.setHeardThey?.(heard.they);
        sound?.feed(run, said, heard.me ?? heard.they, self.yaw, frameDt, speech.rang());
        // The hunt's warnings, as the live game gives them: the bell has tolled; a Sexton is within six metres (said again no sooner than eight seconds on).
        played += frameDt;
        if (run.phase === "walk") {
          let close = Infinity;
          for (const m of run.monsters) close = Math.min(close, Math.hypot(m.x - self.pos.x, m.z - self.pos.z));
          if (run.cues.includes("toll") && !run.safe) host.hud.flash(WARN_CHURCH, 4000);
          else if (close < 6 && !run.safe && played - closeSaid > 8) {
            closeSaid = played;
            host.hud.flash(WARN_CLOSE, 2600);
          }
          veil.show(graspVeil(run.pulling !== null, run.grip, played, flashChoice.calm()), run.safe ? 0 : dangerVeil(close));
        } else veil.show(0, 0);
        // The cues have been read by all who read them.
        run.cues.length = 0;
        if (run.home || run.phase === "won") {
          sunrise += frameDt;
          skyMoved = sky.feed(sunrise, frameDt) || skyMoved;
        }
        if (run.phase === "won") {
          // The call plays and the sky lightens; then the finale hands back to the title, once.
          wonFor += frameDt;
          if (wonFor >= FINISH_SECONDS && !finished) {
            finished = true;
            over();
          }
        }
        frameDt = 0;
      }
      if (run.phase === "caught" && held === null) {
        // Caught this frame: the scare begins, and the camera is dragged from where it looks to the killer.
        capture.start();
        held = { t: 0, killer: capture.killer(), from: { yaw: self.yaw, pitch: self.pitch } };
      }
      // A hand on the player takes the prompt's line: nothing is worked while it holds.
      const offered = run.phase !== "walk" ? null : run.pulling !== null ? WARN_PULLED : promptFor(run);
      setLine(offered);
      // Only while the controls are the player's: a pause, the loading cover, the finale and the capture show no goal line and no pin.
      const feed = host.input.engaged && !host.input.suppressed && held === null ? pointerFeed(run, offered !== null) : NO_POINTER;
      // The renderer's shot hid a pin the player has reached (`project`), and this runs after it: a pin that close is not fed, so it is not shown again with the last frame's label.
      const near = feed.target !== null && Math.round(Math.hypot(feed.target.x - self.pos.x, feed.target.z - self.pos.z)) < POINTER_NEAR;
      pointer.show(near ? { ...feed, target: null } : feed);
    },
    project: (pose, fov) => pointer.project(pose, fov),
    // Development only (for a look check): the walker stood at a point facing a yaw, by the wake's own way (`standAt`, in `afterSync`).
    ...(import.meta.env.DEV ? { place: (x: number, z: number, yaw: number, pitch = 0) => { wake = { x, z, yaw, pitch }; } } : {}),
    dispose() {
      unkey();
      window.removeEventListener("mousedown", tap);
      receiver.reset();
      handset.lift = handset.ring = 0;
      direction.cancel();
      host.hud.setHeard(null);
      host.hud.setHeardThey?.(null);
      mineThought.line = null;
      capture.dispose();
      veil.dispose();
      hunt.cast = 0;
      speech.reset(0);
      clues.reset();
      spoken = null;
      if (skyMoved) pushHour(host, NIGHT_HOUR);
      resetHand();
      pointer.close();
      base.dispose();
    },
  };
  return side;
}
