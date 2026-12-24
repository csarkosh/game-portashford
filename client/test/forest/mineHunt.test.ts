import "../../src/terrain.js";
import { afterEach, expect, it } from "vitest";
import { descentMaze, grade } from "../../src/sim/forest/descent.js";
import { HUNT_POSTS } from "../../src/sim/forest/hunt.js";
import { mineDesign } from "../../src/sim/inside/designs/mine.js";
import { fitsDesign } from "../../src/sim/inside/designWalk.js";
import { GUARDS, resetSneak, stepGuard, SNEAK, PRONE, stepPosture, RETRY } from "../../src/game/forest/mineInside/stealth.js";
import { BACK, firstSeen, reach, throughRock, inSteam } from "../../src/game/forest/mineInside/search.js";
import { screened } from "../../src/game/forest/mineInside/stealth.js";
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
      if (h.links.length <= HUNT_POSTS) throw Error("no intermediate stops");
      for (const [index, exits] of h.links.entries()) {
        const p = w.posts[h.start + index]!;
        check(p.s, p.d);
        for (const next of exits) {
          const q = w.posts[h.start + next]!;
          if (Math.hypot(q.s - p.s, q.d - p.d) > 4.5) throw Error("long jump " + [seed, i, index, next]);
        }
      }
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

it("first shows the figure under a lamp the entering player can see, with its back turned", () => {
  const plan = manyMines()[0]!.plan;
  let clear = 0,
    halls = 0;
  for (let seed = 0; seed < 256; seed++) {
    const w = descentMaze(seed, plan.hash, seed * 729, true).descent!;
    for (const i of GUARDS) {
      const v = w.vaults[i]!,
        h = v.hunt!;
      for (const aside of [-1, 0, 1]) {
        const door = at(v.s - v.dir * 19.5, v.d + aside);
        const first = firstSeen(w, v, h, door, screened);
        if (first < 0) throw Error("no first post " + [seed, i]);
        const p = w.posts[h.start + first]!;
        // Never on top of whoever steps in, and never behind them.
        if ((p.s - door[0]!) * v.dir < 7) throw Error("too near " + [seed, i, first]);
        halls++;
        if (!throughRock(h, p, door[0]!, door[1]!) && !screened(w, p, door, { drop: 0 })) clear++;
      }
    }
  }
  expect(clear / halls).toBeGreaterThan(0.95);
  const w = descentMaze(7, plan.hash, 24, true).descent!,
    v = w.vaults[2]!;
  const door = at(v.s - v.dir * 19.4, v.d);
  stepGuard(w, 2, door, 0.1);
  expect(SNEAK.room).toBe(0);
  expect(SNEAK.post).toBe(firstSeen(w, v, v.hunt!, door, screened));
  expect(SNEAK.resting).toBe(true);
  expect(SNEAK.turn).toBe(BACK);
});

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

it("turns to face the post it is going to, and holds there, before the lights dip and it goes", () => {
  const plan = manyMines()[0]!.plan;
  let moves = 0;
  for (const layout of [24, 300, 9001]) {
    const w = descentMaze(7, plan.hash, layout, true).descent!,
      v = w.vaults[2]!,
      h = v.hunt!;
    resetSneak(w);
    // A player lying still at the way in, where nothing of them is seen or heard.
    SNEAK.stance = PRONE;
    const door = at(v.s - v.dir * 17, v.d);
    let told = 0,
      from = -1,
      to = -1,
      faced = false;
    for (let tick = 0; tick < 900; tick++) {
      const post = SNEAK.post,
        inside = SNEAK.room >= 0,
        shifting = SNEAK.shift > 0;
      stepGuard(w, 2, door, 0.1);
      if (SNEAK.tell > 0) {
        if (told === 0) {
          from = SNEAK.post;
          to = SNEAK.nextPost;
          faced = false;
        }
        told += 0.1;
        // It has not moved, and the lights have not dipped, while it tells.
        expect(SNEAK.post).toBe(from);
        expect(SNEAK.shift).toBe(0);
        const p = w.posts[h.start + from]!,
          q = w.posts[h.start + to]!;
        // The way it faces, as its sight reads it: along the hall and across it.
        const along = -Math.cos(SNEAK.turn) * v.dir,
          across = Math.sin(SNEAK.turn) * w.spurs[0]!.dir;
        const len = Math.hypot(q.s - p.s, q.d - p.d);
        if (len > 0 && (along * (q.s - p.s) + across * (q.d - p.d)) / len > 0.9) faced = true;
      } else if (told > 0) {
        // The tell ended: it had faced where it was going, for long enough to be read, and now the lights dip.
        expect(told).toBeGreaterThan(0.5);
        expect(faced, "faced its next post " + [layout, from, to]).toBe(true);
        expect(SNEAK.shift).toBeGreaterThan(0);
        told = 0;
        moves++;
      }
      // A post only ever changes while the lights are down.
      if (SNEAK.post !== post && inside && SNEAK.room >= 0) expect(shifting, "moved with the lights up " + [layout, tick]).toBe(true);
    }
  }
  expect(moves).toBeGreaterThan(12);
});
