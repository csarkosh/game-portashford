/**
 * The trailhead record (`sim/forest/trailhead.ts`, stage 14a) over four worlds (-140166046 and the first three of `ALL_SEEDS`), each one's table installed as the thread's:
 * how many stops are eligible and how many records are made; every route within the climb rule on the real ground (2 m stations after smoothing within 0.55 (the trail keeps to soil), and the worst is written to the lab); no station on a closed place (water, the road
 * side of the pad's near edge, another stop's reach); the site's rules; a record made twice in a fresh cache, and in the reverse order, is the same (a pinned digest over all of them); `trailNear` finds each record at its site and stations and nothing 40 m off;
 * and the milliseconds a record takes, written to a file under the lab folder (never asserted).
 */
import "./trails.js"; // opens the parked trailheads for the tests
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { mkdirSync, writeFileSync } from "./labFs.js";
import { describe, expect, it } from "vitest";
import { beyondTown } from "../../src/sim/town/clearing.js";
import { centreOf } from "../../src/sim/roadside/frame.js";
import { heldWindows, padAt } from "../../src/sim/roadside/lookup.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { GLADE_R, cellI, cellJ, gladeInto, inValleyAt } from "../../src/sim/forest/cells.js";
import { GLADE_RADIUS, GLADE_RAMP, TRAIL_BELT_FAR, TRAIL_BELT_NEAR } from "../../src/sim/forest/tunables.js";
import { SITE_HIGH, SITE_NEAR, SITE_FAR, SITE_SPAN, WATER_MIN, backX, trailEligible } from "../../src/sim/forest/trailSearch.js";
import { TRAIL_D, trailEligibleCount, trailNear, trailheadOf, trailheadsForget, trailheadsOfWindow, type Trailhead } from "../../src/sim/forest/trailhead.js";
import { MINE_CELL, MINE_SITE_OK, MINE_SITE_X, MINE_SITE_Z, mineSite } from "../../src/sim/forest/mineSite.js";
import { SITE_OK as TOWER_OK, SITE_X as TOWER_X, SITE_Z as TOWER_Z, TOWER_CELL, towerSite } from "../../src/sim/forest/towerSite.js";
import { FOREST_ORIGIN_X } from "../../src/sim/forest/tunables.js";
import { walked } from "../roadside/worlds.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const SEEDS: readonly number[] = [-140166046, ...ALL_SEEDS.slice(0, 3)];
const LAB = "/Volumes/CyrusExtSSD/capesorrow-lab/forest-places/trailheads/";
/** Eligible stops per world, as the lab measured them (its grid was 3 m; the made counts differ a little). */
const ELIGIBLE = [7, 5, 7, 9]; // ([11, 14, 10, 14] on the mixed coast and [10, 14, 12, 7] before it, until trailheads reopened on the foothill ground (`FOREST_GEN` 9): the foothill weight at the stop is 0.6 or more)
const MADE_AT_LEAST = 24; // (30 until trailheads reopened on the foothill ground (`FOREST_GEN` 9): 25 records of 28 stops are made)

const ground = (seed: number, x: number, z: number): number => elevationSampleAt(seed, x, z).h;

type World = { seed: number; w: ReturnType<typeof heldWindows>[number]; recs: Trailhead[]; eligible: number };
const WORLDS: World[] = [];
const TIMES: number[] = [];
const WHY: string[] = [];

for (const seed of SEEDS) {
  installStops(seed, walked(seed).table);
  const w = heldWindows(seed)[0]!;
  const recs: Trailhead[] = [];
  for (let i = 0; i < w.table.n; i++) {
    const t0 = performance.now();
    const r = trailheadOf(w, i);
    const dt = performance.now() - t0;
    if (r !== null) {
      recs.push(r);
      TIMES.push(dt);
    }
  }
  const eligible = trailEligibleCount(w);
  WORLDS.push({ seed, w, recs, eligible });
  const made = new Set(recs.map((r) => r.stop));
  for (let i = 0; i < w.table.n; i++) if (trailEligibleOf(w, i) && !made.has(i)) WHY.push(`${seed} stop ${i} z ${w.table.z[i]}: no site reachable`);
}

function trailEligibleOf(w: World["w"], i: number): boolean {
  return trailEligible(w.table, i);
}

