/** Standalone records, in metres relative to the highway station. +x inland, +z alongshore. */
import { hashSeed, int, next, pick, seededRng, shuffled, weighted } from "../town/rng.js";
import { VH_EDGE, VH_WINDOW } from "../town/villageTuning.js";

export const destinations = ["pier", "cannery", "beach", "wreck", "lookout", "pools", "trail", "cemetery", "museum", "kites", "motel"] as const;
export type Destination = typeof destinations[number];
export type Coast = "inlet" | "dunes" | "shelf";
export type Trade = "bait" | "chowder" | "grange" | "fuel" | "net shed" | "cabins" | "motor inn" | "museum" | "kites" | "motel";
export type Point = { x: number; z: number };
export type Box = Point & { width: number; depth: number };
export type Lot = Box & { use: Trade; key: number; floors: number; face: 1 | -1 };
export type Stop = {
  kind: Destination; parking: Point; end: Point; signs: Point[]; route: Point[]; metres: number;
};
export type Site = {
  coast: Coast; station: number; length: number; shore: number; inland: number;
  lowWater: boolean; sheltered: boolean; forest: boolean; exclusions: readonly Box[];
};
export type Plan = {
  seed: number; window: number; name: string; site: Site; lots: Lot[]; stops: Stop[];
  streets: Box[]; bounds: Box; dressing: number;
};
export type Result = { state: "pending" } | { state: "empty"; reason: string } | { state: "ready"; town: Plan };
const stream = (key: number, tag: number) => seededRng(hashSeed(key, tag));
const keyOf = (seed: number, w: number) => hashSeed(hashSeed(seed, 0x4857544e), w);

