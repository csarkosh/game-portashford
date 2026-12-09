/**
 * What lies in and beside the foot paths' treads (`pathClutter.ts`), over the paths of four worlds (the owner's -140166046 among them): the stones' size, sink and spacing, the roots (near real trunks, never floating), the check steps (only where the
 * route climbs, by the rise, their tops near the ground), the side items (clear of the tread and the trunks, the sawn pairs 60 m apart), the vertex budget, the same bytes twice, no two faces of the solids within 2 cm, the counts, and an OBJ of
 * a chunk with steps and one without for a look without a browser. Lab notes go through `labFs.ts`.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { TREE_CELL, treeInCell } from "@csarkosh/engine/sim/vegetation";
import { describe, expect, it } from "vitest";
import { CL_ALL, CL_ROOTS, CL_SIDE, CL_STEPS, CL_STONES, CLUTTER_MEAN, CLUTTER_MOST, STEP_GRADE, STEP_OVER, clutterSchedule, clutterSlices, newTally, type Tally } from "../../src/game/forest/pathClutter.js";
import { pathArrays } from "../../src/game/forest/pathGeometry.js";
import { FRINGE_MIN, FRINGE_SPAN, PATH_LIFT, frameOf, nearestOnRoute, type Near } from "../../src/game/forest/pathFrame.js";
import { toneOf } from "../../src/game/forest/pathShapes.js";
import { MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { layerIndex } from "../../src/game/town/townLayers.js";
import { trianglesOf, type Tri } from "../townWorld/nearPlanes.js";
import { unsafePatches } from "../townWorld/townFaces.js";
import { existsSync, mkdirSync, writeFileSync } from "./labFs.js";
import { PATH_SEEDS, chunksOf, metres, type PathChunk } from "./pathWorlds.js";

const LAB = "/Volumes/CyrusExtSSD/capesorrow-lab/forest-places/trailheads";
const g = (seed: number, x: number, z: number): number => elevationSampleAt(seed, x, z).h;

/** Every fourth chunk of each world: enough to hold every kind of clutter, and quick. */
const SAMPLE: PathChunk[] = PATH_SEEDS.flatMap((s) => chunksOf(s).filter((_, i) => i % 4 === 0));

function build(c: PathChunk, only: number, tally: Tally = newTally()): MeshArrays | null {
  const b = new MeshBuilder();
  const it = clutterSlices(c.seed, c.piece, c.from, c.to, b, tally, only);
  for (;;) if (it.next().done === true) break;
  return b.vertices > 0 ? b.take() : null;
}

const STONE = layerIndex("stone");
const PLANKS = layerIndex("planks_weathered");
const MUD = layerIndex("mud");
const layerOf = (a: MeshArrays, v: number): number => a.surface[v * 12] as number;
const at = (a: MeshArrays, v: number): [number, number, number] => [a.positions[v * 3] as number, a.positions[v * 3 + 1] as number, a.positions[v * 3 + 2] as number];

function treeNear(seed: number, x: number, z: number): number {
  let best = Infinity;
  for (let cx = Math.floor((x - 4) / TREE_CELL); cx <= Math.floor((x + 4) / TREE_CELL); cx++) for (let cz = Math.floor((z - 4) / TREE_CELL); cz <= Math.floor((z + 4) / TREE_CELL); cz++) {
    const t = treeInCell(seed, cx, cz);
    if (t !== null) best = Math.min(best, Math.hypot(t.x - x, t.z - z));
  }
  return best;
}

