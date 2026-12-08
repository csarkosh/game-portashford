/**
 * The shut doors' leaves (`game/forest/cabinGeometry.ts` `leafArrays`, `doorParts.ts`): the static near form draws no leaf for a shut door and still draws the ajar and the gone ones; the moving leaf at rest stands where the static shut
 * leaf stood (within 1 cm); at the full angle it lies in the room, swung inward, clear of the room's things, for every shut-door cabin of the first six worlds; a frame lists one record, and so one leaf, to each shut-door cabin and none to the rest.
 */
import "../../src/terrain.js";
import { describe, expect, it, beforeEach } from "vitest";
import { cabinPlan, type CabinPlan } from "../../src/sim/forest/cabin.js";
import { itemFootprint, roomPlan } from "../../src/sim/forest/cabinRoom.js";
import { cabinArrays, doorHinge, doorMiddle, HINGE_S, LEAF_SET, LEAF_W, leafArrays } from "../../src/game/forest/cabinGeometry.js";
import { DOOR_OPEN_MIN, doorClearAngle, doorCount, doorList, doorsAmong, resetDoorParts } from "../../src/game/forest/doorParts.js";
import { DOORS_MOST, DOOR_OPEN, DOOR_TRIP, resetDoors } from "../../src/game/forest/doorTrip.js";
import { forestItemsNear, type ForestItem } from "../../src/game/forest/placeParts.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const SEED = 20261121;

function find(door: 0 | 1 | 2, count: number): CabinPlan[] {
  const out: CabinPlan[] = [];
  for (let i = 0; i < 40 && out.length < count; i++) for (let j = -40; j < 40 && out.length < count; j++) {
    const p = cabinPlan(SEED, i, j);
    if (p !== null && p.door === door) out.push(p);
  }
  return out;
}

/** A vertex of the world as the cabin's frame has it. */
const local = (p: CabinPlan, x: number, z: number): { s: number; f: number } => ({ s: -p.fz * (x - p.x) + p.fx * (z - p.z), f: p.fx * (x - p.x) + p.fz * (z - p.z) });

describe("the static near form", () => {
  it("draws no leaf for a shut door, and still draws the ajar and the gone ones", () => {
    const leafVertices = (p: CabinPlan): { plane: number; swept: number } => {
      const a = cabinArrays(p, 0).solid as NonNullable<ReturnType<typeof cabinArrays>["solid"]>;
      const hd = p.depth / 2;
      let plane = 0;
      let swept = 0;
      for (let k = 0; k < a.positions.length; k += 3) {
        const l = local(p, a.positions[k] as number, a.positions[k + 2] as number);
        const y = (a.positions[k + 1] as number) - p.floor;
        if (y < 0 || y > 2.0 || Math.abs(l.s) > 0.43) continue;
        if (Math.abs(l.f - (hd - LEAF_SET)) < 2e-3) plane++;
        if (l.f < hd - 0.2 && l.f > hd - 0.7) swept++;
      }
      return { plane, swept };
    };
    for (const p of find(0, 6)) expect(leafVertices(p), `shut ${p.x}`).toEqual({ plane: 0, swept: 0 });
    for (const p of find(2, 4)) expect(leafVertices(p).plane, "gone: its one board").toBeGreaterThan(0);
    for (const p of find(1, 4)) expect(leafVertices(p).swept, "ajar: its leaf in the room").toBeGreaterThan(0);
  });
});

