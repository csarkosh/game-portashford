// The walkers' planning in slices: run as the scheduler's idle work on a clock that counts the work done (not seconds, so the same on any machine),
// no slice, the first included, is longer than the slice target; and what it plans is what it planned before it was cut up (a digest taken of the
// walkers of the code before it, for each seed), and what the plan made with no scheduler at all.
import "./world.js";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { SLICE_READ_UNITS, SLICE_TARGET_MS, createSyncJobs, sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { describe, expect, it } from "vitest";
import { townGround } from "../../src/game/town/townGeometry.js";
import { WALK_WORK, walkerJob, type Walker } from "../../src/game/town/walkers.js";
import { WORLD_SEEDS } from "./world.js";

/** The walkers' digest on main before the slices (the points to a thousandth of a metre, each walker's numbers and ends), by seed. */
const BEFORE: Record<number, readonly [number, number]> = {
  [seedFromToken("sorrow")]: [330, 4058956797],
  20261121: [316, 3486729935],
  1: [377, 4063607548],
  6: [372, 1119116266],
};

function digest(walkers: readonly Walker[]): number {
  let h = 2166136261;
  const mix = (v: number): void => {
    h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619) >>> 0;
  };
  for (const w of walkers) {
    for (const v of [w.id, w.scale, w.offset, w.speed, w.t0, w.length, w.partner, w.relaxed ? 1 : 0, w.from.building, w.from.unit, w.to.building, w.to.unit]) mix(v);
    for (const v of w.pts) mix(v);
  }
  return h;
}

/**
 * The work done so far, in microseconds of a desktop's time at about: a point of a path made or checked a tenth of one, a fine step of two walkers half, a row of a line's search or a
 * station of an edge seven tenths, a place or a walker looked at a fiftieth. (The weights only make the kinds of work one figure; a pass the job forgot to cut is still
 * a long slice in any weights.) A millisecond of it is a thousand.
 */
const work = (): number => 0.1 * WALK_WORK.scan + 0.5 * WALK_WORK.steps + 0.7 * WALK_WORK.rows + 0.02 * WALK_WORK.looks;
const MS = 1000;

describe("the walkers' planning, cut into slices", () => {
  for (const seed of [seedFromToken("sorrow"), ...WORLD_SEEDS]) {
    it(`seed ${seed}: no slice of the idle work is over the slice target, and the walkers are the ones planned before`, () => {
      const ground = townGround(seed);
      // (The job zeroes the counts as it begins: they are zero before it, so the clock never runs back.)
      for (const k of Object.keys(WALK_WORK)) WALK_WORK[k as keyof typeof WALK_WORK] = 0;
      const jobs = createSyncJobs(() => work() / MS);
      const slices: number[] = [];
      let planned: readonly Walker[] | null = null;
      // As `planWalks` (townParts.ts) runs it.
      function* planWalks(): Slices {
        const job = walkerJob(ground.plan, ground.anchor);
        let from = work();
        for (;;) {
          const step = job.next();
          if (step.done === true) {
            slices.push(work() - from);
            planned = step.value;
            return;
          }
          if (sliceDue(SLICE_READ_UNITS)) {
            slices.push(work() - from);
            yield;
            from = work();
          }
        }
      }
      const owner = {};
      jobs.idle(owner, planWalks());
      let frames = 0;
      while (planned === null && frames < 100000) {
        jobs.run();
        frames++;
      }
      expect(planned).not.toBeNull();
      const walkers = planned as unknown as readonly Walker[];
      const most = Math.max(...slices);
      const over = slices.filter((s) => s > SLICE_TARGET_MS * MS);
      process.stderr.write(`seed ${seed}: ${slices.length} slices over ${frames} frames, longest ${(most / MS).toFixed(2)} ms of work (target ${SLICE_TARGET_MS}), first ${((slices[0] as number) / MS).toFixed(2)}, ${over.length} over the target\n`);
      // A slice ends at the first look at the clock after the target: up to eight units of work after it, the last of them a few tenths of a millisecond (a path's turns and steps checked,
      // a pair's second made), so the slice is held to the target and half a millisecond more; where it was four to six milliseconds (below).
      expect(slices[0] as number).toBeLessThanOrEqual((SLICE_TARGET_MS + 0.5) * MS);
      expect(most).toBeLessThanOrEqual((SLICE_TARGET_MS + 0.5) * MS);
      expect([walkers.length, digest(walkers)]).toEqual(BEFORE[seed]);
      // With no scheduler a job does not cut itself: each `next()` is as long as a step was before the slices (the net and the edges now made, so the figure is
      // a least). The same walkers come out; and the longest step is far over the target (twice it, at least), as the slices' is not.
      const whole = walkerJob(ground.plan, ground.anchor);
      let at = work();
      let longestStep = 0;
      for (;;) {
        const step = whole.next();
        longestStep = Math.max(longestStep, work() - at);
        at = work();
        if (step.done === true) {
          expect(digest(step.value)).toBe(digest(walkers));
          break;
        }
      }
      process.stderr.write(`  uncut: longest step ${(longestStep / MS).toFixed(2)} ms of work\n`);
      expect(longestStep).toBeGreaterThan(SLICE_TARGET_MS * MS * 2);
    });
  }
});
