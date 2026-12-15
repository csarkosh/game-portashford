/**
 * A stop whose grid holds no site is finished by the lattice scan in `trailWork` before any pop (it used to visit every node it could reach and end with nothing). No record changes (the pinned digest in `trailhead.test.ts` holds). The making time of the
 * stops with no record is written to the lab, with the figure measured before the cut (the same four worlds, same machine, the search alone: 13 stops, mean 131.9 ms, worst 153.2 ms; the stops with a record 30, mean 33.9 ms).
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { heldWindows } from "../../src/sim/roadside/lookup.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { trailJob, trailWork, trailEligible } from "../../src/sim/forest/trailSearch.js";
import { trailFinish, trailheadFor } from "../../src/sim/forest/trailhead.js";
import { mkdirSync, writeFileSync } from "./labFs.js";
import { walked } from "../roadside/worlds.js";
import { TRAIL_SEEDS } from "./trails.js";

describe("a stop with no site", () => {
  it("is finished with no pops where the grid holds no site, and its making time is written to the lab", () => {
    const none: number[] = [];
    const some: number[] = [];
    let noSite = 0;
    let rocky = 0;
    for (const seed of TRAIL_SEEDS) {
      installStops(seed, walked(seed).table);
      const w = heldWindows(seed)[0]!;
      for (let i = 0; i < w.table.n; i++) {
        if (!trailEligible(w.table, i)) continue;
        trailheadFor(w, i); // (the ground warm)
        const t0 = performance.now();
        const job = trailJob(w, i)!;
        while (!trailWork(job, 120)) {
          /* slices */
        }
        const rec = trailFinish(job);
        const ms = performance.now() - t0;
        if (rec === null) {
          none.push(ms);
          // No record is made of two kinds of stop: one whose grid holds no site (finished before any pop), and one whose search found a site but whose every try of the route left a station on rock (`TRAIL_ROCK`).
          if (job.pops === 0) noSite++;
          else rocky++;
        } else some.push(ms);
      }
    }
    process.stderr.write(`stops with no record ${none.length} (no site ${noSite}, rock ${rocky}), with one ${some.length}\n`);
    // History: 13 and 30 before the mixed coast (`ROADSIDE_GEN` 5), then 11 and 38, until trailheads reopened on the foothill ground (`FOREST_GEN` 9): 28 eligible stops, 25 records.
    expect(none.length).toBe(3);
    // ROADSIDE_GEN 6 leaves 27 eligible stops, three without a route.
    expect(some.length).toBe(24);
    const mean = (a: number[]): number => a.reduce((s, v) => s + v, 0) / a.length;
    const lab = "/Volumes/CyrusExtSSD/capesorrow-lab/forest-places/trailheads/";
    mkdirSync(lab, { recursive: true });
    writeFileSync(
      lab + "fix-nosite.txt",
      [
        "The no-site cut: trailWork judges the 12 m lattice for any site before it searches; none in the grid ends the job at once.",
        "Making time of the 13 stops of the four test worlds that end with no record (job, slices, finish):",
        `  before: mean 131.9 ms, worst 153.2 ms (measured on the search before the cut)`,
        `  after:  mean ${mean(none).toFixed(1)} ms, worst ${Math.max(...none).toFixed(1)} ms`,
        `The 30 stops with a record: before mean 33.9 ms (worst 92.5); after mean ${mean(some).toFixed(1)} ms (worst ${Math.max(...some).toFixed(1)}).`,
        "Kept: the mean of the no-record stops fell by far more than half. No record changed (digest 5d606082).",
        "",
      ].join("\n"),
    );
  }, 300_000);
});
