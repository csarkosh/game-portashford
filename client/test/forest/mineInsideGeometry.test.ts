/**
 * The mine's inside drawn (`game/forest/mineInside/`): twelve open mines of two seeds. The same input gives the same arrays; the budget of 70,000 triangles holds; every open cell has a floor under its centre; no rock vertex stands in the open cells' own volume
 * (the hull's blocks are the cells' own faces: rock is pushed outward, never into the passage) and every rock face looks into the passage; no two faces within 3 mm that look the same way overlap; the mouth's panel (a plain sheet of glow 0.95, 0.6 m beyond the door) is the only surface with no layer and a glow, and the only
 * glows at all are on the first 4 m round it; every rock edge is shared by exactly two triangles (but on the mouth's frame and a raise's hole); the floor's relief is 4 cm and never 2 cm over the walking plane; nothing is outside the room's box by more than a metre; every index is in range and no triangle has no area; the rock is mid-dark (an albedo of 0.15 to 0.4, which a torch can light); the same mine builds on
 * another wall layer with the same shape; and the lamps' bulbs are runs of vertices that stage 3 can find.
 *
 * Positions are `Float32` in the world, a millimetre or so at the far side of a forest cell, so the tests that compare them with the maze's cells allow 3 mm.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { minePlan, type MinePlan } from "../../src/sim/forest/mine.js";
import { MINE_SITE_OK, mineSite } from "../../src/sim/forest/mineSite.js";
import { MAZE_CELL, MAZE_COLS, MAZE_ROWS, isOpen, mineMaze, type MineMaze } from "../../src/sim/forest/mineMaze.js";
import { MINE_BOX } from "../../src/sim/inside/designs/mine.js";
import type { InsideRoom } from "../../src/sim/inside/rooms.js";
import { mineRoomOf, minePlaceOf } from "../../src/sim/inside/mineRooms.js";
import { GLOW_FAR, GLOW_NEAR } from "../../src/game/forest/mineInside/mineOutside.js";
import { FLOOR_LAYER, ROCK_LAYER, SPILL_AT, SPILL_PEAK, SPILL_REACH, mineInsideMesh, type MineInsideMesh } from "../../src/game/forest/mineInside/geometry.js";
import { MOUTH_BEHIND, MOUTH_ROOF, MOUTH_S, PANE_BOTTOM, PANE_HALF, PANE_TOP, PASSAGE_HALF, SLEEVE_LEN } from "../../src/game/forest/mineInside/dress.js";
import { meanOf } from "../../src/game/town/materials.js";
import { TOWN_LAYERS } from "../../src/game/town/townLayers.js";
import type { MeshArrays } from "../../src/game/town/meshBuilder.js";
import { nearPairs, trianglesOf } from "../townWorld/nearPlanes.js";

const SEEDS = [7, 20261121];
const TOL = 0.003;
/** The floor's relief: it stands within 2 cm of the walking plane either way. */
const RELIEF = 0.02;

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
const openAt = (m: MineMaze, s: number, d: number): boolean => isOpen(m, Math.floor(s / MAZE_CELL), Math.floor(d / MAZE_CELL));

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
        if (pts.every((p) => Math.abs(p.y) < RELIEF + TOL)) tris.push(pts.flatMap((p) => [p.s, p.d]));
      }
      let cells = 0;
      for (let r = 0; r < MAZE_ROWS; r++) {
        for (let c = 0; c < MAZE_COLS; c++) {
          if (!isOpen(maze, c, r)) continue;
          cells++;
          const ps = c * MAZE_CELL + MAZE_CELL / 2;
          const pd = r * MAZE_CELL + MAZE_CELL / 2;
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
        if (p.y <= RELIEF + TOL || p.y >= 1.95 - TOL) continue;
        const inS = p.s - MAZE_CELL * Math.floor(p.s / MAZE_CELL);
        const inD = p.d - MAZE_CELL * Math.floor(p.d / MAZE_CELL);
        if (inS <= TOL || inS >= MAZE_CELL - TOL || inD <= TOL || inD >= MAZE_CELL - TOL) continue;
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
        // The nearest open cell's box (floor to a roof out of reach).
        let best = Infinity;
        const c0 = Math.floor(c.s / MAZE_CELL);
        const r0 = Math.max(0, Math.floor(c.d / MAZE_CELL));
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (!isOpen(maze, c0 + dc, r0 + dr)) continue;
            const ps = Math.min(Math.max(c.s, (c0 + dc) * MAZE_CELL), (c0 + dc + 1) * MAZE_CELL);
            const pd = Math.min(Math.max(c.d, (r0 + dr) * MAZE_CELL), (r0 + dr + 1) * MAZE_CELL);
            const py = Math.min(Math.max(c.y, 0), 9);
            const dist = Math.hypot(ps - c.s, py - c.y, pd - c.d);
            if (dist < best) {
              best = dist;
            }
          }
        }
        // The sleeve runs out from the mouth cell's front to the pane: its faces are as far from the cell as they are along it.
        expect(best, `mine ${k} triangle ${t}: an open cell is by`).toBeLessThan(1.6 + Math.max(0, -c.d));
        // The face's own normal (its corners' turn, turned to the side the stored normal is on: the stored ones are smooth, a mean of the faces that meet at a point), in the room's frame.
        const P3 = (q: number, e: number): number => a.positions[(i[q] as number) * 3 + e] as number;
        const ux = P3(1, 0) - P3(0, 0);
        const uy = P3(1, 1) - P3(0, 1);
        const uz = P3(1, 2) - P3(0, 2);
        const wx = P3(2, 0) - P3(0, 0);
        const wy = P3(2, 1) - P3(0, 1);
        const wz = P3(2, 2) - P3(0, 2);
        let gx = uy * wz - uz * wy;
        let gy = uz * wx - ux * wz;
        let gz = ux * wy - uy * wx;
        const gl = Math.hypot(gx, gy, gz);
        // (Turned to the side of the three corners' normals together: one corner's alone may be mostly the next wall's.)
        const sum = [0, 1, 2].reduce((acc, q) => [acc[0]! + (a.normals[(i[q] as number) * 3] as number), acc[1]! + (a.normals[(i[q] as number) * 3 + 1] as number), acc[2]! + (a.normals[(i[q] as number) * 3 + 2] as number)], [0, 0, 0]);
        const sgn = gx * (sum[0] as number) + gy * (sum[1] as number) + gz * (sum[2] as number) < 0 ? -1 : 1;
        gx = (sgn * gx) / gl;
        gy = (sgn * gy) / gl;
        gz = (sgn * gz) / gl;
        // The smooth normal is a unit vector.
        expect(Math.hypot(n.x, n.y, n.z), `mine ${k} triangle ${t}: smooth normal`).toBeCloseTo(1, 4);
        const ns = gx * room.tx + gz * room.tz;
        const nd = -(gx * room.nx + gz * room.nz);
        // Into the passage: half a metre along the normal is nearer an open cell's box than half a metre against it. (A roof that rises into the rock looks down, a little away from the nearest cell, and a corner's fillet leans: this is the measure that holds for both; a face turned right round, which a fold makes, is out by a metre (the two ends of the normal half a metre either way), not by a third of one.)
        const away = (sg: number): number => {
          const px = c.s + sg * 0.5 * ns;
          const py = c.y + sg * 0.5 * gy;
          const pd = c.d + sg * 0.5 * nd;
          let m = Infinity;
          for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) {
              const cc = Math.floor(px / MAZE_CELL) + dc;
              const rr = Math.max(0, Math.floor(pd / MAZE_CELL)) + dr;
              if (!isOpen(maze, cc, rr)) continue;
              m = Math.min(m, Math.hypot(Math.min(Math.max(px, cc * MAZE_CELL), (cc + 1) * MAZE_CELL) - px, Math.min(Math.max(py, 0), 9) - py, Math.min(Math.max(pd, rr * MAZE_CELL), (rr + 1) * MAZE_CELL) - pd));
            }
          }
          return m;
        };
        if (gy > -0.35) expect(away(1), `mine ${k} triangle ${t} at ${c.s.toFixed(2)}, ${c.y.toFixed(2)}, ${c.d.toFixed(2)}`).toBeLessThan(away(-1) + 0.5);
        // A floor looks up and a roof down.
        const lowest = [0, 1, 2].every((q) => toRoom(room, a.positions[(i[q] as number) * 3] as number, a.positions[(i[q] as number) * 3 + 1] as number, a.positions[(i[q] as number) * 3 + 2] as number).y < RELIEF + TOL);
        if (lowest) expect(n.y, `mine ${k} triangle ${t} a floor`).toBeGreaterThan(0.99);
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

  it("glows only at the mouth: one plain panel of glow 0.95 across the passage, and a daylight spill that is under 1, 0 past 6 m and positive near it", () => {
    BUILT.forEach((b, k) => {
      const { room } = MINES[k] as Mine;
      const a = b.arrays;
      let panel = 0;
      let near = 0;
      for (let i = 0; i < a.positions.length / 3; i++) {
        const glow = a.surface[i * 12 + 3] as number;
        const p = toRoom(room, a.positions[i * 3] as number, a.positions[i * 3 + 1] as number, a.positions[i * 3 + 2] as number);
        const away = Math.hypot(p.s - SPILL_AT.s, p.y - SPILL_AT.y, p.d - SPILL_AT.d);
        if ((a.surface[i * 12] as number) < 0) {
          // The panel: no layer, a bright cool white past 1, in the pane's plane across the passage, no hours code.
          panel++;
          expect(glow).toBeCloseTo(0.95, 5);
          expect(p.d).toBeCloseTo(-MOUTH_BEHIND, 2);
          expect(Math.abs(p.s - MOUTH_S)).toBeCloseTo(PANE_HALF, 2);
          expect(a.colors[i * 4] as number).toBeGreaterThan(1);
          expect(a.surface[i * 12 + 10] as number).toBe(0);
          continue;
        }
        expect(glow, `mine ${k} vertex ${i}`).toBeLessThanOrEqual(SPILL_PEAK + 1e-6);
        if (away > SPILL_REACH) expect(glow, `mine ${k} vertex ${i}`).toBe(0);
        if (away < 1.6) {
          near++;
          expect(glow, `mine ${k} vertex ${i} at ${away.toFixed(2)} m`).toBeGreaterThan(0);
        }
        if (away >= SPILL_REACH) expect(glow).toBe(0);
      }
      expect(panel).toBe(4);
      expect(near, `mine ${k}: rock near the mouth`).toBeGreaterThan(0);
    });
  });

  it("shares every rock edge between exactly two triangles, but on the mouth's frame and a raise's hole", () => {
    BUILT.forEach((b, k) => {
      const { room } = MINES[k] as Mine;
      const a = b.arrays;
      const key = (v: number): string => `${a.positions[v * 3]},${a.positions[v * 3 + 1]},${a.positions[v * 3 + 2]}`;
      const edges = new Map<string, { n: number; a: number; b: number }>();
      for (let t = 0; t < b.rockTriangles; t++) {
        for (let q = 0; q < 3; q++) {
          const v0 = a.indices[t * 3 + q] as number;
          const v1 = a.indices[t * 3 + ((q + 1) % 3)] as number;
          const k0 = key(v0);
          const k1 = key(v1);
          const id = k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
          const e = edges.get(id);
          if (e === undefined) edges.set(id, { n: 1, a: v0, b: v1 });
          else e.n++;
        }
      }
      const loose: { s: number; y: number; d: number }[] = [];
      for (const e of edges.values()) {
        expect(e.n, `mine ${k}: an edge of ${e.n} triangles`).toBeLessThanOrEqual(2);
        if (e.n === 2) continue;
        const p0 = toRoom(room, a.positions[e.a * 3] as number, a.positions[e.a * 3 + 1] as number, a.positions[e.a * 3 + 2] as number);
        const p1 = toRoom(room, a.positions[e.b * 3] as number, a.positions[e.b * 3 + 1] as number, a.positions[e.b * 3 + 2] as number);
        // The mouth's frame: along the front plane between the jambs' outer sides, or the end of a wall on it.
        const onFront = [p0, p1].every((p) => Math.abs(p.d) < TOL && p.s > MOUTH_S - PASSAGE_HALF - TOL && p.s < MOUTH_S + PASSAGE_HALF + TOL);
        // The sleeve's far end and the floor's last strip (beyond the last row of rock, up to the pane's plane).
        const onSleeveEnd = [p0, p1].every((p) => p.d <= -SLEEVE_LEN + TOL);
        if (!onFront && !onSleeveEnd) loose.push(p0);
      }
      // The raise's hole in the roof: one lattice square, four edges round it, with room for the points the shaft shares, all within a metre or so of each other.
      expect(loose.length, `mine ${k}: loose edges at ${loose.slice(0, 4).map((p) => `${p.s.toFixed(2)},${p.y.toFixed(2)},${p.d.toFixed(2)}`).join(" ")}`).toBeLessThanOrEqual(8);
      for (const p of loose) expect(Math.hypot(p.s - (loose[0] as { s: number }).s, p.d - (loose[0] as { d: number }).d)).toBeLessThan(2.5);
    });
  });

  it("gives the floor 4 cm of relief at most, never 2 cm over the walking plane, and a wall at least five rows", () => {
    BUILT.forEach((b, k) => {
      const { room, maze } = MINES[k] as Mine;
      const a = b.arrays;
      let floorSeen = 0;
      const heights = new Set<number>();
      for (let i = 0; i < b.rockVertices; i++) {
        const p = toRoom(room, a.positions[i * 3] as number, a.positions[i * 3 + 1] as number, a.positions[i * 3 + 2] as number);
        if (a.normals[i * 3 + 1] as number > 0.97 && p.y < 0.1) {
          floorSeen++;
          expect(p.y, `mine ${k} vertex ${i}`).toBeLessThanOrEqual(RELIEF + TOL);
          expect(p.y, `mine ${k} vertex ${i}`).toBeGreaterThanOrEqual(-RELIEF - TOL);
        }
        // The first wall point found on a straight wall: a column of rows above one lattice point.
        if (Math.abs(p.s - 2 * Math.round(p.s / 2)) < 0.5 && p.y > 0.1) heights.add(Math.round(p.y * 1000));
      }
      expect(floorSeen).toBeGreaterThan(100);
      expect(heights.size).toBeGreaterThan(5);
      expect(maze.open).toBeGreaterThan(0);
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
        expect(p.s).toBeLessThan(MINE_BOX + 1);
        expect(p.d).toBeGreaterThan(-MOUTH_BEHIND - 0.2);
        expect(p.d).toBeLessThan(MINE_BOX + 1);
        expect(p.y).toBeGreaterThan(-RELIEF - TOL);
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

  it("shows the exit through the rooms' glass when asked: one pane across the passage, the track and a forest outside, no white panel and no rock beyond the pane", () => {
    for (let k = 0; k < 3; k++) {
      const m = MINES[k] as Mine;
      const plain = BUILT[k] as MineInsideMesh;
      expect(plain.through, "the default keeps the white panel").toBeNull();
      expect(plain.outside).toBeNull();
      const t = mineInsideMesh(m.room, m.maze, m.plan, { through: true });
      const through = t.through as MeshArrays;
      expect(through.positions.length / 3, `mine ${k}: one pane`).toBe(4);
      expect(through.indices.length / 3).toBe(2);
      // Its corners: the whole passage's width and height or more, in the pane's plane; its normal faces into the mine.
      let lo = Infinity;
      let hi = -Infinity;
      let left = Infinity;
      let right = -Infinity;
      for (let i = 0; i < 4; i++) {
        const p = toRoom(m.room, through.positions[i * 3] as number, through.positions[i * 3 + 1] as number, through.positions[i * 3 + 2] as number);
        expect(p.d).toBeCloseTo(-MOUTH_BEHIND, 2);
        lo = Math.min(lo, p.y);
        hi = Math.max(hi, p.y);
        left = Math.min(left, p.s);
        right = Math.max(right, p.s);
        const n = toRoom(m.room, m.room.ox + (through.normals[i * 3] as number), m.room.floorY + (through.normals[i * 3 + 1] as number), m.room.oz + (through.normals[i * 3 + 2] as number));
        expect(n.d).toBeCloseTo(1, 3);
      }
      expect(right - left).toBeGreaterThanOrEqual(2);
      expect(left).toBeLessThanOrEqual(MOUTH_S - PASSAGE_HALF + TOL);
      expect(right).toBeGreaterThanOrEqual(MOUTH_S + PASSAGE_HALF - TOL);
      expect(lo).toBeLessThanOrEqual(0);
      expect(hi).toBeGreaterThanOrEqual(MOUTH_ROOF);
      expect(lo).toBeCloseTo(PANE_BOTTOM, 3);
      expect(hi).toBeCloseTo(PANE_TOP, 3);
      const out = t.outside as MeshArrays;
      const nOut = out.positions.length / 3;
      console.log(`mine ${k}: outside ${nOut} vertices`);
      expect(nOut).toBeLessThan(3000);
      expect(nOut).toBeGreaterThan(0);
      let tallest = 0;
      let rails = 0;
      for (let i = 0; i < nOut; i++) {
        // Washed out to daylight: the day's glow (on a layer with no hours, so the night puts it out).
        expect(out.surface[i * 12 + 3], "the day's glow outside").toBeGreaterThanOrEqual(GLOW_NEAR - 1e-4);
        expect(out.surface[i * 12 + 3]).toBeLessThanOrEqual(GLOW_FAR + 1e-4);
        expect(out.surface[i * 12], "on a layer").toBeGreaterThanOrEqual(0);
        const p = toRoom(m.room, out.positions[i * 3] as number, out.positions[i * 3 + 1] as number, out.positions[i * 3 + 2] as number);
        // Beyond the pane only: no vertex of the outside stands nearer than its plane.
        expect(p.d).toBeLessThanOrEqual(-MOUTH_BEHIND + TOL);
        tallest = Math.max(tallest, p.y);
        // A rail's top: 0.135 + 0.032 over the floor, at the gauge's half either side of the track's line, out on the apron.
        if (Math.abs(p.y - 0.167) < 0.002 && Math.abs(Math.abs(p.s - MOUTH_S) - 0.23) < 0.04 && p.d > -MOUTH_BEHIND - 8) rails++;
      }
      expect(tallest, "conifers of 18 m and more").toBeGreaterThan(17);
      expect(rails, "the track runs out across the apron").toBeGreaterThan(0);
      // No glow in the main mesh at the mouth but the spill (no panel), and no vertex of it out beyond the pane's plane within the pane's outline.
      const a = t.arrays;
      for (let i = 0; i < a.positions.length / 3; i++) {
        const p = toRoom(m.room, a.positions[i * 3] as number, a.positions[i * 3 + 1] as number, a.positions[i * 3 + 2] as number);
        expect(a.surface[i * 12 + 3] as number, `mine ${k} vertex ${i}`).toBeLessThan(SPILL_PEAK + 1e-6);
        if (Math.abs(p.s - MOUTH_S) < PANE_HALF && p.y > PANE_BOTTOM - TOL && p.y < PANE_TOP + TOL) expect(p.d, `mine ${k} vertex ${i}`).toBeGreaterThanOrEqual(-MOUTH_BEHIND - TOL);
      }
      expect(t.triangles).toBeGreaterThan(plain.triangles - 2 - 1);
    }
  });
});