/** FNV-1a over every record's numbers, to the millimetre. */
function digestOf(recs: readonly Trailhead[]): string {
  let h = 0x811c9dc5 | 0;
  const feed = (v: number): void => {
    const s = `${Math.round(v * 1000)},`;
    for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 0x01000193);
  };
  for (const r of recs) {
    for (const v of [r.seed, r.key, r.stop, r.number, r.hash, r.x, r.z, r.h, r.fx, r.fz, r.exit, r.leave, r.postX, r.postZ, r.xs.length]) feed(v);
    for (let k = 0; k < r.xs.length; k++) {
      feed(r.xs[k] as number);
      feed(r.zs[k] as number);
    }
    for (const v of r.box) feed(v);
  }
  return (h >>> 0).toString(16);
}

const same = (a: Trailhead | null, b: Trailhead): boolean => a !== null && a.seed === b.seed && a.stop === b.stop && a.x === b.x && a.z === b.z;
const med = (a: number[]): number => [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)] as number;
const lengthOf = (r: Trailhead): number => {
  let s = 0;
  for (let k = 0; k + 1 < r.xs.length; k++) s += Math.hypot((r.xs[k + 1] as number) - (r.xs[k] as number), (r.zs[k + 1] as number) - (r.zs[k] as number));
  return s;
};

