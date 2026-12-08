/**
 * The kinds of valley stop (`sim/valleyStops/record.ts`): a record is a pure function of (seed, valley, cell) for every kind, the kinds' shares over seeds 20261121, 1 and 7 (valleys -2 to 2, cells 1 to 9), a picnic ground (its
 * apron on the lot's plane to 2 cm, its tables inside it and clear of everything, solid to a car that can still drive on and off the lot), a river trail (its lot on the river's side, its path on the ground within the limits,
 * its far bench dry and knocked by its id, the mask shut along the path and open 3 m off it, the ground unchanged to the bit past the lot's blend).
 */
import "../../src/terrain.js";
import { inlandRoadAt, riverProfileAt, valleyGroundAt } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt, terrainVariant } from "@csarkosh/engine/sim/terrain";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { VALLEY_SPACING } from "@csarkosh/engine/sim/valleys";
import { describe, expect, it } from "vitest";
import { CAR_RADIUS, driveCar, type CarWorld } from "../../src/sim/car/body.js";
import type { Car, CarControls } from "../../src/sim/car/types.js";
import { setValleyStopHooks } from "../../src/sim/town/valleyStopHooks.js";
import { VALLEY_STOP_GEN, VS_APRON_A0, VS_APRON_A1, VS_APRON_DEEP, VS_BLEND, VS_DEPTH, VS_PATH_CLIMB, VS_PATH_DROP, VS_PATH_MAX, VS_PATH_MIN, VS_PATH_TREE_RAMP, VS_PATH_TREE_SHUT, VS_TABLES } from "../../src/sim/town/valleyStopTuning.js";
import { registerValleyStopHooks } from "../../src/sim/valleyStops/hooks.js";
import { dropTurnouts, turnoutAt } from "../../src/sim/valleyStops/lookup.js";
import { ITEM_BENCH, ITEM_FAR_BENCH, ITEM_STRIDE, KIND_PICNIC, KIND_TRAIL, KIND_TURNOUT, LOT_ITEMS, MAX_ITEMS, TABLE_STRIDE, turnoutId, turnoutPlaneAt, turnoutZ, type Turnout } from "../../src/sim/valleyStops/record.js";
import { turnoutKnock, turnoutTouching } from "../../src/sim/valleyStops/things.js";
import { groundOf, worldFor } from "../townWorld/world.js";
import { SEEDS } from "./worlds.js";

const KS = [-2, -1, 0, 1, 2] as const;
const CS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

function stops(seed: number): Turnout[] {
  const out: Turnout[] = [];
  for (const k of KS) for (const c of CS) {
    const t = turnoutAt(seed, k, c);
    if (t !== null) out.push(t);
  }
  return out;
}

const ofKind = (seed: number, kind: number): Turnout[] => stops(seed).filter((t) => t.kind === kind);

/** Everything a record holds, as numbers and text, for comparing two makings. */
function dump(t: Turnout): string {
  return JSON.stringify([t.kind, t.k, t.c, t.side, t.x0, t.name, t.cut, t.fill, t.itemCount, t.tableCount, t.pathN, t.pathLen, t.markerX, t.markerZ, t.xLo, t.xHi, t.zLo, t.zHi, t.pxLo, t.pxHi, t.pzLo, t.pzHi,
    Array.from(t.items), Array.from(t.tables), Array.from(t.apron), Array.from(t.corners), Array.from(t.px), Array.from(t.pz), Array.from(t.cz), Array.from(t.g)]);
}

/** The frame of a world point: a metres along from the lot's upstream end, b out from the bed's edge on the lot's side. */
function frame(t: Turnout, x: number, z: number): { a: number; b: number } {
  const r = inlandRoadAt(t.seed, t.k, x) as NonNullable<ReturnType<typeof inlandRoadAt>>;
  return { a: x - t.x0, b: (t.side * (z - r.centreZ)) / Math.sqrt(1 + r.centreDz * r.centreDz) - ROAD_BED_HALF };
}

type Box = { x: number; z: number; ux: number; uz: number; hu: number; hv: number };

function tableBox(t: Turnout, n: number): Box {
  const o = n * TABLE_STRIDE;
  return { x: t.tables[o] as number, z: t.tables[o + 1] as number, ux: t.tables[o + 2] as number, uz: t.tables[o + 3] as number, hu: t.tables[o + 4] as number, hv: t.tables[o + 5] as number };
}