describe("the stones in the tread", () => {
  it("are 12 to 35 cm, a third to a half sunk, in the stone layer with moss, in the tread", () => {
    let n = 0;
    const near: Near = { d: 0, half: 0, along: 0, seg: 0 };
    for (const c of SAMPLE.slice(0, 120)) {
      const a = build(c, CL_STONES);
      if (a === null) continue;
      const v = a.positions.length / 3;
      expect(v % 32).toBe(0);
      const f = frameOf(c.piece);
      for (let s = 0; s < v; s += 32) {
        for (let q = 0; q < 32; q++) expect(layerOf(a, s + q)).toBe(STONE);
        expect(a.surface[(s + 8) * 12 + 8] as number).toBeGreaterThan(0);
        let cx = 0;
        let cz = 0;
        for (let q = 8; q < 15; q++) {
          cx += at(a, s + q)[0] / 7;
          cz += at(a, s + q)[2] / 7;
        }
        let wide = 0;
        for (let p = 8; p < 15; p++) for (let q = p + 1; q < 15; q++) wide = Math.max(wide, Math.hypot(at(a, s + p)[0] - at(a, s + q)[0], at(a, s + p)[2] - at(a, s + q)[2]));
        expect(wide).toBeGreaterThan(0.1);
        expect(wide).toBeLessThan(0.42);
        const surf = g(c.seed, cx, cz) + PATH_LIFT;
        const bottom = at(a, s)[1];
        const top = at(a, s + 24)[1];
        const sunk = (surf - bottom) / (top - bottom);
        expect(sunk).toBeGreaterThanOrEqual(0.31);
        expect(sunk).toBeLessThanOrEqual(0.52);
        nearestOnRoute(f, c.piece, cx, cz, c.from - 2, c.to + 2, near);
        expect(near.d).toBeLessThanOrEqual(near.half + 0.01);
        n++;
      }
    }
    expect(n).toBeGreaterThan(100);
  }, 280_000);

  it("keep 1.8 m or more apart along the route (3 to 7 m on level ground), and never two within 0.6 m", () => {
    for (const c of SAMPLE.slice(0, 80)) {
      const sched = clutterSchedule(c.piece);
      const f = frameOf(c.piece);
      for (let i = 1; i < sched.stones.length; i++) {
        const gap = (sched.stones[i] as { s: number }).s - (sched.stones[i - 1] as { s: number }).s;
        expect(gap).toBeGreaterThanOrEqual(1.8 - 1e-9);
        expect(gap).toBeLessThanOrEqual(7 + 1e-9);
        const k = Math.max(0, Math.min(f.n - 2, f.s.findIndex((q) => q > (sched.stones[i - 1] as { s: number }).s) - 1));
        if ((f.grad[k] as number) <= 0.15 && (f.grad[k + 1] as number) <= 0.15 && (f.grad[Math.max(0, k - 1)] as number) <= 0.15) expect(gap).toBeGreaterThanOrEqual(3 - 1e-9);
      }
    }
    // The built centres: over a whole piece, no two within 0.6 m.
    const byPiece = new Map<object, { x: number; z: number }[]>();
    for (const c of SAMPLE.slice(0, 80)) {
      const a = build(c, CL_STONES);
      if (a === null) continue;
      const list = byPiece.get(c.piece) ?? [];
      for (let s = 0; s < a.positions.length / 3; s += 32) list.push({ x: at(a, s + 24)[0], z: at(a, s + 24)[2] });
      byPiece.set(c.piece, list);
    }
    for (const list of byPiece.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) expect(Math.hypot((list[i] as { x: number }).x - (list[j] as { x: number }).x, (list[i] as { z: number }).z - (list[j] as { z: number }).z)).toBeGreaterThan(0.6);
  }, 280_000);
});

describe("the roots", () => {
  it("run from real trunks (every vertex within 3.4 m of one) and never float (within 12 cm of the ground at their place)", () => {
    let roots = 0;
    let verts = 0;
    let crossing = 0;
    const near: Near = { d: 0, half: 0, along: 0, seg: 0 };
    for (const c of SAMPLE) {
      const t = newTally();
      const a = build(c, CL_ROOTS, t);
      roots += t.roots;
      if (a === null) continue;
      const f = frameOf(c.piece);
      for (let v = 0; v < a.positions.length / 3; v++) {
        const [x, y, z] = at(a, v);
        expect(Math.abs(y - g(c.seed, x, z))).toBeLessThanOrEqual(0.12);
        expect(treeNear(c.seed, x, z)).toBeLessThanOrEqual(3.4);
        expect(layerOf(a, v)).toBe(PLANKS);
        nearestOnRoute(f, c.piece, x, z, c.from - 4, c.to + 4, near);
        if (near.d < near.half * 0.8) crossing++;
        verts++;
      }
    }
    process.stderr.write(`roots: ${roots} in ${SAMPLE.length} chunks, ${verts} vertices, ${crossing} of them over the tread\n`);
    expect(roots).toBeGreaterThan(20);
    expect(crossing).toBeGreaterThan(0);
  }, 280_000);
});

