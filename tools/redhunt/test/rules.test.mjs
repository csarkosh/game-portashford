import { afterEach, expect, it } from "vitest";
import { TICK_DT } from "@csarkosh/engine/sim/constants";
import { tickPlayers } from "@csarkosh/engine/sim/tick";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { doorsOf, newProgress } from "../../../client/src/wood/world/progress.ts";
import { cellCentre } from "../../../client/src/wood/world/geom.ts";
import { onGround, route } from "../../../client/src/wood/world/walk.ts";
import { BODY_R } from "../../../client/src/wood/world/step.ts";
import { GROUND_Y, RED_RULES, redLink, redMove } from "../../../client/src/game/redhunt/redWorld.ts";

// The engine's SPRINT (a const enum, erased in node).
const SPRINT = 8;
const SHUT = { gates: 0, done: 0 };
const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const cmd = (moveX, moveZ, yaw, buttons = 0, seq = 1) => ({ seq, moveX, moveZ, yaw, pitch: 0, buttons });
const link = (world, doors = () => SHUT) => ({ world, doors, start: world.start, yaw: Math.atan2(world.tower.x - world.start.x, world.tower.z - world.start.z) });
afterEach(() => {
  redLink.current = null;
});

// A point just outside the church wall, as far from every gate as the circle allows.
function besideWall(w) {
  let best = null;
  for (let i = 0; i < 360; i++) {
    const a = (i / 360) * 2 * Math.PI;
    const gap = Math.min(...w.gates.map((g) => Math.abs(Math.atan2(Math.sin(a - Math.atan2(g.at.z - w.tower.z, g.at.x - w.tower.x)), Math.cos(a - Math.atan2(g.at.z - w.tower.z, g.at.x - w.tower.x))))));
    const p = { x: w.tower.x + Math.cos(a) * (w.wall + 1.5), z: w.tower.z + Math.sin(a) * (w.wall + 1.5) };
    if (onGround(w, p, BODY_R) && (best === null || gap > best.gap)) best = { gap, p };
  }
  return best.p;
}

it("redMove walks on a path and is held by the world's walls", () => {
  for (const seed of [1, 7, 19]) {
    const w = makeWorld(seed);
    let p = besideWall(w);
    const yaw = Math.atan2(w.tower.x - p.x, w.tower.z - p.z);
    for (let n = 0; n < 600; n++) {
      p = redMove(w, SHUT, p, cmd(0, 1, yaw));
      expect(onGround(w, p, 0)).toBe(true);
    }
    expect(dist(p, w.tower)).toBeGreaterThanOrEqual(w.wall + BODY_R - 1e-6);
  }
}, 60000);

it("redMove maps moveX to strafe and moveZ to forward as the engine does", () => {
  const w = makeWorld(7);
  const a = redMove(w, SHUT, w.start, cmd(0, 1, 0));
  expect(a.z - w.start.z).toBeGreaterThan(0);
  expect(Math.abs(a.x - w.start.x)).toBeLessThan(1e-12);
  const b = redMove(w, SHUT, w.start, cmd(0, 1, Math.PI / 2));
  expect(b.x - w.start.x).toBeGreaterThan(0);
  expect(Math.abs(b.z - w.start.z)).toBeLessThan(1e-9);
});

it("redMove strafe: moveX = 1 at yaw 0 goes +x, as the engine's wishDirection has it", () => {
  const w = makeWorld(7);
  const a = redMove(w, SHUT, w.start, cmd(1, 0, 0));
  expect(a.x - w.start.x).toBeGreaterThan(0);
  expect(Math.abs(a.z - w.start.z)).toBeLessThan(1e-12);
});

it("redMove with no sprint bit covers 2.85 m in 60 ticks of open ground", () => {
  const w = makeWorld(7);
  let best = 0;
  for (let i = 0; i < 64; i++) {
    const yaw = (i / 64) * 2 * Math.PI;
    let p = w.start;
    for (let n = 0; n < 60; n++) p = redMove(w, SHUT, p, cmd(0, 1, yaw));
    best = Math.max(best, dist(p, w.start));
  }
  expect(Math.abs(best - 2.85)).toBeLessThan(1e-9);
});

it("redMove sprint bit gives 5.6 m/s", () => {
  const w = makeWorld(7);
  const from = w.start;
  // Walk along the trailhead's own path direction so the open ground holds for a second.
  let best = null;
  for (let i = 0; i < 64; i++) {
    const yaw = (i / 64) * 2 * Math.PI;
    let p = from;
    for (let n = 0; n < 60; n++) p = redMove(w, SHUT, p, cmd(0, 1, yaw, SPRINT));
    if (best === null || dist(p, from) > best) best = dist(p, from);
  }
  expect(Math.abs(best - 5.6)).toBeLessThan(1e-9);
});

