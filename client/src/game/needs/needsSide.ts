/**
 * The needs' half of a session, on the screen: the detective's own thoughts (a caption, said once as a need goes due and once as it goes strong), what the drinks do to the view (the sway
 * the town's `shot` adds, `drunkLook.ts`, and a blur over the page), tired blinks through the doors' own dark, the body's two small sounds, going to sleep and waking up (`sleepScene.ts`:
 * the press at the bed is held back until the eyes are shut, the camera and the lids are driven from here), and "Waiting for players" while the local player
 * sleeps and others do not. It is the car's half (`car/side.ts`, handed in) with these added after each frame's sync. The served item and the sway of another player's body are the
 * renderer's (`served.ts`, `townParts.ts`); this half only decides what the screen of the local player shows.
 *
 * Thoughts are captions only: nobody records the lines yet. `sayThought(id, text, drunk)` is the one function that shows a thought; a recorded voice replaces it (it plays line `id` and still
 * sets the caption), and the line ids are `peopleWords.ts`'s `THOUGHT_IDS`.
 */
import type { SessionHost, SessionSide } from "@csarkosh/engine/game/sessionGame";
import type { AmbientAudio } from "@csarkosh/engine/game/ambientAudio";
import type { WalkClient, WalkHost, WalkRenderer } from "../../game.js";
import type { WalkHud } from "../../hud.js";
import type { WalkState, WalkWorld, Walker } from "../../sim.js";
import { FOOT } from "../../sim/car/types.js";
import { INTERACT_BIT } from "../../sim/car/tuning.js";
import { ASLEEP, BUYING, INSIDE, WASHING, fromRoom, isInRoom, roomOf } from "../../sim/inside/rooms.js";
import { spotAt, spotsOf, type Spot } from "../../sim/needs/spots.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { MoveButton } from "@csarkosh/engine/sim/core";
import { HAND_SWITCH } from "../hand/handSwitch.js";
import { WATCH_SEEN } from "../hand/watchSeen.js";
import { roomDrawn } from "../insideReady.js";
import { drinksNow, hoursAt, levelOf } from "../../sim/needs/needs.js";
import { STORE_CLOCK, STORE_LINE } from "./storeClock.js";
import { THOUGHTS, THOUGHT_IDS } from "../peopleWords.js";
import { promptShown } from "../car/side.js";
import type { GameSoundApi } from "../sound.js";
import { WAITING_FOR } from "../words.js";
import { blinking, newBlinks } from "./blinks.js";
import { wetStep } from "./showerScreen.js";
import { newCues, stepCues } from "./cues.js";
import { DRUNK_VIEW, blurOf, swayOf } from "./drunkLook.js";
import { newThoughts, stepThoughts } from "./thoughts.js";
import { WAKE_ASK, cancelSleep, holdsMoves, lidsOf, newSleepScene, sendsPress, startBlack, startSleep, stepSleep, weightOf } from "./sleepScene.js";
import { SLEEP_VIEW } from "./sleepView.js";

type CapeSide = SessionSide<WalkWorld, WalkState, Walker, WalkRenderer, WalkHost, WalkClient>;
type CapeHost = SessionHost<WalkWorld, WalkRenderer, AmbientAudio & GameSoundApi, WalkHud>;

/** Shows one of the detective's thoughts: its line id, its English text and whether it is said drunk (4 drinks or more: slurred at display). */
export type SayThought = (id: string, text: string, drunk: boolean) => void;

/** How long a thought's caption stays, seconds. */
export const THOUGHT_SECONDS = 4.5;

/** How many in the game are not asleep, as `WAITING_FOR` counts them (the local player is asleep, so they are not one). */
export function awakeCount(players: Iterable<{ inside: { phase: number } }>): number {
  let n = 0;
  for (const p of players) if (p.inside.phase !== ASLEEP) n++;
  return n;
}

/** The `WAITING_FOR` line for `n` players still awake. */
export function waitingLine(n: number): string {
  return WAITING_FOR.replace("{n}", String(n));
}

/** Reduce Motion as the page has it: the query is made once and followed by its change event, so no frame asks. */
function watchReducedMotion(): { now(): boolean } {
  if (typeof matchMedia === "undefined") return { now: () => false };
  const q = matchMedia("(prefers-reduced-motion: reduce)");
  let on = q.matches;
  q.addEventListener?.("change", (e) => {
    on = e.matches;
  });
  return { now: () => on };
}

