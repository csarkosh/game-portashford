import { expect, it } from "vitest";
import { descentMaze } from "../../src/sim/forest/descent.js";
import { MAZE_CELL, MAZE_ROWS } from "../../src/sim/forest/mineMaze.js";
import { galleryOf, galleryShown } from "../../src/game/forest/mineInside/galleries.js";

/** How far (m) the rock is looked for: past it the mine's air has closed. */
const FAR = 60;

/**
 * Only the galleries near the eye are drawn (`galleryShown`). Wherever a player may stand, every open cell they have a clear line to must be in one that is: a gallery
 * hidden about the player shows as the whole mine vanishing (the winch of a wide mine did, 143 m along its level).
 */
it("draws the rock everywhere a player can stand and see, in every shape of mine", () => {
  const missing: string[] = [];
  for (let seed = 0; seed < 24; seed++) {
    const m = descentMaze(seed, 71, seed, true);
    const w = m.descent!;
    const open = (c: number, r: number): boolean => m.kind[c + r * m.cols] !== 0;
    const reach = Math.floor(FAR / MAZE_CELL);
    let bad = 0, own = 0;
    for (let r = 0; r < MAZE_ROWS; r++) for (let c = 0; c < m.cols; c++) {
      if (!open(c, r)) continue;
      const s = (c + 0.5) * MAZE_CELL, d = (r + 0.5) * MAZE_CELL;
      if (!galleryShown(w, galleryOf(w, s, d), s, d)) own++;
      for (let v = Math.max(0, r - reach); v < Math.min(MAZE_ROWS, r + reach + 1); v++) for (let u = Math.max(0, c - reach); u < Math.min(m.cols, c + reach + 1); u++) {
        if (!open(u, v)) continue;
        const s2 = (u + 0.5) * MAZE_CELL, d2 = (v + 0.5) * MAZE_CELL;
        if (galleryShown(w, galleryOf(w, s2, d2), s, d)) continue;
        const n = 2 * Math.max(Math.abs(u - c), Math.abs(v - r));
        let clear = true;
        for (let k = 1; k < n && clear; k++) clear = open(Math.floor(c + 0.5 + ((u - c) * k) / n), Math.floor(r + 0.5 + ((v - r) * k) / n));
        if (clear) bad++;
      }
    }
    if (own || bad) missing.push(`seed ${seed}: ${own} places inside a hidden gallery, ${bad} views of one`);
  }
  expect(missing).toEqual([]);
});
