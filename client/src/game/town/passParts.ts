/** A pass streams by station, with the same lifetime as the valley roads.
 * The gravel, pullout fans and bridge deck share edges at both detail levels. */
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { VALLEY_SPACING } from "@csarkosh/engine/sim/valleys";
import { layby } from "../../sim/town/passGround.js";
import { passOf, passRow, onCrossing, type PassRoad, type Rest } from "../../sim/town/passRoad.js";
import { PASS } from "../../sim/town/passSites.js";
import { withMat } from "./materials.js";
import { MeshBuilder, scaled, type Vec3 } from "./meshBuilder.js";
import { GRAVEL } from "./palette.js";
import { BOARDS } from "./parkGeometry.js";
import type { RailDraw } from "./railParts.js";
import { createStreamedPart, type PartArrays, type PartLod, type StreamedPart } from "./streamedPart.js";
import { turnoutSign } from "./turnoutGeometry.js";
import { picnicAt } from "./turnoutKinds.js";

const CELL = 160;
const HALF = PASS.PASS_HALF;
const STEEL = [0.19, 0.19, 0.18] as const;
type Section = { p: PassRoad; a: number; b: number; x: number };

function furniture(m: MeshBuilder, p: PassRoad, s: Rest, lod: PartLod): void {
  const r = s.rects;
  const ground = (_x: number, z: number): number => passRow(p, z)[3] + 0.04;
  for (let j = 0; j < r.length; j += 6) {
    const x = r[j]!, z = r[j + 1]!, ux = r[j + 2]!, uz = r[j + 3]!;
    if (s.kind === "picnic") {
      picnicAt(m, x, z, ux, uz, ground, Math.floor(z), lod);
      continue;
    }
    // Face the view, with each foot buried separately on the grade.
    const y = ground(x, z);
    withMat("wood", () => {
      if (s.kind === "shelter") {
        // A cedar rain shelter with an open front and a shallow gable.
        const corner = (u: number, v: number, dy: number): Vec3 =>
          [x + u * ux + v * uz, y + dy, z + u * uz - v * ux];
        for (const end of [-1, 1]) {
          m.box(x + end * ux * 1.52, z + end * uz * 1.52, y - 0.25, ux, uz, 0.11, 0.11, 3, BOARDS, BOARDS);
          m.box(x + end * ux * 1.52, z + end * uz * 1.52, y + 2.12, ux, uz, 0.09, 1.22, 0.15, BOARDS, BOARDS);
          const eave = end * 1.4;
          const a = corner(-1.92, eave, 2.2), b = corner(1.92, eave, 2.2);
          m.quad(a, b, corner(1.92, 0, 2.78), corner(-1.92, 0, 2.78), [0, 1, 0], STEEL, "steel");
          m.quad(a, b, corner(1.92, 0, 2.78), corner(-1.92, 0, 2.78), [0, -1, 0], BOARDS, "wood");
        }
        m.box(x, z, y + 2.57, ux, uz, 1.9, 0.09, 0.18, BOARDS, BOARDS);
      }
      for (const e of [-1, 1]) m.box(x + e * ux * 0.91, z + e * uz * 0.91, y - 0.17, ux, uz, 0.08, 0.22, 0.58, BOARDS, BOARDS);
      m.box(x, z, y + 0.41, ux, uz, 1.2, 0.25, 0.07, BOARDS, BOARDS);
      m.box(x - s.side * uz * 0.21, z + s.side * ux * 0.21, y + 0.48, ux, uz, 1.2, 0.04, 0.42, BOARDS, BOARDS);
    });
  }
}

/** A transverse row, west to east. */
function section(p: PassRoad, z: number): Vec3[] {
  const [x, m, , h] = passRow(p, z);
  const q = Math.sqrt(1 + m * m);
  return [-HALF - layby(p, z, -1)[0], -3.1, -1.3, 1.3, 3.1, HALF + layby(p, z, 1)[0]]
    .map((u): Vec3 => [x + u * q, h + 0.04, z]);
}