it("RED_RULES.move writes pos, vel and grounded, and returns true", () => {
  const w = makeWorld(7);
  redLink.current = link(w);
  const p = { pos: { x: w.start.x, y: 99, z: w.start.z }, vel: { x: 5, y: 5, z: 5 }, yaw: 0, grounded: false };
  const c = cmd(0, 1, 0);
  const next = redMove(w, SHUT, w.start, c);
  expect(RED_RULES.move({}, p, c)).toBe(true);
  expect(p.pos.y).toBe(GROUND_Y + 0.9);
  expect(p.grounded).toBe(true);
  expect(p.pos.x).toBe(next.x);
  expect(p.pos.z).toBe(next.z);
  expect(p.vel.x).toBeCloseTo((next.x - w.start.x) / TICK_DT, 9);
  expect(p.vel.z).toBeCloseTo((next.z - w.start.z) / TICK_DT, 9);
  expect(p.vel.y).toBe(0);
});

it("RED_RULES.move with no link leaves the walker where it is and returns true", () => {
  const p = { pos: { x: 3, y: 1, z: 4 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, grounded: true };
  expect(RED_RULES.move({}, p, cmd(0, 1, 0))).toBe(true);
  expect(p.pos).toEqual({ x: 3, y: 1, z: 4 });
});

it("the engine's tickPlayers calls RED_RULES.move and does nothing more", () => {
  const w = makeWorld(7);
  redLink.current = link(w);
  const player = { id: 1, pos: { x: w.start.x, y: GROUND_Y + 0.9, z: w.start.z }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0 };
  const world = { state: { tick: 0, players: new Map([[1, player]]), nextEntityId: 2, rngSeed: 0 }, boxes: null, ground: null, forest: null, authoritative: false, waterLevel: null };
  let want = { x: w.start.x, z: w.start.z };
  for (let n = 1; n <= 120; n++) {
    want = redMove(w, SHUT, want, cmd(0, 1, 0, 0, n));
    tickPlayers(world, new Map([[1, cmd(0, 1, 0, 0, n)]]), RED_RULES);
  }
  expect(player.pos.x).toBe(want.x);
  expect(player.pos.z).toBe(want.z);
  expect(player.pos.y).toBe(GROUND_Y + 0.9);
});

it("spawn is on the ground for 40 seeds including 0 and 4294967295", () => {
  const seeds = [0, 4294967295];
  for (let i = 1; seeds.length < 40; i++) seeds.push(i * 101);
  for (const s of seeds) {
    const w = makeWorld(s);
    expect(onGround(w, w.start, BODY_R), "seed " + s).toBe(true);
    redLink.current = link(w);
    const at = RED_RULES.spawn({});
    expect(at.pos.x).toBe(w.start.x);
    expect(at.pos.y).toBe(GROUND_Y + 0.9);
    expect(at.yaw).toBeCloseTo(Math.atan2(w.tower.x - w.start.x, w.tower.z - w.start.z), 12);
  }
}, 120000);

it("doors read the link's run progress", () => {
  let w = null;
  for (let seed = 1; w === null && seed < 200; seed++) {
    const c = makeWorld(seed);
    if (c.areas[c.barred].layout.locked.length === 2) w = c;
  }
  expect(w, "a world with a barred site").not.toBeNull();
  const area = w.areas[w.barred];
  const target = cellCentre(area, area.layout.main[area.layout.main.length - 1]);
  const open = { gates: 3, done: 0 };
  const way = route(w, open, w.start, target);
  expect(way.length).toBeGreaterThan(0);
  // Walks the route the open doors give, a tick at a time, under whichever doors the link answers.
  const walk = (doors) => {
    let p = w.start;
    for (const leg of way) {
      for (let n = 0; n < 400 && dist(p, leg) > 0.12; n++) {
        const yaw = Math.atan2(leg.x - p.x, leg.z - p.z);
        p = redMove(w, doors(), p, cmd(0, 1, yaw));
      }
    }
    return p;
  };
  const pr = newProgress();
  redLink.current = link(w, () => doorsOf(w, pr));
  const stopped = walk(() => redLink.current.doors());
  expect(dist(stopped, target)).toBeGreaterThan(1);
  pr.gates = 3;
  const passed = walk(() => redLink.current.doors());
  expect(dist(passed, target)).toBeLessThan(0.6);
  expect(dist(stopped, target)).toBeGreaterThan(dist(passed, target) + 1);
}, 120000);
