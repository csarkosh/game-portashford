import "../../src/terrain.js";
import { afterEach, expect, it } from "vitest";
import { descentMaze, grade } from "../../src/sim/forest/descent.js";
import { mineDesign } from "../../src/sim/inside/designs/mine.js";
import { fitsDesign } from "../../src/sim/inside/designWalk.js";
import type { InsideRoom } from "../../src/sim/inside/rooms.js";
import { FETCH, GRAB, RACE, RETURN, RIDE, resetRace, startRace, stepRace } from "../../src/game/forest/mineInside/race.js";
import { machinery } from "../../src/game/forest/mineInside/pursuit.js";
import { manyMines } from "./mines.js";

afterEach(resetRace);
const room = { tx: 1, tz: 0, nx: 0, nz: 1, ox: 0, oz: 0, floorY: 0 } as InsideRoom;
const eye = { yaw: 0, pitch: 0 };
const pos = (p: { s: number; d: number }) => new Float64Array([p.s, p.d]);
it("opens both banks from the lift to the pin with the haulage blocked and after the gate falls", () => {
  const plan = manyMines()[0]!.plan;
  const themes = new Set<string>(),
    forms = new Set<string>();
  for (let seed = 0; seed < 512; seed++) {
    const maze = descentMaze(seed, plan.hash, seed * 107, true);
    const w = maze.descent!,
      f = w.finale!,
      q = w.landings[3]!;
    const design = mineDesign(maze, plan);
    themes.add(f.theme);
    forms.add(JSON.stringify(f.cells));
    for (const back of [false, true]) {
      RACE.changed = RACE.braked = back;
      RACE.time = 2;
      machinery(f, RACE);
      for (const path of f.routes) {
        const points = [{ s: f.gear.s, d: q.d }, ...path, q];
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1]!,
            b = points[i]!;
          const steps = Math.max(1, Math.ceil(Math.hypot(a.s - b.s, a.d - b.d) / 0.5));
          for (let j = 0; j <= steps; j++) {
            const s = a.s + ((b.s - a.s) * j) / steps,
              d = a.d + ((b.d - a.d) * j) / steps;
            if (grade(w, s, d) !== q.y || !fitsDesign(design, s, d, q.y, 0.33, 0))
              throw Error("blocked " + [seed, f.theme, s, d, back, JSON.stringify(a), JSON.stringify(b)]);
          }
        }
      }
    }
  }
  expect(themes.size).toBe(5);
  expect(forms.size).toBeGreaterThan(450);
}, 30000);

function begin(seed = 77) {
  const w = descentMaze(seed, 144, seed, true).descent!,
    f = w.finale!,
    q = w.landings[3]!;
  const at = pos(q);
  const step = (press = false, other?: Float64Array, remote = false) =>
    stepRace(w, room, at, eye, 0.05, press, other, remote ? other : null);
  startRace(0, 0, false);
  for (let i = 0; i < 180 && RACE.phase !== FETCH; i++) step();
  expect(RACE.phase).toBe(FETCH);
  expect(RACE.beat).toBe(2);
  return { f, q, at, step };
}
it("requires the gear carrier and their partner, falls back to solo on disconnect", () => {
  for (const disconnected of [false, true]) {
    const { f, q, step } = begin();
    const guest = pos(f.gear);
    step(false, guest, true);
    expect(RACE.phase).toBe(RETURN);
    expect(RACE.carrierGuest).toBe(true);
    step(true, guest);
    expect(RACE.phase).toBe(RETURN);
    if (disconnected) step(true);
    else {
      guest.set(pos(q));
      step(true, guest);
      expect(RACE.phase).toBe(RETURN);
      step(false, guest, true);
    }
    expect(RACE.phase).toBe(RIDE);
  }
});
it("accepts each optional action once and resets the hall after capture", () => {
  const { f, at, step } = begin();
  at.set(pos(f.gear));
  step(true);
  at.set(pos(f.bell));
  step(true);
  expect(RACE.bait).toBe(2);
  at.set(pos(f.vent));
  for (let i = 0; i < 61; i++) step();
  at.set(pos(f.bell));
  step(true);
  expect(RACE.bait).toBe(0);
  at.set(pos(f.vent));
  step(true);
  expect(RACE.steam).toBe(6);
  at.set(pos(f.brake));
  step(true);
  step();
  expect(f.gate.y1).toBeGreaterThan(f.gate.y0);
  resetRace();
  machinery(f, RACE);
  expect(f.gate.y1).toBe(f.gate.y0);
  expect(f.cart.y1).toBeGreaterThan(f.cart.y0);
  expect(RACE.steam).toBe(0);
});
it("keeps the pursuit on the far side of a gate and captures only after exposure", () => {
  const { f, at, step } = begin();
  at.set(pos(f.gear));
  step(true);
  RACE.time = 3;
  RACE.braked = true;
  at.set([f.gate.s + 0.95, f.gate.d]);
  RACE.ms = f.gate.s - 0.95;
  RACE.md = f.gate.d;
  for (let i = 0; i < 10; i++) step();
  expect(RACE.phase).toBe(RETURN);
  RACE.ms = f.gate.s + 1.2;
  RACE.pulse = 0;
  step();
  expect(RACE.phase).toBe(RETURN);
  for (let i = 0; i < 10; i++) step();
  expect(RACE.phase).toBe(GRAB);
});
it("allows an uninterrupted run on either bank without a scripted turn", () => {
  const wins = [0, 0],
    losses = [0, 0];
  for (let seed = 1; seed <= 64; seed++)
    for (const bank of [0, 1]) {
      const { f, q, step, at } = begin(seed);
      const route = f.routes[bank]!;
      function walk(waypoints: { s: number; d: number }[]) {
        for (const p of waypoints) {
          const ds = p.s - at[0]!,
            dd = p.d - at[1]!;
          const n = Math.ceil(Math.hypot(ds, dd) / (0.05 * 3.65));
          for (let i = 0; i < n; i++) {
            at[0] = at[0]! + ds / n;
            at[1] = at[1]! + dd / n;
            step();
            if (RACE.phase === GRAB) return;
          }
        }
      }
      walk([...route].reverse().concat(f.gear));
      if (RACE.phase === FETCH) {
        step(true);
        expect(RACE.phase).toBe(RETURN);
        walk([...f.routes[1 - bank]!, q]);
        step(true);
      }
      if (RACE.phase === RIDE) wins[bank] = wins[bank]! + 1;
      else losses[bank] = losses[bank]! + 1;
    }
  expect(Math.min(...losses)).toBeGreaterThan(0);
  expect(Math.min(...wins)).toBeGreaterThan(0);
});

it("waits for the second player to clear the trestle before breaking it", () => {
  let seed = 1;
  while (seed < 100 && !descentMaze(seed, 144, seed, true).descent?.finale?.bridge) seed++;
  const { f, q, at, step } = begin(seed),
    bridge = f.bridge!;
  at.set(pos(f.gear));
  step(true);
  at.set(pos(q));
  const second = pos(bridge);
  step(false, second);
  expect(RACE.fall).toBe(0);
  second.set(pos(q));
  step(false, second);
  step(false, second);
  expect(RACE.fall).toBeGreaterThan(0);
  expect(bridge.y1).toBeGreaterThan(bridge.y0);
  resetRace();
  machinery(f, RACE);
  expect(bridge.y1).toBe(bridge.y0);
});
