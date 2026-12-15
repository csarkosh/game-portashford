/** A night, through the needs' half of a session and the game's own rules together: what the screen holds back, when the game hears the press, and what is left after. */
import "../../src/terrain.js";
import { afterEach, describe, expect, it } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer } from "@csarkosh/engine/sim/tick";
import { WALK_SIDE } from "../../src/game.js";
import { createNeedsSide, waitingLine } from "../../src/game/needs/needsSide.js";
import { WAKE_ASK } from "../../src/game/needs/sleepScene.js";
import { SLEEP_VIEW } from "../../src/game/needs/sleepView.js";
import { HAND_SWITCH } from "../../src/game/hand/handSwitch.js";
import { setRoomDrawn } from "../../src/game/insideReady.js";
import { ARRIVAL_MS } from "../../src/game/opening/openingModel.js";
import { WALK } from "../../src/net.js";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { newCar } from "../../src/sim/car/start.js";
import { INTERACT_BIT } from "../../src/sim/car/tuning.js";
import { ASLEEP, INSIDE, fromRoom, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { insidePut } from "../../src/sim/inside/rules.js";
import { NIGHT_TICKS } from "../../src/sim/needs/rules.js";
import { spotsOf } from "../../src/sim/needs/spots.js";
import { worldFor } from "../townWorld/world.js";
import { GAME_SEEDS } from "../inside/seeds.js";

const seed = GAME_SEEDS[0] as number;
const FRAME = 0.1;

function setup(reduced = false) {
  const world: WalkWorld = worldFor(seed);
  world.state = { tick: 0, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: seed | 0, cars: [newCar(seed, 1)] };
  world.clockBase = { hour: 22, tick: 0, shift: 0 };
  const room = insideRooms(seed).find((r) => r.name === "lodging") as InsideRoom;
  const bed = spotsOf(room).find((s) => s.kind === "bed")!;
  const seen = { lids: 0, prompt: null as string | null, ready: 0 };
  const input = { engaged: true, suppressed: false };
  const time = { now: 10 };
  const host = {
    base: { hour: 22 }, appliedHour: 22, touchStart: false, input,
    touchModel: { interactDown: () => undefined, interactUp: () => undefined },
    ambient: { growl: () => undefined, swallow: () => undefined, shower: () => undefined, grocery: () => undefined, till: () => undefined },
    hud: {
      setHeard: () => undefined, setDark: () => undefined, setBlur: () => undefined, setWet: () => undefined,
      setPrompt: (l: string | null) => (seen.prompt = l), setLids: (v: number) => (seen.lids = v), readyLids: () => seen.ready++,
    },
  };
  const side = createNeedsSide(host as never, WALK_SIDE, { clock: () => time.now, reduced: () => reduced });
  const me = addPlayer(world, WALK_RULES);
  insidePut(world, me, room.id);
  const beside = (p: Walker): void => {
    const on = fromRoom(room, room.s0 + bed.s, bed.d);
    p.pos = { x: on.x, y: bed.y + PLAYER_HALF.y, z: on.z };
  };
  beside(me);

  let held = false;
  let seq = 0;
  const sent: InputCommand[] = [];
  /** One frame: the raw input through the side, the host's press and step, then the side's reading. */
  const frame = (raw: { click?: boolean; move?: number } = {}): void => {
    const sample: InputCommand = { seq: ++seq, moveX: raw.move ?? 0, moveZ: 0, yaw: 0, pitch: 0, buttons: raw.click ? INTERACT_BIT : 0 };
    const cmd = side.command(sample, me, world);
    sent.push(cmd);
    const down = (cmd.buttons & INTERACT_BIT) !== 0;
    if (down && !held) WALK.pressed!(world, me, INTERACT_BIT);
    held = down;
    WALK_RULES.hostStep(world, new Map());
    world.state.tick++;
    time.now += FRAME;
    side.afterSync(world, world.state, me.id, me, cmd);
  };
  const frames = (seconds: number, raw: { click?: boolean; move?: number } = {}): void => {
    for (let i = 0; i < Math.round(seconds / FRAME); i++) frame(raw);
  };
  return { world, room, bed, me, side, seen, input, sent, frame, frames };
}

afterEach(() => {
  SLEEP_VIEW.k = 0;
  WAKE_ASK.on = false;
  setRoomDrawn(true);
});

describe("a night at the lodging", () => {
  it("holds the press until the eyes are shut, then the night passes and the player wakes beside the bed", () => {
    const g = setup();
    HAND_SWITCH.on = true;
    g.frame();
    expect(g.seen.ready).toBe(1);
    g.frame({ click: true });
    expect(g.me.inside.phase).toBe(INSIDE);
    expect(HAND_SWITCH.on).toBe(false);
    g.frames(2.5);
    expect(SLEEP_VIEW.k).toBe(1);
    expect(g.seen.lids).toBeGreaterThan(0);
    expect(g.world.state.clockShift).toBe(0);
    expect(g.sent.slice(1).some((c) => (c.buttons & INTERACT_BIT) !== 0)).toBe(false);
    g.frames(4);
    expect(g.world.state.clockShift).toBe(NIGHT_TICKS);
    expect(g.seen.lids).toBeGreaterThan(0);
    g.frames(8);
    expect(g.seen.lids).toBe(0);
    expect(SLEEP_VIEW.k).toBe(0);
    expect(g.me.inside.phase).toBe(INSIDE);
    g.side.dispose();
  });

  it("holds moves while the screen has the player, and gives them back after", () => {
    const g = setup();
    g.frame({ click: true });
    g.frame();
    g.frames(2.5);
    g.frame({ move: 1 });
    // A move while lying down gets them up instead: no night passes.
    g.frames(2);
    expect(g.world.state.clockShift).toBe(0);
    expect(g.seen.lids).toBe(0);
    expect(SLEEP_VIEW.k).toBe(0);
    g.frame({ move: 1 });
    expect(g.sent.at(-1)!.moveX).toBe(1);
    g.side.dispose();
  });

  it("a second click while drowsing gets the player up and the game never hears it", () => {
    const g = setup();
    g.frame({ click: true });
    g.frames(3);
    g.frame({ click: true });
    g.frames(2);
    expect(g.sent.every((c) => (c.buttons & INTERACT_BIT) === 0)).toBe(true);
    expect(g.world.state.clockShift).toBe(0);
    expect(g.me.inside.phase).toBe(INSIDE);
    g.side.dispose();
  });

  it("waits in the black for the others, saying how many are up, and a click gets the player up with no night", () => {
    const g = setup();
    const other = addPlayer(g.world, WALK_RULES);
    insidePut(g.world, other, g.room.id);
    g.frame({ click: true });
    g.frames(10);
    expect(g.me.inside.phase).toBe(ASLEEP);
    expect(g.seen.prompt).toBe(waitingLine(1));
    expect(g.seen.lids).toBe(1);
    g.frame({ click: true });
    expect(g.me.inside.phase).toBe(INSIDE);
    g.frames(8);
    expect(g.seen.lids).toBe(0);
    expect(g.world.state.clockShift).toBe(0);
    g.side.dispose();
  });

  it("clears the screen where the player is gone", () => {
    const g = setup();
    g.frame({ click: true });
    g.frames(4);
    g.side.atRest();
    expect(g.seen.lids).toBe(0);
    expect(SLEEP_VIEW.k).toBe(0);
  });

  it("a resumed game wakes in the bed once play is engaged, and the game hears no press", () => {
    const g = setup();
    g.input.engaged = false;
    WAKE_ASK.on = true;
    g.frames(5);
    expect(g.seen.lids).toBe(1);
    expect(SLEEP_VIEW.k).toBe(1);
    g.input.engaged = true;
    g.frames(8);
    expect(g.seen.lids).toBe(0);
    expect(SLEEP_VIEW.k).toBe(0);
    expect(g.sent.every((c) => (c.buttons & INTERACT_BIT) === 0)).toBe(true);
    expect(g.world.state.clockShift).toBe(0);
    g.side.dispose();
  });

  it("a touch player's wake waits under the loading cover, which holds the input though they count as engaged", () => {
    const g = setup();
    g.input.suppressed = true;
    WAKE_ASK.on = true;
    g.frames(8);
    expect(g.seen.lids).toBe(1);
    g.input.suppressed = false;
    g.frames(8);
    expect(g.seen.lids).toBe(0);
    g.side.dispose();
  });

  it("a resumed game's eyes stay shut until the loading picture has faded from over them", () => {
    const g = setup();
    WAKE_ASK.on = true;
    g.frames(ARRIVAL_MS / 1000);
    expect(g.seen.lids).toBe(1);
    g.frames(1);
    expect(g.seen.lids).toBeLessThan(1);
    g.side.dispose();
  });

  it("a wake waits for the room to be drawn", () => {
    const g = setup();
    setRoomDrawn(false);
    WAKE_ASK.on = true;
    g.frames(8);
    expect(g.seen.lids).toBe(1);
    setRoomDrawn(true);
    g.frames(8);
    expect(g.seen.lids).toBe(0);
    g.side.dispose();
  });

  it("a click made as the player sits up and held past the end does not put them to sleep again", () => {
    const g = setup();
    g.frame({ click: true });
    g.frames(10);
    g.frames(2, { click: true });
    g.frames(5);
    expect(g.seen.lids).toBe(0);
    expect(g.world.state.clockShift).toBe(NIGHT_TICKS);
    expect(g.me.inside.phase).toBe(INSIDE);
    g.side.dispose();
  });

  it("the click that began it, still held in the black, does not get a waiting player up; nor does the click that got them up sleep them again", () => {
    const g = setup();
    const other = addPlayer(g.world, WALK_RULES);
    insidePut(g.world, other, g.room.id);
    g.frames(10, { click: true });
    expect(g.me.inside.phase).toBe(ASLEEP);
    g.frame();
    g.frames(8, { click: true });
    expect(g.me.inside.phase).toBe(INSIDE);
    expect(g.seen.lids).toBe(0);
    g.side.dispose();
  });

  it("the torch stays off while the scene has the player", () => {
    const g = setup();
    g.frame({ click: true });
    g.frames(1);
    HAND_SWITCH.on = true;
    g.frame();
    expect(HAND_SWITCH.on).toBe(false);
    g.side.dispose();
  });

  it("with Reduce Motion the camera stays where the player is", () => {
    const g = setup(true);
    g.frame({ click: true });
    g.frames(4);
    expect(SLEEP_VIEW.k).toBe(0);
    expect(g.seen.lids).toBeGreaterThan(0);
    g.side.dispose();
  });
});
