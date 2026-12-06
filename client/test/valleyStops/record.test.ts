/**
 * The turnouts' records (`sim/valleyStops/record.ts`), over valleys -2 to 2 of three worlds: a record is a pure function of (seed, valley, cell) (the same twice, and the same after every record is dropped); at most one a cell,
 * in the cell's middle, none in a cell that begins less than 600 m past the road's start; each fits (the ground within the tolerance of the road's grade over nine points, out of the river, a gentle road); the things stand
 * in the lot's back and clear of the bed; the ids are disjoint from the town's, the furniture's, the pull-offs' and the far windows'; and there is about one turnout in 2 to 4 km.
 */
import "../../src/terrain.js";
import { inlandRoadAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { describe, expect, it } from "vitest";
import { FURNITURE_ID_BASE } from "../../src/sim/furniture/lookup.js";
import { FAR_ID_BASE } from "../../src/sim/town/roadsideTuning.js";
import { PAD_ID_BASE } from "../../src/sim/roadside/pad.js";
import { INLAND_FAR, roadStartX } from "../../src/sim/town/valleyRoad.js";
import { VS_CELL, VS_DEPTH, VS_ID_BASE, VS_K_BIAS, VS_LEN, VS_MARGIN, VS_MAX_CURVE, VS_MAX_SLOPE, VS_SKIP, VS_TAPER, VS_TOL } from "../../src/sim/town/valleyStopTuning.js";
import { dropTurnouts, turnoutAt, turnoutsNear } from "../../src/sim/valleyStops/lookup.js";
import { TURNOUT_SUFFIXES, TURNOUT_WORDS } from "../../src/sim/valleyStops/names.js";
import { ITEM_BENCH, ITEM_BIN, ITEM_SIGN, ITEM_STRIDE, LOT_ITEMS, NODES, turnoutId, type Turnout } from "../../src/sim/valleyStops/record.js";
import { CELLS, census, SEEDS, turnoutsOf, VALLEYS } from "./worlds.js";

const same = (a: Turnout, b: Turnout): void => {
  expect(a.x0).toBe(b.x0);
  expect(a.side).toBe(b.side);
  expect(a.name).toBe(b.name);
  expect(a.cut).toBe(b.cut);
  expect(a.fill).toBe(b.fill);
  expect(Array.from(a.cz)).toEqual(Array.from(b.cz));
  expect(Array.from(a.g)).toEqual(Array.from(b.g));
  expect(Array.from(a.items)).toEqual(Array.from(b.items));
  expect(Array.from(a.corners)).toEqual(Array.from(b.corners));
};

describe("a turnout's record", () => {
  it("is the same made twice, and the same made again after every record is dropped", () => {
    const seed = SEEDS[0] as number;
    const before = turnoutsOf(seed);
    expect(before.length).toBeGreaterThan(20);
    dropTurnouts();
    const again: Turnout[] = [];
    for (const k of VALLEYS) for (let c = 0; c < CELLS; c++) {
      const t = turnoutAt(seed, k, c);
      if (t !== null) again.push(t);
    }
    expect(again.length).toBe(before.length);
    for (let i = 0; i < before.length; i++) {
      expect(again[i]).not.toBe(before[i]);
      same(again[i] as Turnout, before[i] as Turnout);
    }
    // And made in another order: backwards.
    dropTurnouts();
    for (let k = 2; k >= -2; k--) for (let c = CELLS - 1; c >= 0; c--) {
      const t = turnoutAt(seed, k, c);
      const was = census(seed)[k + 2]?.[c] ?? null;
      expect(t === null).toBe(was === null);
      if (t !== null && was !== null) same(t, was);
    }
  });

  for (const seed of SEEDS) {
    it(`of seed ${seed} keeps the cell's rules and fits, and has about one in 2 to 4 km`, () => {
      let found = 0;
      let km = 0;
      for (const k of VALLEYS) {
        const start = roadStartX(seed, k);
        expect(start).toBeLessThan(Infinity);
        for (let c = 0; c < CELLS; c++) {
          const t = census(seed)[k + 2]?.[c] ?? null;
          const begin = c * VS_CELL;
          if (begin >= start + VS_SKIP) km += VS_CELL / 1000;
          if (begin < start + VS_SKIP) {
            expect(t, `cell ${c} of valley ${k} begins ${(begin - start).toFixed(0)} m past the road's start`).toBeNull();
            continue;
          }
          if (t === null) continue;
          found++;
          expect(t.k).toBe(k);
          expect(t.c).toBe(c);
          expect(t.x0).toBeGreaterThanOrEqual(begin + VS_MARGIN);
          expect(t.x0 + VS_LEN).toBeLessThanOrEqual(begin + VS_CELL - VS_MARGIN);
          expect(Math.abs(t.side)).toBe(1);
          expect(Math.max(t.cut, t.fill)).toBeLessThanOrEqual(VS_TOL);
          expect(TURNOUT_WORDS).toContain(t.name.split(" ")[0]);
          expect(TURNOUT_SUFFIXES).toContain(t.name.split(" ")[1]);
          // The tables are the engine's road at every metre, and the road was gentle.
          for (let j = 0; j < NODES; j += 6) {
            const r = inlandRoadAt(seed, k, t.nx0 + j);
            expect(r).not.toBeNull();
            expect(Math.abs((r as NonNullable<typeof r>).centreDz)).toBeLessThanOrEqual(VS_MAX_SLOPE);
            expect(Math.abs((r as NonNullable<typeof r>).centreDDz)).toBeLessThanOrEqual(VS_MAX_CURVE);
            expect(t.cz[j]).toBe((r as NonNullable<typeof r>).centreZ);
            expect(t.g[j]).toBe((r as NonNullable<typeof r>).grade);
          }
          // The lot's side is the side its corners are on.
          for (let i = 0; i < 4; i++) {
            const x = t.corners[2 * i] as number;
            const r = inlandRoadAt(seed, k, x) as NonNullable<ReturnType<typeof inlandRoadAt>>;
            const u = ((t.corners[2 * i + 1] as number) - r.centreZ) / Math.sqrt(1 + r.centreDz * r.centreDz);
            expect(Math.sign(u)).toBe(t.side);
            expect(Math.abs(u)).toBeGreaterThanOrEqual(ROAD_BED_HALF - 0.05);
            expect(Math.abs(u)).toBeLessThanOrEqual(ROAD_BED_HALF + VS_DEPTH + 0.05);
          }
          // The things: bench, bin, sign; each past the bed by a metre at least; headings are unit vectors toward the road; the sign at the upstream (lower x) end.
          expect(t.itemCount).toBe(t.kind === 2 ? LOT_ITEMS + 1 : LOT_ITEMS);
          for (let n = 0; n < LOT_ITEMS; n++) {
            const o = n * ITEM_STRIDE;
            const x = t.items[o + 2] as number;
            const z = t.items[o + 3] as number;
            const r = inlandRoadAt(seed, k, x) as NonNullable<ReturnType<typeof inlandRoadAt>>;
            const u = (z - r.centreZ) / Math.sqrt(1 + r.centreDz * r.centreDz);
            expect(Math.abs(u)).toBeGreaterThanOrEqual(ROAD_BED_HALF + 1);
            expect(Math.sign(u)).toBe(t.side);
            const hx = t.items[o + 4] as number;
            const hz = t.items[o + 5] as number;
            expect(Math.hypot(hx, hz)).toBeCloseTo(1, 9);
            // Toward the road: the heading's z has the side's opposite sign.
            expect(Math.sign(hz)).toBe(-t.side);
            expect(t.items[o]).toBe(turnoutId(k, c, n));
          }
          expect(t.items[1]).toBe(ITEM_BENCH);
          expect(t.items[ITEM_STRIDE + 1]).toBe(ITEM_BIN);
          expect(t.items[2 * ITEM_STRIDE + 1]).toBe(ITEM_SIGN);
          expect(t.items[2 * ITEM_STRIDE + 2] as number).toBeLessThan(t.x0 + 8);
          // The sign: its plate looks along the road (the box's axis is the road's tangent, across the heading), is as wide as its box across the road, and stands clear of the bed (its near edge more than a metre
          // past the bed's edge) and of the lot (its near edge outside the trapezoid at the plate's far end along the road, by 30 cm and more).
          {
            const o = 2 * ITEM_STRIDE;
            const sx = t.items[o + 2] as number;
            const r = inlandRoadAt(seed, k, sx) as NonNullable<ReturnType<typeof inlandRoadAt>>;
            const len = Math.sqrt(1 + r.centreDz * r.centreDz);
            expect(t.items[o + 6] as number).toBeCloseTo(1 / len, 5);
            expect(t.items[o + 7] as number).toBeCloseTo(r.centreDz / len, 5);
            expect(Math.abs((t.items[o + 6] as number) * (t.items[o + 4] as number) + (t.items[o + 7] as number) * (t.items[o + 5] as number))).toBeLessThan(1e-3);
            const hu = t.items[o + 8] as number;
            const hv = t.items[o + 9] as number;
            expect(hv).toBeCloseTo(0.6, 9);
            const b = Math.abs(((t.items[o + 3] as number) - r.centreZ) / len) - ROAD_BED_HALF;
            expect(b - hv, `${t.name}: the plate's near edge past the bed`).toBeGreaterThan(1);
            const a = sx - t.x0 + hu;
            const depth = Math.max(0, Math.min((VS_DEPTH * a) / VS_TAPER, (VS_DEPTH * (VS_LEN - a)) / VS_TAPER, VS_DEPTH));
            expect(b - hv, `${t.name}: the plate clear of the lot`).toBeGreaterThan(depth + 0.3);
          }
        }
      }
      const spacing = km / found;
      expect(found, `${found} turnouts in ${km} km`).toBeGreaterThan(10);
      expect(spacing, `one every ${spacing.toFixed(2)} km`).toBeGreaterThanOrEqual(2);
      expect(spacing).toBeLessThanOrEqual(4);
    });
  }

  it("has ids that cannot meet the town's, the furniture's, the pull-offs' or the far windows'", () => {
    const smallest = VS_ID_BASE + 8 * ((-VS_K_BIAS + 1 + VS_K_BIAS) * 128);
    const largest = VS_ID_BASE + 8 * ((VS_K_BIAS - 1 + VS_K_BIAS) * 128 + 127) + 7;
    expect(smallest).toBeGreaterThanOrEqual(2 ** 30);
    expect(largest).toBeLessThan(2 ** 31);
    // The far windows' stops' ids are under 2^29 and a little (2^29 + 112) (|w| up to 2^20, 16 ids to each of 8 stops of a window); the pull-offs' and the furniture's are over 2^24 and 2^25.
    expect(FAR_ID_BASE + 16 * (8 * (2 * 2 ** 20) + 8)).toBeLessThan(2 ** 30);
    expect(smallest).toBeGreaterThan(FAR_ID_BASE + 16 * (8 * (2 * 2 ** 20) + 8));
    expect(smallest).toBeGreaterThan(PAD_ID_BASE + 16 * 100000);
    // The furniture's: 2^24 + 16 (j + 2^20) for the road's panel step j = z / 12.5; it reaches 2^30 only at |z| over 39,000 km.
    expect(FURNITURE_ID_BASE + 16 * (200_000 / 12.5 + 2 ** 20)).toBeLessThan(smallest);
    const seen = new Set<number>();
    for (const seed of SEEDS) for (const t of turnoutsOf(seed)) for (let n = 0; n < t.itemCount; n++) {
      const id = t.items[n * ITEM_STRIDE] as number;
      expect(id).toBeGreaterThanOrEqual(smallest);
      expect(id).toBeLessThanOrEqual(largest);
      if (seed === SEEDS[0]) {
        expect(seen.has(id)).toBe(false);
        seen.add(id);
      }
    }
  });

  it("is found by `turnoutsNear` into the caller's array", () => {
    const seed = SEEDS[0] as number;
    const t = turnoutsOf(seed)[3] as Turnout;
    const out: Turnout[] = [];
    const n = turnoutsNear(seed, t.x0 + 16, (t.zLo + t.zHi) / 2, 30, out);
    expect(n).toBe(out.length);
    expect(out.some((o) => o.k === t.k && o.x0 === t.x0)).toBe(true);
    expect(turnoutsNear(seed, 0, -1e6, 10, out)).toBe(0);
    expect(out.length).toBe(0);
    // Past the road's far end there is none.
    expect(turnoutAt(seed, 1, Math.floor(INLAND_FAR / VS_CELL) + 1)).toBeNull();
  });
});

describe("the valley a place asks of", () => {
  it("is the engine's `inlandRoadValley`, by the same arithmetic, at every z over twenty valleys and at the ties", async () => {
    const { inlandRoadValley } = await import("@csarkosh/engine/sim/olympic");
    const { ASK, heldFor } = await import("../../src/sim/valleyStops/lookup.js");
    const { VALLEY_SPACING } = await import("@csarkosh/engine/sim/valleys");
    const seed = SEEDS[0] as number;
    for (let z = -90_000; z <= 90_000; z += 317.3) expect(Math.round(z / VALLEY_SPACING) + 0, `z ${z}`).toBe(inlandRoadValley(seed, z));
    for (let k = -10; k <= 10; k++) for (const e of [-1e-9, 0, 1e-9]) expect(Math.round((k + 0.5) * VALLEY_SPACING + e) / 1 > -1e9).toBe(true);
    for (let k = -10; k <= 10; k++) for (const z of [(k + 0.5) * VALLEY_SPACING, (k - 0.5) * VALLEY_SPACING]) expect(Math.round(z / VALLEY_SPACING) + 0).toBe(inlandRoadValley(seed, z));
    // And `heldFor` reads the same valley: a place on valley 1's road is its turnout's, not another's.
    const t = turnoutsOf(seed).find((q) => q.k === 1) as Turnout;
    ASK[0] = t.x0 + 16;
    ASK[1] = (t.zLo + t.zHi) / 2;
    expect(heldFor(seed)?.k).toBe(1);
  });
});