function deck(m: MeshBuilder, a: Vec3[], b: Vec3[], post: boolean): void {
  for (const i of [0, 5]) {
    const side = i === 0 ? -1 : 1;
    const v = (row: Vec3[], dy: number): Vec3 => [row[i]![0], row[i]![1] + dy, row[i]![2]];
    const hint: Vec3 = [side, 0, 0];
    m.quad(v(a, -0.55), v(a, 0), v(b, 0), v(b, -0.55), hint, STEEL, "concrete");
    m.quad(v(a, 0.5), v(b, 0.5), v(b, 0.76), v(a, 0.76), hint, STEEL, "steel");
    m.quad(v(a, 0.5), v(b, 0.5), v(b, 0.76), v(a, 0.76), [-side, 0, 0], STEEL, "steel");
    if (post) withMat("steel", () => m.box(a[i]![0], a[i]![2], a[i]![1], 1, 0, 0.08, 0.08, 0.82, STEEL, STEEL));
  }
}

const ACROSS = [0.85, 1.16, 0.97, 1.16, 0.85].map(f => scaled(GRAVEL, f));
export function* passSlices({ p, a, b }: Section, lod: PartLod): Slices<PartArrays> {
  const flat = new MeshBuilder(), solid = new MeshBuilder();
  // The valley asphalt is seven metres wide. Leave its centre markings
  // intact and meet the gravel shoulder on both sides of the junction.
  a = Math.max(a, p.z0 + 3.5);
  b = Math.min(b, p.z1 - 3.5);
  for (let i = 0; i < p.rects.length; i += 6) {
    const x = p.rects[i]!, z = p.rects[i + 1]!;
    if (z >= a && z < b) turnoutSign(solid, x, z, passRow(p, z)[3], 1, 0, p.name.toUpperCase(), lod);
  }
  const cuts = [a, b];
  for (const c of p.crossings) cuts.push(c.z - c.half, c.z + c.half);
  for (const s of p.stops) {
    cuts.push(s.z - PASS.PASS_LOT_HALF, s.z + PASS.PASS_LOT_HALF);
    if (s.z >= a && s.z < b) furniture(solid, p, s, lod);
  }
  cuts.sort((l, r) => l - r);
  let z = a, prev = section(p, a);
  for (const end of cuts) {
    if (end <= z || end > b) continue;
    const mid = (z + end) / 2;
    const span = onCrossing(p, mid);
    const fine = span || p.stops.some(s => Math.abs(s.z - mid) < PASS.PASS_LOT_HALF);
    const n = Math.ceil((end - z) / (fine ? 1 : lod ? 6 : 2));
    const start = z;
    for (let i = 1; i <= n; i++) {
      z = i === n ? end : start + (end - start) * i / n;
      const next = section(p, z);
      if (span) deck(solid, prev, next, i % 3 === 1);
      const bands = lod || span ? 1 : 5;
      for (let j = 0; j < bands; j++) {
        const k = bands === 1 ? 5 : j + 1;
        flat.quad(prev[j]!, prev[k]!, next[k]!, next[j]!, [0, 1, 0], span ? STEEL : bands === 1 ? GRAVEL : ACROSS[j]!, span ? "concrete" : "gravel");
      }
      prev = next;
      if (sliceDue()) yield;
    }
  }
  return { flat: flat.take(), solid: solid.vertices ? solid.take() : null };
}

export function createPassStream(host: RenderHost, draw: RailDraw, seed: number, low: boolean): StreamedPart {
  const cache = new WeakMap<PassRoad, Section[]>();
  const near: Section[] = [];
  return createStreamedPart<Section>(host, draw, {
    name: "passes", items: [],
    full: { build: 1050, release: 1210, near: 310 }, low: { build: 540, release: 700, near: 200 },
    near(x, z, reach) {
      near.length = 0;
      if (x + reach < PASS.PASS_LOWER || x - reach > PASS.PASS_UPPER) return near;
      const lo = Math.round((z - reach) / VALLEY_SPACING) - 1;
      const hi = Math.round((z + reach) / VALLEY_SPACING);
      for (let k = lo; k <= hi; k++) {
        const p = passOf(seed, k);
        if (!p || p.z1 < z - reach || p.z0 > z + reach) continue;
        let cells = cache.get(p);
        if (!cells) {
          cells = [];
          for (let a = p.z0; a < p.z1 - 3.5; a += CELL) {
            const b = Math.min(a + CELL, p.z1);
            cells.push({ p, a, b, x: passRow(p, (a + b) / 2)[0] });
          }
          cache.set(p, cells);
        }
        for (const s of cells) if (s.b >= z - reach && s.a <= z + reach && Math.abs(s.x - x) <= reach + CELL * 2) near.push(s);
      }
      return near;
    },
    distance(s, x, z) { return Math.max(0, Math.hypot(s.x - x, (s.a + s.b) / 2 - z) - CELL); },
    build: passSlices,
  }, low);
}