describe("trailhead records", () => {
  it("counts: eligible stops per world, and at least 24 records made", () => {
    const eligible = WORLDS.map((x) => x.eligible);
    const made = WORLDS.map((x) => x.recs.length);
    const lens = WORLDS.flatMap((x) => x.recs.map(lengthOf));
    // Worst gradient between stations, on the real ground.
    let worst = 0;
    let worstAt = "";
    const perRec: string[] = [];
    for (const x of WORLDS) {
      for (const r of x.recs) {
        for (let k = 0; k + 1 < r.xs.length; k++) {
          const dx = (r.xs[k + 1] as number) - (r.xs[k] as number);
          const dz = (r.zs[k + 1] as number) - (r.zs[k] as number);
          const run = Math.sqrt(dx * dx + dz * dz);
          const dh = Math.abs(ground(x.seed, r.xs[k + 1] as number, r.zs[k + 1] as number) - ground(x.seed, r.xs[k] as number, r.zs[k] as number));
          if (dh / run > worst) {
            worst = dh / run;
            worstAt = `${x.seed} stop ${r.stop} station ${k} of ${r.xs.length}, exit ${r.exit}, passes ${r.passes}`;
          }
          if (dh / run > 0.85) perRec.push(`${x.seed}/${r.stop}@${k}(exit ${r.exit}) ${(dh / run).toFixed(2)}`);
        }
      }
    }
    mkdirSync(LAB, { recursive: true });
    const sorted = [...TIMES].sort((a, b) => a - b);
    writeFileSync(
      LAB + "task1-timing.txt",
      `smoothing fell back from 2 passes in ${WORLDS.flatMap((x) => x.recs).filter((r) => r.passes < 2).length} records (passes: ${WORLDS.flatMap((x) => x.recs.map((r) => r.passes)).join("")})\neligible ${eligible.join("/")}\nmade ${made.join("/")} (${made.reduce((a, b) => a + b, 0)})\nunmade eligible:\n${WHY.join("\n")}\nroute length min/median/max ${Math.min(...lens).toFixed(1)}/${med(lens).toFixed(1)}/${Math.max(...lens).toFixed(1)}\nworst gradient between 2 m stations ${worst.toFixed(3)} at ${worstAt}\nstretches over 0.85: ${perRec.join("; ")}\nms per record mean ${(TIMES.reduce((a, b) => a + b, 0) / TIMES.length).toFixed(1)} median ${sorted[Math.floor(sorted.length / 2)]!.toFixed(1)} worst ${sorted[sorted.length - 1]!.toFixed(1)} (n ${TIMES.length})\ndigest ${digestOf(WORLDS.flatMap((x) => x.recs))}\n`,
    );
    expect(eligible).toEqual(ELIGIBLE);
    expect(made.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(MADE_AT_LEAST);
    // The trail keeps to soil (stations at gradient 0.5 or less, `TRAIL_ROCK`), so the climb between stations is far under the plan's 0.85: the worst of the four worlds is 0.487.
    // History: 1.0 (0.97 was the worst, trails climbed rock) until trailheads reopened on the foothill ground (`FOREST_GEN` 9).
    expect(worst).toBeLessThanOrEqual(0.55);
  });

  it("every route keeps to the rules: start on the flat, end on the site, 2 m stations, nothing in water, on the road side of the pad, or in another stop's reach", () => {
    for (const x of WORLDS) {
      const t = x.w.table;
      for (const r of x.recs) {
        const n = r.xs.length;
        expect(n).toBeGreaterThan(20);
        expect(r.xs[n - 1]).toBe(r.x);
        expect(r.zs[n - 1]).toBe(r.z);
        const u0 = (r.xs[0] as number) - centreOf(t, r.zs[0] as number);
        expect(u0).toBeGreaterThanOrEqual((t.near[r.stop] as number) - 1e-9);
        for (let k = 0; k + 1 < n; k++) {
          const d = Math.hypot((r.xs[k + 1] as number) - (r.xs[k] as number), (r.zs[k + 1] as number) - (r.zs[k] as number));
          expect(d).toBeLessThanOrEqual(2.8);
          expect(d).toBeGreaterThan(0.2);
        }
        for (let k = 0; k < n; k++) {
          const px = r.xs[k] as number;
          const pz = r.zs[k] as number;
          const p = padAt(x.seed, px, pz);
          expect(p === -1 || p === r.stop, `station ${k} is in stop ${p}'s reach`).toBe(true);
          // Chaikin keeps stations within a metre or so of the nodes: allow a node's worth of slack at the sea's edge.
          expect(ground(x.seed, px, pz)).toBeGreaterThanOrEqual(WATER_MIN - 0.5);
          expect(px - centreOf(t, pz)).toBeGreaterThanOrEqual((t.near[r.stop] as number) - 3);
          expect(beyondTown(x.seed, px, pz)).toBe(true);
        }
        expect(r.exit).toBeGreaterThan(0);
        expect(padAt(x.seed, r.xs[r.exit] as number, r.zs[r.exit] as number)).toBe(-1);
        for (let k = 0; k < r.exit; k++) expect(padAt(x.seed, r.xs[k] as number, r.zs[k] as number)).toBe(r.stop);
        expect([0, 1, 2]).toContain(r.leave);
        const fl = Math.hypot(r.fx, r.fz);
        expect(Math.abs(fl - 1)).toBeLessThan(1e-9);
      }
    }
  });

  it("every site keeps the site's rules", () => {
    for (const x of WORLDS) {
      const t = x.w.table;
      for (const r of x.recs) {
        const xB = backX(t, r.stop);
        const z0 = t.z[r.stop] as number;
        const d = Math.hypot(r.x - xB, r.z - z0);
        expect(d).toBeGreaterThanOrEqual(SITE_NEAR);
        expect(d).toBeLessThanOrEqual(SITE_FAR);
        expect(r.x).toBeGreaterThanOrEqual(xB + 60);
        const belt = r.x - centreOf(t, r.z);
        expect(belt).toBeGreaterThanOrEqual(TRAIL_BELT_NEAR);
        expect(belt).toBeLessThanOrEqual(TRAIL_BELT_FAR);
        expect(padAt(x.seed, r.x, r.z)).toBe(-1);
        expect(r.h).toBe(ground(x.seed, r.x, r.z));
        expect(r.h).toBeGreaterThanOrEqual(SITE_HIGH);
        let lo = r.h;
        let hi = r.h;
        for (const [ox, oz] of [[6, 0], [-6, 0], [0, 6], [0, -6], [4.25, 4.25], [-4.25, 4.25], [4.25, -4.25], [-4.25, -4.25]] as const) {
          const g = ground(x.seed, r.x + ox, r.z + oz);
          lo = Math.min(lo, g);
          hi = Math.max(hi, g);
        }
        expect(hi - lo).toBeLessThanOrEqual(SITE_SPAN);
        expect(beyondTown(x.seed, r.x, r.z)).toBe(true);
        expect(inValleyAt(x.seed, r.z)).toBe(false);
        for (let i = cellI(r.x) - 1; i <= cellI(r.x) + 1; i++) {
          for (let j = cellJ(r.z) - 1; j <= cellJ(r.z) + 1; j++) {
            if (!gladeInto(x.seed, i, j)) continue;
            expect(Math.hypot(r.x - (GLADE_R[0] as number), r.z - (GLADE_R[1] as number))).toBeGreaterThanOrEqual(GLADE_RADIUS + GLADE_RAMP + 30);
          }
        }
        // Distinct sites in a world.
        for (const o of x.recs) if (o !== r) expect(o.x !== r.x || o.z !== r.z).toBe(true);
      }
    }
  });

  it("no shelter site is within 40 m of any tower's or mine's site (their cells about it); the least distance is written to the lab", () => {
    let least = Infinity;
    for (const x of WORLDS) {
      for (const r of x.recs) {
        const ti = Math.floor((r.x - FOREST_ORIGIN_X) / TOWER_CELL);
        const tj = Math.floor(r.z / TOWER_CELL);
        for (let a = Math.max(0, ti - 1); a <= ti + 1; a++) {
          for (let b = tj - 1; b <= tj + 1; b++) {
            const s = towerSite(x.seed, a, b);
            if (TOWER_OK[s] === 1) least = Math.min(least, Math.hypot(r.x - (TOWER_X[s] as number), r.z - (TOWER_Z[s] as number)));
            const m = mineSite(x.seed, a, b);
            if (MINE_SITE_OK[m] === 1) least = Math.min(least, Math.hypot(r.x - (MINE_SITE_X[m] as number), r.z - (MINE_SITE_Z[m] as number)));
          }
        }
      }
    }
    void MINE_CELL;
    writeFileSync(LAB + "task1-keep.txt", `least distance between any shelter site and any tower or mine site: ${least.toFixed(1)} m\n`);
    expect(least).toBeGreaterThan(40);
  });

  it("a record made twice in a fresh cache, and with the stops asked in the other order, is the same: pinned digest", () => {
    const first = WORLDS.flatMap((x) => x.recs);
    const d1 = digestOf(first);
    trailheadsForget();
    const again: Trailhead[] = [];
    for (const x of WORLDS) {
      for (let i = x.w.table.n - 1; i >= 0; i--) {
        const r = trailheadOf(x.w, i);
        if (r !== null) again.push(r);
      }
    }
    // Same records, collected in the other order: compare by world and stop.
    const key = (r: Trailhead): string => `${r.seed}:${r.stop}`;
    const byKey = new Map<string, Trailhead>();
    for (const r of again) byKey.set(key(r), r);
    const reordered = first.map((r) => byKey.get(key(r)) as Trailhead);
    expect(reordered.every((r) => r !== undefined)).toBe(true);
    expect(again.length).toBe(first.length);
    expect(digestOf(reordered)).toBe(d1);
    expect(d1).toBe(PINNED);
  });

  it("trailNear finds each record at its site and at each station and answers null 40 m off its box", () => {
    for (const x of WORLDS) {
      for (const r of x.recs) {
        expect(same(trailNear(x.seed, r.x, r.z), r)).toBe(true);
        expect(TRAIL_D[1]).toBeLessThan(1e-9);
        for (let k = r.exit; k < r.xs.length; k += 7) {
          expect(same(trailNear(x.seed, r.xs[k] as number, r.zs[k] as number), r)).toBe(true);
          expect(TRAIL_D[0]).toBeLessThan(1e-6);
        }
        const b = r.box;
        const off: [number, number][] = [[(b[2] as number) + 40, (b[1] as number + (b[3] as number)) / 2], [(b[0] as number) - 40, (b[1] as number + (b[3] as number)) / 2], [r.x, (b[3] as number) + 40], [r.x, (b[1] as number) - 40]];
        for (const [px, pz] of off) {
          const got = trailNear(x.seed, px, pz);
          expect(got === null || !same(got, r)).toBe(true);
        }
      }
    }
    // A point far from every stop, and a seed no thread holds.
    expect(trailNear(SEEDS[0]!, -5000, 0)).toBe(null);
    expect(trailNear(123456789, 100, 100)).toBe(null);
  });

  it("trailheadsOfWindow lists the same records", () => {
    for (const x of WORLDS) expect(trailheadsOfWindow(x.w).map((r) => r.stop)).toEqual(x.recs.map((r) => r.stop));
  });
});

/** The digest of every record of the four worlds (FNV-1a, to the millimetre). */
// History: "5d606082" until the mixed coast (`ROADSIDE_GEN` 5), whose foothill ground moves the land behind the highway.
// History: "94d8af9b" until trailheads reopened on the foothill ground (`FOREST_GEN` 9).
const PINNED = "63681ed7";