describe("the moving leaf", () => {
  it("at rest stands where the static shut leaf stood, within 1 cm", () => {
    for (const p of find(0, 12)) {
      const a = leafArrays(p);
      const h = doorHinge(p);
      const hd = p.depth / 2;
      const fl = hd - LEAF_SET;
      const bottoms = new Set<number>();
      for (let k = 0; k < a.positions.length; k += 3) {
        const l = local(p, (a.positions[k] as number) + h.x, (a.positions[k + 2] as number) + h.z);
        const y = (a.positions[k + 1] as number) - p.floor;
        expect(Math.abs(l.s), "within the doorway").toBeLessThanOrEqual(LEAF_W / 2 + 0.01);
        expect(l.f).toBeGreaterThanOrEqual(fl - 0.01);
        expect(l.f).toBeLessThanOrEqual(fl + 0.0251 + 0.01);
        expect(y).toBeGreaterThanOrEqual(0.01 - 0.01);
        expect(y).toBeLessThanOrEqual(1.92 + 0.01);
        if (Math.abs(l.f - fl) < 2e-3 && Math.abs(y - 0.01) < 2e-3) bottoms.add(Math.round(l.s * 1e3));
      }
      // The four boards' feet at 0.2075 m apart across 0.83 m.
      for (const s of [-415, -208, 0, 208, 415]) expect([...bottoms].some((b) => Math.abs(b - s) <= 10), `board edge ${s}`).toBe(true);
      // The hinge is on the jamb side the hash says, and the leaf's foot at the origin.
      expect(Math.abs(h.s)).toBeCloseTo(HINGE_S, 12);
      expect(doorMiddle(p).x).toBeCloseTo(p.x + p.fx * hd, 9);
    }
  });

  it("at the full angle lies in the room, swung inward, and clear of the room's things, for every shut-door cabin of six worlds", () => {
    let cabins = 0;
    let lit = 0;
    let smallest = 99;
    for (const seed of ALL_SEEDS.slice(0, 6)) {
      for (let i = 0; i < 16; i++) for (let j = -16; j < 16; j++) {
        const p = cabinPlan(seed, i, j);
        if (p === null || p.door !== 0) continue;
        cabins++;
        if (!p.boarded) lit++;
        const room = roomPlan(seed, i, j, p);
        const max = Math.min(DOOR_OPEN, doorClearAngle(p, room));
        smallest = Math.min(smallest, max);
        expect(max, `cabin ${seed} ${i},${j}`).toBeGreaterThanOrEqual(DOOR_OPEN_MIN);
        const a = leafArrays(p);
        const h = doorHinge(p);
        const hd = p.depth / 2;
        const rects = room.items.map((it) => itemFootprint(it));
        // The turn the frame gives: a quaternion about the vertical axis by `sgn * max`, applied as the engine does (x' = x c + z s, z' = -x s + z c).
        const th = h.sgn * max;
        const c = Math.cos(th);
        const s = Math.sin(th);
        const rect = (ls: number, lf: number): boolean => rects.some((q) => ls > q.s0 && ls < q.s1 && lf > q.f0 && lf < q.f1);
        let deepest = 0;
        for (let k = 0; k < a.positions.length; k += 3) {
          const x = a.positions[k] as number;
          const z = a.positions[k + 2] as number;
          const rx = x * c + z * s;
          const rz = -x * s + z * c;
          const l = local(p, rx + h.x, rz + h.z);
          expect(l.f, "inside the front wall's plane").toBeLessThan(hd);
          expect(Math.abs(l.s), "inside the side walls").toBeLessThan(p.width / 2 - 0.1);
          expect(rect(l.s, l.f), `clear of the room's things at ${l.s.toFixed(2)}, ${l.f.toFixed(2)}`).toBe(false);
          deepest = Math.max(deepest, hd - l.f);
        }
        // Swung inward: its free end is well into the room, not out on the porch.
        expect(deepest).toBeGreaterThan(0.6);
      }
    }
    expect(cabins).toBeGreaterThan(20);
    expect(lit).toBeGreaterThan(5);
    process.stderr.write(`door leaves: ${cabins} shut-door cabins (${lit} lit) in six worlds, smallest full-open angle ${((smallest * 180) / Math.PI).toFixed(1)} degrees\n`);
  }, 120_000);
});

describe("a frame's doors", () => {
  beforeEach(() => {
    resetDoors();
    resetDoorParts();
  });

  it("names one record to each shut-door cabin and none to the rest, and swings the leaf only near, at most DOORS_MOST at once", () => {
    const clock = { t: 100 };
    for (let seed = 0; seed < 1; seed++) {
      let any = 0;
      for (let i = 0; i < 12 && any < 3; i++) for (let j = -12; j < 12 && any < 3; j++) {
        const p = cabinPlan(SEED, i, j);
        if (p === null || p.door !== 0) continue;
        any++;
        const items: ForestItem[] = [];
        forestItemsNear(SEED, p.x, p.z, 230, items);
        const shut = items.filter((it) => it.cabin !== null && it.cabin.door === 0);
        const m = doorMiddle(p);
        const far = { x: m.x + 60, z: m.z };
        const n = doorsAmong(items, far, clock);
        expect(n).toBe(shut.length);
        expect(doorCount()).toBe(n);
        const keys = new Set<number>();
        for (let k = 0; k < n; k++) {
          const r = doorList()[k]!;
          expect(keys.has(r.key), "never two leaves").toBe(false);
          keys.add(r.key);
          expect(r.open).toBe(false);
          expect(r.qy).toBe(0);
          expect(r.qw).toBe(1);
        }
        expect(shut.every((it) => keys.has(it.key)), "never none").toBe(true);
        // The eye at the doorway: this door opens, eased, and the others do not.
        const near = { x: m.x - p.fx * (DOOR_TRIP - 2), z: m.z - p.fz * (DOOR_TRIP - 2) };
        doorsAmong(items, near, clock);
        clock.t += 1.1;
        doorsAmong(items, near, clock);
        const opened = [...Array(doorCount()).keys()].map((k) => doorList()[k]!).filter((r) => r.open);
        expect(opened.length).toBeLessThanOrEqual(DOORS_MOST);
        const mine = opened.find((r) => r.hx === doorHinge(p).x)!;
        expect(mine.share).toBeCloseTo(0.5, 9);
        expect(Math.abs(mine.qy)).toBeGreaterThan(0);
        expect(Math.abs(mine.qy) ** 2 + mine.qw ** 2).toBeCloseTo(1, 9);
        clock.t += 10;
      }
      expect(any).toBeGreaterThan(0);
    }
  });
});
