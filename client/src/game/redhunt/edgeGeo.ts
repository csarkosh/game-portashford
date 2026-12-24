/**
 * The edge's things as geometry (`edge.ts` says where they stand): bramble canes, fallen trunks, palisade stakes and the huts' shells, merged a cell by the town's `MeshBuilder` and drawn on the
 * trunks' material (vertex colours under the engine's air). The young firs and the ferns of an edge are the wood's own models (`woodParts.ts`). Pure.
 */
import { MeshBuilder, hash01, type Vec3 } from "../town/meshBuilder.js";
import { linearOf } from "./colour.js";
import { HUT_HALF, type EdgePiece, type Hut } from "./edge.js";
import { GROUND_Y } from "./redWorld.js";

const CANE = linearOf(0x4a3d32), CANE_PALE = linearOf(0x62523f);
const BARKS = [linearOf(0x40352c), linearOf(0x504132)] as const;
const PLANK = linearOf(0x7a6753), PLANK_DARK = linearOf(0x57483a), SHINGLE = linearOf(0x4a4640);

function bramble(mb: MeshBuilder, p: EdgePiece, low: boolean): void {
  const y = GROUND_Y, canes = low ? 5 : 9;
  for (let k = 0; k < canes; k++) {
    const u = hash01(k * 7 + 1, p.a * 9973), v = hash01(k * 7 + 2, p.b * 9973), w = hash01(k * 7 + 3, p.a * 7919 + p.b);
    const ang = u * Math.PI * 2, lean = 0.25 + 0.75 * v, tall = 1.2 + 1.6 * w;
    const fx = p.x + (u - 0.5) * 0.7, fz = p.z + (v - 0.5) * 0.7;
    const tip: Vec3 = [fx + Math.cos(ang) * lean, y + tall, fz + Math.sin(ang) * lean];
    mb.prism([fx, y - 0.1, fz], tip, 0.022 + 0.02 * w, 3, k % 2 ? CANE : CANE_PALE, null);
    // A cane arches over and comes down again.
    if (k % 2 === 0) mb.prism(tip, [tip[0] + Math.cos(ang) * (0.5 + 0.5 * u), y + tall * (0.25 + 0.4 * v), tip[2] + Math.sin(ang) * (0.5 + 0.5 * u)], 0.018, 3, CANE, null);
  }
}

function log(mb: MeshBuilder, p: EdgePiece, low: boolean): void {
  const tx = -p.nz, tz = p.nx, half = 1.5 + 1.4 * p.a, r = 0.2 + 0.18 * p.b, y = GROUND_Y + r * 0.8;
  const bark = BARKS[p.a < 0.5 ? 0 : 1];
  const cx = p.x + p.nx * 0.35, cz = p.z + p.nz * 0.35;
  const end: Vec3 = [cx + tx * half, y + 0.25 * p.b, cz + tz * half], root: Vec3 = [cx - tx * half, y, cz - tz * half];
  mb.prism(root, end, r, low ? 5 : 7, bark, bark);
  // The root plate at one end, and two snapped limbs.
  for (let k = 0; k < 4; k++) {
    const a = k * 1.571 + p.a * 3;
    mb.prism(root, [root[0] - tx * 0.3 + p.nx * Math.cos(a) * 0.8, y + Math.sin(a) * 0.8, root[2] - tz * 0.3 + p.nz * Math.cos(a) * 0.8], r * 0.4, 3, bark, null);
  }
  for (const s of [0.2, 0.62]) {
    const bx = cx + tx * half * (s * 2 - 1) * 0.8, bz = cz + tz * half * (s * 2 - 1) * 0.8;
    mb.prism([bx, y, bz], [bx + p.nx * 0.3 + tx * 0.2, y + 0.7 + 0.7 * p.b, bz + p.nz * 0.3 + tz * 0.2], 0.06, 3, bark, bark);
  }
}

function stakes(mb: MeshBuilder, p: EdgePiece): void {
  const tx = -p.nz, tz = p.nx, y = GROUND_Y;
  const tops: Vec3[] = [];
  for (const s of [-0.26, 0.24]) {
    const u = hash01(s > 0 ? 1 : 2, p.a * 9973), v = hash01(s > 0 ? 3 : 4, p.b * 9973);
    if (u < 0.12) continue;
    const fx = p.x + tx * s, fz = p.z + tz * s, tall = 1.45 + 0.95 * v;
    const top: Vec3 = [fx + tx * (u - 0.5) * 0.3 + p.nx * (v - 0.4) * 0.35, y + tall, fz + tz * (u - 0.5) * 0.3 + p.nz * (v - 0.4) * 0.35];
    mb.prism([fx, y - 0.2, fz], top, 0.055 + 0.03 * u, 4, v < 0.5 ? PLANK : PLANK_DARK, PLANK_DARK);
    tops.push(top);
  }
  if (tops.length === 2 && p.a < 0.7) {
    const [l, r] = tops as [Vec3, Vec3];
    mb.prism([l[0], GROUND_Y + 0.95, l[2]], [r[0] + tx * 0.5, GROUND_Y + 1.05 + 0.2 * p.b, r[2] + tz * 0.5], 0.035, 4, PLANK_DARK, null);
  }
}

