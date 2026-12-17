import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { lookRain, type LookRain } from "@csarkosh/engine/game/gameLook";
import { addPlayer } from "@csarkosh/engine/sim/tick";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { EMPTY_GAME, WALK_SIDE } from "../../src/game.js";
import { COLD_LOOK, COLD_LOOKS, COLD_RAIN, COLD_TOWN, coldLookNameOf, coldOpenGame } from "../../src/game/coldOpen/coldGame.js";
import { modelsAhead } from "../../src/game/town/modelsAhead.js";
import { AWAY_TIMES } from "../../src/game/town/away.js";
import { FILES_LOOK_FRAMES, PARTY_WAIT_MS, createColdOpenSide } from "../../src/game/coldOpen/coldSide.js";
import { COLD_RULES, COLD_WALK, RED_REACH, sceneRedFor, coldSpawn, createColdWorld, openingFor } from "../../src/game/coldOpen/coldWorld.js";
import { dockFor } from "../../src/game/coldOpen/dock.js";
import { sweepEnd } from "../../src/game/coldOpen/sweep.js";
import { CALM_END, LINE1_AT, SWEEP_AT } from "../../src/game/coldOpen/wake.js";
import { CATCH_BLACK_MS, CATCH_STRIKE_MS } from "../../src/game/coldOpen/coldCatch.js";
import type { ColdBeat } from "../../src/game/coldOpen/coldCues.js";
import { WalkHome } from "../../src/game/coldOpen/walkHome.js";
import { emptyStage } from "../../src/game/coldOpen/director.js";
import { VISITS, createVisits, type VisitsInput } from "../../src/game/coldOpen/visits.js";
import type { SceneBeat } from "../../src/game/coldOpen/coldCues.js";
import type { SceneDirector } from "../../src/game/coldOpen/coldSide.js";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { KEEP_TAPER } from "../../src/game/town/townMaterial.js";
import { walkGround } from "../../src/sim/car/start.js";
import { homeFor } from "../../src/game/coldOpen/home.js";
import { COLD_WINDOWS, homeLightKnob } from "../../src/game/coldOpen/coldLight.js";
import { COLD_DEBUG_DEV_ONLY, COLD_OPEN_NOT_PLAYING } from "../../src/game/words.js";
import { answerColdOpen, COLD_LOOK_NAMES } from "../../src/game/coldOpen/coldOpenCommand.js";
import { HAND_SWITCH } from "../../src/game/hand/handSwitch.js";
import { WATCH_SEEN } from "../../src/game/hand/watchSeen.js";
import { WALK } from "../../src/net.js";
import { INTERACT_BIT, LAMP_BIT } from "../../src/sim/car/tuning.js";
import { newRide } from "../../src/sim/car/rules.js";
import { arriveOut, newInside, roomOf, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import type { WalkState, Walker } from "../../src/sim.js";
import { TITLE_HOUR, TITLE_LOOK } from "../../src/titleLook.js";
import { townStart } from "../../src/sim/town/start.js";
import { worldFor } from "../townWorld/world.js";
import { coldSoundCues } from "../../src/game/coldOpen/coldCues.js";
import { COLD_MIX, dbGain, setMix, type ColdMix } from "../../src/game/coldOpen/coldMix.js";
import { WALK_RENDERS } from "../../src/game/coldOpen/coldQueue.js";
import { coldSoundOf, gutterPlace, type ColdFeed } from "../../src/game/coldOpen/coldSound.js";

/** The cold-open game's settings: its look, its start at the dock's end, its empty streets, its world with no car and no doors, and its side with the detective's keys off. */

const SEED = 20261121;
const SRC = fileURLToPath(new URL("../../src/", import.meta.url));
const code = (name: string): string => readFileSync(SRC + name, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const hooks = () => ({ catchBegun: vi.fn(), end: vi.fn(), endBare: vi.fn(), party: vi.fn(() => false), started: vi.fn(), stopped: vi.fn() });
const bar = (): InsideRoom => roomOf(SEED, 1) as InsideRoom;

describe("the cold-open game", () => {
  it("is the empty game in the title's look at 19:30 in rain, its town in the title's windows with no people", () => {
    const game = coldOpenGame(hooks());
    // The title's look with the scene's own rain (below): everything else of it the title's own.
    expect(game.look).toBe(COLD_LOOK);
    for (const key of Object.keys(TITLE_LOOK) as (keyof typeof TITLE_LOOK)[]) if (key !== "rain") expect(COLD_LOOK[key], key).toBe(TITLE_LOOK[key]);
    expect(Object.keys(COLD_LOOK).sort()).toEqual(Object.keys(TITLE_LOOK).sort());
    expect(COLD_LOOK.paletteOnLow).toBe(true);
    expect(TITLE_LOOK.hour).toBe(TITLE_HOUR);
    expect(TITLE_LOOK.weather.rain).toBeGreaterThan(0);
    expect(COLD_TOWN).toEqual({ windowLight: COLD_WINDOWS, look: TITLE_LOOK, people: false, armsAhead: false });
    const source = code("game/coldOpen/coldGame.ts");
    expect(source).toContain("townPartsWith({ ...coldTown(light, () => flashChoice.calm())");
    expect(source).toContain("keep:!hooks.journey, staticVehicles:!!hooks.journey, street, heldWhile: () => stage.wayHeld !== false");
    expect(source).toContain("walkRenderer(creaturePartsWith(town, stage,");
    // The town's part makes no people, outside or in the rooms, and no walkers, when asked for none; play's asks for them as before.
    expect(code("game/town/townParts.ts")).toContain("if (opts.people !== false) {");
    // Only ordinary outdoor play opts into the compact rain map.
    expect(code("game.ts")).toContain("outdoorWeather = false");
    expect(code("game.ts")).toContain("renderer: walkRenderer(townParts, true),");
    // The rest is the empty game's: the level, the modes, the actions and the HUD. Its sound is the game's own with the scene's beside it
    // (`coldBus.ts`): play's bus never wears the scene's sound.
    for (const key of ["level", "modes", "actions", "hud", "weatherIsOwn"] as const) expect(game[key]).toBe(EMPTY_GAME[key]);
    expect(game.audio).not.toBe(EMPTY_GAME.audio);
    expect(code("game/coldOpen/coldGame.ts")).toContain("audio: () => createAmbientAudio(coldGameSound),");
    // Play's bus is made in one place, with the game's sound and no scene's (`game/playSound.ts`).
    expect(code("game.ts")).toContain("audio: () => playSound.session(),");
    expect(code("game/playSound.ts")).toContain("const game = gameSound();");
    expect(code("game/playSound.ts")).not.toMatch(/cold/i);
    expect(coldSoundOf(EMPTY_GAME.audio())).toBeNull();
    const own = game.audio();
    expect(coldSoundOf(own)).not.toBeNull();
    for (const key of Object.keys(EMPTY_GAME.audio())) expect(typeof (own as unknown as Record<string, unknown>)[key], key).toBe(typeof (EMPTY_GAME.audio() as unknown as Record<string, unknown>)[key]);
  });

  it("starts at the dock's end facing the water, with the renderer's first build there", () => {
    const game = coldOpenGame(hooks());
    const start = game.startOf(SEED)!;
    const dock = dockFor(SEED);
    expect(start).toEqual({ x: dock.x, z: dock.z, yaw: dock.yaw });
    expect(start).toEqual(coldSpawn(SEED));
    // Not the detective's start at the municipal building.
    const office = townStart(SEED);
    expect(Math.hypot(start.x - office.x, start.z - office.z)).toBeGreaterThan(1);
  }, timeLimit(60_000));

  it("plays its opening on the dock: the waking from the first frame, the sweep from 5.0 s, line 2 and the controls hers as it ends; calm, at 8.0 s", () => {
    const town = directorTown(SEED, walkGround(SEED));
    const o = openingFor(SEED, false, town);
    const home = homeFor(SEED)!;
    expect(o.home).toEqual(home);
    // She wakes looking out to sea, along the dock's facing.
    expect(o.keys[0]!.at).toBe(0);
    expect(Math.cos(o.keys[0]!.look.yaw - dockFor(SEED).yaw)).toBeCloseTo(1, 9);
    expect(o.line1At).toBe(LINE1_AT);
    expect(o.sweepAt).toBe(SWEEP_AT);
    expect(o.sweep).not.toBeNull();
    expect(o.line2At).toBeCloseTo(SWEEP_AT + sweepEnd(o.sweep!), 9);
    expect(o.handOver).toBe(o.line2At);
    // Calm: no sweep; she turns to home, line 2 and the controls hers at 8.0 s.
    const calm = openingFor(SEED, true, town);
    expect([calm.sweepAt, calm.sweep, calm.line2At, calm.handOver]).toEqual([null, null, CALM_END, CALM_END]);
    expect(coldSpawn(SEED)).toEqual(home.start);
  }, timeLimit(120_000));

  it("plays its own wire: the walk's, with its own spawn and no presses", () => {
    expect(COLD_WALK.protocolVersion).toBe(WALK.protocolVersion);
    expect(COLD_WALK.rules).toBe(COLD_RULES);
    for (const key of ["move", "constrain", "held", "newPlayer", "hostStep", "floatsInWater"] as const) expect(COLD_RULES[key]).toBe(WALK.rules[key]);
    expect(COLD_RULES.spawn).not.toBe(WALK.rules.spawn);
    expect(code("game/coldOpen/coldGame.ts")).toMatch(/createHostSession\(COLD_WALK, createColdWorld\(/);
    expect(code("game/coldOpen/coldGame.ts")).toMatch(/createClientSession\(COLD_WALK, createColdWorld\(/);
  });
});

describe("the red windows kept for the scene, on real towns", () => {
  const SEEDS_ALL = [...Array.from({ length: 24 }, (_, i) => i + 1), 20261121];

  it("over world seeds 1 to 24 and the game's: the circle kept whole about the dock's start, a third of the town's red overall where it can be", () => {
    for (const seed of SEEDS_ALL) {
      const dock = dockFor(seed);
      const scene = sceneRedFor(seed);
      // The circle kept whole is the look's reach about where she wakes, and the taper past it.
      expect([scene.keep.x, scene.keep.z, scene.keep.radius]).toEqual([dock.x, dock.z, RED_REACH + KEEP_TAPER]);
      const c = scene.counts;
      expect(c.now, `seed ${seed}`).toBe(c.kept + c.past + c.forced);
      // A third overall where the circle leaves room for it (the windows past it kept by on-step, a scatter: within a twentieth).
      if (c.kept <= c.all / 3) expect(Math.abs(c.kept + c.past - c.all / 3), `seed ${seed}`).toBeLessThanOrEqual(c.all / 20);
      else expect(c.past, `seed ${seed}`).toBe(0);
      expect(c.forced, `seed ${seed}`).toBeLessThanOrEqual(3);
    }
  }, timeLimit(180_000));

  it("lights the nearest windows in her sight from the dock red where none is red there, two at least where two stand there", () => {
    for (const seed of SEEDS_ALL) {
      const scene = sceneRedFor(seed);
      if (scene.counts.forced === 0) continue;
      expect(scene.keep.forced.length, `seed ${seed}`).toBe(scene.counts.forced);
      expect(scene.counts.forced, `seed ${seed}`).toBeGreaterThanOrEqual(Math.min(2, scene.candidates));
      for (const p of scene.keep.forced) expect(p.depth, `seed ${seed}`).toBeGreaterThan(0);
    }
  }, timeLimit(180_000));
});

describe("the cold open's rain", () => {
  it("is drawn plainer than the title's, so it is seen: its streaks brighter, wider and more opaque, and nothing else changed", () => {
    const title = TITLE_LOOK.rain!;
    expect(COLD_LOOK.rain).toBe(COLD_RAIN);
    expect(COLD_RAIN).toEqual({ ...title, alpha: 0.7, width: 0.6, light: 0.4 });
    // Its fall, its length, the clear space before the lens, the lens's own numbers and the splashes are the title's.
    for (const key of ["speed", "length", "near", "lens", "lensFloor", "ripples", "splashes", "splashLight", "splashFar", "splashFade"] as const) expect(COLD_RAIN[key], key).toBe(title[key]);
    // The title's own rain, which the title film and the street film keep, is as it was.
    expect(title).toMatchObject({ alpha: 0.42, width: 0.4, light: 0.25, splashes: 150 });
    expect(code("titleLook.ts")).not.toContain("COLD_RAIN");
  });

  it("has every number inside the range the engine's comments give its field, so none is a number the engine would hold to another", () => {
    // The ranges `LookRain`'s comments give (gameLook.ts); `splashes` is 0 or 12 to 150 metres of reach.
    const ranges: Record<keyof LookRain, readonly [number, number]> = {
      speed: [0.1, 3], light: [0, 1], near: [0, 8], lens: [0, 3], length: [1, 8], width: [0.1, 2], alpha: [0, 2],
      ripples: [0, 3], splashes: [12, 150], lensFloor: [0, 1], splashLight: [0, 1], splashFar: [0.02, 1], splashFade: [0, 150],
    };
    for (const key of Object.keys(COLD_RAIN) as (keyof LookRain)[]) {
      const [low, high] = ranges[key];
      const value = COLD_RAIN[key] as number;
      expect(value, key).toBeGreaterThanOrEqual(low);
      expect(value, key).toBeLessThanOrEqual(high);
    }
    // And the engine reads each as written: none is clamped.
    const read = lookRain(COLD_RAIN) as unknown as Record<string, number>;
    for (const key of Object.keys(COLD_RAIN) as (keyof LookRain)[]) expect(read[key], key).toBe(COLD_RAIN[key]);
  });
});

describe("the cold-open world", () => {
  it("has no car, spawns the walker at the dock's end, and opens no door to a press", () => {
    const base = worldFor(SEED);
    const world = createColdWorld(base.forest, true);
    expect(world.state.cars).toEqual([]);
    // The play world made for the same seed still has its car.
    expect(base.state.cars.length).toBe(1);
    const at = COLD_RULES.spawn(world);
    const start = coldSpawn(SEED);
    expect(Math.hypot(at.pos.x - start.x, at.pos.z - start.z)).toBeLessThan(1e-9);
    expect(at.yaw).toBe(start.yaw);
    const door = arriveOut(bar());
    const p = addPlayer(world, COLD_RULES) as Walker;
    expect(Math.hypot(p.pos.x - at.pos.x, p.pos.z - at.pos.z)).toBeLessThan(1e-9);
    // A press at the bar's street door, which would take the detective in.
    p.pos = { x: door.x, y: bar().streetY + PLAYER_HALF.y, z: door.z };
    const before = JSON.stringify({ ride: p.ride, inside: p.inside });
    expect(COLD_WALK.pressed(world, p, INTERACT_BIT | LAMP_BIT)).toBeNull();
    expect(JSON.stringify({ ride: p.ride, inside: p.inside })).toBe(before);
  }, timeLimit(120_000));
});

/** A host of the session's half: what the cold side reads and calls, written down. */
function fakeHost(engaged = true) {
  const calls: { name: string; args: unknown[] }[] = [];
  const rec = (name: string) => (...args: unknown[]) => void calls.push({ name, args });
  const host = {
    base: { hour: TITLE_HOUR, weather: TITLE_LOOK.weather },
    appliedHour: TITLE_HOUR,
    appliedWeather: TITLE_LOOK.weather,
    debugOn: false,
    seed: SEED,
    canvas: { clientWidth: 1280, clientHeight: 720 },
    renderer: { setView: rec("setView"), setMist: rec("setMist"), setAirLights: rec("setAirLights"), project: () => null, cameraPosition: () => ({ x: 0, y: 1.6, z: 0 }) },
    hud: { setPrompt: rec("setPrompt"), setMap: rec("setMap"), setDrive: rec("setDrive"), setHorn: rec("setHorn"), setSport: rec("setSport"), setLampKind: rec("setLampKind"), setReveal: rec("setReveal"), setSpeech: rec("setSpeech"), setHeard: rec("setHeard"), setDark: rec("setDark"), setBlur: rec("setBlur"), setWet: rec("setWet"), flash: rec("flash") },
    input: { engaged, setSuppressed: rec("setSuppressed"), setLook: rec("setLook") },
    ambient: { thud: rec("thud"), car: rec("car"), horn: rec("horn"), indoor: rec("indoor"), door: rec("door"), setHush: rec("setHush"), prepareMotif: rec("prepareMotif"), motif: rec("motif"), cutMotif: rec("cutMotif"), speak: rec("speak"), cutSpeech: rec("cutSpeech") },
  };
  return { host, calls, named: (name: string) => calls.filter((c) => c.name === name) };
}

/** A scene that brings the beats it is given at the frames asked, and writes down what it was handed. */
function scripted(at: Record<number, SceneBeat[]> = {}) {
  const inputs: VisitsInput[] = [];
  let frame = 0;
  const director: SceneDirector = {
    stage: { creature: null, fade: 1, card: null, eye: { x: 0, y: 0, z: 0 } },
    step: (input) => {
      inputs.push({ ...input });
      return at[frame++] ?? [];
    },
    state: () => ({ phase: "wait", played: 0, visits: 0, on: null, distance: null, fade: 0, searching: null, how: null, record: [], calm: false }),
    next: () => undefined,
  };
  const heard: ColdBeat[] = [];
  return { director, inputs, heard, scene: { director: () => director, listeners: [(b: ColdBeat) => void heard.push(b)], light: homeLightKnob(TITLE_LOOK) } };
}

const state = (tick: number, players: Map<number, Walker> = new Map()): WalkState => ({ tick, players, nextEntityId: 1, rngSeed: 1, cars: [], clockShift: 0 });
const walker = (): Walker => ({ id: 1, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: newInside(), order: { item: -1, ticks: 0 }, key: false });

describe("the named looks for looking", () => {
  const differing = (look: typeof COLD_LOOK): string[] => (Object.keys(COLD_LOOK) as (keyof typeof COLD_LOOK)[]).filter((k) => look[k] !== COLD_LOOK[k]).sort();

  it("are plain, dry and plaindry, each derived from the built look", () => {
    expect(Object.keys(COLD_LOOKS).sort()).toEqual([...COLD_LOOK_NAMES].sort());
    expect([...COLD_LOOK_NAMES].sort()).toEqual(["dry", "plain", "plaindry"]);
  });

  it("plain: finish grain, edge and bands at none (the line already none), no glow of its own, no drops on the lens; the rest the built look's", () => {
    const plain = COLD_LOOKS.plain;
    expect(differing(plain)).toEqual(["finish", "glow", "rain"]);
    expect(COLD_LOOK.finish.line).toBe(0);
    expect(plain.finish).toEqual({ ...COLD_LOOK.finish, grain: 0, edge: 0, bands: 0 });
    expect(plain.glow).toBeUndefined();
    expect(COLD_LOOK.glow).toBeDefined();
    expect(plain.rain).toEqual({ ...COLD_LOOK.rain, lens: 0, lensFloor: 0 });
    expect(plain.weather).toBe(COLD_LOOK.weather);
    expect(plain.palette).toBe(COLD_LOOK.palette);
    expect(plain.water).toBe(COLD_LOOK.water);
    expect(plain.hour).toBe(COLD_LOOK.hour);
    // The rain's streaks and splashes are the built look's.
    expect(plain.rain?.splashes).toBe(COLD_RAIN.splashes);
    expect(plain.rain?.alpha).toBe(COLD_RAIN.alpha);
  });

  it("dry: the weather's rain at 0, everything else the built look's (wet streets, the cloud)", () => {
    const dry = COLD_LOOKS.dry;
    expect(differing(dry)).toEqual(["weather"]);
    expect(dry.weather).toEqual({ ...COLD_LOOK.weather, rain: 0 });
    expect(COLD_LOOK.weather.rain).toBeGreaterThan(0);
    expect(dry.weather.wetness).toBe(COLD_LOOK.weather.wetness);
    expect(dry.weather.cloudCover).toBe(COLD_LOOK.weather.cloudCover);
  });

  it("plaindry: both", () => {
    const both = COLD_LOOKS.plaindry;
    expect(differing(both)).toEqual(["finish", "glow", "rain", "weather"]);
    expect(both.finish).toEqual(COLD_LOOKS.plain.finish);
    expect(both.glow).toBeUndefined();
    expect(both.rain).toEqual(COLD_LOOKS.plain.rain);
    expect(both.weather).toEqual(COLD_LOOKS.dry.weather);
  });

  it("are the game's look only when asked: coldOpenGame() has COLD_LOOK, and a look given is the one it has", () => {
    expect(coldOpenGame(hooks()).look).toBe(COLD_LOOK);
    expect(coldOpenGame(hooks(), null).look).toBe(COLD_LOOK);
    for (const name of COLD_LOOK_NAMES) expect(coldOpenGame(hooks(), null, COLD_LOOKS[name]).look).toBe(COLD_LOOKS[name]);
  });

  it("are named by the game they were made for: coldLookNameOf reads each, and the built look is built", () => {
    for (const name of COLD_LOOK_NAMES) expect(coldLookNameOf(COLD_LOOKS[name])).toBe(name);
    expect(coldLookNameOf(COLD_LOOK)).toBe("built");
  });

  it("are reached by no other game: the title film and the street film keep the title's look, the detective's game has its own", () => {
    for (const file of ["film/titleFilm.ts", "film/streetFilm.ts", "game.ts"]) {
      for (const name of ["COLD_LOOKS", "COLD_LOOK", "COLD_RAIN"]) expect(code(file), `${file} ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`));
    }
  });
});

describe("the console's coldopen in a session", () => {
  afterEach(() => answerColdOpen(null));

  it("is answered only once the session has had a frame: an address that carries it is not played again at every start", () => {
    const asked = vi.fn(() => null);
    answerColdOpen(asked);
    const { host } = fakeHost();
    for (const side of [EMPTY_GAME.side(host as never), coldOpenGame(hooks()).side(host as never)]) {
      asked.mockClear();
      // As the session starts, an address's view entries are applied before any frame.
      expect(side.applyOwnView("coldopen", [])).toBe(true);
      expect(asked).not.toHaveBeenCalled();
      side.beforeSync(undefined as never, state(0), 0, 0);
      expect(side.applyOwnView("coldopen", [])).toBe(true);
      expect(asked).toHaveBeenCalledTimes(1);
      side.dispose();
    }
  });

  it("hands the word's argument to the page's answer", () => {
    const asked = vi.fn<(look?: string) => string | null>(() => null);
    answerColdOpen(asked);
    const { host } = fakeHost();
    const side = EMPTY_GAME.side(host as never);
    side.beforeSync(undefined as never, state(0), 0, 0);
    expect(side.applyOwnView("coldopen", ["plain"])).toBe(true);
    expect(asked).toHaveBeenLastCalledWith("plain");
    expect(side.applyOwnView("coldopen", [])).toBe(true);
    expect(asked).toHaveBeenLastCalledWith();
    side.dispose();
  });
});

describe("the cold-open side", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(["fog", "caught"] as const)("plays one impact per death and returns to the dock or last light (%s)", cause => {
    const { host } = fakeHost();
    const impact = vi.fn();
    host.ambient = { ...soundBus().ambient, coldMaster: () => null, coldImpact: impact } as never;
    const seed = 1175766972;
    host.seed = seed;
    const ground = walkGround(seed);
    const walk = new WalkHome(seed,directorTown(seed,ground),emptyStage(),false,0);
    const h = hooks();
    const side = createColdOpenSide(host as never,WALK_SIDE,h,{ director: () => walk, listeners: [] });
    const me = walker();
    const frame = state(0,new Map([[1,me]]));
    const world = { state:frame, ground } as never;
    const step = () => {
      side.beforeSync(world,frame,1,.1);
      side.afterSync(world,frame,1,me,null);
    };
    const dock = { ...coldSpawn(seed),yaw:-.35,pitch:.04 };
    walk.dockLook = dock;
    const light = { ...walk.refuges[0]!,index:0,yaw:.6,pitch:0 };
    for (const at of [dock,light]) {
      if ("index" in at) walk.checkpoint = light;
      impact.mockClear();
      if (cause === "fog") {
        me.pos = { x:dock.x+100,y:0,z:dock.z+100 };
        for (let i=0;i<13;i++) step();
        expect(impact).not.toHaveBeenCalled();
      } else {
        me.pos = { x:dock.x+3,y:0,z:dock.z };
        walk.hunt.phase = "caught";
      }
      step();
      expect(walk.frozen).toBe(true);
      expect(walk.death).toBe(cause);
      expect(impact).toHaveBeenCalledWith(walk.calm);
      for (let i=0;i<24;i++) step();
      expect(impact).toHaveBeenCalledTimes(1);
      expect(walk.opened && !walk.frozen && walk.returned).toBe(true);
      expect(me.pos).toMatchObject({ x:at.x,z:at.z });
      expect([me.yaw,me.pitch]).toEqual([at.yaw,at.pitch]);
      expect(walk.hunt.phase).toBe("dormant");
    }
    expect(h.end).not.toHaveBeenCalled();
    side.dispose();
  });

  it("holds the hour: the day's clock never pushes a later one", () => {
    const { host, named } = fakeHost();
    const side = coldOpenGame(hooks()).side(host as never);
    side.atRest();
    for (const tick of [0, 30, 7200, 72000]) side.beforeSync(undefined as never, state(tick), 0, 0);
    expect(named("setView")).toEqual([]);
  });

  it("listens for none of the detective's keys, and puts the hand and the watch down", () => {
    const listeners: string[] = [];
    vi.stubGlobal("window", { addEventListener: (type: string) => listeners.push(type), removeEventListener: () => undefined });
    HAND_SWITCH.on = true;
    HAND_SWITCH.forced = true;
    WATCH_SEEN.on = true;
    const { host } = fakeHost();
    const side = coldOpenGame(hooks()).side(host as never);
    side.atRest();
    expect(listeners).toEqual([]);
    expect([HAND_SWITCH.on, HAND_SWITCH.forced, WATCH_SEEN.on]).toEqual([false, false, false]);
    expect(side.lampOn(walker())).toBe(false);
    side.dispose();
  });

  it("shows no map, no line, no lamp, no captions and no caption of a room; the only room heard is the bar's, through its door as it shuts", () => {
    const { host, named } = fakeHost();
    const side = coldOpenGame(hooks()).side(host as never);
    side.atRest();
    side.afterSync(undefined as never, state(1, new Map([[1, walker()]])), 1, walker(), null);
    for (const name of ["setMap", "setPrompt", "setLampKind", "setHeard"]) {
      expect(named(name).length, name).toBeGreaterThan(0);
      for (const c of named(name)) expect(c.args[0], name).toBeNull();
    }
    for (const c of named("setSpeech")) expect(c.args[0]).toEqual([]);
    // Nothing of a car's voice is fed to the sound, and of a room's murmur only the bar's, through its open door, on her first frame.
    for (const c of named("indoor")) expect(c.args[0] as number).toBeLessThanOrEqual(1);
    expect(named("car")).toEqual([]);
  });

  it("lets no press through: the interact and lamp bits are taken out of every command; in the opening, her feet held from its first command", () => {
    const { host } = fakeHost();
    const side = coldOpenGame(hooks()).side(host as never);
    const sample: InputCommand = { seq: 4, moveX: 1, moveZ: -1, yaw: 0.2, pitch: 0.1, buttons: INTERACT_BIT | LAMP_BIT | 1024 };
    const out = side.command(sample, walker(), undefined as never);
    expect(out.buttons & (INTERACT_BIT | LAMP_BIT)).toBe(0);
    expect(out.buttons & 1024).toBe(1024);
    // The opening is read on the first command: her feet held, her look the waking script's (the sea, the dock's facing), Sprint taken out.
    expect([out.moveX, out.moveZ, out.seq]).toEqual([0, 0, 4]);
    expect(Math.cos(out.yaw - dockFor(host.seed).yaw)).toBeCloseTo(1, 9);
    const sprint: InputCommand = { seq: 5, moveX: 0.4, moveZ: 1, yaw: 0, pitch: 0, buttons: 8 };
    expect(side.command(sprint, walker(), undefined as never).buttons & 8).toBe(0);
    // Play's own walk and sprint pass as they came once the controls are hers (`openingSide.test.ts`).
  });

  it("answers none of the detective's console words", () => {
    const { host } = fakeHost();
    const side = coldOpenGame(hooks()).side(host as never);
    for (const name of ["hand", "watch", "map", "goin", "carhome", "coldpace", "anything"]) expect(side.applyOwnView(name, []), name).toBe(false);
    expect(Object.keys(side).sort()).toEqual(Object.keys(WALK_SIDE).sort());
  });

  it("steps its director once a frame, after the sync, with the player and the eye; time counts only while the controls are engaged", () => {
    for (const engaged of [true, false]) {
      const { host } = fakeHost(engaged);
      const s = scripted();
      const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), s.scene);
      const me = { ...walker(), pos: { x: 12, y: 1, z: -4 }, yaw: 0.7 };
      const players = new Map([[1, me]]);
      // Before the first frame with a player, nothing is stepped.
      side.beforeSync(undefined as never, state(0), 1, 1 / 60);
      side.afterSync(undefined as never, state(0), 1, undefined, null);
      expect(s.inputs).toEqual([]);
      side.beforeSync(undefined as never, state(1, players), 1, 1 / 60);
      side.afterSync(undefined as never, state(1, players), 1, me, null);
      expect(s.inputs).toHaveLength(1);
      expect(s.inputs[0]).toMatchObject({ dt: 1 / 60, playing: engaged, x: 12, z: -4, yaw: 0.7 });
      expect(s.inputs[0]!.view.eye).toEqual({ x: 0, y: 1.6, z: 0 });
      side.dispose();
    }
  });

  it("plays nothing of the scene under the loading cover, where a touch player is engaged from the first frame with the controls held", () => {
    const { host } = fakeHost();
    const input = host.input as unknown as { suppressed: boolean };
    input.suppressed = true;
    const town = directorTown(SEED, walkGround(SEED));
    const director = createVisits(town, { stage: emptyStage() });
    const heard: ColdBeat[] = [];
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), { director: () => director, listeners: [(b) => void heard.push(b)] });
    const me = { ...walker(), pos: { ...coldSpawn(SEED), y: 0 } as Walker["pos"] };
    const players = new Map([[1, me]]);
    // The camera at her eye.
    (host.renderer as unknown as { cameraPosition(): { x: number; y: number; z: number } }).cameraPosition = () => ({ x: me.pos.x, y: walkGround(SEED).heightAt(me.pos.x, me.pos.z) + 1.6, z: me.pos.z });
    const run = (n: number): void => {
      for (let i = 0; i < n; i++) {
        side.beforeSync(undefined as never, state(i, players), 1, 0.1);
        side.afterSync(undefined as never, state(i, players), 1, me, null);
      }
    };
    // Forty seconds of loading: the first visit (0:20) stays ahead.
    run(400);
    expect(director.state().played).toBe(0);
    expect(heard).toEqual([]);
    input.suppressed = false;
    run(160);
    expect(director.state().played).toBeCloseTo(16, 6);
    expect(heard).toEqual([]);
    expect(VISITS[0]!.at).toBe(20);
    // The first visit within its search (`visits.ts`: its own terms for `searchFor`, then nearer, skipped only past 6 s): from the pier's
    // seaward end the start now stands on, its own terms find no place on this world and the nearer search places it at 22.1 s.
    run(100);
    expect(heard.map((b) => b.kind)).toContain("visit");
    expect(director.state().record[0]?.at).toBeGreaterThanOrEqual(VISITS[0]!.at);
    side.dispose();
  });

  it("ends for a party under no cover: the host's next frame played", () => {
    const h = hooks();
    const { host } = fakeHost();
    const input = host.input as unknown as { suppressed: boolean };
    input.suppressed = true;
    const side = createColdOpenSide(host as never, WALK_SIDE, h, scripted().scene, () => () => undefined);
    h.party.mockImplementation(() => true);
    const players = new Map([[1, walker()]]);
    side.beforeSync(undefined as never, state(1, players), 1, 1 / 60);
    expect(h.end).not.toHaveBeenCalled();
    input.suppressed = false;
    side.beforeSync(undefined as never, state(2, players), 1, 1 / 60);
    expect(h.end).toHaveBeenCalledTimes(1);
    side.dispose();
  });

  it("says once that its files are in: the renderer's, its town's vehicles' and the scare's clip's, and looks only now and then", () => {
    const { host } = fakeHost();
    const at = { waiting: 1, ready: false, looks: 0 };
    (host.renderer as unknown as { waitingItems(): number }).waitingItems = () => (at.looks++, at.waiting);
    const filesIn = vi.fn();
    const scare = { readout: () => ({ ready: at.ready }), step: () => undefined, dispose: () => undefined, expect: () => undefined, calm: false };
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), { ...scripted().scene, scare: () => scare as never, filesIn }, () => () => undefined);
    const players = new Map([[1, walker()]]);
    const frames = (n: number) => { for (let i = 0; i < n; i++) side.beforeSync(undefined as never, state(1, players), 1, 1 / 60); };
    frames(FILES_LOOK_FRAMES * 4);
    expect([at.looks, filesIn.mock.calls.length]).toEqual([4, 0]);
    at.waiting = 0;
    frames(FILES_LOOK_FRAMES);
    expect(filesIn).not.toHaveBeenCalled();
    at.ready = true;
    modelsAhead.began();
    frames(FILES_LOOK_FRAMES);
    expect(filesIn).not.toHaveBeenCalled();
    modelsAhead.ended("one of the town's", true);
    frames(FILES_LOOK_FRAMES * 3);
    expect(filesIn).toHaveBeenCalledTimes(1);
    side.dispose();
  });

  it("hands the director no more than a tenth of a second for a frame, however long the stall before it", () => {
    const { host } = fakeHost();
    const s = scripted();
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), s.scene);
    const players = new Map([[1, walker()]]);
    for (const dt of [1 / 60, 2.5, 0.1, 0.25]) {
      side.beforeSync(undefined as never, state(1, players), 1, dt);
      side.afterSync(undefined as never, state(1, players), 1, walker(), null);
    }
    expect(s.inputs.map((i) => i.dt)).toEqual([1 / 60, 0.1, 0.1, 0.1]);
    side.dispose();
  });

  it("shares the town, stage and calm choice between the dock walk and its fallback visits", () => {
    const source = code("game/coldOpen/coldGame.ts");
    expect(source).toContain("const town = directorTown(host.seed, walkGround(host.seed))");
    expect(source).toContain("const calm = flashChoice.calm()");
    expect(source).toContain("if (!homeFor(host.seed)) return createVisits(town, { calm, stage, lastWords: creatureVoiced()[6] ?? 0 })");
    expect(source).toContain("new WalkHome(host.seed, town, stage, calm)");
    expect(code("game/coldOpen/coldGame.ts")).toMatch(/openingFor\(host\.seed, flashChoice\.calm\(\), /);
  });

  it("hands every beat to the scene's listeners, and on the visits' catch: the flag first, the player held, then on the sting black and its beat, then the end", () => {
    vi.useFakeTimers();
    try {
      const h = hooks();
      const order: string[] = [];
      h.catchBegun.mockImplementation(() => order.push("seen"));
      h.end.mockImplementation(() => order.push("end"));
      const { host, named } = fakeHost();
      const s = scripted({ 1: [{ kind: "visit", n: 1, x: 1, y: 0, z: 2, head: { x: 1, y: 9.6, z: 2 }, distance: 2, turn: 0 }], 3: [{ kind: "lull" }], 5: [{ kind: "catch", x: 5, z: 6 }] });
      const side = createColdOpenSide(host as never, WALK_SIDE, h, s.scene);
      const players = new Map([[1, walker()]]);
      side.atRest();
      const frame = (i: number): void => {
        side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
        side.afterSync(undefined as never, state(i, players), 1, walker(), null);
      };
      for (let i = 0; i < 5; i++) frame(i);
      expect(s.heard.map((b) => b.kind)).toEqual(["visit", "lull"]);
      expect(h.catchBegun).not.toHaveBeenCalled();
      expect(side.holdsFrame()).toBe(false);
      frame(5);
      expect(s.heard.map((b) => b.kind)).toEqual(["visit", "lull", "catch"]);
      expect(order).toEqual(["seen"]);
      expect(named("setSuppressed").map((c) => c.args[0])).toEqual([true]);
      // A renderer is not swapped under it, and the director is stepped no more.
      expect(side.holdsFrame()).toBe(true);
      frame(6);
      expect(s.inputs).toHaveLength(6);
      expect(named("setDark").map((c) => c.args[0])).not.toContain(true);
      expect(named("thud")).toEqual([]);
      // The motif's strike, then the sting: black and the sting's beat, whose sound is the scene's hit (no placeholder thud).
      vi.advanceTimersByTime(CATCH_STRIKE_MS);
      frame(7);
      expect(named("setDark").map((c) => c.args[0])).toContain(true);
      expect(named("thud")).toEqual([]);
      expect(s.heard.map((b) => b.kind)).toEqual(["visit", "lull", "catch", "sting"]);
      vi.advanceTimersByTime(CATCH_BLACK_MS - 1);
      expect(h.end).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(order).toEqual(["seen", "end"]);
      side.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders the motif's variants while the scene loads, one a frame, before any frame is played", () => {
    const { host, named } = fakeHost(false);
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), scripted().scene);
    for (let i = 0; i < 7; i++) side.beforeSync(undefined as never, state(i), 1, 1 / 60);
    expect(named("prepareMotif").map((c) => c.args[0])).toEqual(["a0", "a1", "a2", "a3", "catch", "omen", "a4"]);
  });

  it("answers coldstate and coldnext in a development build or under ?cmd=debug, once it has had a frame", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      const { host, named } = fakeHost();
      const s = scripted();
      const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), s.scene);
      // From the address, before any frame: nothing.
      expect(side.applyOwnView("coldnext", [])).toBe(true);
      expect(named("flash")).toEqual([]);
      side.beforeSync(undefined as never, state(1, new Map([[1, walker()]])), 1, 1 / 60);
      side.afterSync(undefined as never, state(1, new Map([[1, walker()]])), 1, walker(), null);
      // Tests run as a development build.
      expect(import.meta.env.DEV).toBe(true);
      expect(side.applyOwnView("coldstate", [])).toBe(true);
      expect(String(named("flash").at(-1)!.args[0])).toMatch(/^walk at 0\.0 s, 0\/7 visits/);
      expect(info).toHaveBeenCalledTimes(1);
      expect(side.applyOwnView("coldnext", [])).toBe(true);
      expect(named("flash").at(-1)!.args[0]).toBe("Visit 1, now.");
      // Any other word is the base side's.
      expect(side.applyOwnView("hand", [])).toBe(false);
    } finally {
      info.mockRestore();
    }
  });

  it("puts __portAshtonCold up while its session runs, in a development build or under ?cmd=debug, and draws nothing with it", () => {
    const g = globalThis as { __portAshtonCold?: { state(): Record<string, unknown> | null; next(): string; light(v?: object): Record<string, unknown> | null } };
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      const { host, named } = fakeHost();
      const s = scripted();
      const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), s.scene);
      const hook = g.__portAshtonCold!;
      expect(hook).toBeDefined();
      expect(hook.state()).toBeNull();
      const me = { ...walker(), pos: { x: 12, y: 1, z: -4 }, yaw: 0.7 };
      side.beforeSync(undefined as never, state(1, new Map([[1, me]])), 1, 1 / 60);
      side.afterSync(undefined as never, state(1, new Map([[1, me]])), 1, me, null);
      expect(hook.state()).toMatchObject({ phase: "walk", played: 0, player: { x: 12, y: 1, z: -4, yaw: 0.7 }, eye: { x: 0, y: 1.6, z: 0 } });
      expect(hook.state()!.home).toEqual(homeFor(SEED)!.porch);
      expect(hook.next()).toBe("Visit 1, now.");
      // Home's wash's knob, the scene's own: its values as they stand.
      expect(typeof hook.light).toBe("function");
      expect(hook.light()).toMatchObject({ gain: 2.2083, nearGain: 0.4167, windows: 1.6458, nearWindows: 0.6042 });
      // Nothing on the screen, nothing in the console.
      expect(named("flash")).toEqual([]);
      expect(info).not.toHaveBeenCalled();
      side.dispose();
      expect(g.__portAshtonCold).toBeUndefined();
    } finally {
      info.mockRestore();
    }
    // A public build without ?cmd=debug has none; with it, it has one.
    vi.stubEnv("DEV", false);
    try {
      for (const debugOn of [false, true]) {
        const { host } = fakeHost();
        host.debugOn = debugOn;
        const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), scripted().scene);
        expect(g.__portAshtonCold !== undefined, `debug ${debugOn}`).toBe(debugOn);
        side.dispose();
        expect(g.__portAshtonCold).toBeUndefined();
      }
    } finally {
      vi.unstubAllEnvs();
    }
    // Play's side puts none up.
    const { host } = fakeHost();
    const play = EMPTY_GAME.side(host as never);
    expect(g.__portAshtonCold).toBeUndefined();
    play.dispose();
  }, timeLimit(120_000));

  it("says outside the opening that it is not playing; in a public build without ?cmd=debug, that the words are not for it", () => {
    vi.stubEnv("DEV", false);
    try {
      const { host, named } = fakeHost();
      const cold = createColdOpenSide(host as never, WALK_SIDE, hooks(), scripted().scene);
      cold.beforeSync(undefined as never, state(1), 1, 1 / 60);
      expect(cold.applyOwnView("coldstate", [])).toBe(true);
      expect(named("flash").at(-1)!.args[0]).toBe(COLD_DEBUG_DEV_ONLY);
    } finally {
      vi.unstubAllEnvs();
    }
    const { host, named } = fakeHost();
    const play = EMPTY_GAME.side(host as never);
    play.beforeSync(undefined as never, state(1), 1, 1 / 60);
    expect(play.applyOwnView("coldnext", [])).toBe(true);
    expect(named("flash").at(-1)!.args[0]).toBe(COLD_OPEN_NOT_PLAYING);
    play.dispose();
  });

  it("tells its catch whether the player prefers reduced motion, and plays the same scene either way", () => {
    // Read once, as the scene starts, for the catch and the scare alike.
    expect(code("game/coldOpen/coldSide.ts")).toMatch(/const calmAtStart = flashChoice\.calm\(\);/);
    expect(code("game/coldOpen/coldSide.ts")).toMatch(/reducedMotion: \(\) => calmAtStart/);
    const playedWith = (reduced: boolean) => {
      vi.useFakeTimers();
      vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
      try {
        const h = hooks();
        const { host, calls } = fakeHost();
        const s = scripted({ 1: [{ kind: "catch", x: 5, z: 6 }] });
        const side = createColdOpenSide(host as never, WALK_SIDE, h, s.scene);
        const players = new Map([[1, walker()]]);
        side.atRest();
        for (let i = 0; i < 3; i++) {
          side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
          side.afterSync(undefined as never, state(i, players), 1, walker(), null);
        }
        vi.advanceTimersByTime(CATCH_STRIKE_MS + CATCH_BLACK_MS);
        const kinds = s.heard.map((b) => b.kind);
        side.dispose();
        return { kinds, calls: calls.map((c) => `${c.name}:${JSON.stringify(c.args)}`), end: h.end.mock.calls.length };
      } finally {
        vi.useRealTimers();
        vi.unstubAllGlobals();
      }
    };
    const on = playedWith(true);
    expect(on.kinds).toEqual(["catch", "sting"]);
    expect(on.end).toBe(1);
    expect(on).toEqual(playedWith(false));
  });

  it("ends the scene, with no catch and no flag, on the first frame a party is there", () => {
    const h = hooks();
    const { host, named } = fakeHost();
    const s = scripted({ 200: [{ kind: "catch", x: 0, z: 0 }] });
    const side = createColdOpenSide(host as never, WALK_SIDE, h, s.scene);
    const players = new Map([[1, walker()]]);
    side.atRest();
    for (let i = 0; i < 30; i++) side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
    expect(h.end).not.toHaveBeenCalled();
    h.party.mockImplementation(() => true);
    side.beforeSync(undefined as never, state(31, players), 1, 1 / 60);
    side.beforeSync(undefined as never, state(32, players), 1, 1 / 60);
    expect(h.end).toHaveBeenCalledTimes(1);
    expect(h.catchBegun).not.toHaveBeenCalled();
    expect(named("thud")).toEqual([]);
    // Nor does the director run after it, or its catch begin.
    for (let i = 0; i < 300; i++) {
      side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
      side.afterSync(undefined as never, state(i, players), 1, walker(), null);
    }
    expect(s.inputs).toEqual([]);
    expect(h.catchBegun).not.toHaveBeenCalled();
  });

  it("waits for the host to play again before it ends for a party: an invite made from the pause screen is not covered", () => {
    const h = hooks();
    const live = { engaged: false };
    const { host } = fakeHost();
    (host as { input: { engaged: boolean } }).input = new Proxy({ setSuppressed: () => undefined }, { get: (t, k) => (k === "engaged" ? live.engaged : (t as never)[k]) }) as never;
    const s = scripted();
    const side = createColdOpenSide(host as never, WALK_SIDE, h, s.scene);
    const players = new Map([[1, walker()]]);
    side.atRest();
    h.party.mockImplementation(() => true);
    // Paused, with the invite on the screen: nothing ends, and the director takes no time.
    for (let i = 0; i < 30; i++) side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
    expect(h.end).not.toHaveBeenCalled();
    // The host plays again: the scene ends, with no catch and no flag.
    live.engaged = true;
    side.beforeSync(undefined as never, state(31, players), 1, 1 / 60);
    side.beforeSync(undefined as never, state(32, players), 1, 1 / 60);
    expect(h.end).toHaveBeenCalledTimes(1);
    expect(h.catchBegun).not.toHaveBeenCalled();
    side.dispose();
  });

  it("ends bare, with no card and no catch, when a peer is in the session while the host is still paused", () => {
    const h = hooks();
    const { host } = fakeHost(false);
    const side = createColdOpenSide(host as never, WALK_SIDE, h, scripted().scene);
    const alone = new Map([[1, walker()]]);
    const two = new Map([[1, walker()], [2, { ...walker(), id: 2 }]]);
    side.atRest();
    h.party.mockImplementation(() => true);
    // A lobby alone is not a peer.
    side.beforeSync(undefined as never, state(1, alone), 1, 1 / 60);
    expect(h.endBare).not.toHaveBeenCalled();
    side.beforeSync(undefined as never, state(2, two), 1, 1 / 60);
    side.beforeSync(undefined as never, state(3, two), 1, 1 / 60);
    expect(h.endBare).toHaveBeenCalledTimes(1);
    expect(h.end).not.toHaveBeenCalled();
    expect(h.catchBegun).not.toHaveBeenCalled();
    side.dispose();
  });

  it("ends bare PARTY_WAIT_MS after the party was first seen, if the host has not played again and no peer came", () => {
    expect(PARTY_WAIT_MS).toBe(20_000);
    vi.useFakeTimers();
    try {
      const h = hooks();
      const { host } = fakeHost(false);
      const side = createColdOpenSide(host as never, WALK_SIDE, h, scripted().scene);
      const players = new Map([[1, walker()]]);
      side.atRest();
      // Before a party there is nothing to wait for.
      side.beforeSync(undefined as never, state(0, players), 1, 1 / 60);
      vi.advanceTimersByTime(PARTY_WAIT_MS * 2);
      expect(h.endBare).not.toHaveBeenCalled();
      h.party.mockImplementation(() => true);
      for (let i = 1; i < 30; i++) side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
      vi.advanceTimersByTime(PARTY_WAIT_MS - 1);
      expect(h.endBare).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(h.endBare).toHaveBeenCalledTimes(1);
      expect(h.end).not.toHaveBeenCalled();
      expect(h.catchBegun).not.toHaveBeenCalled();
      side.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("ends with the card when the host plays again first, and the wait is let go", () => {
    vi.useFakeTimers();
    try {
      const h = hooks();
      const live = { engaged: false };
      const { host } = fakeHost();
      (host as { input: unknown }).input = new Proxy({ setSuppressed: () => undefined }, { get: (t, k) => (k === "engaged" ? live.engaged : (t as never)[k]) });
      const side = createColdOpenSide(host as never, WALK_SIDE, h, scripted().scene);
      const players = new Map([[1, walker()]]);
      side.atRest();
      h.party.mockImplementation(() => true);
      side.beforeSync(undefined as never, state(1, players), 1, 1 / 60);
      live.engaged = true;
      side.beforeSync(undefined as never, state(2, players), 1, 1 / 60);
      expect(h.end).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(PARTY_WAIT_MS * 2);
      expect(h.endBare).not.toHaveBeenCalled();
      side.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not end for the wait once the session has gone", () => {
    vi.useFakeTimers();
    try {
      const h = hooks();
      const { host } = fakeHost(false);
      const side = createColdOpenSide(host as never, WALK_SIDE, h, scripted().scene);
      side.atRest();
      h.party.mockImplementation(() => true);
      side.beforeSync(undefined as never, state(1, new Map([[1, walker()]])), 1, 1 / 60);
      side.dispose();
      vi.advanceTimersByTime(PARTY_WAIT_MS * 2);
      expect(h.endBare).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("is a session no other game makes: play's side and play's renderer have none of it", () => {
    expect(code("game.ts")).not.toContain("coldOpen/coldGame");
    expect(code("game.ts")).not.toContain("coldOpen/coldSide");
  });
});

/** The ambient of a session whose bus wears the scene's sound (`coldSound.ts`), written down: what the side asks of it. */
function soundBus() {
  const log: string[] = [];
  const frames: ColdFeed[] = [];
  const mix = { ...COLD_MIX };
  const master = { tag: "master" };
  let unlocked = false;
  const fn = (name: string) => (...args: unknown[]) => void log.push(`${name}${args.length > 0 && typeof args[0] !== "object" ? ` ${String(args[0])}` : ""}`);
  const ambient = {
    thud: fn("thud"), car: fn("car"), horn: fn("horn"), indoor: fn("indoor"), setHush: fn("setHush"), prepareMotif: fn("prepareMotif"), motif: fn("motif"), cutMotif: fn("cutMotif"),
    growl: fn("growl"), swallow: fn("swallow"), shower: fn("shower"),
    motifReady: () => true,
    unlock: () => {
      unlocked = true;
      log.push("unlock");
    },
    fadeWorld: fn("fadeWorld"),
    coldStart: fn("coldStart"),
    coldUnlocked: () => unlocked,
    coldPrepare: (job: string) => (log.push(`coldPrepare ${job}`), true),
    coldReady: () => true,
    coldGutterAt: (x: number, z: number) => void log.push(`coldGutterAt ${x} ${z}`),
    coldFrame: (f: ColdFeed) => void frames.push({ ...f }),
    coldBeat: (b: ColdBeat) => void log.push(`coldBeat ${b.kind}`),
    coldMix: (v?: Partial<ColdMix>) => {
      if (v !== undefined) setMix(mix, v);
      return { ...mix };
    },
    coldMaster: () => master,
    coldEnd: fn("coldEnd"),
  };
  const page = {
    open: fn("page.open"),
    prepareCard: () => (log.push("page.prepareCard"), true),
    cardRate: () => 48_000,
    cardAhead: (level: number) => void log.push(`page.cardAhead ${level}`),
    playCard: fn("page.playCard"),
    stopCard: fn("page.stopCard"),
    setMuted: fn("page.setMuted"),
    stream: (from: unknown) => (from === master ? ({ id: "heard" } as unknown as MediaStream) : null),
    release: fn("page.release"),
  };
  return { ambient, page, log, frames, mix };
}

describe("the scene's sound in its session", () => {
  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as { __portAshtonCold?: unknown }).__portAshtonCold;
  });

  it("is made only by the cold open's game: play's bus, side and game are as on main, and only the scene's side starts it", () => {
    // Play's sound is the engine's bus with the game's sound, as on main; the scene's is worn by it, inert until the scene starts it.
    // Play's bus is made in one place, with the game's sound and no scene's (`game/playSound.ts`).
    expect(code("game.ts")).toContain("audio: () => playSound.session(),");
    expect(code("game/playSound.ts")).toContain("const game = gameSound();");
    expect(code("game/playSound.ts")).not.toMatch(/cold/i);
    const users = ["game.ts", "game/car/side.ts", "page.ts", "game/coldOpen/coldGame.ts", "game/coldOpen/coldOpen.ts", "game/sound.ts"];
    for (const name of users) expect(code(name), name).not.toMatch(/\.coldStart\(/);
    expect(code("game/coldOpen/coldSide.ts")).toMatch(/\.coldStart\(\)/);
    // A play session's side, on a bus that wears the scene's sound, never starts it nor unlocks the bus itself.
    const { ambient, log } = soundBus();
    const { host } = fakeHost();
    host.ambient = ambient as never;
    const play = EMPTY_GAME.side(host as never);
    play.beforeSync(undefined as never, state(1, new Map([[1, walker()]])), 1, 1 / 60);
    play.afterSync(undefined as never, state(1, new Map([[1, walker()]])), 1, walker(), null);
    expect(log.filter((l) => l.startsWith("cold") || l === "unlock")).toEqual([]);
    play.dispose();
  });

  it("starts the scene's sound and unlocks the bus at the first frame, places the gutter, and renders one job a frame from the one queue", () => {
    const { ambient, page, log } = soundBus();
    const { host } = fakeHost(false);
    host.ambient = ambient as never;
    const s = scripted();
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), { ...s.scene, page, gutter: () => ({ x: 4, z: -2 }) });
    expect(log).toEqual([]);
    for (let i = 0; i < WALK_RENDERS.length + 3; i++) side.beforeSync(undefined as never, state(i), 1, 1 / 60);
    expect(log.slice(0, 4)).toEqual(["coldStart", "unlock", "page.open", "coldGutterAt 4 -2"]);
    const jobs = log.filter((l) => l.startsWith("coldPrepare") || l.startsWith("prepareMotif") || l === "page.prepareCard");
    expect(jobs).not.toContain("coldPrepare breathSettled");
    expect(jobs).not.toContain("coldPrepare breathFrightened");
    expect(jobs).toEqual(WALK_RENDERS.map((r) => (r.kind === "scene" ? `coldPrepare ${r.job}` : r.kind === "motif" ? `prepareMotif ${r.variant}` : "page.prepareCard")));
    expect(log.filter((l) => l === "coldStart" || l === "unlock").length).toBe(2);
    side.dispose();
    expect(log.slice(-2)).toEqual(["coldEnd", "page.release"]);
  });

  it("gives its spare frames to the session after it once its own queue is done, one call a frame, until told there is no more to do", () => {
    const { ambient, page, log } = soundBus();
    const { host } = fakeHost(false);
    host.ambient = ambient as never;
    let left = 4;
    const spare = vi.fn(() => (log.push("spare"), --left > 0));
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), { ...scripted().scene, page, spare });
    for (let i = 0; i < WALK_RENDERS.length; i++) side.beforeSync(undefined as never, state(i), 1, 1 / 60);
    expect([spare.mock.calls.length, log.filter((l) => l === "page.prepareCard").length]).toEqual([0, 1]);
    side.beforeSync(undefined as never, state(1), 1, 1 / 60);
    expect(spare).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 9; i++) side.beforeSync(undefined as never, state(i), 1, 1 / 60);
    expect(spare).toHaveBeenCalledTimes(4);
    side.dispose();
  });

  it("gives none of them from the catch on: the scare and the sting have their frames to themselves", () => {
    vi.useFakeTimers();
    const { ambient, page } = soundBus();
    const { host } = fakeHost();
    host.ambient = { ...ambient, coldRoar: () => undefined } as never;
    const spare = vi.fn(() => true);
    const catchAt = WALK_RENDERS.length + 3;
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), { ...scripted({ [catchAt]: [{ kind: "catch", x: 5, z: 6 }] }).scene, page, spare });
    const players = new Map([[1, walker()]]);
    const frame = (i: number): void => {
      side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
      side.afterSync(undefined as never, state(i, players), 1, walker(), null);
    };
    for (let i = 0; i <= catchAt; i++) frame(i);
    // The frames between the queue's last job and the catch, the catch's own among them: it begins after that frame's slice.
    expect(spare).toHaveBeenCalledTimes(4);
    for (let i = 1; i < 300; i++) {
      frame(catchAt + i);
      vi.advanceTimersByTime(1000 / 60);
    }
    expect(spare).toHaveBeenCalledTimes(4);
    side.dispose();
  });

  /** A side whose renderer says what waits, on a bus that renders its queue, asking for the next session's world through `askWorld`. */
  const asking = (scene: ReturnType<typeof scripted>["scene"] & { askWorld: () => void; scare?: () => unknown; filesIn?: () => void }, h = hooks(), engaged = false) => {
    const { ambient, page, log } = soundBus();
    const { host } = fakeHost(engaged);
    host.ambient = { ...ambient, coldRoar: () => undefined } as never;
    const at = { waiting: 0 };
    (host.renderer as unknown as { waitingItems(): number }).waitingItems = () => at.waiting;
    const side = createColdOpenSide(host as never, WALK_SIDE, h, { ...scene, page } as never, () => () => undefined);
    return { side, log, at, h };
  };

  it("asks for the next session's world once, on the first frame its own queue is done and the scare's clip is in, though the renderer still waits for its items and a model is still fetched ahead", () => {
    const ask = vi.fn();
    const clip = { ready: false };
    const scare = { readout: () => ({ ready: clip.ready }), step: () => undefined, dispose: () => undefined, expect: () => undefined, calm: false };
    const filesIn = vi.fn();
    const { side, log, at } = asking({ ...scripted().scene, scare: () => scare as never, filesIn, askWorld: () => (log.push("ask"), ask()) });
    // The town's textures still loading: the renderer waits for its items the whole time.
    at.waiting = 1;
    modelsAhead.began();
    const frames = (n: number) => { for (let i = 0; i < n; i++) side.beforeSync(undefined as never, state(i), 1, 1 / 60); };
    frames((WALK_RENDERS.length + FILES_LOOK_FRAMES) * 2);
    // Its own queue is done, but the clip is not in: not yet.
    expect(log.filter((l) => l === "page.prepareCard").length).toBe(1);
    expect(ask).not.toHaveBeenCalled();
    clip.ready = true;
    frames(1);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(modelsAhead.loading()).toBe(1);
    modelsAhead.ended("one of the town's", true);
    frames(FILES_LOOK_FRAMES * 3);
    expect(ask).toHaveBeenCalledTimes(1);
    // The files are still not in: their own rule is the renderer's items as well.
    expect(filesIn).not.toHaveBeenCalled();
    side.dispose();
  });

  /** A side on a bus that renders its queue, whose renderer says what it still waits for, bakes and has drawn of the forest, telling `loaded`. */
  const loading = () => {
    const { ambient, page, log } = soundBus();
    const { host } = fakeHost();
    host.ambient = { ...ambient, coldRoar: () => undefined } as never;
    const at = { waiting: 1, baking: 1, clip: false, failed: false };
    let forestIn: () => void = () => undefined;
    Object.assign(host.renderer, { waitingItems: () => at.waiting, baking: () => at.baking, forestReady: new Promise<void>((resolve) => (forestIn = resolve)) });
    const loaded = vi.fn(() => void log.push("loaded"));
    const scare = { readout: () => ({ ready: at.clip, ...(at.failed ? { failed: true } : {}) }), step: () => undefined, dispose: () => undefined, expect: () => undefined, calm: false };
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), { ...scripted().scene, page, scare: () => scare as never, loaded } as never, () => () => undefined);
    const frames = (n: number) => { for (let i = 0; i < n; i++) side.beforeSync(undefined as never, state(i), 1, 1 / 60); };
    return { side, log, at, loaded, frames, forestIn: () => forestIn() };
  };

  it("says once that its own loading is done: the renderer's items, the scare's clip, the forest's first fill and its bakes, and its own queue; never waiting for the next session's models", async () => {
    const t = loading();
    // A model for the drive in still fetched ahead the whole time: no part of the scene's own loading.
    modelsAhead.began();
    t.frames((WALK_RENDERS.length + FILES_LOOK_FRAMES) * 2);
    expect(t.loaded).not.toHaveBeenCalled();
    t.at.waiting = 0;
    t.frames(FILES_LOOK_FRAMES);
    t.at.clip = true;
    t.frames(FILES_LOOK_FRAMES);
    expect(t.loaded).not.toHaveBeenCalled();
    t.forestIn();
    await Promise.resolve();
    t.frames(FILES_LOOK_FRAMES * 2);
    // The forest is drawn, but its bakes have not landed.
    expect(t.loaded).not.toHaveBeenCalled();
    t.at.baking = 0;
    t.frames(FILES_LOOK_FRAMES);
    expect(t.loaded).toHaveBeenCalledTimes(1);
    expect(AWAY_TIMES.coldLoaded).toBeDefined();
    t.frames(FILES_LOOK_FRAMES * 3);
    expect(t.loaded).toHaveBeenCalledTimes(1);
    modelsAhead.ended("one of the town's", true);
    t.side.dispose();
  });

  it("counts a scare's clip whose file failed as in for its loading: nothing more of it is coming", async () => {
    const t = loading();
    t.at.waiting = t.at.baking = 0;
    t.forestIn();
    for (let i = 0; i < 2 * (WALK_RENDERS.length + FILES_LOOK_FRAMES); i++) {
      t.frames(1);
      await Promise.resolve();
    }
    // Everything in but the clip, which is still coming: no word.
    expect(t.loaded).not.toHaveBeenCalled();
    t.at.failed = true;
    t.frames(FILES_LOOK_FRAMES);
    expect(t.loaded).toHaveBeenCalledTimes(1);
    expect(AWAY_TIMES.coldScareFailed).toBeDefined();
    t.side.dispose();
  });

  it("says its loading is done only after the last of its own queue's jobs, however early the rest is in", async () => {
    const t = loading();
    t.at.waiting = t.at.baking = 0;
    t.at.clip = true;
    t.forestIn();
    // Frames are the page's own turns: the forest's word is heard between them.
    for (let i = 0; i < 2 * (WALK_RENDERS.length + FILES_LOOK_FRAMES); i++) {
      t.frames(1);
      await Promise.resolve();
    }
    const jobs = t.log.map((l, k) => (l.startsWith("coldPrepare") || l.startsWith("prepareMotif") || l === "page.prepareCard" ? k : -1)).filter((k) => k >= 0);
    expect(jobs.length).toBe(WALK_RENDERS.length);
    expect(t.loaded).toHaveBeenCalledTimes(1);
    expect(t.log.indexOf("loaded")).toBeGreaterThan(jobs.at(-1)!);
    t.side.dispose();
  });

  it("asks for it only after the last of its own queue's jobs, however early the rest is in", () => {
    const { side, log } = asking({ ...scripted().scene, askWorld: () => void log.push("ask") });
    for (let i = 0; i < (WALK_RENDERS.length + FILES_LOOK_FRAMES) * 2; i++) side.beforeSync(undefined as never, state(i), 1, 1 / 60);
    const jobs = log.map((l, k) => (l.startsWith("coldPrepare") || l.startsWith("prepareMotif") || l === "page.prepareCard" ? k : -1)).filter((k) => k >= 0);
    expect(jobs.length).toBe(WALK_RENDERS.length);
    expect(log.filter((l) => l === "ask").length).toBe(1);
    expect(log.indexOf("ask")).toBeGreaterThan(jobs.at(-1)!);
    side.dispose();
  });

  it("never asks for it in a party, nor once the scene has ended for one", () => {
    const ask = vi.fn();
    const h = hooks();
    h.party.mockImplementation(() => true);
    const { side } = asking({ ...scripted().scene, askWorld: ask }, h);
    const alone = new Map([[1, walker()]]);
    for (let i = 0; i < (WALK_RENDERS.length + FILES_LOOK_FRAMES) * 2; i++) side.beforeSync(undefined as never, state(i, alone), 1, 1 / 60);
    expect(ask).not.toHaveBeenCalled();
    // A peer in the session: the scene ends for the party, with no card; the party gone after that, it still never asks.
    side.beforeSync(undefined as never, state(1, new Map([[1, walker()], [2, walker()]])), 1, 1 / 60);
    expect(h.endBare).toHaveBeenCalledTimes(1);
    h.party.mockImplementation(() => false);
    for (let i = 0; i < FILES_LOOK_FRAMES * 3; i++) side.beforeSync(undefined as never, state(i, alone), 1, 1 / 60);
    expect(ask).not.toHaveBeenCalled();
    side.dispose();
  });

  it("asks for it at the latest as the catch begins, once, where its own queue was not yet done; and marks that it came late", () => {
    vi.useFakeTimers();
    try {
      delete AWAY_TIMES.worldAskedLate;
      const ask = vi.fn();
      const { side, at } = asking({ ...scripted({ 3: [{ kind: "catch", x: 5, z: 6 }] }).scene, askWorld: ask }, hooks(), true);
      at.waiting = 1;
      const players = new Map([[1, walker()]]);
      const frame = (i: number): void => {
        side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
        side.afterSync(undefined as never, state(i, players), 1, walker(), null);
      };
      for (let i = 0; i < 3; i++) frame(i);
      expect(ask).not.toHaveBeenCalled();
      // The catch's frame: asked in it.
      frame(3);
      expect(ask).toHaveBeenCalledTimes(1);
      expect(AWAY_TIMES.worldAskedLate).toBeDefined();
      at.waiting = 0;
      for (let i = 4; i < (WALK_RENDERS.length + FILES_LOOK_FRAMES) * 2; i++) frame(i);
      expect(ask).toHaveBeenCalledTimes(1);
      side.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not ask for it again at the catch where it was asked before it", () => {
    vi.useFakeTimers();
    try {
      const ask = vi.fn();
      const catchAt = (WALK_RENDERS.length + FILES_LOOK_FRAMES) * 2;
      const { side } = asking({ ...scripted({ [catchAt]: [{ kind: "catch", x: 5, z: 6 }] }).scene, askWorld: ask }, hooks(), true);
      const players = new Map([[1, walker()]]);
      for (let i = 0; i <= catchAt + 5; i++) {
        side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
        side.afterSync(undefined as never, state(i, players), 1, walker(), null);
      }
      expect(ask).toHaveBeenCalledTimes(1);
      side.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("never asks for it at the catch in a party", () => {
    vi.useFakeTimers();
    try {
      const ask = vi.fn();
      const h = hooks();
      h.party.mockImplementation(() => true);
      const { side, at } = asking({ ...scripted({ 1: [{ kind: "catch", x: 5, z: 6 }] }).scene, askWorld: ask }, h, true);
      at.waiting = 1;
      const players = new Map([[1, walker()]]);
      for (let i = 0; i < 60; i++) {
        side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
        side.afterSync(undefined as never, state(i, players), 1, walker(), null);
      }
      expect(ask).not.toHaveBeenCalled();
      side.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("feeds the scene's sound each frame from the player's own movement, and whether the scene is played", () => {
    for (const engaged of [true, false]) {
      const { ambient, frames } = soundBus();
      const { host } = fakeHost(engaged);
      host.ambient = ambient as never;
      const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), scripted().scene);
      const me = { ...walker(), pos: { x: 3, y: 1, z: 9 }, yaw: 0.4, grounded: false };
      side.beforeSync(undefined as never, state(1, new Map([[1, me]])), 1, 1 / 30);
      side.afterSync(undefined as never, state(1, new Map([[1, me]])), 1, me, null);
      expect(frames.at(-1)).toEqual({ dt: 1 / 30, playing: engaged, x: 3, z: 9, yaw: 0.4, grounded: false });
      // A frame with no player standing is not played.
      side.beforeSync(undefined as never, state(2), 1, 1 / 30);
      side.afterSync(undefined as never, state(2), 1, undefined, null);
      expect(frames.at(-1)!.playing).toBe(false);
      side.dispose();
    }
  });

  it("on the sting: the scene's beat to its sound, the world out within the cut, and the card's music made ready at its level", () => {
    vi.useFakeTimers();
    const { ambient, page, log } = soundBus();
    const { host } = fakeHost();
    host.ambient = ambient as never;
    const s = scripted({ 1: [{ kind: "catch", x: 0, z: 0 }] });
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), { ...s.scene, listeners: [coldSoundCues(ambient as never, page)], page });
    const players = new Map([[1, walker()]]);
    for (let i = 0; i < 3; i++) {
      side.beforeSync(undefined as never, state(i, players), 1, 1 / 60);
      side.afterSync(undefined as never, state(i, players), 1, walker(), null);
    }
    expect(log).toContain("coldBeat catch");
    vi.advanceTimersByTime(CATCH_STRIKE_MS);
    const after = log.slice(log.indexOf("coldBeat catch") + 1).filter((l) => !l.startsWith("coldPrepare") && !l.startsWith("prepareMotif") && l !== "page.prepareCard");
    expect(after).toEqual(["coldBeat sting", `fadeWorld ${COLD_MIX.cut}`, `page.cardAhead ${dbGain(COLD_MIX.card)}`]);
    expect(log).not.toContain("thud");
    side.dispose();
  });

  it("hears nothing of the scene's sound where the bus does not wear it", () => {
    const { host } = fakeHost();
    const cue = coldSoundCues(host.ambient as never, null);
    cue({ kind: "sting" });
    cue({ kind: "voice", n: 1 });
  });

  it("puts mix() and audio() on the measuring hook under its rule: the live mix, and the page's sound as a stream", () => {
    const g = globalThis as { __portAshtonCold?: { mix(v?: object): Record<string, number> | null; audio(): MediaStream | null } };
    const { ambient, page } = soundBus();
    const { host } = fakeHost();
    host.ambient = ambient as never;
    const side = createColdOpenSide(host as never, WALK_SIDE, hooks(), { ...scripted().scene, page });
    const hook = g.__portAshtonCold!;
    expect(hook.mix()).toEqual(COLD_MIX);
    expect(hook.mix({ breathSettled: -9 })!.breathSettled).toBe(-9);
    expect(ambient.coldMix().breathSettled).toBe(-9);
    const stream = hook.audio();
    expect(stream).toEqual({ id: "heard" });
    side.dispose();
    // A public build without ?cmd=debug has no hook at all.
    vi.stubEnv("DEV", false);
    try {
      const other = createColdOpenSide(host as never, WALK_SIDE, hooks(), { ...scripted().scene, page });
      expect(g.__portAshtonCold).toBeUndefined();
      other.dispose();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("places the gutter at the downpipe of the bar's building, a few metres along its front from the door", () => {
    const room = bar();
    const at = gutterPlace(room);
    const door = arriveOut(room);
    const along = (at.x - room.ox) * room.tx + (at.z - room.oz) * room.tz;
    const out = (at.x - room.ox) * room.nx + (at.z - room.oz) * room.nz;
    expect(Math.abs(along - room.doorS)).toBeGreaterThanOrEqual(2);
    expect(Math.abs(along - room.doorS)).toBeLessThanOrEqual(8);
    expect(out).toBeGreaterThan(0);
    expect(out).toBeLessThan(1);
    expect(Math.hypot(at.x - door.x, at.z - door.z)).toBeLessThan(10);
  }, timeLimit(60_000));
});
