/** Extra land and water on the same grid as the streamed coast. Split each
 * island at open water, never joining two sections across a strait. */
import { hash2 } from "@csarkosh/engine/sim/field";
import { lakeOutline } from "@csarkosh/engine/sim/lakeShape";
import { roadCenterX, inlandRoadValley } from "@csarkosh/engine/sim/olympic";
import { VALLEY_SPACING } from "@csarkosh/engine/sim/valleys";
import { SOUND, ridgeAt } from "../../sim/town/sound.js";
import { passLake, served, passJunction } from "../../sim/town/passSites.js";
import { passJob, passRow, type PassRoad } from "../../sim/town/passRoad.js";
import type { Poly } from "./mapData.js";

export type StopMark = { x: number; z: number; label: string };
export type Region = { islands: Poly[]; lakes: Poly[]; passes: number[][]; stops: StopMark[] };

/** The same sampling in either direction for directions, and from one
 * chunk boundary to the next for the map. */
export function passLine(p: PassRoad, a: number, b: number, step: number): number[] {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / step));
  const line: number[] = [];
  for (let i = 0; i <= n; i++) {
    const z = i === n ? b : a + (b - a) * i / n;
    line.push(passRow(p, z)[0], z);
  }
  return line;
}

/** Keep a chord only when every skipped point is inside the error budget.
 * Retain exact endpoints, including the seams between adjacent chunks. */
export function simplify(line: number[], tolerance: number): number[] {
  if (line.length <= 4) return line;
  const out: number[] = [line[0]!, line[1]!];
  function split(a: number, b: number): void {
    const x = line[a]!, z = line[a + 1]!;
    const dx = line[b]! - x, dz = line[b + 1]! - z;
    const length2 = dx * dx + dz * dz || 1;
    let at = -1, worst = tolerance * tolerance;
    for (let i = a + 2; i < b; i += 2) {
      const u = line[i]! - x, v = line[i + 1]! - z;
      const t = Math.max(0, Math.min(1, (u * dx + v * dz) / length2));
      const d2 = (u - t * dx) ** 2 + (v - t * dz) ** 2;
      if (d2 > worst) { at = i; worst = d2; }
    }
    if (at < 0) out.push(line[b]!, line[b + 1]!);
    else { split(a, at); split(at, b); }
  }
  split(0, line.length - 2);
  return out;
}

export function* regionJob(seed: number, z0: number, z1: number, level: number, samples: number): Generator<number, Region, void> {
  const islands: Poly[] = [], lakes: Poly[] = [], passes: number[][] = [], stops: StopMark[] = [];
  const step = [16, 40, 80, 165][level]!;
  const error = [1.65, 2, 6, 82][level]!;
  const n = Math.ceil((z1 - z0) / step);
  const xs: number[] = [];
  for (let b = 0; b < 3; b++) {
    let outer: number[] = [], inner: number[] = [];
    const close = (): void => {
      if (outer.length >= 4) {
        outer = simplify(outer, error);
        inner = simplify(inner, error);
        for (let j = inner.length - 2; j >= 0; j -= 2) outer.push(inner[j]!, inner[j + 1]!);
        islands.push(outer);
      }
      outer = []; inner = [];
    };
    // Trace each end to the point where the two shores meet. This
    // avoids closing narrow inlets with a flat edge on the coarse grid.
    function tip(wet: number, dry: number): void {
      for (let j = 0; j < 6; j++) {
        const z = (wet + dry) / 2, e = ridgeAt(seed, z, b);
        if (e[1] > Math.max(e[0], SOUND.SOUND_INNER)) dry = z;
        else wet = z;
      }
      const x = roadCenterX(seed, dry) - ridgeAt(seed, dry, b)[1];
      outer.push(x, dry);
      inner.push(x, dry);
    }
    let last = z0;
    for (let i = 0; i <= n; i++) {
      if ((i & 31) === 0) yield samples;
      const z = z0 + (z1 - z0) * i / n;
      const edge = ridgeAt(seed, z, b);
      const near = Math.max(SOUND.SOUND_INNER, edge[0]);
      const far = edge[1];
      if (far <= near) {
        if (outer.length) { tip(z, last); close(); }
      } else {
        if (!outer.length && i) tip(last, z);
        const x = xs[i] ??= roadCenterX(seed, z);
        outer.push(x - far, z);
        inner.push(x - near, z);
      }
      last = z;
    }
    close();
  }
  for (let k = Math.round(z0 / VALLEY_SPACING) - 1; k <= Math.round(z1 / VALLEY_SPACING); k++) {
    yield samples;
    const lake = passLake(seed, k);
    if (lake && z0 < lake.z + lake.bound && z1 > lake.z - lake.bound) {
      const outline = lakeOutline(lake.shape, Math.min(10, step / 4));
      const poly: number[] = [];
      for (let j = 0; j < outline.xs.length; j++) poly.push(outline.xs[j]!, outline.zs[j]!);
      if (poly.length >= 6) lakes.push(simplify(poly, Math.min(error, lake.shape.size * 0.2)));
    }
    const job = passJob(seed, k);
    let result = job.next();
    while (!result.done) { yield samples; result = job.next(); }
    const p = result.value;
    if (!p || p.z1 <= z0 || p.z0 >= z1) continue;
    passes.push(simplify(passLine(p, Math.max(z0, p.z0), Math.min(z1, p.z1), step), error));
    for (const s of p.stops) {
      if (s.z < z0 || s.z >= z1) continue;
      const kind = s.kind === "picnic" ? "Picnic Area" : s.kind === "lake" ? "Lake View" : s.kind === "shelter" ? "Rain Shelter" : "Overlook";
      stops.push({ x: s.rects[0]!, z: s.rects[1]!, label: p.name + " " + kind });
    }
  }
  return { islands, lakes, passes, stops };
}

/** Where the road ceases to be a through route. A valley without a
 * crossing keeps a local stretch leading to its first few turnouts. */
export function roadReach(seed: number, k: number): number {
  return served(seed, k) ? passJunction(seed, k) : 3300 + 3800 * hash2(k, 9, seed ^ 0x54524b53);
}

/** Index just after the last station worth showing on the regional map.
 * The road past the last junction stays visible as far as a village or
 * the player's position, even while new village records are streaming in. */
export function regionalEnd(seed: number, road: readonly number[], villages: readonly { k: number; x: number }[] | undefined, player: { x: number; z: number }): number {
  const k = inlandRoadValley(seed, road[1]!);
  let end = roadReach(seed, k);
  if (villages) for (const v of villages) if (v.k === k) end = Math.max(end, v.x + 200);
  if (player.x > end && inlandRoadValley(seed, player.z) === k) end = player.x + 500;
  if (road[0]! >= end) return 0;
  for (let i = 2; i < road.length; i += 2) if (road[i]! >= end) return i + 2;
  return road.length;
}
