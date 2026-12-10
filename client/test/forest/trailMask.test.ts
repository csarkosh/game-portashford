/**
 * The feature mask's trail stage (`sim/forest/gladeMask.ts`, `trailhead.ts`) over every record of four worlds: trees are shut on every station of a route from its `exit` on and at its site, and shut to `SHELTER_CLEAR` about the site and open again over
 * `SHELTER_RAMP`; cover is shut at the site (`GLADE_CORE`) and thinned within `SHELTER_COVER`; 30 m off both the input mask itself comes back (unless a glade or a foot path is there); nothing is ever raised, whatever the input; the stage begins at `exit`
 * (inside the graded reach only the ground cover is thinned, from a metre outside the flat). And what a far miss costs against the mask as it was before the stage (a micro-benchmark, written to the lab and never asserted).
 */
import "../../src/terrain.js";
import type { FeatureMask } from "@csarkosh/engine/sim/features";
import { mkdirSync, writeFileSync } from "./labFs.js";
import { describe, expect, it } from "vitest";
import { padAt } from "../../src/sim/roadside/lookup.js";
import { gladeNear } from "../../src/sim/forest/cells.js";
import { gladeFeatureMask } from "../../src/sim/forest/gladeMask.js";
import { pathNear } from "../../src/sim/forest/pathMask.js";
import { TRAIL_D, trailNear, type Trailhead } from "../../src/sim/forest/trailhead.js";
import { GLADE_COVER, GLADE_CORE, GLADE_CORE_RAMP, PATH_BAND_TREE, PATH_BAND_TREE_RAMP, SHELTER_CLEAR, SHELTER_COVER, SHELTER_RAMP } from "../../src/sim/forest/tunables.js";
import { beyondTown } from "../../src/sim/town/clearing.js";
import { trailWorlds } from "./trails.js";

const LAB = "/Volumes/CyrusExtSSD/capesorrow-lab/forest-places/trailheads/";
const WORLDS = trailWorlds();
const FULL = (): FeatureMask => ({ tree: 1, clutter: 1, meadow: 1, bare: 0, loose: 1 });

/** No glade and no foot path reaches the point, so only the trail stage can touch the mask. */
const alone = (seed: number, x: number, z: number): boolean => !gladeNear(seed, x, z) && !pathNear(seed, x, z) && beyondTown(seed, x, z);

