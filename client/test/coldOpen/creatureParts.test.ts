import { afterEach, describe, expect, it, vi } from "vitest";
import type { RenderHost, RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { createForest } from "@csarkosh/engine/sim/forest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import "../../src/terrain.js";

/**
 * The cold open's part of the renderer, on a host with no device and the renderer's mesh calls written down: it makes the creature, its
 * glow and home's light, and play's town part makes none of them; it places them each frame from the director's stage, turned as the
 * creature's own placement turns it.
 */

type FakeMesh = {
  name: string;
  sortOrigin?: readonly number[];
  colors: Float32Array;
  material?: FakeMaterial;
  renderOrder?: number;
  position: { x: number; y: number; z: number; set(x: number, y: number, z: number): void };
  rotationQuaternion: { x: number; y: number; z: number; w: number };
  scaling: { x: number; y: number; z: number; set(x: number, y: number, z: number): void };
  positions: Float32Array;
};
type FakePlugin = {
  name: string;
  priority?: number;
  getCustomCode(stage: string): { CUSTOM_FRAGMENT_BEFORE_LIGHTS: string } | null;
  getUniforms?(): { ubo?: { name: string; type: string }[] };
  writeUbo?(data: Float32Array, offsets: ReadonlyMap<string, number>): void;
};
type FakeMaterial = { plugins: FakePlugin[]; props: Record<string, unknown> };
const lite = vi.hoisted(() => ({ made: [] as FakeMesh[], visible: new Map<string, boolean>(), opacity: new Map<string, number>(), refuse: new Set<string>(), disposed: [] as unknown[], dirtied: [] as unknown[] }));
vi.mock("@babylonjs/lite", async (original) => {
  const real = await original<typeof import("@babylonjs/lite")>();
  return {
    ...real,
    createMeshFromData: (_engine: unknown, name: string, positions: Float32Array, _n: unknown, _i: unknown, _a: unknown, _b: unknown, _c: unknown, colors: Float32Array) => {
      const mesh: FakeMesh = {
        name,
        positions,
        colors,
        position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
        rotationQuaternion: { x: 0, y: 0, z: 0, w: 1 },
        scaling: { x: 1, y: 1, z: 1, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } },
      };
      lite.made.push(mesh);
      return mesh;
    },
    createPbrMaterial: (props: Record<string, unknown>) => ({ plugins: [], props }),
    markMaterialUboDirty: (material: unknown) => void lite.dirtied.push(material),
    updateMeshPositions: () => undefined,
    addToScene: () => undefined,
    removeFromScene: () => undefined,
    disposeMeshGpu: (mesh: unknown) => void lite.disposed.push(mesh),
    setMeshVisible: (mesh: FakeMesh, on: boolean) => void lite.visible.set(mesh.name, on),
    setMeshOpacity: (mesh: FakeMesh, a: number) => {
      // A material the renderer cannot fade, as Lite throws for one below 1.
      if (a < 1 && lite.refuse.has(mesh.name)) throw new Error(`${mesh.name}: unsupported material below 1`);
      lite.opacity.set(mesh.name, a);
    },
  };
});

const { composeMat4 } = await import("@babylonjs/lite");
const { townParts, townPartsWith } = await import("../../src/game/town/townParts.js");
const { COLD_TOWN } = await import("../../src/game/coldOpen/coldGame.js");
const coldLightModule = await import("../../src/game/coldOpen/coldLight.js");
const { COLD_CREATURE_MESH, COLD_GLOW_MESH, creaturePartsWith, yawQuaternion } = await import("../../src/game/coldOpen/creatureParts.js");
const { emptyStage } = await import("../../src/game/coldOpen/director.js");
const { SEE_THROUGH_ORDER } = await import("@csarkosh/engine/game/lite/drawOrder");
const { creatureGeometry, placeCreature } = await import("../../src/game/coldOpen/creature.js");
const { creatureSkeleton, posePlaces, restAngles } = await import("../../src/game/coldOpen/creatureSkeleton.js");
const { COLD_SMEAR_MESH, SMEAR_OPACITY } = await import("../../src/game/coldOpen/creatureParts.js");
const { SMEAR_LAGS, createTwitch } = await import("../../src/game/coldOpen/twitch.js");
const { COLD_BEACON_MESH } = await import("../../src/game/coldOpen/creatureParts.js");
const { beaconFootFor } = await import("../../src/game/beacon/beacon.js");
const { homeFor } = await import("../../src/game/coldOpen/home.js");
const { stepGround } = await import("../../src/sim/town/steps/field.js");

const SEED = 20261121;

function fakeHost(): RenderHost {
  return {
    tier: "low",
    chained: true,
    forest: createForest(SEED),
    jobs: { begin: () => undefined, cancel: () => undefined, idle: () => undefined },
    uploads: { count: () => undefined, made: () => undefined, dropped: () => undefined },
  } as unknown as RenderHost;
}

const fakeMake = { engine: {}, scene: {}, shared: {}, air: () => ({ name: "air" }), wetAt: () => ({}), ahead: () => ({ name: "ahead" }), hardCover: undefined } as unknown as RenderMakeLate;
const frame = { tick: 1, players: new Map(), cars: [] } as never;
const named = (name: string): FakeMesh => lite.made.find((m) => m.name === name)!;

