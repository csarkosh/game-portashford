/** One section for grading, clearance, paving, the wheels and the streamed
 * mesh. u is horizontal distance across the road, corrected for its bearing. */
import { lakeGroundD, type FeatureMask } from "@csarkosh/engine/sim/features";
import type { TerrainSample } from "@csarkosh/engine/sim/terrain";
import { PASS as P, passLakes } from "./passSites.js";
import { passNear, passRow, onCrossing, type PassRoad, type Rest } from "./passRoad.js";
import { regs, type R2 } from "./regs.js";

const abs = Math.abs, min = Math.min, max = Math.max;
const LOT = regs<R2>(2);

/** Extra gravel on one side at a stop and its slope along the road. */
export function layby(p: PassRoad, z: number, side: number): R2 {
  LOT[0] = LOT[1] = 0;
  for (let i = 0; i < p.stops.length; i++) {
    const stop = p.stops[i] as Rest;
    const d = z - stop.z;
    if (stop.side !== side || abs(d) > P.PASS_LOT_HALF) continue;
    const t = min(1, (P.PASS_LOT_HALF - abs(d)) / P.PASS_TAPER);
    LOT[0] = P.PASS_LOT * t * t * (3 - 2 * t);
    LOT[1] = (d < 0 ? 1 : -1) * 6 * P.PASS_LOT * t * (1 - t) / P.PASS_TAPER;
    break;
  }
  return LOT;
}

/** Signed distance to the edge including the parking bays. */
export function passDistance(seed: number, x: number, z: number): number {
  const p = passNear(seed, x, z);
  if (!p) return Infinity;
  const row = passRow(p, z);
  const d = x - row[0];
  if (abs(d) > 160) return Infinity;
  return abs(d) / Math.sqrt(1 + row[1] * row[1]) - P.PASS_HALF - layby(p, z, d < 0 ? -1 : 1)[0];
}

/** A structure needs dry ground clear of both the shoulder and lake banks. */
export function reservedSite(seed: number, x: number, z: number): boolean {
  if (x < P.PASS_LOWER || x > P.PASS_UPPER) return false;
  if (passDistance(seed, x, z) < P.PASS_SITE_CLEAR) return true;
  const lakes = passLakes(seed);
  for (let i = 0; i < lakes.length; i++) {
    const lake = lakes[i]!;
    if (abs(x - lake.x) < lake.bound && abs(z - lake.z) < lake.bound) return true;
  }
  return false;
}

export function passDeck(seed: number, x: number, z: number): number | null {
  const p = passNear(seed, x, z);
  if (!p || !onCrossing(p, z)) return null;
  const row = passRow(p, z);
  return abs(x - row[0]) <= P.PASS_HALF * Math.sqrt(1 + row[1] * row[1]) ? row[3] : null;
}

export function passMask(seed: number, x: number, z: number, mask: FeatureMask): FeatureMask {
  const gap = passDistance(seed, x, z);
  if (gap > P.PASS_VIEW) return mask;
  let w = min(1, max(0, (gap - 9) / (P.PASS_TREE - 9)));
  // Preserve the trees behind the benches. Open a small fan in the
  // foreground on the side looking out over the valley or the water.
  const p = passNear(seed, x, z);
  if (p && w > 0) {
    for (let i = 0; i < p.stops.length; i++) {
      const s = p.stops[i]!;
      if (s.kind !== "vista" && s.kind !== "lake" || abs(z - s.z) > 120) continue;
      const dx = x - s.rects[0]!, dz = z - s.rects[1]!;
      const out = s.side * (dx * s.rects[3]! - dz * s.rects[2]!);
      if (out < 0) continue;
      const across = abs(dx * s.rects[2]! + dz * s.rects[3]!);
      const edge = max(across - 7 - 0.37 * out, out - P.PASS_VIEW + 12);
      w = min(w, max(0, edge / 10));
    }
  }
  if (w === 1) return mask;
  const cover = min(1, max(0, (gap - 2) / 3));
  return { tree: mask.tree * w, clutter: mask.clutter * cover, meadow: mask.meadow * cover, bare: mask.bare, loose: (mask.loose ?? 1) * w };
}

export function passGround(seed: number, x: number, z: number, base: TerrainSample): TerrainSample {
  if (x < P.PASS_LOWER || x > P.PASS_UPPER) return base;
  const lakes = passLakes(seed);
  for (let i = 0; i < lakes.length; i++) {
    const lake = lakes[i]!;
    if (abs(x - lake.x) <= lake.bound && abs(z - lake.z) <= lake.bound) {
      const bed = lakeGroundD(lake.shape, x, z, base);
      if (bed !== base) return bed;
    }
  }
  const p = passNear(seed, x, z);
  if (!p) return base;
  const row = passRow(p, z);
  const d = x - row[0], m = row[1], side = d < 0 ? -1 : 1;
  const q = 1 / Math.sqrt(1 + m * m);
  const lot = layby(p, z, side);
  const gap = abs(d) * q - P.PASS_HALF - lot[0] - 2;
  if (gap >= P.PASS_BANK) return base;
  // Cut a wide bench where a mountain is high, tapering into undisturbed
  // ground. At the junctions the valley road's own corridor is applied last.
  const t = max(0, gap / P.PASS_BANK);
  let w = 1 - t * t * (3 - 2 * t);
  const dw = -6 * t * (1 - t) / P.PASS_BANK;
  let wx = dw * side * q;
  let wz = dw * (side * (-m * q - d * m * row[2] * q * q * q) - lot[1]);
  let end = min(z - p.z0, p.z1 - z);
  let dir = z - p.z0 < p.z1 - z ? 1 : -1;
  for (let i = 0; i < p.crossings.length; i++) {
    const c = p.crossings[i]!;
    // Under the deck the river still has its bed. Feather the embankment
    // inside each abutment, where the deck already carries the traffic.
    // A high bank must still be cut to grade. Only release fill, or the
    // natural ground can poke through the deck and lift the wheels.
    if (base.h < row[3] && abs(z - c.z) - c.half + 8 < end) {
      end = abs(z - c.z) - c.half + 8;
      dir = z < c.z ? -1 : 1;
    }
  }
  if (end <= 0) return base;
  if (end < 8) {
    const s = end / 8, f = s * s * (3 - 2 * s);
    wz = wz * f + w * dir * 6 * s * (1 - s) / 8;
    wx *= f;
    w *= f;
  }
  const dh = row[3] - base.h;
  return { h: base.h + w * dh, dx: base.dx * (1 - w) + dh * wx, dz: base.dz + w * (row[4] - base.dz) + dh * wz };
}
