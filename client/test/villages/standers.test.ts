/**
 * The people who stand outside a village's shops (`game/town/villageStanders.ts`): a pure choice by village and hour, at most two in a village, sparse, none at a shut shop, beside the door and off the road, the gravel and the
 * buildings, on the plane the apron is graded to, and none of them drinks, smokes, leans or sits. The pool of spares that draws them poses and withdraws them without moving one that is drawn.
 */
import "../../src/terrain.js";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { describe, expect, it } from "vitest";
import { isOpen } from "../../src/game/town/hours.js";
import {
  BODY, DOOR_CENTRE, MORNING_END, STAND_CLIPS, STAND_MAX, STAND_OUT, createVillageStanders, shopsOf, standersOf, type Stander,
} from "../../src/game/town/villageStanders.js";
import { forgetWarmed, warmSlices } from "../../src/game/town/villageWarm.js";
import { villageHoursOf } from "../../src/game/town/villagePeople.js";
import { RECT_BUILDING, RECT_PARKING, RECT_STRIDE, highwayCentreAt, SITE_HIGHWAY, villageCentreAt, villagePlaneAt, KIND_CAFE, KIND_BAR, type Village } from "../../src/sim/villages/record.js";
import { villageRoomOf, VILLAGE_PLACE } from "../../src/sim/inside/villageRooms.js";
import { B_ID, BUILDING_STRIDE } from "../../src/sim/villages/record.js";
import { fixtures } from "./highwayCensus.js";
import { SEEDS, villagesOf } from "./census.js";
import { elkhorn, SEED } from "./drawn.js";
import { pointGap, type Rect } from "./geom.js";

const all = (): { seed: number; v: Village }[] => [
  ...SEEDS.flatMap((seed) => villagesOf(seed).map((v) => ({ seed, v }))),
  ...fixtures().map(({ seed, v }) => ({ seed, v })),
];
const QUARTERS = Array.from({ length: 96 }, (_, i) => i / 4);
const copy = (l: readonly Stander[]): string => JSON.stringify(l.map((s) => ({ ...s, village: s.village.k })));

