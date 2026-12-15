/**
 * Trailheads keep to soil and to foothills (`FOREST_GEN` 9), over the four worlds of `trails.ts`: no station of any record stands where the ground's own gradient (the root of dx squared plus dz squared) is over `TRAIL_ROCK`; every eligible stop has the
 * foothill weight `TRAIL_FOOT` or more, and a land-side pull-off where the weight is 0 is not eligible; and the marker post stands outside the pad's flat, `POST_OUT` from a station.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { centreOf } from "../../src/sim/roadside/frame.js";
import { heldWindows } from "../../src/sim/roadside/lookup.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { trailEligible } from "../../src/sim/forest/trailSearch.js";
import { POST_CLEAR, POST_OUT, trailheadsOfWindow } from "../../src/sim/forest/trailhead.js";
import { TRAIL_FOOT, TRAIL_ROCK } from "../../src/sim/forest/tunables.js";
import { FOOT_R, foothillInto } from "../../src/sim/town/foothill.js";
import { PULLOFF } from "../../src/sim/roadside/tunables.js";
import { walked } from "../roadside/worlds.js";
import { TRAIL_SEEDS } from "./trails.js";

/** The gradient no station may exceed. */
const LIMIT = TRAIL_ROCK;

describe("trailheads on soil and foothills", () => {
  it("has no station on ground steeper than TRAIL_ROCK", () => {
    let stations = 0;
    let worst = 0;
    let records = 0;
    for (const seed of TRAIL_SEEDS) {
      installStops(seed, walked(seed).table);
      for (const r of trailheadsOfWindow(heldWindows(seed)[0]!)) {
        records++;
        for (let k = 0; k < r.xs.length; k++) {
          const e = elevationSampleAt(seed, r.xs[k] as number, r.zs[k] as number);
          const g = Math.sqrt(e.dx * e.dx + e.dz * e.dz);
          worst = Math.max(worst, g);
          stations++;
          expect(g, `${seed}/${r.stop} station ${k}`).toBeLessThanOrEqual(LIMIT);
        }
      }
    }
    expect(records).toBeGreaterThanOrEqual(24);
    expect(stations).toBeGreaterThan(1000);
    process.stderr.write(`trail soil: ${records} records, ${stations} stations, worst gradient ${worst.toFixed(3)}\n`);
  });

  it("makes a stop eligible only where the foothill weight is TRAIL_FOOT or more, and not a land-side pull-off with none", () => {
    let eligible = 0;
    let none = 0;
    for (const seed of TRAIL_SEEDS) {
      installStops(seed, walked(seed).table);
      const t = heldWindows(seed)[0]!.table;
      for (let i = 0; i < t.n; i++) {
        foothillInto(t.z[i] as number, seed);
        const weight = FOOT_R[0] as number;
        if (trailEligible(t, i)) {
          eligible++;
          expect(weight, `${seed} stop ${i}`).toBeGreaterThanOrEqual(TRAIL_FOOT);
        } else if (t.kind[i] === PULLOFF && t.side[i] === 1 && (t.cut[i] as number) <= 6 && weight === 0) {
          none++;
        }
      }
    }
    // The eligible stops shift from z=5590 to 5500 in world 123 and lose z=8190 in world 424242.
    expect(eligible).toBe(27);
    // At least one land-side pull-off (with a usable pad) stands where the weight is 0, and it is not eligible (the branch above only counts those that are not).
    expect(none).toBeGreaterThan(0);
  });

  it("stands the marker post outside the pad's flat, POST_OUT from a station", () => {
    let n = 0;
    for (const seed of TRAIL_SEEDS) {
      installStops(seed, walked(seed).table);
      const w = heldWindows(seed)[0]!;
      const t = w.table;
      for (const r of trailheadsOfWindow(w)) {
        const u = r.postX - centreOf(t, r.postZ);
        const near = t.near[r.stop] as number;
        const uB = near + (t.depth[r.stop] as number);
        const z0 = t.z[r.stop] as number;
        const half = (t.length[r.stop] as number) / 2;
        const du = Math.max(near - u, u - uB, 0);
        const dz = Math.max(z0 - half - r.postZ, r.postZ - (z0 + half), 0);
        expect(Math.sqrt(du * du + dz * dz), `${seed}/${r.stop} post outside the flat`).toBeGreaterThanOrEqual(POST_CLEAR - 1e-9);
        let least = Infinity;
        for (let k = 0; k < r.xs.length; k++) least = Math.min(least, Math.abs(Math.hypot(r.postX - (r.xs[k] as number), r.postZ - (r.zs[k] as number)) - POST_OUT));
        expect(least, `${seed}/${r.stop} post ${POST_OUT} m from a station`).toBeLessThan(1e-6);
        n++;
      }
    }
    expect(n).toBeGreaterThanOrEqual(24);
  });
});
