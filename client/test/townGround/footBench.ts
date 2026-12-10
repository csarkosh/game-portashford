/**
 * The mixed coast's guarantee to the trails, as a function the foothill test and the measuring script both call: behind a land pull-off standing in a foothill stretch, in the belt 110 to 205 m from the road's centre line and within
 * 250 m along z of the pad's back edge, there are at least `SPOTS` separate spots, `SPOT_APART` m apart or more, where a ring 6 m across is level within 1.2 m, the ground's own gradient is at most 0.35, and a strip of ground whose
 * gradient never passes 0.5 runs to the spot from the pad's back edge (a flood over a grid, passable where the gradient is at most 0.5).
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import type { StopTable } from "../../src/sim/roadside/stops.js";
import { TIER_CUT } from "../../src/sim/roadside/tunables.js";
import { foothillD } from "../../src/sim/town/foothill.js";

export const BELT_FROM = 110;
export const BELT_TO = 205;
export const ALONG = 250;
export const SPOTS = 3;
export const SPOT_APART = 40;
export const RING_RADIUS = 3;
export const RING_LEVEL = 1.2;
export const SPOT_GRADIENT = 0.35;
export const PASS_GRADIENT = 0.5;

/** An eligible stop: a pull-off (kind 0) on the land side (1), its cut within what a pad takes (tier <= 6 m), in a foothill stretch (weight over 0.9). */
export function eligibleStops(table: StopTable, seed: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < table.n; i++) {
    if (table.kind[i] !== 0 || table.side[i] !== 1) continue;
    if ((TIER_CUT[table.tier[i] as number] as number) > 6) continue;
    if (foothillD(table.z[i] as number, seed).v <= 0.9) continue;
    out.push(i);
  }
  return out;
}

export type PadSpots = { readonly ok: boolean; readonly spots: readonly (readonly [number, number])[]; readonly reached: number; readonly level: number; readonly why: string };

/**
 * The spots behind stop `i`. `step` is the flood grid's spacing and the spots' (4 m for the measuring script; the suite's coarser grid is a multiple of it).
 */
export function spotsBehind(seed: number, table: StopTable, i: number, step: number): PadSpots {
  const z0 = table.z[i] as number;
  const back = (table.near[i] as number) + (table.depth[i] as number);
  const half = (table.length[i] as number) / 2;
  const uLo = Math.min(back, BELT_FROM);
  const nu = Math.floor((BELT_TO - uLo) / step) + 1;
  const nz = Math.floor((2 * ALONG) / step) + 1;
  const grad = new Float32Array(nu * nz);
  for (let a = 0; a < nu; a++) {
    for (let b = 0; b < nz; b++) {
      const u = uLo + a * step;
      const z = z0 - ALONG + b * step;
      const s = elevationSampleAt(seed, roadCenterX(seed, z) + u, z);
      grad[a * nz + b] = Math.sqrt(s.dx * s.dx + s.dz * s.dz);
    }
  }
  // The flood from the cells along the pad's back edge (the row at the back, across the pad's length).
  const seen = new Uint8Array(nu * nz);
  const stack: number[] = [];
  const a0 = Math.max(0, Math.round((back - uLo) / step));
  for (let b = 0; b < nz; b++) {
    const z = z0 - ALONG + b * step;
    if (Math.abs(z - z0) <= half && (grad[a0 * nz + b] as number) <= PASS_GRADIENT) {
      seen[a0 * nz + b] = 1;
      stack.push(a0 * nz + b);
    }
  }
  while (stack.length > 0) {
    const c = stack.pop() as number;
    const a = Math.floor(c / nz);
    const b = c - a * nz;
    for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const na = a + da;
      const nb = b + db;
      if (na < 0 || na >= nu || nb < 0 || nb >= nz) continue;
      const n = na * nz + nb;
      if (seen[n] === 1 || (grad[n] as number) > PASS_GRADIENT) continue;
      seen[n] = 1;
      stack.push(n);
    }
  }
  const ring: [number, number][] = [[0, 0]];
  for (let k = 0; k < 12; k++) ring.push([RING_RADIUS * Math.cos((k * Math.PI) / 6), RING_RADIUS * Math.sin((k * Math.PI) / 6)]);
  const spots: [number, number][] = [];
  let reached = 0;
  let level = 0;
  for (let a = 0; a < nu; a++) {
    const u = uLo + a * step;
    if (u < BELT_FROM || u > BELT_TO) continue;
    for (let b = 0; b < nz; b++) {
      const c = a * nz + b;
      if (seen[c] !== 1) continue;
      reached++;
      if ((grad[c] as number) > SPOT_GRADIENT) continue;
      const z = z0 - ALONG + b * step;
      const base = roadCenterX(seed, z);
      let lo = Infinity;
      let hi = -Infinity;
      for (const [du, dz] of ring) {
        const h = elevationSampleAt(seed, base + u + du, z + dz).h;
        if (h < lo) lo = h;
        if (h > hi) hi = h;
      }
      if (hi - lo > RING_LEVEL) continue;
      level++;
      if (spots.every((p) => Math.hypot(p[0] - u, p[1] - z) >= SPOT_APART)) spots.push([u, z]);
    }
  }
  const ok = spots.length >= SPOTS;
  return { ok, spots, reached, level, why: ok ? "" : reached === 0 ? "no cell behind the pad is reachable" : level === 0 ? "reachable, but nowhere level" : "too few separate level spots" };
}