function itemBox(t: Turnout, n: number): Box {
  const o = n * ITEM_STRIDE;
  const round = t.items[o + 1] === 1;
  return { x: t.items[o + 2] as number, z: t.items[o + 3] as number, ux: round ? 1 : (t.items[o + 6] as number), uz: round ? 0 : (t.items[o + 7] as number), hu: t.items[o + 8] as number, hv: t.items[o + 9] as number };
}

function corners(b: Box): [number, number][] {
  const out: [number, number][] = [];
  for (const [su, sv] of [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const) out.push([b.x + su * b.hu * b.ux + sv * b.hv * b.uz, b.z + su * b.hu * b.uz - sv * b.hv * b.ux]);
  return out;
}

/** Whether two boxes overlap (separating axes), grown by `gap` each. */
function overlap(p: Box, q: Box, gap: number): boolean {
  for (const [ax, az] of [[p.ux, p.uz], [p.uz, -p.ux], [q.ux, q.uz], [q.uz, -q.ux]] as const) {
    let pl = Infinity;
    let ph = -Infinity;
    let ql = Infinity;
    let qh = -Infinity;
    for (const [x, z] of corners(p)) {
      const d = x * ax + z * az;
      pl = Math.min(pl, d);
      ph = Math.max(ph, d);
    }
    for (const [x, z] of corners(q)) {
      const d = x * ax + z * az;
      ql = Math.min(ql, d);
      qh = Math.max(qh, d);
    }
    if (ph + gap <= ql || qh + gap <= pl) return false;
  }
  return true;
}

function natural(seed: number, x: number, z: number): { h: number; dx: number; dz: number } {
  setValleyStopHooks(null);
  try {
    return elevationSampleAt(seed, x, z);
  } finally {
    registerValleyStopHooks();
  }
}

function maskAt(seed: number, x: number, z: number): { tree: number; clutter: number } {
  const m = terrainVariant("olympic")?.featureMask;
  return (m as unknown as (s: number, x: number, z: number) => { tree: number; clutter: number })(seed, x, z);
}

describe("the kinds of stop", () => {
  it("are a pure function of (seed, valley, cell): the same dropped and made again, and made backwards, for every kind", () => {
    for (const seed of SEEDS) {
      const first = new Map<string, string>();
      for (const k of KS) for (const c of CS) first.set(`${k}:${c}`, ((): string => { const t = turnoutAt(seed, k, c); return t === null ? "none" : dump(t); })());
      dropTurnouts();
      for (let i = KS.length - 1; i >= 0; i--) for (let j = CS.length - 1; j >= 0; j--) {
        const k = KS[i] as number;
        const c = CS[j] as number;
        const t = turnoutAt(seed, k, c);
        expect(t === null ? "none" : dump(t), `seed ${seed} k ${k} c ${c}`).toBe(first.get(`${k}:${c}`));
      }
      dropTurnouts();
      for (const k of KS) for (const c of CS) {
        const t = turnoutAt(seed, k, c);
        expect(t === null ? "none" : dump(t)).toBe(first.get(`${k}:${c}`));
      }
    }
    expect(VALLEY_STOP_GEN).toBe(3);
  });

  it("share the cells out: about a quarter picnic grounds, a good number of river trails, the rest turnouts; the census is printed", () => {
    const counts = [0, 0, 0];
    let cells = 0;
    const lens: number[] = [];
    for (const seed of SEEDS) {
      const mine = [0, 0, 0];
      for (const t of stops(seed)) {
        counts[t.kind] = (counts[t.kind] as number) + 1;
        mine[t.kind] = (mine[t.kind] as number) + 1;
        if (t.kind === KIND_TRAIL) lens.push(t.pathLen);
      }
      cells += KS.length * CS.length;
      console.info(`seed ${seed}: turnout ${mine[0]}, picnic ${mine[1]}, trail ${mine[2]} of ${KS.length * CS.length} cells`);
    }
    lens.sort((a, b) => a - b);
    console.info(`all: turnout ${counts[0]}, picnic ${counts[1]}, trail ${counts[2]} of ${cells}; trail paths min ${lens[0]?.toFixed(1)} median ${lens[lens.length >> 1]?.toFixed(1)} max ${lens[lens.length - 1]?.toFixed(1)}`);
    expect((counts[KIND_PICNIC] as number) / cells).toBeGreaterThan(0.15);
    expect((counts[KIND_PICNIC] as number) / cells).toBeLessThan(0.35);
    expect((counts[KIND_TRAIL] as number) / cells).toBeGreaterThan(0.05);
    expect((counts[KIND_TURNOUT] as number) / cells).toBeGreaterThan(0.4);
    expect(lens.length).toBeGreaterThan(8);
    for (const l of lens) {
      expect(l).toBeGreaterThanOrEqual(VS_PATH_MIN);
      expect(l).toBeLessThanOrEqual(VS_PATH_MAX);
    }
  });
});

describe("a picnic ground", () => {
  const SEED = SEEDS[0] as number;
  const grounds = SEEDS.flatMap((s) => ofKind(s, KIND_PICNIC));

  it("has an apron on the lot's plane to 2 cm, three tables inside it clear of the bench, the bin, the sign and each other, and the lot's three things", () => {
    expect(grounds.length).toBeGreaterThan(10);
    for (const t of grounds) {
      expect(t.itemCount).toBe(LOT_ITEMS);
      expect(t.tableCount).toBe(VS_TABLES);
      expect(t.pathN).toBe(0);
      for (let i = 0; i <= 6; i++) for (let j = 0; j <= 4; j++) {
        const a = VS_APRON_A0 + ((VS_APRON_A1 - VS_APRON_A0) * i) / 6;
        const b = VS_DEPTH + (VS_APRON_DEEP * j) / 4;
        const x = t.x0 + a;
        const z = turnoutZ(t, a, b);
        const h = elevationSampleAt(t.seed, x, z).h;
        expect(Math.abs(h - turnoutPlaneAt(t, x)), `${t.name} apron at a ${a}, b ${b}`).toBeLessThan(0.02);
      }
      for (let n = 0; n < VS_TABLES; n++) {
        const box = tableBox(t, n);
        expect(Math.hypot(box.ux, box.uz)).toBeCloseTo(1, 9);
        // Long axis roughly along the road.
        expect(Math.abs(box.ux)).toBeGreaterThan(0.9);
        for (const [x, z] of corners(box)) {
          const f = frame(t, x, z);
          expect(f.a, `${t.name} table ${n} corner a`).toBeGreaterThan(VS_APRON_A0);
          expect(f.a).toBeLessThan(VS_APRON_A1);
          expect(f.b).toBeGreaterThan(VS_DEPTH);
          expect(f.b).toBeLessThan(VS_DEPTH + VS_APRON_DEEP);
        }
        for (let m = 0; m < LOT_ITEMS; m++) expect(overlap(box, itemBox(t, m), 0.5), `${t.name} table ${n} item ${m}`).toBe(false);
        for (let m = n + 1; m < VS_TABLES; m++) expect(overlap(box, tableBox(t, m), 1), `${t.name} tables ${n} ${m}`).toBe(false);
      }
      // The apron's corners are the rectangle's.
      expect(frame(t, t.apron[0] as number, t.apron[1] as number).b).toBeCloseTo(VS_DEPTH, 1);
      expect(frame(t, t.apron[4] as number, t.apron[5] as number).b).toBeCloseTo(VS_DEPTH + VS_APRON_DEEP, 1);
    }
  });

  it("shuts the mask over the apron and its tables, and leaves the surface as it is (no gravel on the grass)", async () => {
    const { valleyStopSurfaceAt } = await import("../../src/sim/valleyStops/ground.js");
    for (const t of grounds.slice(0, 6)) {
      for (const [a, b] of [[16, 17.5], [8, 17], [24, 18], [5, 14], [27, 21]] as const) {
        const x = t.x0 + a;
        const z = turnoutZ(t, a, b);
        expect(maskAt(t.seed, x, z).tree, `${t.name} tree at ${a}, ${b}`).toBe(0);
        expect(maskAt(t.seed, x, z).clutter).toBe(0);
        expect(valleyStopSurfaceAt(t.seed, x, z)).toBe(false);
      }
    }
  });

  const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };
  const world: CarWorld = worldFor(SEED);

  function carAt(x: number, z: number, hx: number, hz: number, speed: number): Car {
    return { id: 1, x, y: groundOf(worldFor(SEED)).heightAt(x, z), z, hx, hz, speed, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0, controls: { ...none }, lights: false, owed: 0, seats: [0, 0, 0, 0] };
  }

  it("stops a car that drives into a table, as a wall: its hull is never inside the box", () => {
    const mine = ofKind(SEED, KIND_PICNIC).concat(ofKind(1, KIND_PICNIC).slice(0, 0));
    expect(mine.length).toBeGreaterThan(3);
    for (const t of mine.slice(0, 4)) {
      const box = tableBox(t, 0);
      // From the lot, straight across at the table's middle, toward the apron: the road's across direction on the lot's side.
      const hx = 0;
      const hz = t.side;
      const car = carAt(box.x, box.z - t.side * 12, hx, hz, 6);
      let nearest = Infinity;
      let ticks = 0;
      for (; ticks < 500; ticks++) {
        driveCar(world, car, { ...none, throttle: Math.hypot(car.speed, car.slip) < 6 ? 1 : 0, turn: 0 });
        for (const along of [-1.4, 0, 1.4]) {
          const cx = car.x + car.hx * along;
          const cz = car.z + car.hz * along;
          const dx = cx - box.x;
          const dz = cz - box.z;
          const lu = Math.abs(dx * box.ux + dz * box.uz);
          const lv = Math.abs(dx * box.uz - dz * box.ux);
          const eu = Math.max(lu - box.hu, 0);
          const ev = Math.max(lv - box.hv, 0);
          nearest = Math.min(nearest, Math.hypot(eu, ev));
        }
      }
      expect(nearest, `${t.name}: the nearest a hull's circle came`).toBeGreaterThan(CAR_RADIUS - 0.05);
      // It was held on the road's side of the table.
      expect((car.z - box.z) * t.side, `${t.name}: stopped short of the table`).toBeLessThan(0);
      expect(Math.abs(car.speed)).toBeLessThan(1);
    }
  });

  it("can still be driven onto, over and off its lot (nothing but the tables stands in it)", () => {
    for (const t of ofKind(SEED, KIND_PICNIC).slice(0, 2)) {
      const at = (a: number, b: number): [number, number] => [t.x0 + a, turnoutZ(t, a, b)];
      const r = inlandRoadAt(SEED, t.k, t.x0 - 28) as NonNullable<ReturnType<typeof inlandRoadAt>>;
      const len = Math.sqrt(1 + r.centreDz * r.centreDz);
      const [x0, z0] = at(-28, -ROAD_BED_HALF + 2.5);
      const car = carAt(x0, z0, 1 / len, r.centreDz / len, 6);
      const steerTo = (tx: number, tz: number): number => {
        const dx = tx - car.x;
        const dz = tz - car.z;
        return Math.max(-1, Math.min(1, (3 * (dx * car.hz - dz * car.hx)) / Math.hypot(dx, dz)));
      };
      const driveTo = (tx: number, tz: number, speed: number, near: number): boolean => {
        for (let i = 0; i < 900; i++) {
          if (Math.hypot(car.x - tx, car.z - tz) < near) return true;
          driveCar(world, car, { ...none, throttle: Math.hypot(car.speed, car.slip) < speed ? 1 : 0, turn: steerTo(tx, tz) });
        }
        return Math.hypot(car.x - tx, car.z - tz) < near;
      };
      expect(driveTo(...at(6, 0.8), 6, 2.5), `${t.name}: the lot's mouth`).toBe(true);
      expect(driveTo(...at(17, 5), 5, 2), `${t.name}: the lot's middle`).toBe(true);
      expect(driveTo(...at(30, 1), 5, 2), `${t.name}: the lot's far end`).toBe(true);
      expect(driveTo(...at(44, -ROAD_BED_HALF + 2.5), 5, 2.5), `${t.name}: back on the road`).toBe(true);
    }
  }, 120_000);
});