describe("the standers' choice", () => {
  it("is the same for the same village and hour, whatever was asked between", () => {
    for (const { v } of all()) {
      const a = copy(standersOf(v, 9.3));
      standersOf(v, 15);
      expect(copy(standersOf(v, 9.3))).toBe(a);
      expect(copy(standersOf(v, 9.3 + 24))).toBe(a);
    }
  });

  it("never puts more than two in a village, and is sparse: the measured mean over village-hours", () => {
    let hours = 0;
    let people = 0;
    let none = 0;
    let most = 0;
    let pairs = 0;
    for (const { v } of all()) {
      for (let h = 0; h < 24; h++) {
        const n = standersOf(v, h + 0.5).length;
        expect(n).toBeLessThanOrEqual(STAND_MAX);
        hours++;
        people += n;
        if (n === 0) none++;
        if (n === 2) pairs++;
        most = Math.max(most, n);
      }
      for (const h of QUARTERS) expect(standersOf(v, h).length).toBeLessThanOrEqual(STAND_MAX);
    }
    console.log(`standers per village-hour: mean ${(people / hours).toFixed(3)}, max ${most}, nobody ${(100 * none / hours).toFixed(1)} %, two ${(100 * pairs / hours).toFixed(1)} % over ${hours} village-hours`);
    expect(people / hours).toBeLessThan(0.6);
    expect(none / hours).toBeGreaterThan(0.6);
  });

  it("has nobody outside a shut shop, and its hours are the room's own", () => {
    for (const { seed, v } of all()) {
      for (const shop of shopsOf(v)) {
        const room = villageRoomOf(seed, VILLAGE_PLACE + (v.buildings[shop.index * BUILDING_STRIDE + B_ID] as number));
        if (room !== undefined) expect(villageHoursOf(seed, room)).toEqual(shop.hours);
      }
      for (const h of QUARTERS) {
        for (const s of standersOf(v, h)) {
          const shop = shopsOf(v).find((q) => q.index === s.building);
          expect(shop && isOpen(shop.hours, h), `${v.name} ${h}`).toBe(true);
        }
      }
    }
  });

  it("stands beside the door, 0.8 to 1.6 m out, clear of every building, strip of gravel and the road, on the village's plane, facing the street", () => {
    let seen = 0;
    for (const { v } of all()) {
      const rects: { kind: number; r: Rect }[] = [];
      for (let i = 0; i < v.rectCount; i++) {
        const o = i * RECT_STRIDE;
        rects.push({ kind: v.rects[o + 6] as number, r: { cx: v.rects[o] as number, cz: v.rects[o + 1] as number, ux: v.rects[o + 2] as number, uz: v.rects[o + 3] as number, hu: v.rects[o + 4] as number, hv: v.rects[o + 5] as number } });
      }
      for (const h of QUARTERS) {
        for (const s of standersOf(v, h)) {
          seen++;
          const shop = shopsOf(v).find((q) => q.index === s.building) as ReturnType<typeof shopsOf>[number];
          const along = (s.x - shop.ox) * shop.tx + (s.z - shop.oz) * shop.tz;
          const out = (s.x - shop.ox) * shop.nx + (s.z - shop.oz) * shop.nz;
          expect(Math.abs(along - shop.doorS)).toBeGreaterThanOrEqual(Math.max(DOOR_CENTRE, shop.doorW / 2 + 0.9) - 1e-6);
          expect(out).toBeGreaterThanOrEqual(STAND_OUT[0] - 1e-6);
          expect(out).toBeLessThanOrEqual(STAND_OUT[1] + 1e-6);
          for (const { kind, r } of rects) {
            if (kind === RECT_BUILDING || kind === RECT_PARKING || kind === 3) expect(pointGap(r, s.x, s.z), `${v.name} kind ${kind}`).toBeGreaterThanOrEqual(BODY - 1e-6);
          }
          if (v.site === SITE_HIGHWAY) expect(Math.abs(s.x - highwayCentreAt(v, s.z))).toBeGreaterThan(ROAD_BED_HALF + 1);
          else expect(Math.abs(s.z - villageCentreAt(v, s.x))).toBeGreaterThan(ROAD_BED_HALF + 1);
          expect(s.y).toBe(villagePlaneAt(v, s.x, s.z));
          const fx = Math.sin(s.yaw);
          const fz = Math.cos(s.yaw);
          expect(fx * shop.nx + fz * shop.nz).toBeGreaterThan(0.2);
        }
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it("plays none but the allowed clips: no drink, smoke, lean or seat, and a cup only at the cafe in the morning", () => {
    for (const { v } of all()) {
      for (const h of QUARTERS) {
        const list = standersOf(v, h);
        list.forEach((s) => {
          expect(STAND_CLIPS).toContain(s.activity);
          if (s.activity === "cup") {
            expect(s.kind).toBe(KIND_CAFE);
            expect(h).toBeLessThan(MORNING_END);
          }
          if (s.kind === KIND_BAR) expect(s.partner).toBe(-1);
          if (s.partner >= 0) {
            const mate = list[s.partner] as Stander;
            expect(mate.partner).toBe(list.indexOf(s));
            expect(["talk", "listen", "cup"]).toContain(s.activity);
            expect(mate.model).not.toBe(s.model);
          } else expect(["talk", "listen"]).not.toContain(s.activity);
        });
      }
    }
  });

  it("ELKHORN FORD: who stands where", () => {
    const v = elkhorn();
    for (const h of [8, 12, 17, 21, ...Array.from({ length: 24 }, (_, i) => i).filter((i) => standersOf(v, i + 0.5).length > 0)]) {
      console.log(`ELKHORN FORD ${h}:00`, standersOf(v, h).map((s) => `${["", "store", "cafe", "bar"][s.kind]} x ${s.x.toFixed(2)} z ${s.z.toFixed(2)} ${s.activity}`).join(" | ") || "nobody");
    }
  });
});

describe("the pool of spares", () => {
  it("poses the standers of a warmed village near the eye, keeps one that is drawn where it is, and does nothing where no village is near", () => {
    forgetWarmed();
    const v = elkhorn();
    const pool = createVillageStanders();
    // Nothing warmed: nothing posed.
    pool.update(SEED, v.cx, 0, 12, false, [], 100);
    expect(pool.posed().every((k) => k === 0)).toBe(true);
    for (const _ of warmSlices(SEED, v.cx, v.cz[Math.floor(v.cz.length / 2)] as number)) void _;
    const z = v.cz[Math.floor(v.cz.length / 2)] as number;
    let hour = 0;
    for (; hour < 24; hour += 0.5) if (standersOf(v, hour).length > 0) break;
    expect(hour).toBeLessThan(24);
    const want = standersOf(v, hour);
    pool.update(SEED, v.cx, z, hour, false, [], 100);
    const posed = pool.posed().filter((k) => k !== 0).length;
    expect(posed).toBe(want.length);
    const first = pool.list.findIndex((p, i) => pool.posed()[i] !== 0);
    const at = { x: pool.list[first]?.at.x, z: pool.list[first]?.at.z };
    // A later hour with the spare drawn: it is not moved.
    pool.update(SEED, v.cx, z, hour + 6, false, [{ key: 100 + first }], 100);
    if (pool.posed()[first] !== 0) expect({ x: pool.list[first]?.at.x, z: pool.list[first]?.at.z }).toEqual(at);
    // Far from every village: all withdrawn.
    pool.update(SEED, v.cx, z + 50000, hour, false, [], 100);
    expect(pool.posed().every((k) => k === 0)).toBe(true);
    forgetWarmed();
  });
});