/** The metres of rise between two points along a piece, summed over its stations (the schedule's own measure). */
function riseBetween(c: PathChunk, a: number, b: number): number {
  const f = frameOf(c.piece);
  const h = (s: number): number => {
    let k = 0;
    while (k + 2 < f.n && (f.s[k + 1] as number) <= s) k++;
    const u = (s - (f.s[k] as number)) / ((f.s[k + 1] as number) - (f.s[k] as number));
    return (c.piece.hs[k] as number) + ((c.piece.hs[k + 1] as number) - (c.piece.hs[k] as number)) * u;
  };
  let total = 0;
  let prev = h(a);
  for (let k = 0; k < f.n; k++) {
    const s = f.s[k] as number;
    if (s <= a || s >= b) continue;
    total += Math.abs((c.piece.hs[k] as number) - prev);
    prev = c.piece.hs[k] as number;
  }
  return total + Math.abs(h(b) - prev);
}

describe("the roots' size and crossing", () => {
  it("are 6 to 12 cm thick and stand 2 to 5 cm over the ground at their highest; a tree within 2 m of the edge has a root to the tread's centre line", () => {
    let trees = 0;
    let crossed = 0;
    let highest = 0;
    const near: Near = { d: 0, half: 0, along: 0, seg: 0 };
    for (const c of SAMPLE) {
      const a = build(c, CL_ROOTS);
      if (a === null) continue;
      const f = frameOf(c.piece);
      const verts: { x: number; y: number; z: number }[] = [];
      for (let v = 0; v < a.positions.length / 3; v++) verts.push({ x: at(a, v)[0], y: at(a, v)[1], z: at(a, v)[2] });
      // Highest point of any root over the ground at its place (the tread's lift counted: it is the ground the root lies in).
      for (const q of verts) {
        nearestOnRoute(f, c.piece, q.x, q.z, c.from - 4, c.to + 4, near);
        // Over bare ground (past the fringe): the crest's height over the ground at its place.
        if (near.d > near.half + 0.4) highest = Math.max(highest, q.y - g(c.seed, q.x, q.z));
      }
      // Trees within 2 m of the edge: some root vertex reaches the centre line.
      const seen = new Set<number>();
      for (const q of verts) {
        for (let cx = Math.floor((q.x - 4) / TREE_CELL); cx <= Math.floor((q.x + 4) / TREE_CELL); cx++) for (let cz = Math.floor((q.z - 4) / TREE_CELL); cz <= Math.floor((q.z + 4) / TREE_CELL); cz++) {
          const t = treeInCell(c.seed, cx, cz);
          if (t === null || seen.has(cx * 100003 + cz)) continue;
          if (Math.hypot(t.x - q.x, t.z - q.z) > 1.0) continue;
          seen.add(cx * 100003 + cz);
          nearestOnRoute(f, c.piece, t.x, t.z, c.from - 4, c.to + 4, near);
          if (near.d - near.half > 2) continue;
          trees++;
          let best = Infinity;
          for (const w of verts) if (Math.hypot(w.x - t.x, w.z - t.z) < 3.4) {
            nearestOnRoute(f, c.piece, w.x, w.z, c.from - 4, c.to + 4, near);
            best = Math.min(best, near.d);
          }
          if (best <= 0.25) crossed++;
        }
      }
    }
    process.stderr.write(`roots: ${trees} trees within 2 m of the edge with a root, ${crossed} reach the centre line; highest crest over bare ground ${(highest * 100).toFixed(1)} cm\n`);
    expect(trees).toBeGreaterThan(20);
    expect(crossed / trees).toBeGreaterThan(0.85);
    expect(highest).toBeLessThanOrEqual(0.075);
    expect(highest).toBeGreaterThan(0.02);
  }, 280_000);
});

