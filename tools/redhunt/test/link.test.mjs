import { expect, it } from "vitest";
import { SCENES, newRun, parseRun, parseScene } from "../../../client/src/game/redhunt/link.ts";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { actionAt, actionsFor, doorsOf } from "../../../client/src/wood/world/progress.ts";
import { BODY_R } from "../../../client/src/wood/world/step.ts";
import { blocked, onGround, route } from "../../../client/src/wood/world/walk.ts";

it("parseRun accepts 0 and 4294967295", () => {
  expect(parseRun("?run=0")).toBe(0);
  expect(parseRun("?run=4294967295")).toBe(4294967295);
  expect(parseRun("?x=1&run=17")).toBe(17);
});

it("parseRun rejects abc, -1, 1.5, empty and 4294967296", () => {
  for (const bad of ["?run=abc", "?run=-1", "?run=1.5", "?run=", "", "?run=4294967296", "?run=1e3", "?run=0x10"]) expect(parseRun(bad), bad).toBeNull();
});

it("parseRun works when not dev", () => {
  // It takes no build flag: `?run=` is honoured in every build, and newRun passes it through with dev off.
  expect(parseRun("?run=5")).toBe(5);
  expect(newRun("?run=5", false)).toBe(5);
  expect(newRun("?run=5&scene=mill", false)).toBe(5);
});

it("parseRun reads digits only, the first of a repeated key, and leading zeros as decimal", () => {
  expect(parseRun("?run=+5")).toBeNull(); // '+' is a space in a query
  expect(parseRun("?run=%2B5")).toBeNull();
  expect(parseRun("?run= 7")).toBeNull();
  expect(parseRun("?run=007")).toBe(7);
  expect(parseRun("?run=-0")).toBeNull();
  expect(parseRun("?run=1&run=2")).toBe(1);
  expect(parseRun("?run=x&run=2")).toBeNull();
});

it("parseScene knows mill, well and lodge only, and gives null when not dev", () => {
  for (const name of ["mill", "well", "lodge"]) {
    expect(parseScene("?scene=" + name, true)).toBe(name);
    expect(parseScene("?scene=" + name, false)).toBeNull();
  }
  for (const bad of ["yard", "toString", "", "MILL", "crowd"]) expect(parseScene("?scene=" + bad, true), bad).toBeNull();
  expect(parseScene("", true)).toBeNull();
});

const AREA = { mill: 0, well: 1, lodge: 2 };
const SEEDS = (scene) => [scene.seed, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

it("every scene puts the player on ground at its beat", () => {
  for (const [name, scene] of Object.entries(SCENES)) {
    for (const seed of SEEDS(scene)) {
      const world = makeWorld(seed);
      const at = scene.at(world);
      expect(onGround(world, at.pos, BODY_R), name + " " + seed + " on ground").toBe(true);
      expect(Number.isFinite(at.yaw)).toBe(true);
      expect(at.run.progress.read, name + " phone lifted").toBe(true);
    }
  }
}, 120000);

it("every scene is a state play can reach", () => {
  for (const [name, scene] of Object.entries(SCENES)) {
    for (const seed of SEEDS(scene)) {
      const tag = name + " " + seed;
      const world = makeWorld(seed);
      const at = scene.at(world);
      const { run } = at;
      const doors = doorsOf(world, run.progress);
      // Every step of the script was reachable from the trailhead with what the steps before it had given.
      for (const { action, before } of at.steps) {
        expect(route(world, doorsOf(world, before), world.start, action.at).length, tag + " reach " + action.kind).toBeGreaterThan(0);
      }
      expect(route(world, doors, world.start, at.pos).length, tag + " in from the start").toBeGreaterThan(0);
      const area = AREA[name];
      const record = actionsFor(world, run.progress).find((a) => a.area === area && a.kind === "record");
      expect(record, tag + " the site's record is next").toBeDefined();
      expect(route(world, doors, at.pos, record.at).length, tag + " to the record").toBeGreaterThan(0);
      // Stands back, with the record in view.
      const d = dist(at.pos, record.at);
      expect(d, tag + " distance").toBeLessThanOrEqual(6);
      expect(d, tag + " not on top of it").toBeGreaterThanOrEqual(1.9);
      expect(blocked(world, doors, at.pos, record.at), tag + " straight line").toBe(false);
      // The record is the next thing to work in the site: nothing of the site's is done.
      expect(run.progress.records & (1 << area), tag + " record unread").toBe(0);
      expect(run.progress.stages[area], tag + " unworked").toBe(0);
      // Barred: its tools held and its gates open, as play would have them.
      if (world.areas[area].layout.locked.length > 0) {
        expect(run.progress.gates, tag + " gates open").toBe((1 << world.areas[area].layout.locked.length) - 1);
      }
      // A catch wakes where the death rule says: the script's own checkpoint (none before a splice), else the trailhead.
      const saved = run.save.checkpoint;
      run.caught();
      const woke = run.restart();
      const want = saved ?? world.start;
      expect(dist(woke.player, want), tag + " wakes at the checkpoint").toBeLessThan(1e-9);
      expect(woke.progress.gates, tag + " keeps its gates").toBe(run.progress.gates);
      // The next thing within reach is the site's own.
      const act = actionAt(world, run.progress, record.at);
      expect(act?.area, tag + " action at the record").toBe(area);
      expect(act?.kind).toBe("record");
    }
  }
}, 120000);

it("a scene's script does not keep what it ticked: no hunt, nothing said", () => {
  const world = makeWorld(17);
  const { run } = SCENES.lodge.at(world);
  expect(run.bell.active).toBe(false);
  expect(run.cues).toEqual([]);
  expect(run.phase).toBe("walk");
}, 120000);

it("newRun returns a 32-bit unsigned integer for every input", () => {
  const inputs = ["", "?run=0", "?run=4294967295", "?run=abc", "?run=4294967296", "?scene=mill", "?scene=well", "?scene=lodge", "?scene=nope", "?run=9&scene=mill"];
  for (const search of inputs) for (const dev of [true, false]) {
    const n = newRun(search, dev);
    expect(Number.isInteger(n) && n >= 0 && n <= 4294967295, search + " " + dev).toBe(true);
  }
  expect(newRun("?run=9&scene=mill", true)).toBe(9);
  expect(newRun("?scene=well", true)).toBe(1);
  expect(newRun("?scene=mill", true)).toBe(17);
  expect(newRun("?scene=lodge", true)).toBe(17);
});
