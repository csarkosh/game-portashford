/**
 * The villages on the coast highway (`sim/villages/highway.ts`): the versions, the pins taken before them (the valleys' villages, the stops, the furniture), a record that is the same whatever the order and is never made without the stops' table,
 * the census of seeds 20261121, 1 and 7 over windows -6 to 6 (written by `CENSUS_OUT`), the layout's rules, the clear zones, the ids and the names, the lookups, the furniture's land side, and the power line's poles.
 */
import "../../src/terrain.js";
import { writeFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import { COVE_Z, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { describe, expect, it } from "vitest";
import { SlotTable, buildSlot, slotTable } from "../../src/sim/furniture/slots.js";
import { CAR_SURFACE_TUNABLES } from "../../src/sim/town/carSurfaceVersion.js";
import { spansWithin } from "../../src/sim/town/bridgeDeck.js";
import { townReachOf } from "../../src/sim/town/clearing.js";
import { ROADSIDE_FURNITURE_TUNABLES } from "../../src/sim/town/furnitureTuning.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { polesIn } from "../../src/sim/town/powerLine.js";
import { ROADSIDE_FAR_GEN, ROADSIDE_GEN, ROADSIDE_GROUND, SIGN_AHEAD } from "../../src/sim/town/roadsideTuning.js";
import { VALLEY_STOP_GEN } from "../../src/sim/town/valleyStopTuning.js";
import { VERGE_GEN } from "../../src/sim/town/verge.js";
import { TOWN_GEN } from "../../src/sim/town/version.js";
import { VG_ID_BASE, VG_K_BIAS, VH_CLEAR_JOIN, VH_CLEAR_STOP, VH_FLAT, VH_K0, VH_LEN0, VH_LEN_D, VH_WINDOW, VILLAGE_GEN } from "../../src/sim/town/villageTuning.js";
import { dropFarWindow, holdFarWindow } from "../../src/sim/roadside/farWalk.js";
import { farKey } from "../../src/sim/roadside/farLattice.js";
import { homeWindow, windowsOf } from "../../src/sim/roadside/windows.js";
import { mouthSpansOfWindow } from "../../src/sim/roadside/mouth.js";
import { stopsFor } from "../../src/sim/roadside/lookup.js";
import { walkWindow } from "../../src/sim/roadside/farWalk.js";
import { WALK_PROTOCOL } from "../../src/net.js";
import { highwayReasons, highwayVillageId, makeHighway, REASONS } from "../../src/sim/villages/highway.js";
import { dropVillages, highwayVillageAt, highwayVillageCovers, highwayVillageOf, villageOf, villagesNear } from "../../src/sim/villages/lookup.js";
import { villageId } from "../../src/sim/villages/record.js";
import {
  B_HU, B_HV, B_ID, B_KIND, B_LOT, B_NX, B_NZ, B_STOREYS, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE, ITEM_STRIDE, KIND_BAR, KIND_CAFE, KIND_HOUSE, KIND_STORE, LOT_STRIDE, PARK_STRIDE, PATH_STRIDE, SITE_HIGHWAY, SITE_VALLEY, highwayCentreAt, highwayPlaneAt,
  villagePlaneAt, type Village,
} from "../../src/sim/villages/record.js";
import { VILLAGE_WORDS, VILLAGE_SUFFIXES, villageNameFor } from "../../src/sim/villages/names.js";
import { digestVillage } from "./digest.js";
import { census as valleyCensus, KS } from "./census.js";
import { census, digestHighway, FIXTURES, fixtures, hold, SEEDS, village, WINDOWS } from "./highwayCensus.js";
import { digestTable, slotPins, type SlotPins } from "./pins.js";
import { rectGap, type Rect } from "./geom.js";
import pinsJson from "./highwayPins.json" with { type: "json" };

type Pins = { valleys: Record<string, string>; home: Record<string, string>; far: Record<string, string>; furniture: Record<string, SlotPins>; slots: [number, number] };
const PINS = pinsJson as unknown as Pins;

const rectOf = (v: Village, i: number): Rect => {
  const o = i * BUILDING_STRIDE;
  return { cx: v.buildings[o + B_X] as number, cz: v.buildings[o + B_Z] as number, ux: v.buildings[o + B_UX] as number, uz: v.buildings[o + B_UZ] as number, hu: v.buildings[o + B_HU] as number, hv: v.buildings[o + B_HV] as number };
};

describe("the versions", () => {
  it("VILLAGE_GEN is 2 and ROADSIDE_FURNITURE_GEN 4; no other version constant moved", () => {
    expect(VILLAGE_GEN).toBe(2);
    expect(ROADSIDE_FURNITURE_TUNABLES.ROADSIDE_FURNITURE_GEN).toBe(4);
    expect(ROADSIDE_GEN).toBe(4);
    expect(ROADSIDE_FAR_GEN).toBe(1);
    expect(ROADSIDE_GROUND).toBe(3);
    expect(VALLEY_STOP_GEN).toBe(3);
    expect(CAR_SURFACE_TUNABLES.CAR_SURFACE_RULE).toBe(6);
    expect(WALK_PROTOCOL).toBe(11);
    expect(TOWN_GEN).toBe(44);
    expect(VERGE_GEN).toBe(5);
  });
});

describe("what was there before is as it was (pins taken before highway villages)", () => {
  it("every valley village of seeds 20261121, 1 and 7, valleys -6 to 6, is bit for bit", () => {
    let n = 0;
    for (const seed of SEEDS) {
      const vs = valleyCensus(seed);
      vs.forEach((v, i) => {
        const key = `${seed}:${KS[i]}`;
        expect(v === null ? "-" : digestVillage(v), key).toBe(PINS.valleys[key]);
        if (v !== null) n++;
      });
    }
    expect(n).toBeGreaterThan(5);
  });

  it("the home table of each seed and the far windows -5, -4, 3 and 4 are bit for bit: no stop's record changed", () => {
    for (const seed of SEEDS) {
      expect(digestTable(stopsFor(seed)), `home ${seed}`).toBe(PINS.home[String(seed)]);
      for (const w of [-5, -4, 3, 4]) expect(digestTable(walkWindow(seed, w)), `${seed} far ${w}`).toBe(PINS.far[`${seed}:${w}`]);
    }
  }, 120_000);

  it("every furniture record is bit for bit outside a village's length: the sea side everywhere, the land side's stations and panels away from every village, slots -200 to 230", () => {
    let slots = 0;
    let touched = 0;
    for (const seed of SEEDS) {
      hold(seed, -7, 7);
      // The far windows the slots reach: every window from -7 to 7, held (the pins were taken with -6 to 6 held and the rest not: a slot beyond has no mouths in the pin).
      for (let s = PINS.slots[0]; s <= PINS.slots[1]; s++) {
        const z = s * 250 + 125;
        if (Math.abs(z) > 6 * VH_WINDOW + 4000) continue;
        const pin = PINS.furniture[`${seed}:${s}`] as SlotPins;
        const got = slotPins(slotTable(seed, s));
        const w = Math.floor(z / VH_WINDOW);
        const v = highwayVillageOf(seed, w);
        expect(got.sea, `${seed} slot ${s} sea side`).toBe(pin.sea);
        expect(got.seaPanels, `${seed} slot ${s} sea panels`).toBe(pin.seaPanels);
        const inside = v !== null && s * 250 < v.zB + 250 && s * 250 + 250 > v.zA - 250;
        if (!inside) {
          expect(got.land, `${seed} slot ${s} land`).toEqual(pin.land);
          expect(got.landPanels, `${seed} slot ${s} land panels`).toBe(pin.landPanels);
        } else touched++;
        slots++;
      }
    }
    expect(slots).toBeGreaterThan(1000);
    expect(touched).toBeGreaterThanOrEqual(0);
  }, 240_000);
});

describe("a highway village's record", () => {
  it("builds its store, cafe and bar one storey (the bar's hashed draw is taken and discarded), its houses one or two as hashed", () => {
    const seen = new Set<number>();
    let shops = 0;
    for (const c of census()) {
      if (c.v === null) continue;
      for (let i = 0; i < c.v.buildingCount; i++) {
        const kind = c.v.buildings[i * BUILDING_STRIDE + B_KIND] as number;
        const storeys = c.v.buildings[i * BUILDING_STRIDE + B_STOREYS] as number;
        if (kind === KIND_HOUSE) seen.add(storeys);
        else {
          expect(storeys, `${c.seed}:${c.w} #${i} kind ${kind}`).toBe(1);
          shops++;
        }
      }
    }
    expect(shops).toBeGreaterThan(30);
    expect([...seen].sort()).toEqual([1, 2]);
  });

  it("is the same on a second making and whatever order the windows are asked in", () => {
    const want = new Map<string, string>();
    for (const c of census()) want.set(`${c.seed}:${c.w}`, c.v === null ? "-" : digestHighway(c.v));
    for (const f of fixtures()) want.set(`${f.seed}:${f.w}`, digestHighway(f.v));
    dropVillages();
    const keys = [...want.keys()].reverse();
    for (const key of keys) {
      const [seed, w] = key.split(":").map(Number) as [number, number];
      const v = village(seed, w);
      expect(v === null ? "-" : digestHighway(v), key).toBe(want.get(key));
    }
  }, 120_000);

  it("is never made without the stops' table of its window: asked before the far window is held it is none now and nothing is kept; after, it is the record every thread makes", () => {
    const [seed, w] = [7, -10] as const;
    const v = village(seed, w) as Village;
    const digest = digestHighway(v);
    dropVillages();
    expect(dropFarWindow(seed, w)).toBe(true);
    expect(makeHighway(seed, w), "no table: not now").toBeUndefined();
    expect(highwayVillageOf(seed, w), "answers none, keeps nothing").toBeNull();
    expect(highwayVillageAt(seed, v.zA + 10)).toBeNull();
    expect(windowsOf(seed).some((x) => x.key === farKey(w))).toBe(false);
    holdFarWindow(seed, w);
    const again = highwayVillageOf(seed, w) as Village;
    expect(again).not.toBeNull();
    expect(digestHighway(again), "the same record made after").toBe(digest);
    // Every thread's order: made before any other window is.
    dropVillages();
    expect(digestHighway(highwayVillageOf(seed, w) as Village)).toBe(digest);
  });

  it("is made over a bounded number of ground samples (the worst making in the census and the fixtures is printed)", () => {
    let most = 0;
    for (const c of census()) if (c.why !== undefined) most = Math.max(most, c.why[7] as number);
    for (const f of fixtures()) {
      const why = highwayReasons(f.seed, f.w) as Float64Array;
      expect(why.length).toBe(REASONS);
      most = Math.max(most, why[7] as number);
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThan(8000);
  });
});

describe("the census", () => {
  it("prints which windows have a village, where, how long, what it holds, its cut, its nearest stop, and what blocked the others", () => {
    const lines: string[] = [];
    for (const c of census()) {
      if (c.v === null) {
        const w = c.why === undefined ? "no draw" : `blocked: zones ${Math.round(c.why[0] as number)} m, stops ${Math.round(c.why[1] as number)} m, bend ${c.why[2]}, cut/fill ${c.why[3]}, wet ${c.why[4]}, face ${c.why[5]}, fits ${c.why[6]}, samples ${c.why[7]}`;
        lines.push(`${c.seed} w=${c.w}: none (${w})`);
        continue;
      }
      lines.push(`${c.seed} w=${c.w}: ${describe_(c.seed, c.v)}`);
    }
    for (const f of fixtures()) lines.push(`fixture ${f.seed} w=${f.w}: ${describe_(f.seed, f.v)}`);
    if (process.env.CENSUS_OUT !== undefined) writeFileSync(process.env.CENSUS_OUT, lines.join("\n") + "\n");
    expect(lines.length).toBe(SEEDS.length * WINDOWS.length + FIXTURES.length);
  });
});

/** The nearest stop's distance (m of z from the village's length to the stop's pad) over the window's own table. */
const KIND_NAMES = ["pull-off", "beach access", "gas station"];
function nearestStop(seed: number, v: Village): { z: number; d: number; kind: number } {
  const w = homeOrFar(seed, v.window);
  let best = { z: NaN, d: Infinity, kind: 0 };
  const t = w.table;
  for (let i = 0; i < t.n; i++) {
    const half = (t.length[i] as number) / 2;
    const d = Math.max(0, (t.z[i] as number) - half - v.zB, v.zA - ((t.z[i] as number) + half));
    if (d < best.d) best = { z: t.z[i] as number, d, kind: t.kind[i] as number };
  }
  return best;
}

function homeOrFar(seed: number, w: number) {
  const home = homeWindow(seed);
  const win = windowsOf(seed).find((x) => x.key === farKey(w)) ?? home;
  return win as NonNullable<typeof win>;
}

function describe_(seed: number, v: Village): string {
  const s = nearestStop(seed, v);
  return `${v.name} z ${v.zA}..${v.zB} L=${v.zB - v.zA} buildings ${v.buildingCount} [house ${v.kinds[0]}, store ${v.kinds[1]}, cafe ${v.kinds[2]}, bar ${v.kinds[3]}] lots ${v.lotCount} cut mean ${v.cutMean.toFixed(1)} worst cut ${v.worst.toFixed(1)} worst fill ${v.fill.toFixed(1)} blend ${v.wMax} poles ${v.polesAlong} nearest stop ${KIND_NAMES[s.kind]} ${Math.round(s.d)} m (z ${s.z}); ${Math.abs(v.zA) < 20224 && Math.abs(v.zB) < 20224 ? "within" : "beyond"} the home stretch, ${Math.round(Math.min(Math.abs(v.zA), Math.abs(v.zB)) / 100) / 10} km of the cove samples ${(highwayReasons(seed, v.window) as Float64Array)[7]}`;
}

describe("the layout", () => {
  it("is one row facing the highway: 5 to 10 buildings, exactly one store, one cafe and one bar side by side near the middle, houses for the rest, one lot left empty from 9 buildings", () => {
    for (const { seed, v } of fixtures()) {
      expect(v.site).toBe(SITE_HIGHWAY);
      expect(v.buildingCount, v.name).toBeGreaterThanOrEqual(5);
      expect(v.buildingCount).toBeLessThanOrEqual(10);
      expect(v.kinds[KIND_STORE]).toBe(1);
      expect(v.kinds[KIND_CAFE]).toBe(1);
      expect(v.kinds[KIND_BAR]).toBe(1);
      expect(v.kinds[KIND_HOUSE]).toBe(v.buildingCount - 3);
      expect(v.lotCount - v.buildingCount, "empty lots").toBe(v.buildingCount >= 9 ? 1 : 0);
      const lots: number[] = [];
      for (let i = 0; i < v.buildingCount; i++) {
        const k = v.buildings[i * BUILDING_STRIDE + B_KIND] as number;
        if (k !== KIND_HOUSE) lots.push(v.buildings[i * BUILDING_STRIDE + B_LOT] as number);
      }
      lots.sort((a, b) => a - b);
      expect(lots[2]! - lots[0]!, "the trio is side by side (the empty lot is never between them)").toBeLessThanOrEqual(2);
      expect(Math.abs((lots[1] as number) - (v.lotCount - 1) / 2), "near the middle").toBeLessThanOrEqual(2);
      for (let l = 0; l < v.lotCount; l++) {
        const w = (v.lots[l * LOT_STRIDE + 2] as number) - (v.lots[l * LOT_STRIDE + 1] as number);
        expect(w, `${v.name} lot ${l} frontage`).toBeGreaterThanOrEqual(22 - 1e-9);
        expect(w).toBeLessThanOrEqual(30 + 1e-9);
      }
      expect(v.junction, "no junction sign").toBe(false);
      expect(v.junctionId).toBe(0);
      expect(seed).toBeGreaterThan(0);
    }
  });

  it("stands the fronts at 19.5 to 21 m inland, 2 m or more from the terrace's back edge, 4 m or more apart, the lane at 11 to 17 m over the whole length, a path from each door to the lane", () => {
    for (const { v } of fixtures()) {
      const u = (x: number, z: number): number => x - highwayCentreAt(v, z);
      for (let i = 0; i < v.buildingCount; i++) {
        const r = rectOf(v, i);
        const o = i * BUILDING_STRIDE;
        const door = u(r.cx + (v.buildings[o + B_NX] as number) * r.hv, r.cz + (v.buildings[o + B_NZ] as number) * r.hv);
        expect(door, `${v.name} building ${i} front`).toBeGreaterThanOrEqual(19.5 - 0.1);
        expect(door).toBeLessThanOrEqual(21.1);
        for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          const cu = u(r.cx + x * r.hu * r.ux + z * r.hv * r.uz, r.cz + x * r.hu * r.uz - z * r.hv * r.ux);
          expect(cu, `${v.name} building ${i} corner`).toBeLessThanOrEqual(VH_FLAT - 2 + 0.05);
          expect(cu).toBeGreaterThan(19.3);
        }
        expect(r.cz - r.hu, "inside the length").toBeGreaterThan(v.zA);
        expect(r.cz + r.hu).toBeLessThan(v.zB);
        for (let j = i + 1; j < v.buildingCount; j++) expect(rectGap(r, rectOf(v, j)), `${v.name} ${i} and ${j}`).toBeGreaterThanOrEqual(4);
        // The path: door to the lane's inland edge.
        const po = i * PATH_STRIDE;
        expect(v.paths[po]).toBe(i);
        expect(u(v.paths[po + 3] as number, v.paths[po + 4] as number)).toBeCloseTo(17, 0);
      }
      // The lane: every strip is 11 to 17 inland and together they cover zA to zB.
      let lo = Infinity;
      let hi = -Infinity;
      for (let p = 0; p < v.parkingCount; p++) {
        const o = p * PARK_STRIDE;
        for (let c = 0; c < 4; c++) {
          const cu = u(v.parking[o + 7 + 2 * c] as number, v.parking[o + 8 + 2 * c] as number);
          expect(cu).toBeGreaterThan(10.6);
          expect(cu).toBeLessThan(17.4);
        }
        lo = Math.min(lo, (v.parking[o + 2] as number) - (v.parking[o + 5] as number));
        hi = Math.max(hi, (v.parking[o + 2] as number) + (v.parking[o + 5] as number));
      }
      expect(lo).toBeLessThanOrEqual(v.zA + 0.2);
      expect(hi).toBeGreaterThanOrEqual(v.zB - 0.2);
    }
  });

  it("keeps clear of the town's reach, the cove, every bridge's zone and every pad's extent, mouths and sign ahead, 60 m either way", () => {
    for (const c of census().filter((x) => x.v !== null).concat(fixtures().map((f) => ({ seed: f.seed, w: f.w, v: f.v, why: undefined })))) {
      const v = c.v as Village;
      const reach = townReachOf(planFor(c.seed));
      expect(v.zB + 60 < COVE_Z + reach.z0 || v.zA - 60 > COVE_Z + reach.z1 || !Number.isFinite(reach.z0)).toBe(true);
      expect(v.zB + 60 < COVE_Z - 900 || v.zA - 60 > COVE_Z + 900).toBe(true);
      for (const b of spansWithin(c.seed, v.zA - 2000, v.zB + 2000)) {
        expect(v.zB + 60 < b.zA || v.zA - 60 > b.zB, `${v.name} against a bridge`).toBe(true);
        if (b.cross !== undefined) expect(v.zB + VH_CLEAR_JOIN <= b.cross[0] || v.zA - VH_CLEAR_JOIN >= b.cross[1], `${v.name} against a valley road's join`).toBe(true);
      }
      const win = homeOrFar(c.seed, v.window);
      const t = win.table;
      for (let i = 0; i < t.n; i++) {
        const half = (t.length[i] as number) / 2;
        expect((t.z[i] as number) - half - v.zB >= VH_CLEAR_STOP || v.zA - ((t.z[i] as number) + half) >= VH_CLEAR_STOP, `${v.name} against the pad at ${t.z[i]}`).toBe(true);
      }
      const spans = mouthSpansOfWindow(win);
      for (let i = 0; i < spans.length; i += 3) expect((spans[i] as number) - v.zB >= VH_CLEAR_STOP || v.zA - (spans[i + 1] as number) >= VH_CLEAR_STOP, `${v.name} against a mouth`).toBe(true);
      for (let i = 0; i < spans.length; i += 3) {
        if ((spans[i + 2] as number) > 0) {
          const s = ((spans[i] as number) + (spans[i + 1] as number)) / 2 - SIGN_AHEAD;
          expect(s < v.zA - 8 || s > v.zB + 8, `${v.name} against a sign ahead`).toBe(true);
        }
      }
      // Inside its window, 600 m from either edge.
      expect(v.zA - v.window * VH_WINDOW).toBeGreaterThanOrEqual(600);
      expect((v.window + 1) * VH_WINDOW - v.zB).toBeGreaterThanOrEqual(600);
      expect(v.zB - v.zA).toBeGreaterThanOrEqual(VH_LEN0);
      expect(v.zB - v.zA).toBeLessThanOrEqual(VH_LEN0 + VH_LEN_D);
    }
  });
});

describe("ids and names", () => {
  it("every id is in the villages' recorded range and none is a valley village's, for |k| <= 1024 and |w| <= 500", () => {
    const lo = VG_ID_BASE;
    const hi = VG_ID_BASE + (1 << 17);
    const valley = new Set<number>();
    for (let k = -VG_K_BIAS + 1; k < VG_K_BIAS; k++) for (let code = 0; code <= 8; code++) valley.add(villageId(k, code));
    let n = 0;
    for (let w = -500; w <= 500; w++) for (let code = 0; code < 8; code++) {
      const id = highwayVillageId(w, code);
      expect(id >= lo && id < hi, `window ${w} code ${code}`).toBe(true);
      expect(valley.has(id), `window ${w} code ${code} is a valley's`).toBe(false);
      n++;
    }
    expect(n).toBe(8008);
    for (const { v } of fixtures()) {
      const ids = new Set<number>();
      for (let i = 0; i < v.itemCount; i++) {
        const id = v.items[i * ITEM_STRIDE] as number;
        expect(id).toBe(highwayVillageId(v.window, v.items[i * ITEM_STRIDE + 1] as number));
        expect(ids.has(id)).toBe(false);
        ids.add(id);
      }
      for (let i = 0; i < v.buildingCount; i++) expect(v.buildings[i * BUILDING_STRIDE + B_ID]).toBe((VH_K0 + v.window + VG_K_BIAS) * 32 + i);
    }
  });

  it("a name is capitals and a space from the lists, with BAR nowhere, unlike the nearest valleys' villages' and the gas stations' within 5 km", () => {
    const ban = ["BAR", "BEER", "WINE", "LIQUOR", "SPIRITS", "TOBACCO", "LOTTERY", "GAMBLING", "FIREARMS", "HUNTING", "CANNABIS", "HALL"];
    const turn = readFileSync(new URL("../valleyStops/names.test.ts", import.meta.url), "utf8");
    const bannedList = [...turn.slice(turn.indexOf("const BANNED = ["), turn.indexOf("];", turn.indexOf("const BANNED = ["))).matchAll(/"([A-Z]+)"/g)].map((m) => m[1] as string);
    expect(bannedList.length).toBeGreaterThan(50);
    for (const { seed, v } of fixtures()) {
      expect(v.name).toMatch(/^[A-Z]+ [A-Z]+$/);
      const [word, suffix] = v.name.split(" ") as [string, string];
      expect(VILLAGE_WORDS).toContain(word);
      expect(VILLAGE_SUFFIXES).toContain(suffix);
      for (const b of [...ban, ...bannedList]) {
        expect(v.name.split(" "), `${v.name} has the word ${b}`).not.toContain(b);
        if (b.length >= 4) expect(v.name.includes(b), `${v.name} contains ${b}`).toBe(false);
      }
      expect(v.name.includes("BAR")).toBe(false);
      const zc = (v.zA + v.zB) / 2;
      const k1 = Math.round(zc / 9000);
      const k2 = zc > k1 * 9000 ? k1 + 1 : k1 - 1;
      expect(v.name).not.toBe(villageNameFor(seed, k1));
      expect(v.name).not.toBe(villageNameFor(seed, k2));
    }
  });
});

describe("the lookups", () => {
  it("`villagesNear` returns highway villages beside valley villages; `highwayVillageOf`, `At` and `Covers` agree; the plane is the highway's grade at the point's z", () => {
    for (const { seed, w, v } of fixtures()) {
      expect(highwayVillageOf(seed, w)).toBe(v);
      const zm = (v.zA + v.zB) / 2;
      expect(highwayVillageAt(seed, zm)).toBe(v);
      expect(highwayVillageCovers(seed, zm)).toBe(true);
      expect(highwayVillageCovers(seed, v.zA - 1)).toBe(false);
      expect(highwayVillageCovers(seed, v.zB + 1)).toBe(false);
      const out: Village[] = [];
      expect(villagesNear(seed, highwayCentreAt(v, zm) + 20, zm, 100, out)).toBeGreaterThanOrEqual(1);
      expect(out).toContain(v);
      out.length = 0;
      expect(villagesNear(seed, highwayCentreAt(v, zm) + 20, zm + 6000, 100, out)).toBe(0);
      expect(villageOf(seed, v.k % 1024), "a highway village is not a valley's").not.toBe(v);
      for (let z = v.zA; z <= v.zB; z += 17) {
        expect(villagePlaneAt(v, highwayCentreAt(v, z) + 14, z)).toBeCloseTo(highwayPlaneAt(v, z), 12);
        expect(Math.abs(villagePlaneAt(v, 0, z) - (v.hg[Math.floor(z) - v.hn0] as number))).toBeLessThan(2);
      }
      expect(v.site).not.toBe(SITE_VALLEY);
      expect(Math.abs(roadCenterX(seed, zm) - highwayCentreAt(v, zm))).toBeLessThan(1e-3);
    }
  });
});

describe("the highway's furniture beside a village", () => {
  it("has no post, sign or rail on the land side over the village's length, the sea side as it was, and posts stand just outside the length", () => {
    for (const { seed, v } of fixtures()) {
      let inside = 0;
      let seaPosts = 0;
      let landOutside = 0;
      for (let s = Math.floor((v.zA - 300) / 250); s <= Math.floor((v.zB + 300) / 250); s++) {
        const t: SlotTable = new SlotTable();
        buildSlot(seed, s, t);
        for (let e = 0; e < 5; e++) {
          const z = s * 250 + e * 50;
          if (t.sea[e] !== 0) seaPosts++;
          if (z >= v.zA && z <= v.zB) {
            inside++;
            expect(t.land[e], `${v.name} station ${z}`).toBe(0);
          } else if (t.land[e] !== 0) landOutside++;
        }
        for (let p = 0; p < 20; p++) {
          const z0 = s * 250 + p * 12.5;
          if (z0 + 12.5 > v.zA && z0 < v.zB) expect((t.flags[1] as Uint8Array)[p + 1], `${v.name} land panel ${z0}`).toBe(0);
        }
      }
      expect(inside, "stations inside the length").toBeGreaterThanOrEqual(3);
      expect(seaPosts).toBeGreaterThan(5);
      expect(landOutside).toBeGreaterThan(2);
    }
  });
});

describe("the power line beside a village", () => {
  it("has its poles standing (they stay): counted for each village; no sign within 3 m of one and no lamp within 4 m", () => {
    for (const { seed, v } of fixtures()) {
      const poles = polesIn(seed, v.zA - 80, v.zB + 80);
      expect(poles.filter((p) => p.z >= v.zA && p.z <= v.zB).length, `${v.name} poles in front`).toBe(v.polesAlong);
      expect(v.polesAlong).toBeGreaterThanOrEqual(3);
      let signs = 0;
      let lamps = 0;
      for (let i = 0; i < v.itemCount; i++) {
        const o = i * ITEM_STRIDE;
        const code = v.items[o + 1] as number;
        const x = v.items[o + 2] as number;
        const z = v.items[o + 3] as number;
        const need = code < 2 ? 3 : 4;
        for (const p of poles) expect(Math.hypot(p.x - x, p.z - z), `${v.name} item ${code} against a pole`).toBeGreaterThanOrEqual(need);
        if (code < 2) {
          signs++;
          expect(x - highwayCentreAt(v, z), "2.5 m inland of the bed's edge").toBeCloseTo(8, 1);
          expect(code === 0 ? z <= v.zA - 12 : z >= v.zB + 12, "beyond the taper").toBe(true);
        } else {
          lamps++;
          expect(x - highwayCentreAt(v, z)).toBeCloseTo(10.2, 1);
          expect(z).toBeGreaterThan(v.zA);
          expect(z).toBeLessThan(v.zB);
        }
      }
      expect(signs).toBe(2);
      expect(lamps).toBeGreaterThanOrEqual(3);
      expect(lamps).toBeLessThanOrEqual(5);
      expect(v.itemCount).toBe(2 + lamps);
    }
  });
});
