import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { WalkHome } from "../../src/game/coldOpen/walkHome.js";
import { emptyStage, type DirectorTown, type DirectorView } from "../../src/game/coldOpen/director.js";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { walkGround } from "../../src/sim/car/start.js";
import { along } from "../../src/game/coldOpen/passage.js";
import { tenseGain } from "../../src/game/coldOpen/homeMusic.js";
import { STREET_CODE } from "../../src/game/town/watchLights.js";

const SEED = 1175766972;
const LAYOUT = 7;
const SRC = fileURLToPath(new URL("../../src/", import.meta.url));
const read = (name: string): string => readFileSync(SRC + name, "utf8");
let town: DirectorTown;

beforeAll(() => {
  town = directorTown(SEED, walkGround(SEED));
}, timeLimit(240_000));

// The same rig as the monster's tests: the player on the walk's road, moved in hops the walk's own projection follows.
function rig(planned = true) {
  const walk = new WalkHome(SEED, town, emptyStage(), false, 0);
  if (planned) walk.planNight(LAYOUT);
  walk.opened = true;
  let path = 0, looking = true;
  const view = (a: { x: number; z: number }): DirectorView => ({ eye: { x: a.x, y: town.groundAt(a.x, a.z) + 1.7, z: a.z }, inFrame: () => looking });
  const step = (dt: number) => {
    const a = along(walk.route, path), b = along(walk.route, path + 1);
    walk.step({ dt, playing: true, x: a.x, z: a.z, yaw: Math.atan2(b.x - a.x, b.z - a.z), view: view(a) });
  };
  const run = (seconds: number, dt = 0.1) => { for (let t = 0; t < seconds - 1e-9; t += dt) step(dt); };
  const go = (to: number) => {
    while (Math.abs(to - path) > 10) { path += Math.sign(to - path) * 10; step(0.001); }
    path = to;
    step(0.001);
  };
  const lamp = (i: number) => walk.refuges[i]!.path;
  const rows = () => (walk as unknown as { rows: { path: number; kind?: string }[] }).rows;
  return { walk, step, run, go, lamp, rows, look: (on: boolean) => { looking = on; }, setPath: (p: number) => { path = p; } };
}

// Where the first leg's watch trial stands: the player is in the stretch whose windows open and shut.
function trialPath(r: ReturnType<typeof rig>): number {
  const row = r.rows().find(x => x.path < r.lamp(0) - 12 && (!x.kind || x.kind === "watch"));
  if (!row) throw new Error("no watch trial before the first lantern");
  return row.path;
}

