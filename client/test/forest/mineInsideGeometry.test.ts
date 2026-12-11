/**
 * The mine's inside drawn (`game/forest/mineInside/`): twelve open mines of two seeds. The same input gives the same arrays; the budget of 70,000 triangles holds; every open cell has a floor under its centre; no rock vertex stands in the open cells' own volume
 * (the hull's blocks are the cells' own faces: rock is pushed outward, never into the passage) and every rock face looks into the passage; no two faces within 3 mm that look the same way overlap; the mouth's panel is the only surface with a glow of 1, and the only
 * glows at all are on the first 4 m round it; nothing is outside the room's box by more than a metre; every index is in range and no triangle has no area; the rock is mid-dark (an albedo of 0.15 to 0.4, which a torch can light); the same mine builds on
 * another wall layer with the same shape; and the lamps' bulbs are runs of vertices that stage 3 can find.
 *
 * Positions are `Float32` in the world, a millimetre or so at the far side of a forest cell, so the tests that compare them with the maze's cells allow 3 mm.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { minePlan, type MinePlan } from "../../src/sim/forest/mine.js";
import { MINE_SITE_OK, mineSite } from "../../src/sim/forest/mineSite.js";
import { MAZE_COLS, MAZE_ROWS, isOpen, mineMaze, type MineMaze } from "../../src/sim/forest/mineMaze.js";
import type { InsideRoom } from "../../src/sim/inside/rooms.js";
import { mineRoomOf, minePlaceOf } from "../../src/sim/inside/mineRooms.js";
import { FLOOR_LAYER, ROCK_LAYER, mineInsideMesh, type MineInsideMesh } from "../../src/game/forest/mineInside/geometry.js";
import { MOUTH_S } from "../../src/game/forest/mineInside/dress.js";
import { meanOf } from "../../src/game/town/materials.js";
import { TOWN_LAYERS } from "../../src/game/town/townLayers.js";
import { nearPairs, trianglesOf } from "../townWorld/nearPlanes.js";

const SEEDS = [7, 20261121];
const TOL = 0.003;

type Mine = { seed: number; room: InsideRoom; plan: MinePlan; maze: MineMaze };

function openMines(count: number): Mine[] {
  const out: Mine[] = [];
  for (const seed of SEEDS) {
    let n = 0;
    for (let mj = -12; mj < 12 && n < count / 2; mj++) {
      for (let mi = 0; mi < 24 && n < count / 2; mi++) {
        if (MINE_SITE_OK[mineSite(seed, mi, mj)] !== 1) continue;
        const plan = minePlan(seed, mi, mj);
        if (plan === null || plan.closure !== 0) continue;
        const room = mineRoomOf(seed, minePlaceOf(mi, mj));
        if (room === undefined) continue;
        const maze = mineMaze(seed, plan.hash);
        if (maze.open < 75) continue;
        out.push({ seed, room, plan, maze });
        n++;
      }
    }
  }
  return out;
}

const MINES = openMines(12);
// (The maze keeps a bare mouth when its twelve attempts all fail: about one mine in sixty of the plans' own hashes; it is not one of the twelve.)
const BUILT: MineInsideMesh[] = MINES.map((m) => mineInsideMesh(m.room, m.maze, m.plan));

/** A world point in the room's frame. */
const toRoom = (r: InsideRoom, x: number, y: number, z: number): { s: number; y: number; d: number } => ({
  s: (x - r.ox) * r.tx + (z - r.oz) * r.tz,
  y: y - r.floorY,
  d: -((x - r.ox) * r.nx + (z - r.oz) * r.nz),
});
const openAt = (m: MineMaze, s: number, d: number): boolean => isOpen(m, Math.floor(s / 2), Math.floor(d / 2));