describe("the trail stage of the feature mask", () => {
  it("shuts the trees on every station from the exit on, and at the site", () => {
    let n = 0;
    for (const w of WORLDS) {
      for (const r of w.recs) {
        for (let k = r.exit; k < r.xs.length; k++) {
          const x = r.xs[k] as number;
          const z = r.zs[k] as number;
          if (!alone(w.seed, x, z)) continue;
          const m = gladeFeatureMask(w.seed, x, z, FULL());
          expect(m.tree, `${w.seed}/${r.stop} station ${k}`).toBe(0);
          expect(m.clutter, "cover is shut on the route").toBe(0);
          n++;
        }
        if (alone(w.seed, r.x, r.z)) {
          const m = gladeFeatureMask(w.seed, r.x, r.z, FULL());
          expect(m.tree).toBe(0);
          expect(m.clutter).toBe(0);
          expect(m.meadow).toBe(0);
          expect(m.loose as number).toBeCloseTo(0.2, 9);
        }
      }
    }
    expect(n).toBeGreaterThan(1000);
  });

  it("begins at the exit: a station well inside the graded reach is no part of it", () => {
    let n = 0;
    for (const w of WORLDS) {
      for (const r of w.recs) {
        for (let k = 0; k < r.exit; k++) {
          const x = r.xs[k] as number;
          const z = r.zs[k] as number;
          expect(padAt(w.seed, x, z)).toBe(r.stop);
          if (trailNear(w.seed, x, z) === null) continue;
          if (k <= r.exit - 3 && alone(w.seed, x, z)) {
            expect(TRAIL_D[0] as number).toBeGreaterThan(PATH_BAND_TREE + PATH_BAND_TREE_RAMP);
            expect(gladeFeatureMask(w.seed, x, z, FULL()).tree).toBe(1);
            n++;
          }
        }
      }
    }
    expect(n).toBeGreaterThan(30);
  });

  it("across the graded reach thins the ground cover only: cover shut on the route from 1 m outside the flat, trees and loose as they came, and nothing on the flat", () => {
    let on = 0;
    let flat = 0;
    for (const w of WORLDS) {
      for (const r of w.recs) {
        expect(r.reach).toBeLessThanOrEqual(r.exit);
        for (let k = r.reach; k < r.exit - 2; k++) {
          const x = r.xs[k] as number;
          const z = r.zs[k] as number;
          if (!alone(w.seed, x, z)) continue;
          const input: FeatureMask = { tree: 0.6, clutter: 0.5, meadow: 0.3, bare: 0.2, loose: 0.7 };
          const m = gladeFeatureMask(w.seed, x, z, input);
          expect(m.clutter, `${w.seed}/${r.stop} station ${k}`).toBe(0);
          expect(m.meadow).toBe(0);
          expect(m.tree).toBe(0.6);
          expect(m.loose).toBe(0.7);
          expect(m.bare).toBe(0.2);
          on++;
        }
        // The stations before `reach` stand on the flat or within a metre of it: the first is on the flat, where the mask is the input's own.
        if (r.reach > 0 && alone(w.seed, r.xs[0] as number, r.zs[0] as number)) {
          const input = FULL();
          const m = gladeFeatureMask(w.seed, r.xs[0] as number, r.zs[0] as number, input);
          expect(m.clutter).toBeGreaterThan(0.99);
          expect(m.tree).toBe(1);
          flat++;
        }
      }
    }
    expect(on).toBeGreaterThan(100);
    expect(flat).toBeGreaterThan(10);
  });

  it("shuts the trees to SHELTER_CLEAR about the site and opens them over SHELTER_RAMP; thins cover within SHELTER_COVER", () => {
    const offs: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1], [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]];
    let probes = 0;
    for (const w of WORLDS) {
      for (const r of w.recs) {
        for (const [ox, oz] of offs) {
          for (const d of [3, 6, 8.9, 10.5, 12, 14.5, 16]) {
            const x = r.x + ox * d;
            const z = r.z + oz * d;
            if (!alone(w.seed, x, z)) continue;
            const m = gladeFeatureMask(w.seed, x, z, FULL());
            // The route's own band may reach in (its last stations are at the site): only where it does not is the shelter's clearing the whole answer.
            trailNear(w.seed, x, z);
            const routeNear = (TRAIL_D[0] as number) < PATH_BAND_TREE + PATH_BAND_TREE_RAMP;
            if (d <= SHELTER_CLEAR) expect(m.tree).toBe(0);
            else if (!routeNear && d >= SHELTER_CLEAR + SHELTER_RAMP - 0.6) expect(m.tree).toBeGreaterThan(0.99);
            else if (!routeNear) {
              expect(m.tree).toBeGreaterThanOrEqual(0);
              expect(m.tree).toBeLessThan(1);
            }
            if (d <= GLADE_CORE) expect(m.clutter).toBe(0);
            if (!routeNear && d > GLADE_CORE && d <= SHELTER_COVER) {
              expect(m.clutter).toBeLessThanOrEqual(GLADE_COVER + 1e-9);
              expect(m.clutter).toBeLessThanOrEqual((d - GLADE_CORE) / GLADE_CORE_RAMP + 1e-9);
            }
            if (!routeNear && d >= SHELTER_CLEAR + 0.01) expect(m.clutter).toBe(1);
            probes++;
          }
        }
      }
    }
    expect(probes).toBeGreaterThan(600);
  });

  it("leaves the input mask itself 30 m off the route and the site, and never raises a factor, whatever the input", () => {
    let off = 0;
    let lowered = 0;
    for (const w of WORLDS) {
      for (const r of w.recs) {
        for (let k = r.exit; k < r.xs.length; k += 5) {
          for (const [ox, oz] of [[30, 0], [-30, 0], [0, 30], [0, -30]] as const) {
            const x = (r.xs[k] as number) + ox;
            const z = (r.zs[k] as number) + oz;
            let near = Math.hypot(x - r.x, z - r.z) < 30;
            for (let j = r.reach; j < r.xs.length && !near; j++) near = Math.hypot(x - (r.xs[j] as number), z - (r.zs[j] as number)) < 30 - 1e-6;
            if (near || !alone(w.seed, x, z)) continue;
            const input = FULL();
            expect(gladeFeatureMask(w.seed, x, z, input)).toBe(input);
            off++;
          }
        }
        for (const [x, z] of [[r.x, r.z], [r.x + 4, r.z - 3], [r.x - 10, r.z + 7], [r.xs[r.exit] as number, r.zs[r.exit] as number], [r.xs[r.exit + 5] as number, (r.zs[r.exit + 5] as number) + 1.2]] as const) {
          const input: FeatureMask = { tree: 0.6, clutter: 0.5, meadow: 0.3, bare: 0.2, loose: 0.7 };
          const out = gladeFeatureMask(w.seed, x, z, input);
          expect(out.tree).toBeLessThanOrEqual(0.6);
          expect(out.clutter).toBeLessThanOrEqual(0.5);
          expect(out.meadow).toBeLessThanOrEqual(0.3);
          expect(out.bare).toBe(0.2);
          expect(out.loose as number).toBeLessThanOrEqual(0.7);
          if (out.tree < 0.6) lowered++;
        }
      }
    }
    expect(off).toBeGreaterThan(100);
    expect(lowered).toBeGreaterThan(30);
  });

  it("a point in the route's or the site's reach is the shared object, a miss is the input", () => {
    const w = WORLDS[1]!;
    const r = w.recs[0] as Trailhead;
    const a = gladeFeatureMask(w.seed, r.x, r.z, FULL());
    const b = gladeFeatureMask(w.seed, r.xs[r.exit + 3] as number, r.zs[r.exit + 3] as number, FULL());
    expect(a).toBe(b);
    const input = FULL();
    expect(gladeFeatureMask(w.seed, -5000, 0, input)).toBe(input);
  });
});