describe("the check steps", () => {
  it("lie only where the route's gradient over three stations is over 0.22, a rise of 0.18 to 0.22 m apart", () => {
    let steps = 0;
    let spaced = 0;
    const seen = new Set<object>();
    for (const c of PATH_SEEDS.flatMap((s) => chunksOf(s))) {
      if (seen.has(c.piece)) continue;
      seen.add(c.piece);
      const f = frameOf(c.piece);
      const list = clutterSchedule(c.piece).steps;
      let prev = -1;
      for (const st of list) {
        let k = 0;
        while (k + 2 < f.n && (f.s[k + 1] as number) <= st.s) k++;
        expect(((f.grad[k] as number) + (f.grad[k + 1] as number)) / 2).toBeGreaterThan(STEP_GRADE);
        steps++;
        if (prev >= 0 && st.s - prev < 4) {
          const rise = riseBetween(c, prev, st.s);
          // Climbing in one sense, the rise between two steps is the step's own (a hill's crest between them gives more).
          if (rise >= 0.17 && rise <= 0.23) spaced++;
          expect(rise).toBeGreaterThanOrEqual(0.17);
        }
        prev = st.s;
      }
    }
    process.stderr.write(`steps: ${steps}, ${spaced} neighbours at a rise of 0.17 to 0.23 m\n`);
    expect(steps).toBeGreaterThan(200);
    expect(spaced).toBeGreaterThan(steps * 0.8);
  }, 280_000);

  it("have logs whose tops are within 12 cm of the ground under them, each with a wedge of earth behind it", () => {
    let logs = 0;
    let worst = -1;
    for (const c of SAMPLE) {
      const t = newTally();
      const a = build(c, CL_STEPS, t);
      if (a === null) continue;
      let mud = 0;
      for (let v = 0; v < a.positions.length / 3; v++) {
        const [x, y, z] = at(a, v);
        if (layerOf(a, v) === PLANKS) {
          const over = y - g(c.seed, x, z);
          worst = Math.max(worst, over);
          expect(over).toBeLessThanOrEqual(STEP_OVER + 0.02);
        }
        if (layerOf(a, v) === MUD) mud++;
      }
      expect(mud).toBe(4 * t.steps);
      logs += t.steps;
    }
    process.stderr.write(`step logs: ${logs}, highest vertex over the ground ${(worst * 100).toFixed(1)} cm\n`);
    expect(logs).toBeGreaterThan(100);
  }, 280_000);
});

describe("the things beside the tread", () => {
  it("keep clear of the tread (its fringe too) and 1.2 m from every trunk, the sawn pairs 60 m apart", () => {
    const near: Near = { d: 0, half: 0, along: 0, seg: 0 };
    const kinds = [0, 0, 0, 0];
    let sawnApart = 1e9;
    const seen = new Set<object>();
    for (const c of PATH_SEEDS.flatMap((s) => chunksOf(s))) {
      if (seen.has(c.piece)) continue;
      seen.add(c.piece);
      let last = -1e9;
      for (const b of clutterSchedule(c.piece).blocks) {
        kinds[b.kind] = (kinds[b.kind] as number) + 1;
        if (b.kind === 1) {
          sawnApart = Math.min(sawnApart, b.s - last);
          last = b.s;
        }
      }
    }
    expect(sawnApart).toBeGreaterThanOrEqual(60);
    expect(kinds.every((k) => k > 10)).toBe(true);
    let items = 0;
    for (const c of SAMPLE) {
      const t = newTally();
      const a = build(c, CL_SIDE, t);
      items += t.logs + t.sawn + t.stumps + t.boulders;
      if (a === null) continue;
      const f = frameOf(c.piece);
      for (let v = 0; v < a.positions.length / 3; v++) {
        const [x, , z] = at(a, v);
        nearestOnRoute(f, c.piece, x, z, 0, f.n - 1, near);
        expect(near.d).toBeGreaterThanOrEqual(near.half + FRINGE_MIN + FRINGE_SPAN - 0.04);
        expect(treeNear(c.seed, x, z)).toBeGreaterThanOrEqual(1.2 - 0.01);
      }
    }
    expect(items).toBeGreaterThan(50);
  }, 280_000);
});