describe("the mine's inside", () => {
  it("has twelve mines to draw", () => {
    expect(MINES.length).toBe(12);
  });

  it("is the same for the same input", () => {
    for (let k = 0; k < 3; k++) {
      const m = MINES[k] as Mine;
      const a = (BUILT[k] as MineInsideMesh).arrays;
      const b = mineInsideMesh(m.room, m.maze, m.plan).arrays;
      expect(Buffer.from(b.positions.buffer).equals(Buffer.from(a.positions.buffer))).toBe(true);
      expect(Buffer.from(b.indices.buffer).equals(Buffer.from(a.indices.buffer))).toBe(true);
      expect(Buffer.from(b.surface.buffer).equals(Buffer.from(a.surface.buffer))).toBe(true);
    }
  });

  it("is within 70,000 triangles", () => {
    const t = BUILT.map((b) => b.triangles);
    console.log(`triangles: min ${Math.min(...t)}, mean ${Math.round(t.reduce((a, b) => a + b, 0) / t.length)}, max ${Math.max(...t)}; rock only: ${BUILT.map((b) => b.rockTriangles).join(" ")}`);
    for (const x of t) expect(x).toBeLessThanOrEqual(70000);
    for (const b of BUILT) expect(b.triangles).toBeGreaterThan(b.rockTriangles);
  });

  it("has a floor under the centre of every open cell", () => {
    BUILT.forEach((b, k) => {
      const { room, maze } = MINES[k] as Mine;
      const a = b.arrays;
      const tris: number[][] = [];
      for (let t = 0; t < b.rockTriangles; t++) {
        const pts: { s: number; y: number; d: number }[] = [];
        for (let q = 0; q < 3; q++) {
          const i = a.indices[t * 3 + q] as number;
          pts.push(toRoom(room, a.positions[i * 3] as number, a.positions[i * 3 + 1] as number, a.positions[i * 3 + 2] as number));
        }
        if (pts.every((p) => Math.abs(p.y) < TOL)) tris.push(pts.flatMap((p) => [p.s, p.d]));
      }
      let cells = 0;
      for (let r = 0; r < MAZE_ROWS; r++) {
        for (let c = 0; c < MAZE_COLS; c++) {
          if (!isOpen(maze, c, r)) continue;
          cells++;
          const ps = c * 2 + 1;
          const pd = r * 2 + 1;
          const hit = tris.some((t) => {
            const [ax, ay, bx, by, cx, cy] = t as [number, number, number, number, number, number];
            const d0 = (bx - ax) * (pd - ay) - (by - ay) * (ps - ax);
            const d1 = (cx - bx) * (pd - by) - (cy - by) * (ps - bx);
            const d2 = (ax - cx) * (pd - cy) - (ay - cy) * (ps - cx);
            return (d0 >= -1e-6 && d1 >= -1e-6 && d2 >= -1e-6) || (d0 <= 1e-6 && d1 <= 1e-6 && d2 <= 1e-6);
          });
          expect(hit, `mine ${k} cell ${c},${r}`).toBe(true);
        }
      }
      expect(cells, `open ${maze.open} haul ${maze.haulage.length} kinds ${Array.from(maze.kind).join("").length}`).toBeGreaterThanOrEqual(75);
    });
  });

  it("puts no rock in the passages: no rock vertex is inside an open cell's volume", () => {
    BUILT.forEach((b, k) => {
      const { room, maze } = MINES[k] as Mine;
      const a = b.arrays;
      for (let i = 0; i < b.rockVertices; i++) {
        const p = toRoom(room, a.positions[i * 3] as number, a.positions[i * 3 + 1] as number, a.positions[i * 3 + 2] as number);
        if (p.y <= TOL || p.y >= 1.95 - TOL) continue;
        const inS = p.s - 2 * Math.floor(p.s / 2);
        const inD = p.d - 2 * Math.floor(p.d / 2);
        if (inS <= TOL || inS >= 2 - TOL || inD <= TOL || inD >= 2 - TOL) continue;
        expect(openAt(maze, p.s, p.d), `mine ${k} vertex ${i} at ${p.s.toFixed(3)}, ${p.y.toFixed(3)}, ${p.d.toFixed(3)}`).toBe(false);
      }
    });
  });

  it("looks every rock face into the passage", () => {
    BUILT.forEach((b, k) => {
      const { room, maze } = MINES[k] as Mine;
      const a = b.arrays;
      for (let t = 0; t < b.rockTriangles; t++) {
        const i = [0, 1, 2].map((q) => a.indices[t * 3 + q] as number);
        const cx = i.reduce((acc, v) => acc + (a.positions[v * 3] as number), 0) / 3;
        const cy = i.reduce((acc, v) => acc + (a.positions[v * 3 + 1] as number), 0) / 3;
        const cz = i.reduce((acc, v) => acc + (a.positions[v * 3 + 2] as number), 0) / 3;
        const i0 = i[0] as number;
        const n = { x: a.normals[i0 * 3] as number, y: a.normals[i0 * 3 + 1] as number, z: a.normals[i0 * 3 + 2] as number };
        const c = toRoom(room, cx, cy, cz);
        // The nearest open cell's box (floor to a roof out of reach), and the way from the face's centre to its nearest point (straight up or down when the centre is inside it).
        let best = Infinity;
        let toward = { s: 0, y: 0, d: 0 };
        const c0 = Math.floor(c.s / 2);
        const r0 = Math.floor(c.d / 2);
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (!isOpen(maze, c0 + dc, r0 + dr)) continue;
            const ps = Math.min(Math.max(c.s, (c0 + dc) * 2), (c0 + dc) * 2 + 2);
            const pd = Math.min(Math.max(c.d, (r0 + dr) * 2), (r0 + dr) * 2 + 2);
            const py = Math.min(Math.max(c.y, 0), 9);
            const dist = Math.hypot(ps - c.s, py - c.y, pd - c.d);
            if (dist < best) {
              best = dist;
              toward = { s: ps - c.s, y: py - c.y, d: pd - c.d };
            }
          }
        }
        expect(best, `mine ${k} triangle ${t}: an open cell is by`).toBeLessThan(1.2);
        // The normal in the room's frame.
        const ns = n.x * room.tx + n.z * room.tz;
        const nd = -(n.x * room.nx + n.z * room.nz);
        expect(ns * toward.s + n.y * toward.y + nd * toward.d, `mine ${k} triangle ${t} at ${c.s.toFixed(2)}, ${c.y.toFixed(2)}, ${c.d.toFixed(2)}`).toBeGreaterThan(-1e-6);
        // A floor looks up and a roof down.
        if (c.y < 0.001) expect(n.y, `mine ${k} triangle ${t} a floor`).toBeGreaterThan(0.99);
        if (c.y > 1.95 && best < 1e-9) expect(n.y, `mine ${k} triangle ${t} a roof`).toBeLessThan(0);
      }
    });
  });

  it("has no two faces within 3 mm that look the same way and overlap", () => {
    BUILT.forEach((b, k) => {
      const pairs = nearPairs(trianglesOf(b.arrays, "solid"), TOL, 1e-4);
      expect(pairs.length, `mine ${k}: ${pairs.slice(0, 3).map((p) => `${p.at.map((x) => x.toFixed(2)).join(",")} gap ${p.gap.toFixed(4)} area ${p.area.toFixed(5)}`).join("; ")}`).toBe(0);
    });
  });

  it("glows only at the mouth: one panel of glow 1, and a faint spill on the first 4 m", () => {
    BUILT.forEach((b, k) => {
      const { room } = MINES[k] as Mine;
      const a = b.arrays;
      let panel = 0;
      for (let i = 0; i < a.positions.length / 3; i++) {
        const glow = a.surface[i * 12 + 3] as number;
        if (glow === 0) continue;
        const p = toRoom(room, a.positions[i * 3] as number, a.positions[i * 3 + 1] as number, a.positions[i * 3 + 2] as number);
        if (glow >= 1) {
          panel++;
          expect(Math.abs(p.d)).toBeLessThan(TOL);
          expect(Math.abs(p.s - MOUTH_S)).toBeLessThan(0.7 + TOL);
        } else {
          expect(glow, `mine ${k} vertex ${i}`).toBeLessThanOrEqual(0.3 + 1e-6);
          // A polygon's glow is its centre's: a corner is within a polygon's size of it.
          expect(Math.hypot(p.s - MOUTH_S, p.d), `mine ${k} vertex ${i}`).toBeLessThan(5.2);
        }
      }
      expect(panel).toBe(4);
    });
  });

  it("is inside the room's box to a metre, over the floor, with every index in range and no triangle without area", () => {
    BUILT.forEach((b, k) => {
      const { room } = MINES[k] as Mine;
      const a = b.arrays;
      const n = a.positions.length / 3;
      for (let i = 0; i < n; i++) {
        const p = toRoom(room, a.positions[i * 3] as number, a.positions[i * 3 + 1] as number, a.positions[i * 3 + 2] as number);
        expect(p.s).toBeGreaterThan(-1);
        expect(p.s).toBeLessThan(81);
        expect(p.d).toBeGreaterThan(-1);
        expect(p.d).toBeLessThan(81);
        expect(p.y).toBeGreaterThan(-0.01);
        expect(p.y).toBeLessThan(8);
      }
      for (let t = 0; t < a.indices.length; t += 3) {
        const i = [a.indices[t], a.indices[t + 1], a.indices[t + 2]] as number[];
        for (const v of i) expect(v).toBeLessThan(n);
        const P = (v: number, c: number): number => a.positions[v * 3 + c] as number;
        const ux = P(i[1] as number, 0) - P(i[0] as number, 0);
        const uy = P(i[1] as number, 1) - P(i[0] as number, 1);
        const uz = P(i[1] as number, 2) - P(i[0] as number, 2);
        const vx = P(i[2] as number, 0) - P(i[0] as number, 0);
        const vy = P(i[2] as number, 1) - P(i[0] as number, 1);
        const vz = P(i[2] as number, 2) - P(i[0] as number, 2);
        const area2 = (uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2;
        expect(area2, `mine ${k} triangle ${t / 3}`).toBeGreaterThan(0);
      }
    });
  });

  it("shows the rock as mid-dark rock: the albedo is 0.15 to 0.4 for every textured rock vertex", () => {
    BUILT.forEach((b) => {
      const a = b.arrays;
      for (let i = 0; i < b.rockVertices; i++) {
        const layer = a.surface[i * 12] as number;
        if (layer < 0) continue;
        const l = TOWN_LAYERS[Math.round(layer)];
        expect(l).toBeDefined();
        const mean = meanOf((l as NonNullable<typeof l>).name);
        const glow = a.surface[i * 12 + 3] as number;
        if (glow >= 1) continue;
        for (let c = 0; c < 3; c++) {
          const albedo = (a.surface[i * 12 + 4 + c] as number) * (mean[c] as number);
          expect(albedo).toBeGreaterThan(0.15);
          expect(albedo).toBeLessThan(0.4);
        }
      }
    });
  });

  it("builds the same mine on another wall layer, with the same shape", () => {
    const m = MINES[0] as Mine;
    const base = (BUILT[0] as MineInsideMesh).arrays;
    const other = mineInsideMesh(m.room, m.maze, m.plan, { rock: "asphalt_dark" }).arrays;
    expect(other.indices.length).toBe(base.indices.length);
    expect(Buffer.from(other.positions.buffer).equals(Buffer.from(base.positions.buffer))).toBe(true);
    const index = (name: string): number => (TOWN_LAYERS.find((l) => l.name === name) as NonNullable<(typeof TOWN_LAYERS)[number]>).index;
    const layers = (arr: typeof base): Set<number> => new Set(Array.from({ length: arr.positions.length / 3 }, (_, i) => Math.round(arr.surface[i * 12] as number)));
    expect(layers(base).has(index(ROCK_LAYER))).toBe(true);
    expect(layers(base).has(index(FLOOR_LAYER))).toBe(true);
    expect(layers(other).has(index("asphalt_dark"))).toBe(true);
    expect(layers(other).has(index(ROCK_LAYER))).toBe(false);
  });

  it("hangs a dead lamp every second cell of the haulage, each bulb a run of vertices of its own", () => {
    BUILT.forEach((b, k) => {
      const { maze } = MINES[k] as Mine;
      expect(b.lamps.length, `mine ${k}`).toBe(Math.floor(maze.haulage.length / 2));
      const a = b.arrays;
      for (const l of b.lamps) {
        expect(l.count).toBeGreaterThanOrEqual(8);
        expect(l.first + l.count).toBeLessThanOrEqual(a.positions.length / 3);
        for (let i = l.first; i < l.first + l.count; i++) {
          const d = Math.hypot((a.positions[i * 3] as number) - l.x, (a.positions[i * 3 + 1] as number) - l.y, (a.positions[i * 3 + 2] as number) - l.z);
          expect(d).toBeLessThan(0.1);
        }
      }
    });
  });
});
