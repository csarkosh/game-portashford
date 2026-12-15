// The extras a room's people may carry over their own clip and look (`Nudge.pace`, `stand`, `phase`, `hide`, `look`): a body without them is drawn exactly as before.
import { describe, expect, it } from "vitest";
import manifest from "../../assets/models/people.json" with { type: "json" };
import { MIN_WALK_PACE, STAND_CLIPS, paceBin, standIndex, walkRate, walksAt } from "../../src/game/town/peopleClips.js";
import { HELD, PACED, RUNS, STANDS, WALKS, isStanding, playOf } from "../../src/game/town/peopleParts.js";
import { ACTS, newReact, nudgeOf, type Nudge } from "../../src/game/town/peopleReact.js";

const nudge = (over: Partial<Nudge> = {}): Nudge => ({ dx: 0, dy: 0, dz: 0, yaw: 0, lx: 1, lz: 0, lean: 0, dive: -1, act: "dive", run: false, ...over });

/** What the people's parts chose before the extras were there (the code of `peopleParts.ts` as it was). */
function was(has: (name: string) => boolean, off: boolean, n: Nudge): number {
  if (!off) return 0;
  if (n.dive >= 0) return has(n.act) ? (n.held === true ? 200 : 1) + ACTS.indexOf(n.act) : 0;
  if (n.run && has("run")) return 100;
  return n.walk === true && has("walk") ? 102 : 0;
}

describe("playOf", () => {
  it("is what it always was for a body with no pace and no standing clip, whatever else it is doing", () => {
    const models: ((name: string) => boolean)[] = [() => true, () => false, (name) => name === "walk", (name) => name === "run", (name) => name === "dive"];
    for (const has of models)
      for (const off of [false, true])
        for (const dive of [-1, 0, 1.5])
          for (const act of ACTS)
            for (const run of [false, true])
              for (const walk of [undefined, false, true])
                for (const held of [undefined, false, true]) {
                  const n = nudge({ dive, act, run, ...(walk === undefined ? {} : { walk }), ...(held === undefined ? {} : { held }) });
                  expect(playOf(has, off, n)).toBe(was(has, off, n));
                }
    expect([WALKS, RUNS, HELD]).toEqual([102, 100, 200]);
  });
  it("walks at the pace it is given, and stands below the least pace, in the standing clip it names or its own", () => {
    const has = (): boolean => true;
    expect(playOf(has, true, nudge({ walk: true, pace: 1.2 }))).toBe(PACED);
    expect(playOf(has, true, nudge({ walk: true, pace: MIN_WALK_PACE }))).toBe(PACED);
    expect(playOf(has, true, nudge({ walk: true, pace: MIN_WALK_PACE - 0.01 }))).toBe(0);
    expect(playOf(has, true, nudge({ walk: true, pace: 0.1, stand: "look" }))).toBe(STANDS + standIndex("look"));
    expect(playOf(has, true, nudge({ stand: "browse" }))).toBe(STANDS + standIndex("browse"));
    expect(playOf(has, true, nudge({ walk: false, stand: "idle", pace: 0 }))).toBe(STANDS + standIndex("idle"));
    // (A clip the model lacks, or one that is not a standing clip, is their own.)
    expect(playOf((name) => name !== "look", true, nudge({ stand: "look" }))).toBe(0);
    expect(playOf(has, true, nudge({ stand: "sit_table" }))).toBe(0);
    // (The dive and the run come before.)
    expect(playOf(has, true, nudge({ dive: 0.2, stand: "look" }))).toBeLessThan(HELD);
    expect(playOf(has, true, nudge({ run: true, stand: "look", pace: 1 }))).toBe(RUNS);
  });
  it("numbers each standing clip once, under the walk's numbers' ceiling for the table's bytes", () => {
    for (const [i, name] of STAND_CLIPS.entries()) {
      expect(isStanding(STANDS + i)).toBe(true);
      expect(standIndex(name)).toBe(i);
    }
    expect(isStanding(STANDS + STAND_CLIPS.length)).toBe(false);
    for (const code of [0, 1, RUNS, 101, WALKS, PACED, HELD]) expect(isStanding(code)).toBe(false);
    expect(STANDS + STAND_CLIPS.length).toBeLessThan(HELD);
    expect(new Set(STAND_CLIPS).size).toBe(STAND_CLIPS.length);
  });
  it("names only clips the models carry", () => {
    const carried = new Set(manifest.clips);
    for (const name of STAND_CLIPS) expect(carried.has(name), name).toBe(true);
    expect(carried.has("walk")).toBe(true);
  });
});