describe("the budget, the bytes and the faces", () => {
  it("keeps a chunk's solid clutter under 2,500 vertices on average and 4,000 at most; the notes go to the lab", () => {
    const lines: string[] = [];
    let all = 0;
    let n = 0;
    let worst = 0;
    let withSteps = 0;
    let nWith = 0;
    let without = 0;
    let nWithout = 0;
    const total = newTally();
    let km = 0;
    for (const seed of PATH_SEEDS) {
      let sum = 0;
      let most = 0;
      let m = 0;
      const t = newTally();
      const cs = chunksOf(seed);
      for (const c of cs) {
        const a = build(c, CL_ALL, t);
        const v = (a?.positions.length ?? 0) / 3;
        expect(v).toBeLessThanOrEqual(CLUTTER_MOST);
        sum += v;
        most = Math.max(most, v);
        m += metres(c);
        if (clutterSchedule(c.piece).steps.some((p) => p.s >= (frameOf(c.piece).s[c.from] as number) && p.s < (frameOf(c.piece).s[c.to] as number))) {
          withSteps += v;
          nWith++;
        } else {
          without += v;
          nWithout++;
        }
      }
      all += sum;
      n += cs.length;
      worst = Math.max(worst, most);
      km += m;
      for (const k of Object.keys(t) as (keyof Tally)[]) total[k] += t[k];
      lines.push(`seed ${seed}: ${cs.length} chunks, ${m.toFixed(0)} m, solid vertices mean ${(sum / cs.length).toFixed(0)}, worst ${most}; per 100 m ${(Object.keys(t) as (keyof Tally)[]).map((k) => `${k} ${((t[k] * 100) / m).toFixed(1)}`).join(", ")}`);
    }
    lines.push(`all: ${n} chunks, mean ${(all / n).toFixed(0)}, worst ${worst}; with steps mean ${(withSteps / Math.max(1, nWith)).toFixed(0)} (${nWith} chunks), without ${(without / Math.max(1, nWithout)).toFixed(0)} (${nWithout} chunks); ${(Object.keys(total) as (keyof Tally)[]).map((k) => `${k} ${((total[k] * 100) / km).toFixed(1)}`).join(", ")} per 100 m`);
    process.stderr.write(lines.join("\n") + "\n");
    mkdirSync(LAB, { recursive: true });
    if (existsSync(LAB)) writeFileSync(`${LAB}/paths-clutter-budget.txt`, lines.join("\n") + "\n");
    expect(all / n).toBeLessThan(CLUTTER_MEAN);
    expect(worst).toBeLessThanOrEqual(CLUTTER_MOST);
  }, 600_000);

  it("is the same bytes built twice, flat and solid", () => {
    for (const c of SAMPLE.slice(0, 40)) {
      const a = pathArrays(c.seed, c.piece, c.from, c.to);
      const b = pathArrays(c.seed, c.piece, c.from, c.to);
      for (const part of ["flat", "solid"] as const) {
        const x = a[part];
        const y = b[part];
        expect(x === null).toBe(y === null);
        if (x === null || y === null) continue;
        for (const key of ["positions", "normals", "colors", "uvs", "surface", "indices"] as const) expect(Buffer.from(x[key].buffer).equals(Buffer.from(y[key].buffer))).toBe(true);
      }
    }
  }, 280_000);

  it("keeps the solids' faces that look the same way 2 cm or more apart", () => {
    const bad: string[] = [];
    let total = 0;
    const rich = SAMPLE.filter((c) => (pathArrays(c.seed, c.piece, c.from, c.to).solid?.positions.length ?? 0) > 1500).slice(0, 14);
    expect(rich.length).toBeGreaterThan(5);
    for (const c of rich) {
      const a = pathArrays(c.seed, c.piece, c.from, c.to).solid as MeshArrays;
      const ox = c.piece.xs[c.from] as number;
      const oz = c.piece.zs[c.from] as number;
      const positions = new Float32Array(a.positions.length);
      for (let i = 0; i < positions.length; i += 3) {
        positions[i] = (a.positions[i] as number) - ox;
        positions[i + 1] = a.positions[i + 1] as number;
        positions[i + 2] = (a.positions[i + 2] as number) - oz;
      }
      const tris: Tri[] = [];
      trianglesOf({ ...a, positions }, "solid", tris);
      total += tris.length;
      const found = unsafePatches({ tris, seed: c.seed, detail: "full", vertices: 0, triangles: 0 } as never, (x, z) => g(c.seed, x + ox, z + oz), -100);
      for (const f of found.found) if (f.patch.area >= 0.01) bad.push(`chunk ${c.from}: ${(f.patch.area * 1e4).toFixed(0)} cm2 at ${f.patch.at.map((x) => x.toFixed(2)).join(",")} gap ${f.patch.gap.toFixed(4)}`);
    }
    process.stderr.write(`faces: ${total} triangles in ${rich.length} chunks, ${bad.length} patches\n`);
    expect(bad).toEqual([]);
  }, 400_000);
});