/** Fixture terrain only. Real windows have to supply surveyed ground independently. */
export function fixture(seed: number, w = 0, force?: Coast): Site {
  const rng = stream(keyOf(seed, w), 0x53495445);
  const coast = force ?? pick(rng, ["inlet", "dunes", "shelf"] as const);
  return {
    coast, station: w * VH_WINDOW + int(rng, 1500, VH_WINDOW - 1500),
    length: int(rng, coast === "inlet" ? 192 : 164, coast === "shelf" ? 210 : 240),
    shore: coast === "inlet" ? 46 : coast === "dunes" ? 96 : 61,
    inland: coast === "shelf" ? 88 : 105, sheltered: coast === "inlet",
    lowWater: true, forest: coast !== "dunes", exclusions: [],
  };
}
export function overlaps(a: Box, b: Box, clearance = 0): boolean {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + clearance &&
    Math.abs(a.z - b.z) < (a.depth + b.depth) / 2 + clearance;
}
// Supply the sampled terrain for this window. The preview's synthetic
// coastline stays outside the simulation and never enters the saved plan.
export type Ground = (site:Site,x:number,z:number)=>number;
const deck = (kind: Destination) => kind === "pier" || kind === "cannery";
export function elevation(ground: Ground, t: Plan, x: number, z: number): number {
  for (const s of t.stops) {
    if (deck(s.kind) && Math.abs(z - s.end.z) <= 2 && x >= s.end.x - 2 && x <= -t.site.shore + 2) return 2.1;
  }
  return ground(t.site, x, z);
}
export function walkable(ground: Ground, t: Plan, x: number, z: number, radius = 0.38): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z) || x<t.bounds.x-t.bounds.width/2 || Math.abs(z) > t.site.length / 2 + 150 || x > t.site.inland) return false;
  const y=elevation(ground,t,x,z);
  if (!Number.isFinite(y) || y < 0.12) return false;
  const p = { x, z, width: radius * 2, depth: radius * 2 };
  return !t.lots.some(l => overlaps(l, p)) && !t.site.exclusions.some(e => overlaps(e, p));
}
function stop(kind: Destination, z: number, site: Site): Stop {
  const inland = kind === "trail" || kind === "cemetery" || kind === "museum" || kind === "motel" || kind === "kites";
  const x = kind === "pier" ? -site.shore - 64 : kind === "cannery" ? -site.shore - 12 :
    kind === "trail" || kind === "cemetery" ? site.inland - 18 : inland ? 37 :
    kind === "lookout" ? -site.shore + 13 : -site.shore + 5;
  const side = inland ? 1 : -1;
  const parking = { x: side * 11, z: z - 10 };
  const end = { x, z };
  const route = [parking, { x: side * 11, z }, end];
  return { kind, parking, end, route, metres: 10 + Math.abs(x - parking.x),
    signs: [-1, 1].map(d => ({ x: side * 6.7, z: z + 112 * d })) };
}
function clear(ground: Ground, t: Plan, s: Stop): boolean {
  for (let i = 1; i < s.route.length; i++) {
    const a = s.route[i - 1]!, b = s.route[i]!;
    const n = Math.max(1, Math.round((Math.abs(b.x - a.x) + Math.abs(b.z - a.z)) * 2));
    let y = elevation(ground, t, a.x, a.z);
    for (let k = 0; k <= n; k++) {
      const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n;
      const h = elevation(ground, t, x, z);
      if (!walkable(ground, t, x, z, 0.9) || Math.abs(h - y) > 0.11) return false;
      y = h;
    }
  }
  return true;
}
function layout(t: Plan, key: number): void {
  const { site, lots } = t;
  const row = stream(key, 0x524f5720);
  const trade = shuffled(stream(key, 0x53484f50), [
    "chowder", site.coast === "inlet" ? "bait" : "cabins", "grange", "fuel",
    "motor inn", site.coast === "dunes" ? "cabins" : "net shed",
  ] as const);
  function add(use: Trade, x: number, z: number, width: number, depth: number) {
    const id = hashSeed(key, Math.round(z * 100) + (x < 0 ? 50000 : 0));
    lots.push({ use, x, z, width, depth, key: id, face: x > 0 ? -1 : 1,
      floors: use === "motor inn" || (use === "chowder" && (id & 1) === 1) ? 2 : 1 });
  }
  const stopB = t.stops[1]!;
  const use = stopB.kind;
  if (use === "motel" || use === "museum" || use === "kites") add(use, 29, stopB.end.z + 12, 10, 16);
  // The middle of each block is reserved for the cross street and the view to the water.
  for (const direction of [-1, 1]) {
    let z = 8;
    const limit = site.length / 2;
    while (z + 10 <= limit) {
      const depth = int(row, 9, 15);
      const at = direction * (z + depth / 2);
      const x = int(row, 20, 23);
      const candidate = { x, z: at, width: 9, depth };
      if (z + depth <= limit && !lots.some(l => overlaps(l, candidate, 2)) &&
          !t.stops.some(s => s.end.x > 0 && Math.abs(at - s.end.z) < depth / 2 + 5)) {
        add(trade.shift() ?? (site.coast === "inlet" ? "net shed" : "cabins"), x, at, 9, depth);
      }
      z += depth + int(row, 2, 5);
    }
  }
  if (site.coast !== "shelf") {
    for (const sign of [-1, 1]) {
      const z = sign * (site.length / 2 - 14);
      add(site.coast === "inlet" ? "net shed" : "cabins", -22, z, 10, 16);
    }
  }
}
/** Null means no suitable terrace. Missing tables are retryable, even for negative windows. */
export function planHighwayTown(ground: Ground, seed: number, w: number, site: Site | null | undefined): Result {
  if (site === undefined) return { state: "pending" };
  const empty = (reason: string): Result => ({ state: "empty", reason });
  if (site === null) return empty("no terrace");
  const centre = site.station - w * VH_WINDOW;
  if (!(site.length >= 150 && site.length <= 260 && site.shore >= 40 && site.inland >= 50 &&
      Math.min(centre, VH_WINDOW - centre) >= VH_EDGE)) return empty("extent");
  if (site.coast === "inlet" && !site.sheltered) return empty("exposure");
  const key = keyOf(seed, w);
  const choices = stream(key, 0x504f4921);
  const first: Destination[] = site.coast === "inlet" ? ["pier", "cannery"] :
    site.coast === "dunes" ? ["beach", "wreck"] : site.lowWater ? ["lookout", "pools"] : ["lookout"];
  const second: Destination[] = ["museum", "motel"];
  if (site.coast === "dunes") second.push("kites");
  if (site.forest && site.inland >= 75) second.push("trail", "cemetery");
  const names = stream(key, 0x4e414d45);
  const name = pick(names, ["Alder", "Sitka", "Silt", "Heron", "Tern", "Otter", "Spar", "Larch"]) +
    (site.coast === "inlet" ? " Landing" : site.coast === "dunes" ? " Beach" : " Point");
  const pairs: [readonly [Destination, Destination], number][] = [];
  for (const a of first) for (const b of second) pairs.push([[a, b], (a === first[0] ? 4 : 2) * (b === "kites" || b === "trail" ? 2 : 1)]);
  const turn = next(choices) < 0.5 ? 1 : -1;
  while (pairs.length) {
    const pair = weighted(choices, pairs);
    pairs.splice(pairs.findIndex(p => p[0] === pair), 1);
    for (const sign of [turn, -turn]) {
      const stops = [stop(pair[0], 0, site), stop(pair[1], sign * 42, site)];
      const streets: Box[] = [{ x: 0, z: 0, width: 10, depth: site.length + 340 },
        { x: 11, z: 0, width: 6, depth: site.length }];
      for (const s of stops) {
        const end = s.end.x < 0 ? -Math.min(36, site.shore - 6) : 32;
        streets.push({ x: end / 2, z: s.end.z, width: Math.abs(end), depth: 7 });
        streets.push({ ...s.parking, width: 8, depth: 14 });
      }
      if (site.coast === "inlet") streets.push({ x: -35, z: 0, width: 6, depth: 96 });
      const minX = stops[0]!.end.x - 16;
      const town: Plan = { seed, window: w, name, site, stops, streets, lots: [], dressing: hashSeed(key, 0x59415244),
        bounds: { x: (site.inland + minX) / 2, z: 0, width: site.inland - minX, depth: site.length + 340 } };
      layout(town, key);
      if (town.lots.length < 6 || site.exclusions.some(e => town.lots.some(l => overlaps(l, e, 2)) ||
          streets.some(s => overlaps(s, e)) || stops.some(s => s.signs.some(p => overlaps(e, { ...p, width: 4, depth: 1 }))))) continue;
      if (stops.every(s => clear(ground, town, s))) return { state: "ready", town };
    }
  }
  return empty("no reachable pair");
}