/** The car's half with the needs' added. `clock` is the frame's seconds; `reduced` answers whether Reduce Motion is on; `say` replaces the caption with a voiced thought. */
export function createNeedsSide(
  host: CapeHost,
  base: CapeSide,
  opts: { clock?: () => number; reduced?: () => boolean; say?: SayThought } = {},
): CapeSide {
  const clock = opts.clock ?? (() => performance.now() / 1000);
  const reduced = opts.reduced ?? watchReducedMotion().now;
  const thoughts = newThoughts();
  const blinks = newBlinks();
  const cues = newCues();
  // The caption standing now (until a time) and whether it was said drunk.
  const caption = { text: "", drunk: false, until: -1 };
  const sayThought: SayThought =
    opts.say ??
    ((_id, text, drunk) => {
      // Kept plain: the HUD translates it and then slurs it (`setHeard`).
      caption.text = text;
      caption.drunk = drunk;
      caption.until = clock() + THOUGHT_SECONDS;
    });
  // The local player and the tick as the last frame had them, for the console's reading (`__portAshtonNeeds`, development only): references, nothing allocated per frame.
  const seen: { self: Walker | undefined; tick: number } = { self: undefined, tick: 0 };
  if (import.meta.env.DEV) {
    (globalThis as { __portAshtonNeeds?: unknown }).__portAshtonNeeds = {
      /** The local player's needs as the last frame had them, with the levels (0 fine, 1 due, 2 strong), the drinks now, the order and the place, or null before a frame. A copy. */
      needs() {
        const me = seen.self;
        if (me === undefined) return null;
        const n = me.needs;
        return {
          tick: seen.tick, drankAt: n.drankAt, ateAt: n.ateAt, sleptAt: n.sleptAt, washedAt: n.washedAt, drinks: drinksNow(n, seen.tick),
          thirst: levelOf(n, "thirst", seen.tick), hunger: levelOf(n, "hunger", seen.tick), sleep: levelOf(n, "sleep", seen.tick), smell: levelOf(n, "smell", seen.tick),
          order: { item: me.order.item, ticks: me.order.ticks }, inside: { place: me.inside.place, phase: me.inside.phase, spot: me.inside.spot },
        };
      },
    };
  }
  // Whether the waiting line stands over the door's line.
  let waiting = false;
  // Whether the local player was buying in a grocery last frame, so the till beeps once as the purchase starts to go through.
  let buyingWas = false;
  // Whether the grocery's hum was asked for last, so the bus is asked only of a change (a play bus that never saw a grocery is left alone).
  let groceryWas = false;
  // Whether the state stands at its start (no local player seen since a reset), so a frame with none does no work.
  let clean = true;
  const levels = { thirst: 0 as 0 | 1 | 2, hunger: 0 as 0 | 1 | 2, sleep: 0 as 0 | 1 | 2, smell: 0 as 0 | 1 | 2 };
  // Going to sleep and waking (`sleepScene.ts`): the scene, the frame it was last stepped at, the lids last handed to the HUD, and the lids' file asked for.
  const sleep = newSleepScene();
  let sleepAt = -1;
  let lids = 0;
  let lidsReady = false;
  // The interact button as the last command had it, and what became of a press made while the scene had the player, until the button is let go: one `back` is never passed
  // on to the game, one made waiting in the black goes `through` while the wait lasts (it gets them up) and not after, or it would lay them down again.
  let wasDown = false;
  let hold: "none" | "back" | "through" = "none";
  // Whether there is a bed for the camera to go to.
  let hasBed = false;

  /** The camera's bed: the spot of the room the player is in. */
  const placeBed = (world: WalkWorld | undefined, me: Walker): void => {
    const room = world === undefined || !isInRoom(me.inside) ? undefined : roomOf(world.forest.seed, me.inside.place);
    const bed = room === undefined ? undefined : spotsOf(room).find((sp: Spot) => sp.kind === "bed");
    hasBed = bed !== undefined;
    if (room === undefined || bed === undefined) return;
    const at = fromRoom(room, room.s0 + bed.s, bed.d);
    Object.assign(SLEEP_VIEW, { x: at.x, y: bed.y, z: at.z, fx: bed.fx, fz: bed.fz });
  };
  /** Whether a press of this player's would lay them down. */
  const atBed = (world: WalkWorld | undefined, me: Walker): boolean => {
    if (world === undefined || me.ride.phase !== FOOT || me.inside.phase !== INSIDE) return false;
    const room = roomOf(world.forest.seed, me.inside.place);
    return room !== undefined && spotAt(room, me.pos.x, me.pos.z, me.pos.y - PLAYER_HALF.y)?.kind === "bed";
  };
  /** The hands go down as the player lies down or wakes. */
  const handsDown = (): void => {
    HAND_SWITCH.on = false;
    WATCH_SEEN.on = false;
  };
  const setLids = (next: number): void => {
    if (next === lids) return;
    lids = next;
    host.hud.setLids(next);
  };
  let blur = -1;
  // How wet the screen is with the shower's water, and the clock it was last stepped at.
  let wet = 0;
  let wetAt = -1;
  const setBlur = (px: number): void => {
    if (px === blur) return;
    blur = px;
    host.hud.setBlur(px);
  };
  const reset = (): void => {
    if (clean) return;
    clean = true;
    Object.assign(thoughts, newThoughts());
    Object.assign(blinks, newBlinks());
    Object.assign(cues, newCues());
    caption.until = -1;
    DRUNK_VIEW.roll = 0;
    DRUNK_VIEW.yaw = 0;
    setBlur(0);
    if (wet > 0) host.hud.setWet(0);
    wet = 0;
    wetAt = -1;
    host.ambient.shower(false);
    if (groceryWas) host.ambient.grocery(false);
    groceryWas = false;
    buyingWas = false;
    waiting = false;
    sleep.stage = "idle";
    sleepAt = -1;
    wasDown = false;
    hold = "none";
    SLEEP_VIEW.k = 0;
    setLids(0);
  };
  const press = { down: () => host.touchModel.interactDown(), up: () => host.touchModel.interactUp() };
  return {
    ...base,
    worldIn(...args) {
      base.worldIn(...args);
      reset();
    },
    atRest(...args) {
      base.atRest(...args);
      reset();
    },
    command(sample, me, world) {
      const out = base.command(sample, me, world);
      if (me === undefined) return out;
      const down = (out.buttons & INTERACT_BIT) !== 0;
      const fresh = down && !wasDown;
      wasDown = down;
      if (!down) hold = "none";
      const moving = out.moveX !== 0 || out.moveZ !== 0;
      if (sleep.stage === "idle") {
        if (fresh && atBed(world, me)) {
          startSleep(sleep, world.state.clockShift);
          placeBed(world, me);
          handsDown();
          clean = false;
        }
      } else if (fresh || moving) cancelSleep(sleep, reduced());
      if (sleep.stage === "idle" && hold === "none") return out;
      const asleep = me.inside.phase === ASLEEP;
      const waking = sleep.stage === "black" && asleep;
      if (fresh && sleep.stage !== "idle") hold = waking ? "through" : "back";
      if (!holdsMoves(sleep, asleep)) return hold === "none" || (hold === "through" && waking) ? out : { ...out, buttons: out.buttons & ~INTERACT_BIT };
      let buttons = out.buttons & ~(INTERACT_BIT | MoveButton.Jump | MoveButton.Sprint);
      if (sendsPress(sleep)) buttons |= INTERACT_BIT;
      return { ...out, moveX: 0, moveZ: 0, buttons };
    },
    dispose() {
      base.dispose();
      reset();
    },
    afterSync(world, state, localId, self, cmd) {
      base.afterSync(world, state, localId, self, cmd);
      const now = clock();
      if (self === undefined) {
        reset();
        return;
      }
      clean = false;
      const tick = state.tick;
      // (A world may not be handed yet: a frame before it is has no hour.)
      if ((world as WalkWorld | undefined)?.clockBase !== undefined) STORE_CLOCK.hour = hoursAt(world.clockBase, tick, state.clockShift);
      seen.self = self;
      seen.tick = tick;
      levels.thirst = levelOf(self.needs, "thirst", tick);
      levels.hunger = levelOf(self.needs, "hunger", tick);
      levels.sleep = levelOf(self.needs, "sleep", tick);
      levels.smell = levelOf(self.needs, "smell", tick);
      const drinks = drinksNow(self.needs, tick);
      const drunk = drinks >= 4;
      const asleep = self.inside.phase === ASLEEP;
      const onFoot = self.ride.phase === FOOT;

      // Going to sleep and waking. A resumed game wakes in its bed (`save/saveSide.ts`); a player the game has asleep with no scene begun (another screen's press) is in the black.
      const walk = world as WalkWorld | undefined;
      if (walk !== undefined && !lidsReady && onFoot && isInRoom(self.inside) && roomOf(walk.forest.seed, self.inside.place)?.name === "lodging") {
        lidsReady = true;
        host.hud.readyLids();
      }
      if (WAKE_ASK.on && self.inside.phase === INSIDE) {
        WAKE_ASK.on = false;
        startBlack(sleep, state.clockShift, true);
        placeBed(walk, self);
        handsDown();
      } else if (asleep && sleep.stage === "idle") {
        startBlack(sleep, state.clockShift, false);
        placeBed(walk, self);
      }
      // Play has the input, and nothing covers it (a touch player counts as engaged under the loading screen, where only the hold says otherwise); and the room is drawn.
      const played = (host.input?.engaged ?? true) && host.input?.suppressed !== true && roomDrawn();
      stepSleep(sleep, { dt: sleepAt < 0 ? 0 : now - sleepAt, engaged: played, asleep, shift: state.clockShift });
      sleepAt = now;
      const still = reduced();
      SLEEP_VIEW.k = hasBed ? weightOf(sleep, still) : 0;
      setLids(lidsOf(sleep, still));
      const sleeping = sleep.stage !== "idle";
      // The torch and watch stay down for as long, whatever key is pressed.
      if (sleeping) handsDown();

      // A thought, said once as a need goes due or strong; not while asleep.
      if (!sleeping) {
        const t = stepThoughts(thoughts, levels, THOUGHTS.thirst.due.length);
        if (t !== null) {
          const key = t.level === 1 ? "due" : "strong";
          const table = THOUGHTS[t.need][key];
          const i = t.n % table.length;
          sayThought((THOUGHT_IDS[t.need][key][i]) as string, table[i] as string, drunk);
        }
      }
      // The counter's line ("Coming right up.", "That hit the spot."), over the room's murmur.
      if (STORE_LINE.text !== null) host.hud.setHeard(STORE_LINE.text);
      // The caption stands over what the room's murmur set, until it is time for it to go.
      if (now < caption.until) host.hud.setHeard(caption.text, caption.drunk);

      // The shower: water over the screen, eased in and out, and its hiss and the hum (`showerScreen.ts`, `showerSound.ts`).
      const washing = onFoot && self.inside.phase === WASHING;
      const wetNext = wetStep(wet, washing, wetAt < 0 ? 0 : now - wetAt);
      wetAt = now;
      if (wetNext !== wet || (washing && wet === 0)) host.hud.setWet(wetNext);
      wet = wetNext;
      host.ambient.shower(washing);

      // A grocery's chiller hum while the local player stands in one, and the till's beep as a purchase there goes through (`grocerySound.ts`).
      const inGrocery = onFoot && self.inside.place > 0 && isInRoom(self.inside) && roomOf(world === undefined ? state.rngSeed : (world as WalkWorld).forest.seed, self.inside.place)?.name === "grocery";
      if (inGrocery !== groceryWas) {
        groceryWas = inGrocery;
        host.ambient.grocery(inGrocery);
      }
      const buying = inGrocery && self.inside.phase === BUYING && self.order.item !== -1;
      if (buying && !buyingWas) host.ambient.till();
      buyingWas = buying;

      // The drinks: the view's sway for the town's `shot` and the page's blur.
      swayOf(drinks, now, reduced(), DRUNK_VIEW);
      setBlur(blurOf(drinks));

      // Tired blinks through the doors' dark: on foot and awake, never in a car, and none under Reduce Motion.
      if (!sleeping && onFoot && !still && blinking(blinks, levels.sleep, now)) host.hud.setDark(true);

      // The body's sounds: awake, not in a room's sleep.
      if (!sleeping) {
        const cue = stepCues(cues, levels.hunger, levels.thirst, now);
        if (cue === "growl") host.ambient.growl();
        else if (cue === "swallow") host.ambient.swallow();
      }

      // While the local player sleeps and others do not, the prompt says how many are awake.
      // The client's view drops the players of other rooms, so it carries the whole game's count; the host's own state has every player.
      const others = asleep ? (state.awakeOthers ?? awakeCount(state.players.values())) : 0;
      // No door's line under the lids.
      if (others > 0 || sleeping) {
        host.hud.setPrompt(others > 0 ? waitingLine(others) : null);
        waiting = true;
      } else if (waiting) {
        // The car's half caches the line it set, so it is put back as it was (and a touch player's press with it).
        host.hud.setPrompt(promptShown(), host.touchStart ? press : undefined);
        waiting = false;
      }
    },
  };
}