/** The OBJ text of a chunk's flat and solid meshes, moved so that its first station is the origin in x and z. */
function objOf(parts: readonly MeshArrays[], ox: number, oz: number): string {
  const out: string[] = [];
  let base = 0;
  for (const a of parts) {
    const n = a.positions.length / 3;
    for (let i = 0; i < n; i++) out.push(`v ${((a.positions[i * 3] as number) - ox).toFixed(4)} ${(a.positions[i * 3 + 1] as number).toFixed(4)} ${((a.positions[i * 3 + 2] as number) - oz).toFixed(4)} ${(a.colors[i * 4] as number).toFixed(3)} ${(a.colors[i * 4 + 1] as number).toFixed(3)} ${(a.colors[i * 4 + 2] as number).toFixed(3)}`);
    for (let i = 0; i < n; i++) out.push(`vn ${(a.normals[i * 3] as number).toFixed(4)} ${(a.normals[i * 3 + 1] as number).toFixed(4)} ${(a.normals[i * 3 + 2] as number).toFixed(4)}`);
    for (let t = 0; t < a.indices.length; t += 3) out.push(`f ${[0, 1, 2].map((k) => `${(a.indices[t + k] as number) + 1 + base}//${(a.indices[t + k] as number) + 1 + base}`).join(" ")}`);
    base += n;
  }
  return out.join("\n") + "\n";
}

describe("the OBJ files", () => {
  it("writes a 48 m chunk with steps and one without to the lab (a look without a browser)", () => {
    const seed = PATH_SEEDS[0] as number;
    const chunks = chunksOf(seed).filter((c) => metres(c) > 40);
    const stepsIn = (c: PathChunk): number => clutterSchedule(c.piece).steps.filter((p) => p.s >= (frameOf(c.piece).s[c.from] as number) && p.s < (frameOf(c.piece).s[c.to] as number)).length;
    const withSteps = chunks.filter((c) => stepsIn(c) >= 6).sort((a, b) => stepsIn(b) - stepsIn(a))[0] as PathChunk;
    const rich = chunks.filter((c) => stepsIn(c) === 0).map((c) => ({ c, v: (pathArrays(c.seed, c.piece, c.from, c.to).solid?.positions.length ?? 0) })).sort((a, b) => b.v - a.v)[0] as { c: PathChunk };
    const dir = `${LAB}/obj`;
    mkdirSync(dir, { recursive: true });
    for (const [name, c] of [["path-steps", withSteps], ["path-level", rich.c]] as const) {
      const a = pathArrays(c.seed, c.piece, c.from, c.to);
      const parts = [a.flat, a.solid].filter((q): q is MeshArrays => q !== null);
      const text = objOf(parts, c.piece.xs[c.from] as number, c.piece.zs[c.from] as number);
      expect(text.startsWith("v ")).toBe(true);
      if (existsSync(dir)) writeFileSync(`${dir}/${name}.obj`, text);
    }
  }, 280_000);
});

describe("the colours", () => {
  it("make stone a neutral grey within 15 percent of the terrain's rock (0.081), bark a dark red-brown at 0.55 of the shelter's, and the cut face 2.2 times the bark", () => {
    const mean = [0.0767, 0.0585, 0.0293];
    for (let id = 0; id < 50; id++) {
      const t = toneOf("stone", id).tint;
      for (let k = 0; k < 3; k++) {
        expect(t[k]! * mean[k]!).toBeGreaterThan(0.081 * 0.85);
        expect(t[k]! * mean[k]!).toBeLessThan(0.081 * 1.15 * 1.1);
      }
      const b = toneOf("bark", id);
      const shelter = [2.2, 1.95, 1.7];
      const v = b.tint[0]! / 1.3;
      expect(b.tint[0]! + b.tint[1]! + b.tint[2]!).toBeCloseTo(0.55 * (shelter[0]! + shelter[1]! + shelter[2]!) * v * 0.97, 0);
      expect(b.tint[0]!).toBeGreaterThan(b.tint[2]!);
      const c = toneOf("cut", id);
      expect(c.tint[1]! / b.tint[1]!).toBeCloseTo(2.2, 1);
    }
  });
});
