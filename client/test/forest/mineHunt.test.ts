import "../../src/terrain.js";
import { afterEach, expect, it } from "vitest";
import { descentMaze, grade } from "../../src/sim/forest/descent.js";
import { HUNT_POSTS } from "../../src/sim/forest/hunt.js";
import { mineDesign } from "../../src/sim/inside/designs/mine.js";
import { fitsDesign } from "../../src/sim/inside/designWalk.js";
import { GUARDS, resetSneak, stepGuard, SNEAK, PRONE, stepPosture, RETRY } from "../../src/game/forest/mineInside/stealth.js";
import { reach, throughRock, inSteam } from "../../src/game/forest/mineInside/search.js";
import { manyMines } from "./mines.js";

afterEach(() => resetSneak());
const at = (s: number, d: number) => new Float64Array([s, d]);
it("keeps both banks and both crossings open across 2,048 generated halls", () => {
  const plan = manyMines()[0]!.plan;
  const shapes = new Set<string>(),
    themes = new Set<string>();
  for (let seed = 0; seed < 1024; seed++) {
    const maze = descentMaze(seed, plan.hash, seed * 729, true);
    const w = maze.descent!,
      design = mineDesign(maze, plan);
    for (const i of GUARDS) {
      const v = w.vaults[i]!,
        h = v.hunt!;
      themes.add(h.theme);
      shapes.add(h.routes.map((r) => r.map((p) => p.d - v.d).join(",")).join("/"));
      const check = (s: number, d: number) => {
        if (!fitsDesign(design, s, d, grade(w, s, d), 0.33, 0)) throw Error("blocked " + [seed, i, s, d, v.s, v.d]);
      };
      check(v.s - v.dir * 19, v.d);
      if (h.distance.includes(100)) throw Error("disconnected");
      for (const p of w.posts.slice(h.start, h.start + HUNT_POSTS)) check(p.s, p.d);
      for (const route of h.routes) {
        let length = 0;
        for (let j = 1; j < route.length; j++) {
          const p = route[j - 1]!,
            q = route[j]!;
          const ds = q.s - p.s,
            dd = q.d - p.d;
          const n = Math.hypot(ds, dd);
          length += n;
          for (let t = 0; t < n; t += 0.5) check(p.s + (t * ds) / n, p.d + (t * dd) / n);
        }
        if (length < 45 || length > 75) throw Error("length " + [seed, i, length]);
      }
      for (const b of w.beams) b.y1 = b.y0;
      for (const sign of [-1, 1]) {
        const end = sign < 0 ? 1 : 3;
        const lo = w.posts[h.start + end]!,
          hi = w.posts[h.start + end + 6]!;
        for (let d = lo.d; d <= hi.d; d += 0.5) check(v.s + sign * v.dir * 6, d);
      }
      for (const b of w.beams) b.y1 = b.y0 + 3;
    }
  }
  expect(shapes.size).toBeGreaterThan(1500);
  expect(themes.size).toBe(4);
}, 30000);

it("shares the layout and needs both active players across the exit", () => {
  const w = descentMaze(1, 5, 17, true).descent!,
    v = w.vaults[2]!;
  expect(w.posts).toEqual(descentMaze(1, 5, 17, true).descent!.posts);
  expect(w.posts).not.toEqual(descentMaze(1, 5, 18, true).descent!.posts);
  const player = at(v.s - v.dir * 19, v.d);
  const mate = { at: player.slice(), drop: 0, stance: 0, under: false, moving: false };
  stepGuard(w, 2, player, 0.1, mate);
  player[0] = v.s + v.dir * 20;
  stepGuard(w, 2, player, 0.1, mate);
  expect(SNEAK.cleared).toBe(0);
  stepGuard(w, 2, player, 0.1);
  expect(SNEAK.cleared).toBe(1);
});
it("uses actual cover, stance and surface for a search", () => {
  const w = descentMaze(7, 12, 24, true).descent!,
    v = w.vaults[2]!,
    h = v.hunt!;
  expect(reach(0, false, 1.5, "wood", false)).toBe(16);
  expect(reach(0, true, 1.5, "gravel", false)).toBe(20);
  expect(reach(0, false, 3, "rock", false)).toBe(25);
  expect(reach(1, false, 1, "gravel", true)).toBe(32);
  expect(reach(2, false, 1, "gravel", true)).toBe(3);
  expect(inSteam(h, h.vent, v.s, v.d)).toBe(true);
  expect(throughRock(h, h.vent, v.s + 100, v.d + 90)).toBe(true);
  const b = w.beams[0]!;
  SNEAK.stance = PRONE;
  for (let j = 0; j < 30; j++) stepPosture(w, at(b.s, b.d), 0.02, 0);
  expect(SNEAK.under).toBe(true);
  const pos = at(v.s - 19 * v.dir, v.d);
  const seen = new Set<number>();
  for (let j = 0; j < 800; j++) {
    stepGuard(w, 2, pos, 0.1);
    seen.add(SNEAK.post);
  }
  expect(seen.size).toBeGreaterThan(5);
  expect(SNEAK.interest).toBe(0);
  expect(SNEAK.caught).toBe(0);
});
it("catches an exposed player, then requests the same checkpoint", () => {
  const w = descentMaze(3, 5, 37, true).descent!,
    v = w.vaults[4]!;
  const pos = at(v.s - 19 * v.dir, v.d);
  stepGuard(w, 3, pos, 0.1);
  let retry = false;
  for (let i = 0; i < 300; i++) {
    const p = w.posts[v.hunt!.start + SNEAK.post]!;
    pos.set([p.s + 0.2, p.d]);
    if (stepGuard(w, 3, pos, 0.1) === RETRY) {
      retry = true;
      break;
    }
  }
  expect(retry).toBe(true);
  expect(SNEAK.cleared).toBe(0);
});
it("rewards stealth over sprinting and makes the second hall harder on the same routes", () => {
  const result = [0, 0, 0, 0, 0, 0];
  for (let l = 0; l < 40; l++) {
    const w = descentMaze(5, 17, l, true).descent!;
    for (let r = 0; r < 2; r++) {
      const v = w.vaults[GUARDS[r]!]!;
      for (const route of v.hunt!.routes)
        for (let stance = 0; stance <= 2; stance++) {
          resetSneak(w);
          SNEAK.stance = stance;
          let win = true;
          const pos = at(0, 0);
          walk: for (let j = 1; j < route.length; j++) {
            const p = route[j - 1]!,
              q = route[j]!;
            const ds = q.s - p.s,
              dd = q.d - p.d;
            const n = Math.hypot(ds, dd);
            for (let t = 0; t < n; t += [3, 1.07, 0.65][stance]! * 0.075) {
              pos.set([p.s + (t * ds) / n, p.d + (t * dd) / n]);
              stepPosture(w, pos, 0.075, 0);
              stepGuard(w, 2 + r, pos, 0.075);
              if (SNEAK.caught) {
                win = false;
                break walk;
              }
            }
          }
          if (win) result[r * 3 + stance]!++;
        }
    }
  }
  for (const r of [0, 3]) {
    expect(result[r + 2]!).toBeGreaterThan(result[r]!);
  }
  expect(result[2]!).toBeGreaterThan(result[5]!);
});