describe("what a miss far from the road costs", () => {
  it("writes the mask's miss with and without the trail stage to the lab (never asserted)", () => {
    const w = WORLDS[1]!;
    const seed = w.seed;
    const rng = (() => {
      let s = 12345;
      return (): number => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
    })();
    const N = 20000;
    const inland = new Float64Array(2 * N);
    const roadside = new Float64Array(2 * N);
    const near = new Float64Array(2 * N);
    const recs = w.recs;
    for (let q = 0; q < N; q++) {
      const r = recs[Math.floor(rng() * recs.length)] as Trailhead;
      inland[2 * q] = r.x + 900 + rng() * 800;
      inland[2 * q + 1] = r.z + (rng() - 0.5) * 2000;
      roadside[2 * q] = (r.xs[0] as number) + (rng() - 0.5) * 30;
      roadside[2 * q + 1] = r.z + 700 + rng() * 3000;
      near[2 * q] = (r.box[0] as number) - 20 + rng() * 5;
      near[2 * q + 1] = r.z + (rng() - 0.5) * 200;
    }
    const input = FULL();
    // The mask as it was before the stage: the glade's and the band's asks, then the input.
    const oldMask = (x: number, z: number): FeatureMask => {
      if (gladeNear(seed, x, z) && beyondTown(seed, x, z)) return input;
      if (pathNear(seed, x, z) && beyondTown(seed, x, z)) return input;
      return input;
    };
    const run = (pts: Float64Array, f: (x: number, z: number) => FeatureMask): number => {
      let sink = 0;
      const t0 = performance.now();
      for (let rep = 0; rep < 20; rep++) for (let i = 0; i < N; i++) sink += f(pts[2 * i] as number, pts[2 * i + 1] as number).tree;
      const dt = performance.now() - t0;
      if (sink === 0.123) throw new Error("unreachable");
      return (dt * 1e6) / (20 * N);
    };
    const lines: string[] = [];
    for (const [name, pts] of [["inland", inland], ["road, z away from every pull-off", roadside], ["in a grid, off the box", near]] as const) {
      const f1 = (x: number, z: number): FeatureMask => gladeFeatureMask(seed, x, z, input);
      for (let k = 0; k < 3; k++) {
        run(pts, oldMask);
        run(pts, f1);
      }
      const o = Math.min(run(pts, oldMask), run(pts, oldMask), run(pts, oldMask));
      const n = Math.min(run(pts, f1), run(pts, f1), run(pts, f1));
      lines.push(`${name}: old mask miss ${o.toFixed(1)} ns, with the trail stage ${n.toFixed(1)} ns, ratio ${(n / o).toFixed(2)}`);
    }
    mkdirSync(LAB, { recursive: true });
    writeFileSync(LAB + "task2-cost.txt", lines.join("\n") + "\n");
    expect(lines.length).toBe(3);
  }, 120_000);
});
