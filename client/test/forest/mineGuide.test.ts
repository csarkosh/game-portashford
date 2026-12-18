import { expect, it } from "vitest";
import { descentMaze } from "../../src/sim/forest/descent.js";
import { MineRoute, sneakExit } from "../../src/downbelow/route.js";
import { crossed, GUARDS, CROUCH, PRONE, resetSneak, SNEAK, stepPosture } from "../../src/game/forest/mineInside/stealth.js";

it("keeps each objective reachable around cover and the return shortcut", () => {
  const missed: string[] = [];
  for (let seed = 0; seed < 40; seed++) {
    const maze = descentMaze(seed, 71, seed, true);
    const w = maze.descent!,
      f = w.finale!,
      route = new MineRoute(maze);
    let from = { s: 61.5, d: 1.1 };
    for (const [i, target] of [...w.landings, f.gear, f.lift].entries()) {
      if (i === 4) f.seal.y1 += 5;
      if (i === 5) {
        f.cart.y1 = f.cart.y0;
        f.shutter.y1 = f.shutter.y0;
      }
      route.plan(target, Math.min(i, 3));
      if (!route.next(from.s, from.d)) missed.push(seed + "-" + i);
      from = target;
    }
  }
  expect(missed).toEqual([]);
});
it("requires crouch then prone, keeping the player low inside each header", () => {
  const w = descentMaze(22, 71, 0, true).descent!;
  resetSneak(w);
  const { timber, collapse } = w.opening!;
  const at = new Float64Array([61.5, 10]);
  SNEAK.stance = CROUCH;
  stepPosture(w, at, 1, 0);
  expect(timber.y1).toBe(timber.y0);
  expect(collapse.y1).toBeGreaterThan(collapse.y0);
  at[1] = 12;
  stepPosture(w, at, 1, 0);
  expect(SNEAK.under).toBe(true);
  expect(SNEAK.stance).toBe(CROUCH);
  SNEAK.stance = PRONE;
  stepPosture(w, at, 1, 0);
  at.set([collapse.s, collapse.d]);
  stepPosture(w, at, 1, 0);
  expect(SNEAK.under).toBe(true);
  resetSneak(w);
});

it("aims both stealth routes beyond the actual exit in either direction", () => {
  for (let seed = 0; seed < 40; seed++) {
    const work = descentMaze(seed, 71, seed, true).descent!;
    for (const index of GUARDS) {
      const vault = work.vaults[index]!;
      const exit = sneakExit(vault);
      expect(crossed(vault, new Float64Array([exit.s, exit.d]))).toBe(true);
      for (const path of vault.hunt!.routes) {
        const last = path.at(-1)!;
        expect(exit.s).toBe(last.s + 3 * vault.dir);
        expect(exit.d).toBe(last.d);
      }
    }
  }
});