describe("the walk's pace", () => {
  it("sets the clip's rate from the ground speed and the manifest's stride, so the feet keep to the ground", () => {
    for (const p of manifest.people) {
      const spec = { stride: p.walk.stride_m, cycle: p.walk.cycle_s, stored: p.walk.stored };
      for (const speed of [0.4, 0.8, 1.2, 1.35]) {
        for (const scale of [0.95, 1, 1.04]) {
          const rate = walkRate(paceBin(speed), spec, scale);
          // Clip seconds a second, over the seconds of a cycle, is cycles a second; a cycle is a stride of the model's size.
          const cycles = rate / (spec.cycle * spec.stored);
          expect(cycles * spec.stride * scale).toBeCloseTo(paceBin(speed), 6);
        }
      }
    }
    expect(walkRate(0.8, { stride: 1.2, cycle: 1, stored: 1 }, 1)).toBeLessThan(walkRate(1.3, { stride: 1.2, cycle: 1, stored: 1 }, 1));
  });
  it("is held to a twentieth of a metre a second, and below the least pace it is not a walk", () => {
    expect(paceBin(1.23)).toBeCloseTo(1.25, 9);
    expect(paceBin(1.21)).toBeCloseTo(1.2, 9);
    expect(walksAt(0.34)).toBe(false);
    expect(walksAt(0.35)).toBe(true);
  });
});

describe("nudgeOf with the extras", () => {
  it("leaves them out of a nudge for a body that has none, and takes them off a record another body left them in", () => {
    const set = newReact();
    // A body with a schedule offset and no extras: the nudge has exactly the keys it always had.
    const m = { ...baseMind() };
    set.minds.set(1, m);
    const n = nudge();
    expect(nudgeOf(set, 1, 0, n)).toBe(true);
    expect(Object.keys(n).sort()).toEqual(Object.keys(nudge({ walk: false, held: false, wy: NaN })).sort());
    // A body with extras gets them.
    const m2 = { ...baseMind(), pace: 1.1, stand: "look", phase: 3, hide: true, look: 77 };
    set.minds.set(2, m2);
    expect(nudgeOf(set, 2, 0, n)).toBe(true);
    expect([n.pace, n.stand, n.phase, n.hide, n.look]).toEqual([1.1, "look", 3, true, 77]);
    // And the same record, written for one with none, has none.
    expect(nudgeOf(set, 1, 0, n)).toBe(true);
    expect(Object.keys(n).sort()).toEqual(Object.keys(nudge({ walk: false, held: false, wy: NaN })).sort());
  });
  it("moves a body that stands in one of the extras though it is on its place", () => {
    const set = newReact();
    const m = { ...baseMind(), ox: 0, oz: 0, turned: 0, stand: "browse" };
    set.minds.set(5, m);
    expect(nudgeOf(set, 5, 0, nudge())).toBe(true);
    const bare = { ...baseMind(), ox: 0, oz: 0, turned: 0 };
    set.minds.set(6, bare);
    expect(nudgeOf(set, 6, 0, nudge())).toBe(false);
  });
});

function baseMind(): NonNullable<ReturnType<ReturnType<typeof newReact>["minds"]["get"]>> {
  return { ox: 0.5, oz: 0, fx: 0, fz: 0, tx: 0, tz: 0, t: 0, dur: 0, hop: 0, lean: 0, lx: 1, lz: 0, stay: 0, home: false, turnTo: 0, turnLeft: 0, turned: 0, turnFrom: 0, blend: 1, dive: -1, wx: 0, wz: 0, dvx: 0, dvz: 1, dyaw: 0, cx: 0, cz: 0, cvx: 0, cvz: 0, act: "dive", reach: Infinity, afrom: NaN, run: false, walk: false, hold: NaN, wy: NaN, leapt: -1e9, bumped: -1e9, greeted: -1e9, talked: -1e9, lines: 0, bumps: 0, stamp: 0 };
}