describe("the light as a complete rest", () => {
  it("silences tense sound only in the Ascent's light", () => {
    expect(tenseGain({ lamp: 0, night: {}, lights: { rest: 1 } })).toBe(0);
    expect(tenseGain({ lamp: 0, night: {}, lights: { rest: 0.5 } })).toBe(0.5);
    expect(tenseGain({ lamp: 0, night: undefined, lights: { rest: 1 } })).toBe(1);
    expect(tenseGain({ lamp: 0, night: undefined, lights: { rest: 0.5 } })).toBe(1);
    expect(tenseGain({ lamp: 0, night: {}, lights: {} })).toBe(1);
  });

  it("closes every eye in the Ascent's light", () => {
    const open = (rest: number) => {
      const r = rig();
      r.go(trialPath(r));
      r.walk.lights.rest = rest;
      let most = 0, seen = 0;
      for (let t = 0; t < 12; t += 0.1) {
        r.step(0.1);
        seen = Math.max(seen, r.walk.lights.windows.length);
        for (const w of r.walk.lights.windows) most = Math.max(most, w.open);
        if (rest === 1) for (const w of r.walk.lights.windows) expect(w.open).toBe(0);
      }
      expect(seen).toBeGreaterThan(0);
      return most;
    };
    expect(open(0)).toBeGreaterThan(0);
    expect(open(1)).toBe(0);
    // And at the first lantern itself, after one step.
    const r = rig();
    r.go(r.lamp(0));
    r.walk.lights.rest = 1;
    r.step(0.1);
    for (const w of r.walk.lights.windows) expect(w.open).toBe(0);
  }, timeLimit(120_000));

  it("leaves the main game's eyes alone", () => {
    const record = (rest: number | undefined) => {
      const r = rig(false);
      r.go(trialPath(r));
      if (rest !== undefined) r.walk.lights.rest = rest;
      const seen: number[][] = [];
      for (let t = 0; t < 12; t += 0.1) { r.step(0.1); seen.push(r.walk.lights.windows.map(w => w.open)); }
      return seen;
    };
    const plain = record(undefined), forced = record(1);
    expect(forced).toEqual(plain);
    expect(plain.some(row => row.some(o => o > 0))).toBe(true);
  }, timeLimit(120_000));

  // What the street shader draws and the walk reads of the first leg's trial, each step: the red flag, the alarm, the live sweep and the preview of the next.
  function trial(planned: boolean, rest: number | undefined, from: (r: ReturnType<typeof rig>) => number) {
    const r = rig(planned);
    r.go(from(r));
    if (rest !== undefined) r.walk.lights.rest = rest;
    const seen: { red: boolean; alarm: number; focus: number; sweep: number; shade: boolean; preview: number; previewShade: boolean; opens: number[] }[] = [];
    for (let t = 0; t < 12; t += 0.1) {
      r.step(0.1);
      const l = r.walk.lights;
      seen.push({ red: r.walk.red, alarm: l.alarm, focus: l.focus ?? 0, sweep: l.crossing?.strength ?? 0, shade: !!l.crossing?.shade,
        preview: l.preview?.crossing.strength ?? 0, previewShade: !!l.preview?.crossing.shade, opens: l.windows.map(w => w.open) });
    }
    return seen;
  }

  it("puts the trial's own eye to rest too: no red, no alarm, no sweep and no preview in the Ascent's light", () => {
    for (const [name, from] of [["sweep", (r: ReturnType<typeof rig>) => trialPath(r)], ["preview", (r: ReturnType<typeof rig>) => trialPath(r) - 40]] as const) {
      const awake = trial(true, undefined, from), rested = trial(true, 1, from);
      if (name === "sweep") expect(awake.some(x => x.red)).toBe(true);
      expect(awake.some(x => name === "sweep" ? x.sweep > 0 : x.preview > 0)).toBe(true);
      for (const x of rested) {
        expect(x.red).toBe(false);
        expect(x.alarm).toBe(0);
        expect(x.focus).toBe(0);
        expect(x.sweep).toBe(0);
        expect(x.shade).toBe(false);
        expect(x.preview).toBe(0);
        expect(x.previewShade).toBe(false);
        for (const o of x.opens) expect(o).toBe(0);
      }
    }
  }, timeLimit(120_000));

  it("fades the trial's eye over the ramp, and stops calling it red once it is mostly shut", () => {
    const half = trial(true, 0.5, r => trialPath(r)), awake = trial(true, undefined, r => trialPath(r));
    expect(half.every(x => x.red === false)).toBe(true);
    expect(Math.max(...half.map(x => x.sweep))).toBeGreaterThan(0);
    expect(Math.max(...half.map(x => x.sweep))).toBeLessThan(Math.max(...awake.map(x => x.sweep)));
  }, timeLimit(120_000));

  it("leaves the main game's trial alone: the same red, alarm, sweep and preview with rest forced", () => {
    for (const from of [(r: ReturnType<typeof rig>) => trialPath(r), (r: ReturnType<typeof rig>) => trialPath(r) - 40]) {
      const plain = trial(false, undefined, from), forced = trial(false, 1, from);
      expect(forced).toEqual(plain);
      expect(plain.some(x => x.red || x.preview > 0)).toBe(true);
    }
  }, timeLimit(120_000));

  it("keeps the street's brownout and tide off while the new monster stands in the player's ground", () => {
    const r = rig();
    r.go(r.lamp(0) - 25);
    r.run(4.5);
    r.walk.share(0, false, null, false);
    const g = r.walk.grounds[0]!;
    r.go(g.from + 2);
    r.run(0.3);
    expect(r.walk.ground).toBe(g);
    // The player lies prone and looks away, so that neither a sighting nor the stare ends the walk while the monster stands in its ground.
    r.walk.controls.stance = "prone";
    r.walk.controls.drop = 1.15;
    r.look(false);
    let most = 0;
    for (let t = 0; t < 30; t += 0.1) {
      r.step(0.1);
      most = Math.max(most, r.walk.night!.dark);
      if (r.walk.death) throw new Error(`died at ${t}: ${r.walk.killer} ${r.walk.stalk!.mode} ${JSON.stringify(r.walk.stalk!.body)} ${JSON.stringify(along(r.walk.route,g.from+2))}`);
      expect(r.walk.ground).toBe(g);
    }
    expect(r.walk.stalk!.body).not.toBeNull();
    expect(most).toBe(0);
  }, timeLimit(120_000));

  it("carries the rest to the street's shader and the fog", () => {
    const street = STREET_CODE;
    // `lampRest` is defined before `honey`, which is mixed toward white-gold by it.
    expect(street.indexOf("let lampRest=")).toBeLessThan(street.indexOf("let honey="));
    expect(street).toMatch(/let honey=mix\(vec3<f32>\(1\.0,0\.59,0\.24\),vec3<f32>\(1\.0,0\.84,0\.48\),lampRest\);/);
    expect(street).toMatch(/townGlowC=mix\(streetRed\*[^;]*honey\*0\.6,\s*lampRest\)/);
    expect(street).toMatch(/townGlowC\+=mix\(streetRed\*[^;]*honey\*0\.25[^;]*,\s*lampRest\)/);
    expect(street).toContain("material.safeLamp1.w");
    const fog = read("ascent/fog.compute.wgsl");
    // At rest the mist is a bright gold-white (no tan, none of the old 0.42, 0.35, 0.20), by the same mood.
    expect(fog).toMatch(/mix\(tint,vec3f\(1\.0,0\.93,0\.5\)\*\(\.26\+\.36\*silver\)\*shade,w\.mood\.z\)/);
    expect(fog).not.toContain("0.42,0.35,0.20");
    expect(fog).toContain("w.mood.z");
    expect(fog).toContain("w.mood.w");
    const fogSource = read("ascent/fog.ts");
    expect(fogSource).toMatch(/lights\.rest \?\? 0,\s*lights\.rise \?\? 0/);
    expect(read("game/coldOpen/shaders/windowMist.wgsl") + read("game/coldOpen/windowMist.ts")).toContain("windowRest");
    expect(read("game/coldOpen/windowMist.ts")).toContain("vec3<f32>(1.0,0.62,0.28)");
    expect(read("game/coldOpen/shaders/watcher.wgsl")).toContain("material.watchAim.w");
    expect(read("game/coldOpen/watcher.ts")).toContain("aim[3]=rest");
  });
});