/** One cell's edge pieces, merged. */
export function edgeGeometry(pieces: readonly EdgePiece[], huts: readonly Hut[], low: boolean): ReturnType<MeshBuilder["finish"]> {
  const mb = new MeshBuilder();
  for (const p of pieces) {
    if (p.kind === "bramble") bramble(mb, p, low);
    else if (p.kind === "log") log(mb, p, low);
    else stakes(mb, p);
  }
  for (const h of huts) hut(mb, h);
  return mb.finish();
}

/** An abandoned hut: plank walls with boards gone, a door boarded across on the side of the path, and half a roof. */
function hut(mb: MeshBuilder, h: Hut): void {
  const y = GROUND_Y - 0.05, tx = -h.nz, tz = h.nx;
  const at = (u: number, v: number): [number, number] => [h.x + tx * u + h.nx * v, h.z + tz * u + h.nz * v];
  const L = HUT_HALF.along, D = HUT_HALF.deep, eave = 2.15, ridge = 3.25;
  // A wall of planks from (u0, v0) to (u1, v1); `door` leaves the middle open.
  const planks = (u0: number, v0: number, u1: number, v1: number, salt: number, door: boolean): void => {
    const len = Math.hypot(u1 - u0, v1 - v0), n = Math.round(len / 0.27);
    const du = (u1 - u0) / len, dv = (v1 - v0) / len;
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) / n, u = u0 + (u1 - u0) * s, v = v0 + (v1 - v0) * s;
      const r = hash01(k, h.a * 9973 + salt);
      if (r < 0.13 || (door && Math.abs(s - 0.5) * len < 0.5)) continue;
      const [x, z] = at(u, v);
      // Gable ends rise to the ridge.
      const rise = salt >= 3 ? (ridge - eave) * (1 - Math.abs(v) / D) : 0;
      mb.box(x, z, y, tx * du + h.nx * dv, tz * du + h.nz * dv, 0.125, 0.02, (eave + rise) * (r < 0.3 ? 0.55 + r : 1) - 0.05 * r, r < 0.55 ? PLANK : PLANK_DARK, PLANK_DARK);
    }
  };
  planks(-L, -D, L, -D, 1, true);
  planks(-L, D, L, D, 2, false);
  planks(-L, -D, -L, D, 3, false);
  planks(L, -D, L, D, 4, false);
  for (const [u, v] of [[-L, -D], [L, -D], [-L, D], [L, D], [-0.55, -D], [0.55, -D]] as const) {
    const [x, z] = at(u, v);
    mb.box(x, z, y, tx, tz, 0.08, 0.08, eave + 0.1, PLANK_DARK, PLANK_DARK);
  }
  const p3 = (u: number, v: number, yy: number): Vec3 => { const [x, z] = at(u, v); return [x, y + yy, z]; };
  // The door: a lintel, and two boards nailed across it.
  mb.prism(p3(-0.62, -D, 2.0), p3(0.62, -D, 2.0), 0.07, 4, PLANK_DARK, PLANK_DARK);
  mb.prism(p3(-0.6, -D - 0.04, 0.5), p3(0.6, -D - 0.04, 1.35), 0.05, 4, PLANK, PLANK);
  mb.prism(p3(-0.6, -D - 0.04, 1.6), p3(0.6, -D - 0.04, 0.95), 0.05, 4, PLANK, PLANK);
  // The roof: the side over the door still shingled, the far side bare rafters, one of them fallen in.
  mb.quad(p3(-L - 0.2, -D - 0.3, eave - 0.1), p3(L + 0.2, -D - 0.3, eave - 0.1), p3(L + 0.2, 0, ridge), p3(-L - 0.2, 0, ridge), [-h.nx, 1, -h.nz], SHINGLE);
  mb.prism(p3(-L - 0.2, 0, ridge), p3(L + 0.2, 0, ridge), 0.06, 4, PLANK_DARK, PLANK_DARK);
  for (let k = 0; k < 5; k++) {
    const u = -L + 0.3 + k * ((2 * L - 0.6) / 4);
    if (k === 3) mb.prism(p3(u, 0.2, 1.2), p3(u + 0.4, D + 0.5, 0.15), 0.05, 4, PLANK_DARK, PLANK_DARK);
    else mb.prism(p3(u, 0, ridge), p3(u, D + 0.25, eave - 0.1), 0.05, 4, PLANK_DARK, PLANK_DARK);
  }
}