describe("the cold open's part of the renderer", () => {
  afterEach(() => {
    lite.made.length = 0;
    lite.visible.clear();
    lite.opacity.clear();
    lite.disposed.length = 0;
    lite.dirtied.length = 0;
  });

  it("activates the fog after the sweep without skipping Lite's lighting texture sample", async () => {
    const { roadFog } = await import("../../src/game/coldOpen/roadFog.js");
    const make = { ...fakeMake, behind: {} } as RenderMakeLate;
    const fog = roadFog(make, () => 2.6)!;
    const eye = { x: 0, z: 0 };
    fog.frame(eye, undefined, 0);
    expect(lite.visible.get("coldopen.roadFog")).toBe(false);
    fog.frame(eye, [{ x:0, z:0, path:0 }, { x:0, z:80, path:80 }], 1);
    expect(lite.visible.get("coldopen.roadFog")).toBe(true);
    expect(fog.mesh.thinInstances!.count).toBeGreaterThan(0);

    const plugin = named("coldopen.roadFog").material!.plugins[0]!;
    const code = plugin.getCustomCode("fragment")!.CUSTOM_FRAGMENT_BEFORE_LIGHTS;
    // Chrome rejects divergent exits before the implicit derivatives in
    // the PBR shader. A missed bank must finish with transparent output.
    expect(code).toContain("bankAlpha");
    expect(fog.mesh.renderOrder).toBeGreaterThan(SEE_THROUGH_ORDER.glass + 1);
    const route = [{ x:0, z:0, path:0 }, { x:0, z:80, path:80 }];
    fog.frame(eye,route,2,0);
    expect(lite.visible.get("coldopen.roadFog")).toBe(false);
    fog.frame(eye,route,3,.25);
    const level = new Float32Array(1);
    plugin.writeUbo!(level,new Map([["streetReveal",0]]));
    expect(level[0]).toBe(.25);
    expect(code.replace(/\/\/[^\n]*/g, "")).not.toMatch(/\b(return|discard)\b/);
  });

  it("writes the harbour depth before blending river water and waterfront reflections", async () => {
    const { harbourMesh } = await import("../../src/game/coldOpen/harbour.js");
    const { RIVER_ORDER } = await import("@csarkosh/engine/game/lite/riverMeshes");
    const { STREAK_ORDER } = await import("../../src/game/town/waterStreaks.js");
    const make = { ...fakeMake, behind: {} } as RenderMakeLate;
    for (const low of [true, false]) {
      const { mesh } = harbourMesh(make, { time: 0, rain: 1, x: 120, z: -60 }, low)!;
      expect(mesh.afterBreak).toBe(true);
      expect(lite.made.at(-1)!.material!.props.alphaBlend).toBe(false);
      expect(mesh.position.y).toBeGreaterThan(.105); // full swell amplitude
      expect(mesh.renderOrder).toBeGreaterThan(RIVER_ORDER);
      expect(mesh.renderOrder).toBeLessThan(STREAK_ORDER);
    }
  });

  it("anchors each lantern at its lens and scales its shaft to the ground", async () => {
    const { shelterLight } = await import("../../src/game/coldOpen/shelterLight.js");
    const make = { ...fakeMake, behind: {} } as RenderMakeLate;
    const lanterns = shelterLight(make, () => 3);
    const lamps = [{x:5,y:10,z:2},{x:-8,y:9,z:6}];
    lanterns.frame(lamps,1,0);
    expect(lite.visible.get("coldopen.shelter")).toBe(false);
    lanterns.frame(lamps,2,1);
    const instances = lanterns.mesh.thinInstances!;
    expect(instances.count).toBe(2);
    expect([...instances.matrices.slice(12,15)]).toEqual([5,10,2]);
    expect(instances.matrices[5]).toBe(7);
    expect(instances.matrices[21]).toBe(6);
    lanterns.frame([],3,1);
    expect(lite.visible.get("coldopen.shelter")).toBe(false);
  });

  it("keeps the rainy harbour on the dock and follows the crossing window even on low", async () => {
    const { harbourMesh } = await import("../../src/game/coldOpen/harbour.js");
    const { windowMist } = await import("../../src/game/coldOpen/windowMist.js");
    const { SEA_LEVEL } = await import("@csarkosh/engine/sim/olympic");
    const make = { ...fakeMake, behind: {} } as RenderMakeLate;
    const water = { time: 2, rain: 1, x: 20, z: 40 };
    const surface = harbourMesh(make, water, true)!;
    expect(surface.mesh.afterBreak).toBe(true);
    expect(surface.mesh.position.y).toBeGreaterThan(SEA_LEVEL);
    const data = new Float32Array(4);
    const plugin = named("coldopen.harbour").material!.plugins[0]!;
    plugin.writeUbo!(data, new Map([["harbourData", 0]]));
    expect([...data]).toEqual([2, 1, 20, 40]);
    water.time = 3;
    water.rain = 0;
    plugin.writeUbo!(data, new Map([["harbourData", 0]]));
    expect([...data]).toEqual([3, 0, 20, 40]);

    // More panes than the low tier can draw. The furthest is the active
    // crossing and must disappear as its curtain shuts, even at rest.
    const sources = Array.from({ length: 8 }, (_, i) => ({
      x: 0, y: 3, z: 5 + 5*i, nx: 0, ny: 0, nz: -1, width: 2, height: 2,
      strength: 1, radius: 2, r: 1, g: 0, b: 0,
    }));
    const pane = { ...sources[7]!, open: 1 };
    const street = { windows: [pane], lamps: [], alarm: 0, focus: 0,
      crossing: { x: 0, z: 30, dx: 0, dz: 1, center: 0, spread: 10, half: 3, strength: 1, shade: false } };
    const mist = windowMist(make, sources, true, () => 5)!;
    const eye = { x: 0, z: 0, yaw: 0 };
    mist.frame(eye, 0, street, 0);
    expect(lite.visible.get("coldopen.windowMist")).toBe(false);
    expect(lite.visible.get("coldopen.watcher")).toBe(false);
    mist.frame(eye, 1, street, .5);
    const light = new Float32Array(2);
    const read = () => named("coldopen.windowMist").material!.plugins[0]!.writeUbo!(light,new Map([["streetReveal",0],["crossLight",4]]));
    read();
    expect([...light]).toEqual([.5,1]);
    const instances = mist.mesh.thinInstances!;
    expect(instances.matrices[14]).toBe(pane.z);
    // A window's opening stays upright as its light falls seven degrees.
    const window = instances.matrices;
    expect(window[13]).toBe(pane.y);
    expect(window[5]).toBeGreaterThan(0);
    expect(window[9]! / Math.hypot(window[8]!,window[10]!)).toBeCloseTo(-Math.tan(7*Math.PI/180),5);
    // A separate descending shaft must fit even when all six nearby
    // window slots are taken. Its contact patch follows a moving lane.
    expect(instances.count).toBe(7);
    const beam = instances.matrices.subarray(16*6, 16*7);
    expect(beam[9]).toBeLessThan(0);
    expect(beam[12]).toBeGreaterThan(10);
    expect(beam[13]! + beam[9]!*28).toBeCloseTo(5);
    expect(beam[14]! + beam[10]!*28).toBeCloseTo(30);
    expect(beam[12]! + beam[8]!*28).toBeCloseTo(0);
    expect(beam[0]!*(.94+.235*28)).toBeCloseTo(street.crossing.spread);
    expect(beam[6]!*(1.12+.13*28)).toBeCloseTo(street.crossing.half);
    const globe = named("coldopen.watcher");
    expect(lite.visible.get(globe.name)).toBe(true);
    const source = [...beam.subarray(12,15)];
    // Share the shafts' sorting origin so fog can cover both consistently.
    // The vertex shader places the globe at the actual source.
    expect([globe.position.x,globe.position.y,globe.position.z]).toEqual([0,0,0]);
    const origin = new Float32Array(4);
    globe.material!.plugins[0]!.writeUbo!(origin,new Map([["watchOrigin",0]]));
    expect([...origin.subarray(0,3)]).toEqual(source);
    const aim = new Float32Array(4);
    globe.material!.plugins[0]!.writeUbo!(aim,new Map([["watchAim",0]]));
    [0,5,30].forEach((value,i)=>expect(aim[i]).toBeCloseTo(value));
    street.focus = 1;
    street.crossing.center = -3;
    mist.frame(eye, 1.5, street);
    expect(beam[12]! + beam[8]!*28).toBeCloseTo(-3);
    expect([...beam.subarray(12,15)]).toEqual(source);
    const mood = new Float32Array(4);
    globe.material!.plugins[0]!.writeUbo!(mood,new Map([["watchMood",0]]));
    expect(mood[1]).toBe(1);
    expect(mood[3]).toBe(1.5);
    read();
    expect(light[1]).toBeGreaterThan(1);
    pane.open = street.crossing.strength = 0;
    mist.frame(eye, 2, street);
    expect(lite.visible.get(globe.name)).toBe(false);
    expect(instances.count).toBe(5);
    for (let i = 0; i < instances.count; i++) expect(instances.matrices[16*i+14]).not.toBe(pane.z);

    // The extra eyes light only side streets, even while the live eye locks on.
    const route = [{x:0,z:0,path:0},{x:0,z:150,path:150}];
    mist.frame(eye,3,street,1,route);
    expect(instances.count).toBe(7);
    for (let i=0;i<2;i++) {
      const other = named("coldopen.distant."+i);
      expect(lite.visible.get(other.name)).toBe(true);
      other.material!.plugins[0]!.writeUbo!(mood,new Map([["watchMood",0]]));
      other.material!.plugins[0]!.writeUbo!(aim,new Map([["watchAim",0]]));
      expect(mood[1]).toBe(0);
      expect(Math.abs(aim[0]!)).toBeGreaterThan(20);
      other.material!.plugins[0]!.writeUbo!(origin,new Map([["watchOrigin",0]]));
      expect(origin[0]! * aim[0]!).toBeGreaterThan(0);
    }
    mist.frame(eye,4,street,0,route);
    expect(lite.visible.get("coldopen.distant.0")).toBe(false);
  });

  it("makes the creature and its glow, and no card at home (the town's part washes home in light); play's town part makes none of them", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const play = townParts(fakeHost());
      play.side.late(fakeMake);
      const ours = [COLD_CREATURE_MESH, COLD_GLOW_MESH];
      expect(lite.made.filter((m) => ours.includes(m.name) || m.name.includes("creature") || m.name.includes("glow"))).toEqual([]);
      play.side.releaseBodies();
      lite.made.length = 0;
      const cold = creaturePartsWith(townPartsWith(COLD_TOWN), emptyStage())(fakeHost());
      cold.side.late(fakeMake);
      expect(lite.made.map((m) => m.name).filter((n) => ours.includes(n)).sort()).toEqual([...ours].sort());
      expect(lite.made.filter((m) => m.name.includes("home"))).toEqual([]);
      // Nothing stands until the director stands it.
      expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
      expect(lite.visible.get(COLD_GLOW_MESH)).toBe(false);
      cold.side.releaseBodies();
    } finally {
      warn.mockRestore();
    }
  }, timeLimit(120_000));

  it("places them each frame from the stage: the creature where it stands, its glow at its fade", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
    stage.creature = { x: 10, y: 2, z: 30, yaw: 1.2 };
    stage.card = { x: 20, y: 6, z: 60, yaw: -2, alpha: 0.4, scale: 1, light: 1 };
    stage.eye = { x: 0, y: 1.6, z: 0 };
    side.begin(frame, 1, 0, 1 / 60);
    const body = named(COLD_CREATURE_MESH);
    expect([body.position.x, body.position.y, body.position.z]).toEqual([10, 2, 30]);
    const q = yawQuaternion(1.2);
    expect([body.rotationQuaternion.x, body.rotationQuaternion.y, body.rotationQuaternion.z, body.rotationQuaternion.w]).toEqual(q);
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(true);
    const card = named(COLD_GLOW_MESH);
    expect([card.position.x, card.position.y, card.position.z]).toEqual([20, 6, 60]);
    expect(lite.visible.get(COLD_GLOW_MESH)).toBe(true);
    expect(lite.opacity.get(COLD_GLOW_MESH)).toBe(0.4);
    expect([card.scaling.x, card.scaling.y, card.scaling.z]).toEqual([1, 1, 1]);
    // Nearer a wall: smaller across and up (not in depth), and its fade times its light.
    stage.card.scale = 0.75;
    stage.card.light = 0.5;
    side.begin(frame, 1, 0, 1 / 60);
    expect([card.scaling.x, card.scaling.y, card.scaling.z]).toEqual([0.75, 0.75, 1]);
    expect(lite.opacity.get(COLD_GLOW_MESH)).toBeCloseTo(0.2, 9);
    // Taken off the stage, it goes.
    stage.creature = null;
    stage.card = null;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
    expect(lite.visible.get(COLD_GLOW_MESH)).toBe(false);
    side.releaseBodies();
  }, timeLimit(120_000));

  it("makes the Ascent's second creature with the first (only in the Ascent), hidden, and places it, fades it and its glow from the stage on its own", () => {
    const TWIN = COLD_CREATURE_MESH + ".twin";
    const plain = creaturePartsWith(townPartsWith(COLD_TOWN), emptyStage())(fakeHost());
    plain.side.late(fakeMake);
    expect(lite.made.filter((m) => m.name.includes(".twin"))).toEqual([]);
    plain.side.releaseBodies();
    lite.made.length = 0;
    const stage = emptyStage();
    const weather = { rain: 0, street: () => undefined, fogRoute: () => undefined, cover: (() => undefined) as never };
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage, weather)(fakeHost());
    side.late(fakeMake);
    const segments = creatureSkeleton().segments;
    const mine = lite.made.filter((m) => m.name.startsWith(TWIN) || m.name === COLD_GLOW_MESH + ".twin");
    expect(mine.length).toBe(segments.length + 1);
    // The same segments as the first, on the same skin, nothing shown until the stage stands it.
    expect(lite.made.filter((m) => m.name.startsWith(TWIN)).map((m) => m.material)).toEqual(Array(segments.length).fill(named(COLD_CREATURE_MESH).material));
    side.begin(frame, 1, 0, 1 / 60);
    for (const m of mine) expect(lite.visible.get(m.name) ?? false).toBe(false);
    stage.creature = { x: 10, y: 2, z: 30, yaw: 1.2 };
    stage.card = { x: 20, y: 6, z: 60, yaw: -2, alpha: 1, scale: 1, light: 1 };
    stage.fade = 1;
    stage.eye = { x: 0, y: 1.6, z: 0 };
    stage.creature2 = { x: -6, y: 2, z: -14, yaw: -0.4 };
    stage.card2 = { x: -12, y: 6, z: -40, yaw: 3, alpha: 0.5, scale: 1, light: 1 };
    stage.fade2 = 0.4;
    side.begin(frame, 1, 0, 1 / 60);
    const root = named(TWIN + "." + segments[1]!.name);
    expect(lite.visible.get(root.name)).toBe(true);
    expect(lite.opacity.get(root.name)).toBe(0.4);
    // The first is as it was: whole, at its own place.
    expect(named(COLD_CREATURE_MESH).position.x).toBe(10);
    expect(lite.opacity.get(COLD_CREATURE_MESH) ?? 1).toBe(1);
    expect(lite.visible.get(COLD_GLOW_MESH + ".twin")).toBe(true);
    expect(lite.opacity.get(COLD_GLOW_MESH + ".twin")).toBe(0.5);
    expect(named(COLD_GLOW_MESH + ".twin").position.x).toBe(-12);
    // Fully there, then gone with its stage entry; the first stays.
    stage.fade2 = 1;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.opacity.get(root.name)).toBe(1);
    stage.creature2 = null;
    stage.card2 = null;
    side.begin(frame, 1, 0, 1 / 60);
    for (const m of mine) expect(lite.visible.get(m.name)).toBe(false);
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(true);
    side.releaseBodies();
  }, timeLimit(120_000));

  it("asks the town's streamed parts for the sweep's way as it is made, under the cover, and waits for them: on the low tier, what the sweep passes beyond her eye's reach is begun before any frame (on this world, four cells of the road inland; the highway here is the town's strip, and no roadside, pull-off or forest place is near the way)", () => {
    const { coldTown } = coldLightModule;
    const opts = coldTown(null);
    expect(typeof opts.held).toBe("function");
    const way = opts.held!(SEED)!;
    expect(way.length).toBeGreaterThan(40);
    const begunBy = (withWay: boolean): string[] => {
      const names: string[] = [];
      const host = {
        ...fakeHost(),
        pose: { x: way[0]!.x, y: 0, z: way[0]!.z, yaw: 0, pitch: 0, roll: 0 },
        jobs: { begin: (_o: object, _s: unknown, _w: boolean, name: string) => void names.push(name), cancel: () => undefined, idle: () => undefined },
      } as unknown as RenderHost;
      const { side } = creaturePartsWith(townPartsWith(withWay ? opts : { ...opts, held: undefined }), emptyStage())(host);
      side.late(fakeMake);
      const waiting = side.waiting();
      side.releaseBodies();
      names.push(`waiting ${waiting}`);
      return names;
    };
    const without = begunBy(false);
    const held = begunBy(true);
    const count = (list: string[], name: string): number => list.filter((n) => n === name).length;
    // More is begun with the way than from her eye alone, and the town part waits on it (its jobs here never run).
    expect(held.length).toBeGreaterThan(without.length);
    expect(Number(held.at(-1)!.split(" ")[1])).toBeGreaterThan(Number(without.at(-1)!.split(" ")[1]));
    expect(count(held, "highway") + count(held, "roadside") + count(held, "pads")).toBeGreaterThanOrEqual(count(without, "highway") + count(without, "roadside") + count(without, "pads"));
  }, timeLimit(240_000));

  /** The cold open's town part on the low tier with the sweep's way held while `on()`, on a host whose jobs never run: what it began, by name, and what it cancelled. */
  const heldTown = (on: () => boolean, withWay = true) => {
    const opts = coldLightModule.coldTown(null);
    const way = opts.held!(SEED)!;
    const begun: { owner: object; name: string }[] = [];
    const cancelled = new Set<object>();
    const host = {
      ...fakeHost(),
      pose: { x: way[0]!.x, y: 0, z: way[0]!.z, yaw: 0, pitch: 0, roll: 0 },
      jobs: { begin: (owner: object, _s: unknown, _w: boolean, name: string) => void begun.push({ owner, name }), cancel: (owner: object) => void cancelled.add(owner), idle: () => undefined },
    } as unknown as RenderHost;
    const { side } = creaturePartsWith(townPartsWith(withWay ? { ...opts, heldWhile: on } : { ...opts, held: undefined }), emptyStage())(host);
    side.late(fakeMake);
    return { side, begun, cancelled, seen: () => side.seen([], undefined as never) };
  };

  it("lets the sweep's way go at the hand-over: once the side has said it holds and then that it no longer does, the cells the way alone wanted are let go and nothing waits on them", () => {
    const plain = heldTown(() => true, false);
    plain.seen();
    const alone = plain.side.waiting();
    plain.side.releaseBodies();
    let on = false;
    const t = heldTown(() => on);
    // A false left on the stage from a scene before is not the hand-over: still held.
    t.seen();
    expect(t.side.waiting()).toBeGreaterThan(alone);
    on = true;
    t.seen();
    expect(t.side.waiting()).toBeGreaterThan(alone);
    on = false;
    t.seen();
    // Nothing waits on the way now (its far cells, queued behind the jobs already begun, are dropped with no job to cancel): as with no way at all.
    expect(t.side.waiting()).toBe(alone);
    // And a later true does not hold it again: it is let go for the scene.
    on = true;
    t.seen();
    expect(t.side.waiting()).toBe(alone);
    t.side.releaseBodies();
  }, timeLimit(240_000));

  it("holds nothing under the calm choice, which has no sweep", () => {
    const { coldTown } = coldLightModule;
    expect(coldTown(null, () => true).held!(SEED)).toBeNull();
    expect(coldTown(null, () => false).held!(SEED)!.length).toBeGreaterThan(40);
  }, timeLimit(240_000));

  it("lets the sweep's way go when the scene is let go before the hand-over (Back to the title, the scene's end)", () => {
    const t = heldTown(() => true);
    t.seen();
    const forWay = t.begun.filter((b) => b.name === "highway");
    expect(forWay.length).toBeGreaterThan(0);
    t.side.releaseBodies();
    // Every cell begun, the way's among them, cancelled: nothing of it left building or held.
    expect(forWay.filter((b) => !t.cancelled.has(b.owner))).toEqual([]);
  }, timeLimit(240_000));

  it("places the camera on the stage's sweep while it has one, with no roll and the game's own lens; the town's shot otherwise", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    const local = { id: 1, pos: { x: 0, y: 0.9, z: 0 }, yaw: 0, pitch: 0 } as never;
    const pose = { x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, roll: 0 };
    const own = side.shot(1, pose, local, frame, 1, 0);
    const town = { ...pose };
    stage.sweep = { x: 12, y: 40, z: -30, yaw: 2.1, pitch: 0.4 };
    const swept = { x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, roll: 0.2 };
    const shot = side.shot(2, swept, local, frame, 1, 0);
    expect(swept).toEqual({ x: 12, y: 40, z: -30, yaw: 2.1, pitch: 0.4, roll: 0 });
    expect(shot.fov).toBeNull();
    expect(shot.centre).toEqual(own.centre);
    // Off the sweep: the town's own shot again, through the game's own lens.
    stage.sweep = null;
    const back = { x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, roll: 0 };
    expect(side.shot(3, back, local, frame, 1, 0).fov).toBeNull();
    expect(back).toEqual(town);
    side.releaseBodies();
  }, timeLimit(120_000));

  it("makes the beam over home with the figure, hidden, and draws it from the shot the stage brings it in, its fade and clock written to its material", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    const beam = named(COLD_BEACON_MESH);
    expect(beam, "the beam is made with the figure").toBeDefined();
    expect(lite.visible.get(COLD_BEACON_MESH)).toBe(false);
    // On home's roof, first of the see-through draws at the figure's point, its plugin before the air's.
    const foot = beaconFootFor(homeFor(SEED)!, stepGround(SEED));
    expect([beam.position.x, beam.position.y, beam.position.z]).toEqual([foot.x, foot.y, foot.z]);
    expect(beam.renderOrder).toBeLessThan(SEE_THROUGH_ORDER.motes - 3);
    expect(beam.sortOrigin).toEqual([0, 0, 0]);
    expect(beam.material!.plugins.map((p) => p.name)).toEqual(["Beacon", "air"]);
    expect(beam.material!.props.alphaBlend).toBe(true);
    const plugin = beam.material!.plugins[0]!;
    const offsets = new Map([["beaconClock", 0], ["beaconFade", 4], ["beaconFoot", 16], ["beaconLow", 28]]);
    const read = (): number[] => {
      const data = new Float32Array(8);
      plugin.writeUbo!(data, offsets);
      return [...data];
    };
    // The fake host is the low tier: the low variant.
    expect(read()[7]).toBe(1);
    expect(read().slice(4, 7)).toEqual([...new Float32Array([foot.x, foot.y, foot.z])]);
    const local = { id: 1, pos: { x: 0, y: 0.9, z: 0 }, yaw: 0, pitch: 0 } as never;
    const pose = { x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, roll: 0 };
    // No beam on the stage, or one at nothing: not drawn.
    side.shot(1, pose, local, frame, 1, 0);
    expect(lite.visible.get(COLD_BEACON_MESH)).toBe(false);
    stage.beam = 0;
    side.shot(2, pose, local, frame, 1, 0);
    expect(lite.visible.get(COLD_BEACON_MESH)).toBe(false);
    lite.dirtied.length = 0;
    stage.beam = 0.5;
    stage.beamClock = 2.25;
    side.shot(3, pose, local, frame, 1, 0);
    expect(lite.visible.get(COLD_BEACON_MESH)).toBe(true);
    expect(lite.dirtied).toContain(beam.material);
    // Its clock is the scene's played time the side writes, never the renderer's seconds.
    expect(read().slice(0, 2)).toEqual([2.25, 0.5]);
    // Paused: the scene's time stands while the renderer's runs on, and nothing of the beam moves; its material is not written again.
    lite.dirtied.length = 0;
    for (const seconds of [3.5, 4, 9]) side.shot(seconds, pose, local, frame, 1, 0);
    expect(read().slice(0, 2)).toEqual([2.25, 0.5]);
    expect(lite.dirtied).not.toContain(beam.material);
    // Held at 1 to the scene's end, on the sweep or off it: drawn, its clock running with played time.
    stage.beam = 1;
    stage.beamClock = 2.5;
    stage.sweep = { x: 12, y: 40, z: -30, yaw: 2.1, pitch: 0.4 };
    side.shot(9.5, pose, local, frame, 1, 0);
    expect(lite.visible.get(COLD_BEACON_MESH)).toBe(true);
    expect(read().slice(0, 2)).toEqual([2.5, 1]);
    stage.beam = null;
    side.shot(5, pose, local, frame, 1, 0);
    expect(lite.visible.get(COLD_BEACON_MESH)).toBe(false);
    side.releaseBodies();
    expect(lite.disposed).toContain(beam);
  }, timeLimit(120_000));

  it("fades the figure in and out with the stage's fade, as one with its glow; hidden at nothing, whole at full", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    stage.creature = { x: 10, y: 2, z: 30, yaw: 0 };
    stage.card = { x: 20, y: 6, z: 60, yaw: 0, alpha: 0, scale: 1, light: 1 };
    stage.fade = 0;
    side.begin(frame, 1, 0, 1 / 60);
    // Out of the murk, from nothing: not drawn at all.
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
    for (const f of [0.25, 0.5, 1]) {
      stage.fade = f;
      stage.card.alpha = f;
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.visible.get(COLD_CREATURE_MESH), `fade ${f}`).toBe(true);
      expect(lite.opacity.get(COLD_CREATURE_MESH), `fade ${f}`).toBe(f);
      expect(lite.opacity.get(COLD_GLOW_MESH), `fade ${f}`).toBe(f);
    }
    // Withdrawing into the murk: down again, and gone at nothing.
    stage.fade = 0.4;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.opacity.get(COLD_CREATURE_MESH)).toBe(0.4);
    stage.fade = 0;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
    side.releaseBodies();
  }, timeLimit(120_000));

  it("where the renderer cannot fade the figure, brings it in whole under the glow's fade from half, and says so once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    lite.refuse.add(COLD_CREATURE_MESH);
    try {
      const stage = emptyStage();
      const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
      side.late(fakeMake);
      stage.creature = { x: 10, y: 2, z: 30, yaw: 0 };
      stage.card = { x: 20, y: 6, z: 60, yaw: 0, alpha: 0.3, scale: 1, light: 1 };
      stage.fade = 0.3;
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
      stage.fade = 0.6;
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(true);
      stage.fade = 0.2;
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
      expect(warn.mock.calls.filter((c) => String(c[0]).includes("figure"))).toHaveLength(1);
      side.releaseBodies();
    } finally {
      lite.refuse.clear();
      warn.mockRestore();
    }
  }, timeLimit(120_000));

  it("draws the body as its skeleton's segments, each placed each frame by the pose of the stage's joints, and fades and hides them together", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const skeleton = creatureSkeleton();
      const stage = emptyStage();
      const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
      side.late(fakeMake);
      const parts = lite.made.filter((m) => m.name === COLD_CREATURE_MESH || m.name.startsWith(`${COLD_CREATURE_MESH}.`));
      expect(parts.map((m) => m.name)).toEqual(skeleton.segments.map((s, i) => (i === 0 ? COLD_CREATURE_MESH : `${COLD_CREATURE_MESH}.${s.name}`)));
      parts.forEach((m, i) => expect(m.positions).toEqual(skeleton.segments[i]!.geometry.positions));
      stage.creature = { x: 10, y: 2, z: 30, yaw: 1.2 };
      stage.eye = { x: 0, y: 1.6, z: 0 };
      const angles = restAngles() as Record<string, { yaw: number; pitch: number; roll: number }>;
      angles["arm.upper.left"] = { yaw: 0.2, pitch: -0.6, roll: 0.3 };
      angles["head"] = { yaw: 0.5, pitch: 0, roll: -0.2 };
      stage.joints = angles as never;
      for (const f of [0.3, 1]) {
        stage.fade = f;
        side.begin(frame, 1, 0, 1 / 60);
        const want = posePlaces(skeleton, stage.joints!, stage.creature, stage.eye);
        parts.forEach((m, i) => {
          const p = want[i]!;
          expect([m.position.x, m.position.y, m.position.z], m.name).toEqual([p.x, p.y, p.z]);
          expect([m.rotationQuaternion.x, m.rotationQuaternion.y, m.rotationQuaternion.z, m.rotationQuaternion.w], m.name).toEqual([p.qx, p.qy, p.qz, p.qw]);
          expect(lite.visible.get(m.name), m.name).toBe(true);
          expect(lite.opacity.get(m.name), m.name).toBe(f);
        });
      }
      stage.fade = 0;
      side.begin(frame, 1, 0, 1 / 60);
      for (const m of parts) expect(lite.visible.get(m.name), m.name).toBe(false);
      side.releaseBodies();
      // Where one part refuses to be faded, every part is shown whole from half its fade, and hidden under it.
      lite.made.length = 0;
      lite.opacity.clear();
      lite.refuse.add(`${COLD_CREATURE_MESH}.hand.left`);
      const again = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
      again.side.late(fakeMake);
      stage.fade = 0.6;
      again.side.begin(frame, 1, 0, 1 / 60);
      const all = lite.made.filter((m) => m.name === COLD_CREATURE_MESH || m.name.startsWith(`${COLD_CREATURE_MESH}.`));
      for (const m of all) {
        expect(lite.visible.get(m.name), m.name).toBe(true);
        expect(lite.opacity.get(m.name) ?? 1, m.name).toBe(1);
      }
      stage.fade = 0.3;
      again.side.begin(frame, 1, 0, 1 / 60);
      for (const m of all) expect(lite.visible.get(m.name), m.name).toBe(false);
      again.side.releaseBodies();
    } finally {
      lite.refuse.clear();
      warn.mockRestore();
    }
  }, timeLimit(120_000));

  it("smears each shaking part: three faded copies of its segment, made once with the figure on the body's material, drawn at its poses 17, 33 and 50 ms ago only while it or what it hangs from shakes, and faded and gone with the figure", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const skeleton = creatureSkeleton();
      const segs = skeleton.segments;
      const stage = emptyStage();
      const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
      side.late(fakeMake);
      const body = lite.made.filter((m) => m.name === COLD_CREATURE_MESH || m.name.startsWith(`${COLD_CREATURE_MESH}.`));
      const smear = lite.made.filter((m) => m.name.startsWith(`${COLD_SMEAR_MESH}.`));
      // A copy of every segment for each of the poses kept, in the body's order.
      expect(SMEAR_LAGS).toHaveLength(3);
      expect(smear.map((m) => m.name)).toEqual(SMEAR_LAGS.flatMap((_, k) => segs.map((g) => `${COLD_SMEAR_MESH}.${g.name}.${k + 1}`)));
      // The older the fainter, every one under 1 from its making: its draws in the blended form the fading body's are, made at the start.
      expect(SMEAR_OPACITY).toHaveLength(SMEAR_LAGS.length);
      for (let k = 0; k < SMEAR_OPACITY.length; k++) {
        expect(SMEAR_OPACITY[k]!).toBeGreaterThan(0);
        expect(SMEAR_OPACITY[k]!).toBeLessThan(k === 0 ? 1 : SMEAR_OPACITY[k - 1]!);
      }
      smear.forEach((m, n) => {
        const i = n % segs.length;
        expect(m.positions, m.name).toEqual(segs[i]!.geometry.positions);
        expect(m.material, m.name).toBe(body[i]!.material);
        // Among the figure's blended draws, at its one point, in the body's place: after its glow card, before its smoke.
        expect(m.renderOrder, m.name).toBe(SEE_THROUGH_ORDER.motes - 2);
        expect(Array.from(m.sortOrigin ?? []), m.name).toEqual([0, 0, 0]);
        expect(lite.visible.get(m.name), m.name).toBe(false);
        expect(lite.opacity.get(m.name), m.name).toBe(SMEAR_OPACITY[Math.floor(n / segs.length)]);
      });
      const made = lite.made.length;
      /** The joints that move segment `i`: its own and those of the segments it hangs from. */
      const movedBy = (i: number): string[] => {
        const out: string[] = [];
        for (let s = i; s >= 0; s = segs[s]!.parent) if (segs[s]!.joint !== null) out.push(segs[s]!.joint!);
        return out;
      };
      stage.creature = { x: 10, y: 2, z: 30, yaw: 1.2 };
      stage.eye = { x: 0, y: 1.6, z: 0 };
      stage.fade = 1;
      const tw = createTwitch(3);
      // Still: no copies.
      let s = tw.step(1 / 60, 0, false);
      stage.joints = s.angles;
      stage.shake = s;
      side.begin(frame, 1, 0, 1 / 60);
      for (const m of smear) expect(lite.visible.get(m.name), m.name).toBe(false);
      // The hold: frame after frame, each copy where its pose of then puts its segment, shown only where it moves.
      let shown = 0;
      let hidden = 0;
      for (let f = 0; f < 150; f++) {
        s = tw.step(1 / 60, 7, false);
        stage.joints = s.angles;
        stage.shake = s;
        side.begin(frame, 1, 0, 1 / 60);
        const now = posePlaces(skeleton, s.angles, stage.creature, stage.eye, undefined, s.head);
        body.forEach((m, i) => expect([m.position.x, m.position.y, m.position.z], m.name).toEqual([now[i]!.x, now[i]!.y, now[i]!.z]));
        SMEAR_LAGS.forEach((_, k) => {
          const then = posePlaces(skeleton, s.past[k]!.angles, stage.creature!, stage.eye, undefined, s.past[k]!.head);
          segs.forEach((g, i) => {
            const m = smear[k * segs.length + i]!;
            const on = movedBy(i).some((j) => s.shaking[j as keyof typeof s.shaking]);
            expect(lite.visible.get(m.name), `${m.name}, frame ${f}`).toBe(on);
            if (!on) {
              hidden++;
              return;
            }
            shown++;
            const p = then[i]!;
            expect([m.position.x, m.position.y, m.position.z], m.name).toEqual([p.x, p.y, p.z]);
            expect([m.rotationQuaternion.x, m.rotationQuaternion.y, m.rotationQuaternion.z, m.rotationQuaternion.w], m.name).toEqual([p.qx, p.qy, p.qz, p.qw]);
            expect(lite.opacity.get(m.name), m.name).toBe(SMEAR_OPACITY[k]);
          });
        });
      }
      expect(shown).toBeGreaterThan(1000);
      expect(hidden).toBeGreaterThan(0);
      // Faded with the figure.
      stage.fade = 0.5;
      side.begin(frame, 1, 0, 1 / 60);
      SMEAR_LAGS.forEach((_, k) => {
        for (let i = 0; i < segs.length; i++) {
          const m = smear[k * segs.length + i]!;
          if (lite.visible.get(m.name)) expect(lite.opacity.get(m.name), m.name).toBeCloseTo(0.5 * SMEAR_OPACITY[k]!, 12);
        }
      });
      // A shaking part's own draw and its copies, all over one another, sum to the figure's fade, as a still part's one draw does.
      for (const f of [0.5, 0.2, 0.9]) {
        stage.fade = f;
        side.begin(frame, 1, 0, 1 / 60);
        let shaking = 0;
        segs.forEach((g, i) => {
          const name = body[i]!.name;
          if (!lite.visible.get(smear[i]!.name)) {
            expect(lite.opacity.get(name), name).toBeCloseTo(f, 12);
            return;
          }
          shaking++;
          let through = 1 - lite.opacity.get(name)!;
          for (let k = 0; k < SMEAR_LAGS.length; k++) through *= 1 - lite.opacity.get(smear[k * segs.length + i]!.name)!;
          expect(1 - through, `${g.name} at ${f}`).toBeCloseTo(f, 9);
        });
        expect(shaking, `fade ${f}`).toBeGreaterThan(0);
      }
      // Whole again: every part's own draw whole.
      stage.fade = 1;
      side.begin(frame, 1, 0, 1 / 60);
      for (const m of body) expect(lite.opacity.get(m.name), m.name).toBe(1);
      stage.fade = 0.5;
      side.begin(frame, 1, 0, 1 / 60);
      // Gone at nothing, and with the figure off the stage.
      stage.fade = 0;
      side.begin(frame, 1, 0, 1 / 60);
      for (const m of smear) expect(lite.visible.get(m.name), m.name).toBe(false);
      stage.fade = 1;
      side.begin(frame, 1, 0, 1 / 60);
      expect(smear.some((m) => lite.visible.get(m.name))).toBe(true);
      stage.creature = null;
      side.begin(frame, 1, 0, 1 / 60);
      for (const m of smear) expect(lite.visible.get(m.name), m.name).toBe(false);
      // Nothing made as it shook.
      expect(lite.made.length).toBe(made);
      side.releaseBodies();
      // Where the renderer cannot fade the figure, no copies at all.
      lite.made.length = 0;
      lite.visible.clear();
      lite.refuse.add(COLD_CREATURE_MESH);
      const again = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
      again.side.late(fakeMake);
      stage.creature = { x: 10, y: 2, z: 30, yaw: 1.2 };
      for (let f = 0; f < 60; f++) {
        s = tw.step(1 / 60, 7, false);
        stage.joints = s.angles;
        stage.shake = s;
        stage.fade = f < 30 ? 0.8 : 1;
        again.side.begin(frame, 1, 0, 1 / 60);
        for (const m of lite.made.filter((x) => x.name.startsWith(`${COLD_SMEAR_MESH}.`))) expect(lite.visible.get(m.name), m.name).toBe(false);
      }
      again.side.releaseBodies();
    } finally {
      lite.refuse.clear();
      warn.mockRestore();
    }
  }, timeLimit(120_000));

  it("turns the creature as its own placement does: its geometry under the renderer's matrix lands where placeCreature bakes it", () => {
    const own = creatureGeometry();
    for (const yaw of [0, 0.7, -2.4, Math.PI]) {
      const at = { x: 5, y: 1, z: -8 };
      const baked = placeCreature(own, at, { x: Math.sin(yaw), z: Math.cos(yaw) });
      const [qx, qy, qz, qw] = yawQuaternion(yaw);
      const m = composeMat4(at.x, at.y, at.z, qx, qy, qz, qw, 1, 1, 1) as unknown as ArrayLike<number>;
      for (let i = 0; i < own.positions.length; i += 3 * 37) {
        const x = own.positions[i] as number;
        const y = own.positions[i + 1] as number;
        const z = own.positions[i + 2] as number;
        // A row vector times the matrix, as the renderer composes a mesh's world.
        const wx = x * (m[0] as number) + y * (m[4] as number) + z * (m[8] as number) + (m[12] as number);
        const wy = x * (m[1] as number) + y * (m[5] as number) + z * (m[9] as number) + (m[13] as number);
        const wz = x * (m[2] as number) + y * (m[6] as number) + z * (m[10] as number) + (m[14] as number);
        expect(wx, `yaw ${yaw}`).toBeCloseTo(baked.positions[i] as number, 3);
        expect(wy, `yaw ${yaw}`).toBeCloseTo(baked.positions[i + 1] as number, 3);
        expect(wz, `yaw ${yaw}`).toBeCloseTo(baked.positions[i + 2] as number, 3);
      }
    }
  });
});