describe("the memories drawn", () => {
  it("keeps the shader's clock slow and writes no depth", () => {
    const shader = read("ascent/memory.wgsl");
    expect(shader).not.toContain("frag_depth");
    expect(shader).not.toContain("discard");
    // Every use of the clock is a rate under 1 Hz (a turn of the band is 2 pi times its rate).
    const clocks = [...shader.matchAll(/mmTime\s*\*\s*([0-9.]+)/g)].map((m) => Number(m[1]));
    expect(clocks.length).toBeGreaterThan(0);
    for (const rate of clocks) expect(rate).toBeLessThan(1);
    expect(shader).not.toMatch(/([0-9.]+)\s*\*\s*mmTime/);
    const code = read("ascent/memoryParts.ts");
    expect(code).toContain("alphaBlend");
    expect(code).toContain("afterBreak = true");
    expect(code).toContain("SEE_THROUGH_ORDER.spray - .35");
    expect(code).not.toContain("coldopen.");
    expect(code).toContain("ascent.memory.");
  });

  it("makes the part only from the Ascent's hook, and hands it on only with the journey", () => {
    const creature = read("game/coldOpen/creatureParts.ts");
    expect(creature).toMatch(/weather\?\.memories\?\.\(/);
    expect(creature.match(/memories\??\.?\(/g)?.length).toBe(1);
    expect(creature).toMatch(/memories\?\.dispose\(\)/);
    expect(creature).toMatch(/memories\?\.frame\(/);
    expect(read("game/coldOpen/coldGame.ts")).toMatch(/hooks\.journey \? \{[^}]*memories: hooks\.journey\.memories/);
    expect(read("ascent/journey.ts")).toMatch(/memories,/);
    // One hand-over only, by its code (a comment cannot break it): the weather's `memories` is read from the journey in exactly one place.
    expect(read("game/coldOpen/coldGame.ts").match(/memories: hooks\.journey\.memories/g)?.length).toBe(1);
    expect(read("game/coldOpen/coldGame.ts").match(/\bhooks\.journey\.memories\b/g)?.length).toBe(1);
  });
});