describe("a river trail", () => {
  const trails = SEEDS.flatMap((s) => ofKind(s, KIND_TRAIL));

  it("is on the river's side of the road, with a path of nodes on the ground that keeps its limits and ends above the water short of it", () => {
    expect(trails.length).toBeGreaterThan(8);
    for (const t of trails) {
      const seed = t.seed;
      const mid = riverProfileAt(seed, t.k, t.x0 + 16) as NonNullable<ReturnType<typeof riverProfileAt>>;
      const road = inlandRoadAt(seed, t.k, t.x0 + 16) as NonNullable<ReturnType<typeof inlandRoadAt>>;
      expect(Math.sign(mid.zc - road.centreZ), `${t.name}: the river's side`).toBe(t.side);
      expect(t.itemCount).toBe(MAX_ITEMS);
      expect(t.pathN).toBeGreaterThan(30);
      expect(t.px.length).toBe(t.pathN);
      expect(t.pz.length).toBe(t.pathN);
      expect(t.pathLen).toBeGreaterThanOrEqual(VS_PATH_MIN);
      expect(t.pathLen).toBeLessThanOrEqual(VS_PATH_MAX);
      let length = 0;
      let prev = Number.NaN;
      for (let i = 0; i < t.pathN; i++) {
        const x = t.px[i] as number;
        const z = t.pz[i] as number;
        const h = valleyGroundAt(seed, x, z).h;
        const level = (riverProfileAt(seed, t.k, x) as NonNullable<ReturnType<typeof riverProfileAt>>).level;
        expect(h, `${t.name} node ${i} over the water`).toBeGreaterThan(level + 0.3);
        if (i > 0) {
          const step = Math.hypot(x - (t.px[i - 1] as number), z - (t.pz[i - 1] as number));
          length += step;
          if (i < t.pathN - 1) expect(step).toBeCloseTo(2, 6);
          else expect(step).toBeLessThanOrEqual(2 + 1e-9);
          expect(h - prev, `${t.name} node ${i} climb`).toBeLessThanOrEqual(VS_PATH_CLIMB);
          expect(prev - h, `${t.name} node ${i} drop`).toBeLessThanOrEqual(VS_PATH_DROP);
          // Across z one way (the lot's side).
          expect(((z - (t.pz[i - 1] as number)) * t.side)).toBeGreaterThan(0);
        }
        prev = h;
        // Never in the road's bed, never out of the valley's strip.
        const r = inlandRoadAt(seed, t.k, x) as NonNullable<ReturnType<typeof inlandRoadAt>>;
        const u = (t.side * (z - r.centreZ)) / Math.sqrt(1 + r.centreDz * r.centreDz);
        expect(u, `${t.name} node ${i} past the bed`).toBeGreaterThan(ROAD_BED_HALF + 1);
        expect(Math.round(z / VALLEY_SPACING) + 0).toBe(t.k);
      }
      expect(length).toBeCloseTo(t.pathLen, 6);
      // The water: along the last heading the ground goes under the level + 0.3 within 12 m, and not within 1 m.
      const hx = (t.px[t.pathN - 1] as number) - (t.px[t.pathN - 2] as number);
      const hz = (t.pz[t.pathN - 1] as number) - (t.pz[t.pathN - 2] as number);
      const hl = Math.hypot(hx, hz);
      let wet = -1;
      for (let d = 0.5; d <= 12; d += 0.5) {
        const x = (t.px[t.pathN - 1] as number) + (hx / hl) * d;
        const z = (t.pz[t.pathN - 1] as number) + (hz / hl) * d;
        const river = riverProfileAt(seed, t.k, x);
        if (river !== null && valleyGroundAt(seed, x, z).h <= river.level + 0.3) {
          wet = d;
          break;
        }
      }
      expect(wet, `${t.name}: the water ahead of the path's end`).toBeGreaterThan(0.9);
    }
  });

  it("has a marker at the lot's back, and a far bench on dry ground that a car knocks, by its id", () => {
    for (const t of trails) {
      const f = frame(t, t.markerX, t.markerZ);
      expect(f.b, "the marker is on the lot's back").toBeLessThan(VS_DEPTH);
      expect(f.b).toBeGreaterThan(VS_DEPTH - 3);
      expect(Math.hypot(t.markerX - (t.px[0] as number), t.markerZ - (t.pz[0] as number))).toBeLessThan(4);
      const o = ITEM_FAR_BENCH * ITEM_STRIDE;
      expect(t.items[o]).toBe(turnoutId(t.k, t.c, 3));
      expect(t.items[o + 1]).toBe(ITEM_BENCH);
      const box = itemBox(t, ITEM_FAR_BENCH);
      const level = (riverProfileAt(t.seed, t.k, box.x) as NonNullable<ReturnType<typeof riverProfileAt>>).level;
      for (const [x, z] of corners(box)) expect(valleyGroundAt(t.seed, x, z).h, `${t.name}: the far bench's corner`).toBeGreaterThan(level + 0.3);
      // It faces the river: the path's own heading.
      const hx = t.items[o + 4] as number;
      const hz = t.items[o + 5] as number;
      expect(Math.sign(hz)).toBe(t.side);
      // A car driven at it from behind is slowed and `touching` names it.
      const car: Car = { id: 1, x: box.x - hx * 0.3, y: 0, z: box.z - hz * 0.3, hx, hz, speed: 5, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0, controls: { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false }, lights: false, owed: 0, seats: [0, 0, 0, 0] };
      const hits = turnoutKnock(t.seed, car, box.x - hx * 3, box.z - hz * 3, hx, hz);
      expect(hits).toBeGreaterThan(0);
      expect(car.speed).toBeLessThan(5);
      let named = 0;
      turnoutTouching(t.seed, car.x, car.z, hx, hz, (k) => {
        if (k.id === turnoutId(t.k, t.c, 3)) named++;
      });
      expect(named).toBe(1);
    }
  });

  it("shuts the mask along the path (trees within 1.2 m, cover within 0.6 m), opens it 3 m off it, and leaves the ground as it was to the bit past the lot's blend", () => {
    let shut = 0;
    let open = 0;
    let ground = 0;
    for (const t of trails) {
      for (let i = 8; i < t.pathN; i += 5) {
        const x = t.px[i] as number;
        const z = t.pz[i] as number;
        const m = maskAt(t.seed, x, z);
        expect(m.tree, `${t.name} node ${i} tree`).toBe(0);
        expect(m.clutter, `${t.name} node ${i} cover`).toBe(0);
        shut++;
        // 3.2 m off the path across the way it runs (the segment's normal), the mask is the world's own.
        const dx = (t.px[i + 1 < t.pathN ? i + 1 : i] as number) - (t.px[i - 1] as number);
        const dz = (t.pz[i + 1 < t.pathN ? i + 1 : i] as number) - (t.pz[i - 1] as number);
        const len = Math.hypot(dx, dz);
        for (const s of [-1, 1]) {
          const ox = x - (s * 3.2 * dz) / len;
          const oz = z + (s * 3.2 * dx) / len;
          // 3.2 from the node's tangent line: the polyline may bend nearer to it by the sway's small curve, so the distance to the path itself is found.
          let nearest = Infinity;
          for (let j = 0; j + 1 < t.pathN; j++) {
            const ax = t.px[j] as number;
            const az = t.pz[j] as number;
            const ex = (t.px[j + 1] as number) - ax;
            const ez = (t.pz[j + 1] as number) - az;
            const u = Math.max(0, Math.min(1, ((ox - ax) * ex + (oz - az) * ez) / (ex * ex + ez * ez)));
            nearest = Math.min(nearest, Math.hypot(ox - ax - u * ex, oz - az - u * ez));
          }
          if (nearest < VS_PATH_TREE_SHUT + VS_PATH_TREE_RAMP + 0.01) continue;
          setValleyStopHooks(null);
          const bare = maskAt(t.seed, ox, oz);
          registerValleyStopHooks();
          expect(maskAt(t.seed, ox, oz), `${t.name} node ${i} off the path`).toEqual(bare);
          open++;
        }
        // The ground at the node and a metre either side of it: not the lot's blend (8 nodes out is 16 m past the lot's back edge).
        for (const [gx, gz] of [[x, z], [x + 1, z], [x - 1, z]] as const) {
          expect(elevationSampleAt(t.seed, gx, gz), `${t.name} node ${i} ground`).toEqual(natural(t.seed, gx, gz));
          ground++;
        }
      }
    }
    expect(shut).toBeGreaterThan(40);
    expect(open).toBeGreaterThan(40);
    expect(ground).toBeGreaterThan(100);
    expect(VS_BLEND).toBeLessThan(16);
  });
});
