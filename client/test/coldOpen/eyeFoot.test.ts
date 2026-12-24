import "../../src/terrain.js";
import { beforeAll, describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { WalkHome, eyeFoot } from "../../src/game/coldOpen/walkHome.js";
import { emptyStage, type DirectorTown } from "../../src/game/coldOpen/director.js";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { walkGround } from "../../src/sim/car/start.js";
import { legClear, standsClear } from "../../src/game/coldOpen/home.js";
import { insideCover, type Cover } from "../../src/game/coldOpen/cover.js";
import { setSolids } from "../../src/game/solidBoxes.js";
import type { Crossing } from "../../src/game/coldOpen/passage.js";

const SEED = 1175766972;
let town: DirectorTown;
beforeAll(() => { town = directorTown(SEED, walkGround(SEED)); }, timeLimit(240_000));

const piece = (x: number, z: number, ux: number, uz: number, halfLong: number, halfWide: number, low = false): Cover =>
  ({ kind: "van", x, z, ux, uz, halfLong, halfWide, height: 2, low, ground: 0, group: 0, from: 0, to: 1 });
const out = (r: Crossing, d: number) => ({ x: r.window.x + r.window.nx * d, z: r.window.z + r.window.nz * d });

describe("the eye's foot", () => {
  it("is the 1.5 m point where it stands, the next point out where it is inside cover, and the road's middle only where nothing out to 6 m stands (checked on every row of all 20 nights by the night checker)", () => {
    const walk = new WalkHome(SEED, town, emptyStage(), false, 0);
    walk.planNight(7);
    const row = (walk as unknown as { rows: Crossing[] }).rows.find(r => standsClear(SEED, out(r, 1.5).x, out(r, 1.5).z) && standsClear(SEED, out(r, 2).x, out(r, 2).z))!;
    expect(row).toBeDefined();
    expect(eyeFoot(SEED, [], walk.route, row)).toEqual(out(row, 1.5));
    const n = row.window, block = piece(out(row, 1.5).x, out(row, 1.5).z, -n.nz, n.nx, 0.3, 0.3);
    expect(insideCover([block], out(row, 1.5).x, out(row, 1.5).z)).toBe(true);
    expect(eyeFoot(SEED, [block], walk.route, row)).toEqual(out(row, 2));
  }, timeLimit(120_000));

  it("is hidden from by a piece between the player and the found foot, and not by standing in the open", () => {
    const walk = new WalkHome(SEED, town, emptyStage(), false, 0);
    walk.planNight(7);
    const open = (r: Crossing, d: number) => legClear(SEED, out(r, 2).x, out(r, 2).z, out(r, d).x, out(r, d).z);
    const row = (walk as unknown as { rows: Crossing[] }).rows.find(r => standsClear(SEED, out(r, 1.5).x, out(r, 1.5).z) && standsClear(SEED, out(r, 2).x, out(r, 2).z) && open(r, 6))!;
    expect(row).toBeDefined();
    const n = row.window;
    const block = piece(out(row, 1.5).x, out(row, 1.5).z, -n.nz, n.nx, 0.3, 0.3);
    const hider = piece(out(row, 4).x, out(row, 4).z, -n.nz, n.nx, 2, 0.5);
    const lock = (cover: Cover[], player: { x: number; z: number }) => {
      walk.cover = cover;
      setSolids(cover);
      const w = walk as unknown as { cross: unknown; live: Crossing; locking(p: { x: number; z: number }, dt: number, safe: boolean): void; resetLock(): void };
      w.resetLock();
      w.cross = { red: true };
      w.live = row;
      for (let i = 0; i < 4; i++) w.locking(player, 0.1, false);
      return { lock: walk.lock, more: () => { w.cross = { red: false }; for (let i = 0; i < 4; i++) w.locking(player, 0.1, false); return walk.lock; } };
    };
    const player = out(row, 6);
    try {
      // Standing in the open: the eye sees them (the foot is the 2 m point, the 1.5 m point being inside the first piece).
      const seen = lock([block], player).lock;
      expect(seen.locked).toBe(true);
      expect(seen.seeing).toBe(true);
      expect(seen.count).toBeGreaterThan(0.3);
      // Behind a piece that stands between them and that foot: the lock does not see them, and ends.
      const hidden = lock([block, hider], player);
      expect(hidden.lock.locked).toBe(true);
      expect(hidden.lock.seeing).toBe(false);
      expect(hidden.lock.count).toBeLessThan(0.1);
      // And staying hidden past the eye's patience lets go of them.
      expect(hidden.more().locked).toBe(false);
    } finally { setSolids([]); }
  }, timeLimit(120_000));
});
