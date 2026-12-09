/**
 * The trailheads in the forest's stream (`game/forest/trailParts.ts`): the records made ahead in slices (a sliced making gives the same record to the bit, and is kept as `trailheadOf` would keep it), the slice's size (pops a millisecond measured and written to the
 * lab, never asserted: the machine is not quiet), the items of each kind found from the HELD windows only (nothing where none is held), within the reach asked, once made and kept; a window let go and held again; and the parts' place in the forest stream.
 */
import "../../src/terrain.js";
import { mkdirSync, writeFileSync } from "./labFs.js";
import { describe, expect, it } from "vitest";
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { createForestStream } from "../../src/game/forest/placeParts.js";
import { KIND_POST, KIND_SHELTER, KIND_STRIP, KIND_WARM, POST_FULL, SHELTER_FULL, STRIP_FULL, TRAIL_POPS, WARM_FULL, distanceToTrailItem, trailEntriesOf, trailItemsNear, trailWarm, windowHeld, type TrailItem } from "../../src/game/forest/trailParts.js";
import { trailKitOf } from "../../src/game/forest/trailKit.js";
import type { RailDraw } from "../../src/game/town/railParts.js";
import { heldWindows } from "../../src/sim/roadside/lookup.js";
import { StopWindow, addWindow, dropWindow, stopNumber } from "../../src/sim/roadside/windows.js";
import { trailFinish, trailJob, trailWork, trailheadHeld, trailheadOf, trailheadsForget, trailheadsOfWindow, type Trailhead } from "../../src/sim/forest/trailhead.js";
import { trailWorlds } from "./trails.js";

const LAB = "/Volumes/CyrusExtSSD/capesorrow-lab/forest-places/trailheads/";

/** Every number of a record, folded bit by bit (FNV-1a over the bytes). */
function digestOf(r: Trailhead): string {
  let h = 0x811c9dc5 | 0;
  const feed = (a: ArrayLike<number>): void => {
    const f = Float64Array.from(a);
    const u = new Uint8Array(f.buffer);
    for (let k = 0; k < u.length; k++) h = Math.imul(h ^ (u[k] as number), 0x01000193);
  };
  feed([r.seed, r.key, r.stop, r.number, r.hash, r.x, r.z, r.h, r.fx, r.fz, r.exit, r.postX, r.postZ, r.leave, r.passes]);
  feed(r.xs);
  feed(r.zs);
  feed(r.box);
  feed(r.chunks);
  return (h >>> 0).toString(16);
}

const WORLDS = trailWorlds();
const W = WORLDS[1]!;
const WIN = heldWindows(W.seed)[0]!;
const BEFORE = new Map<number, string>();
for (const w of WORLDS) for (const r of w.recs) BEFORE.set(w.seed * 1000 + r.stop, digestOf(r));

describe("a record made in slices", () => {
  it("is the same to the bit as the one made at once, for every record of the four worlds, and the slice's cost is measured (written to the lab)", () => {
    const slices: number[] = [];
    let pops = 0;
    let finishMs = 0;
    let finished = 0;
    let kitMs = 0;
    let kits = 0;
    let most = 0;
    for (const w of WORLDS) {
      const win = heldWindows(w.seed)[0]!;
      for (const r of w.recs) {
        const job = trailJob(win, r.stop);
        expect(job).not.toBeNull();
        for (;;) {
          const t0 = performance.now();
          const done = trailWork(job!, TRAIL_POPS);
          slices.push(performance.now() - t0);
          if (done) break;
        }
        pops += job!.pops;
        const t1 = performance.now();
        const rec = trailFinish(job!);
        finishMs += performance.now() - t1;
        finished++;
        most = Math.max(most, performance.now() - t1);
        expect(rec, `stop ${r.stop}`).not.toBeNull();
        expect(digestOf(rec as Trailhead)).toBe(BEFORE.get(w.seed * 1000 + r.stop));
        const t2 = performance.now();
        trailKitOf(r, win);
        kitMs += performance.now() - t2;
        kits++;
      }
    }
    slices.sort((a, b) => a - b);
    const total = slices.reduce((a, b) => a + b, 0);
    const mean = total / slices.length;
    const text = [
      `records ${finished}; TRAIL_POPS ${TRAIL_POPS}`,
      `pops per millisecond ${(pops / total).toFixed(0)} (over ${pops} pops in ${total.toFixed(0)} ms)`,
      `slice of ${TRAIL_POPS} pops: mean ${mean.toFixed(2)} ms, median ${(slices[slices.length >> 1] as number).toFixed(2)} ms, p95 ${(slices[Math.floor(slices.length * 0.95)] as number).toFixed(2)} ms, worst ${(slices[slices.length - 1] as number).toFixed(2)} ms (${slices.length} slices)`,
      `finishing a record (smoothing and nudging, one block): mean ${(finishMs / finished).toFixed(1)} ms, worst ${most.toFixed(1)} ms`,
      `the kit (plan, post, strip; sliced by the scheduler's clock, here run at once): mean ${(kitMs / kits).toFixed(1)} ms`,
      `popsFor1ms ${Math.round((pops / total) * 1)}`,
    ].join("\n") + "\n";
    mkdirSync(LAB, { recursive: true });
    writeFileSync(LAB + "task3-budget.txt", text);
    process.stderr.write(text);
  }, 600_000);

  it("is kept as `trailheadOf` keeps its own: after the warm job, the record is held, `trailheadOf` answers the same object and a second job finds it made", () => {
    trailheadsForget();
    const entries = trailEntriesOf(WIN);
    const e = entries.find((q) => W.recs.some((r) => r.stop === q.stop)) as (typeof entries)[number];
    expect(trailheadHeld(WIN, e.stop)).toBeUndefined();
    const job = trailWarm(e.warm);
    let steps = 0;
    for (;;) {
      const r = job.next();
      if (r.done === true) break;
      steps++;
    }
    expect(steps, "the search was cut into slices").toBeGreaterThan(2);
    expect(e.state).toBe(1);
    const rec = trailheadHeld(WIN, e.stop) as Trailhead;
    expect(rec).not.toBeNull();
    expect(trailheadOf(WIN, e.stop)).toBe(rec);
    expect(digestOf(rec)).toBe(BEFORE.get(W.seed * 1000 + e.stop));
    expect((e.kit as NonNullable<typeof e.kit>).rec).toBe(rec);
    // A job begun again for a stop that is done does nothing.
    const again = trailWarm(e.warm).next();
    expect(again.done).toBe(true);
  }, 120_000);
});

describe("the trail items", () => {
  const out: TrailItem[] = [];

  /** Every entry of the window made (the records are made first, as the scheduler would). */
  function makeAll(): void {
    trailheadsOfWindow(WIN);
    for (const e of trailEntriesOf(WIN)) {
      const g = trailWarm(e.warm);
      while (g.next().done !== true) {
        /* run to the end */
      }
    }
  }

  it("names nothing for a world whose table this thread does not hold", () => {
    for (const k of [KIND_WARM, KIND_POST, KIND_STRIP, KIND_SHELTER]) {
      trailItemsNear(123456789, k, 0, 0, 1e9, out);
      expect(out.length).toBe(0);
    }
  });

  it("names the warm item of a stop not yet made within the reach, each once, and none past it; a made stop is named by the others", () => {
    trailheadsForget();
    for (const e of trailEntriesOf(WIN)) {
      e.state = 0;
      e.items = [];
      e.kit = null;
    }
    const e0 = trailEntriesOf(WIN)[0] as ReturnType<typeof trailEntriesOf>[number];
    trailItemsNear(W.seed, KIND_WARM, e0.warm.x, e0.warm.z, 5, out);
    expect(out).toContain(e0.warm);
    expect(out.length).toBeLessThanOrEqual(2);
    trailItemsNear(W.seed, KIND_WARM, e0.warm.x + 2000, e0.warm.z, 5, out);
    expect(out).not.toContain(e0.warm);
    trailItemsNear(W.seed, KIND_WARM, e0.warm.x, e0.warm.z, 1e9, out);
    expect(out.length).toBe(trailEntriesOf(WIN).length);
    trailItemsNear(W.seed, KIND_SHELTER, e0.warm.x, e0.warm.z, 1e9, out);
    expect(out.length, "no shelter before its record is made").toBe(0);
    makeAll();
    trailItemsNear(W.seed, KIND_WARM, e0.warm.x, e0.warm.z, 1e9, out);
    expect(out.length, "a made stop is no longer warmed").toBe(0);
    const made = trailEntriesOf(WIN).filter((e) => e.state === 1);
    expect(made.length).toBe(W.recs.length);
    trailItemsNear(W.seed, KIND_SHELTER, 0, 0, 1e9, out);
    expect(out.length).toBe(made.length);
    trailItemsNear(W.seed, KIND_POST, 0, 0, 1e9, out);
    expect(out.length).toBe(made.length);
    trailItemsNear(W.seed, KIND_STRIP, 0, 0, 1e9, out);
    expect(out.length).toBeGreaterThanOrEqual(made.length);
    // The reach is each item's own distance.
    const rec = (made[0] as (typeof made)[number]).kit!.rec;
    trailItemsNear(W.seed, KIND_SHELTER, rec.x + 100, rec.z, 99, out);
    expect(out.length).toBe(0);
    trailItemsNear(W.seed, KIND_SHELTER, rec.x + 100, rec.z, 101, out);
    expect(out.map((i) => i.x)).toContain(rec.x);
    // The same item objects each time; keys unique and made of the world's stop number.
    const first = [...out];
    trailItemsNear(W.seed, KIND_SHELTER, rec.x + 100, rec.z, 101, out);
    expect(out).toEqual(first);
    for (let k = 0; k < out.length; k++) expect(out[k]).toBe(first[k]);
    const keys = new Set<number>();
    for (const kind of [KIND_POST, KIND_STRIP, KIND_SHELTER]) {
      trailItemsNear(W.seed, kind, 0, 0, 1e9, out);
      for (const it of out) {
        expect(keys.has(it.key)).toBe(false);
        keys.add(it.key);
        expect(Math.floor(it.key / 256)).toBe(stopNumber(WIN, it.stop));
      }
    }
  }, 300_000);

  it("keeps the streams' reaches: the warm part 1,500 m, the shelters the cabins' 700, the strip the paths' 260", () => {
    expect(WARM_FULL.build).toBe(1500);
    expect(SHELTER_FULL).toEqual({ build: 700, release: 820, near: 160 });
    expect(STRIP_FULL).toEqual({ build: 260, release: 320, near: 260 });
    expect(POST_FULL.near).toBeGreaterThan(1e6);
  });

  it("draws nothing of a window let go, which is held again as a new object with the same keys", () => {
    // A second window over a copy of the table's rows, as a far window would be (a lattice number a stop).
    const lattice = new Uint8Array(WIN.table.n);
    for (let k = 0; k < lattice.length; k++) lattice[k] = k;
    const key = 71;
    const make = (): StopWindow => new StopWindow(W.seed, key, WIN.table, 1000, { zLo: WIN.zLo, zHi: WIN.zHi, lattice });
    const a = make();
    expect(addWindow(a)).toBe(true);
    expect(windowHeld(a)).toBe(true);
    const ea = trailEntriesOf(a);
    expect(ea.length).toBe(trailEntriesOf(WIN).length);
    const w0 = ea[0]!.warm;
    expect(distanceToTrailItem(w0, w0.x + 3, w0.z + 4)).toBeCloseTo(5, 9);
    expect(dropWindow(W.seed, key)).toBe(true);
    expect(windowHeld(a)).toBe(false);
    expect(distanceToTrailItem(w0, w0.x, w0.z), "an item of a window let go is at an infinite distance").toBe(Infinity);
    trailItemsNear(W.seed, KIND_WARM, w0.x, w0.z, 10, out);
    expect(out.some((i) => i.window === a)).toBe(false);
    // Its warm job makes nothing.
    expect(trailWarm(w0).next().done).toBe(true);
    expect(trailheadHeld(WIN, 0)).not.toBe(undefined);
    const b = make();
    expect(addWindow(b)).toBe(true);
    const eb = trailEntriesOf(b);
    expect(eb[0]).not.toBe(ea[0]);
    expect(eb[0]!.warm.key).toBe(w0.key);
    trailItemsNear(W.seed, KIND_WARM, w0.x, w0.z, 1, out);
    expect(out.filter((i) => i.key === w0.key).length).toBeGreaterThanOrEqual(1);
    expect(dropWindow(W.seed, key)).toBe(true);
  }, 120_000);
});

describe("the parts in the forest's stream", () => {
  it("begins the warm job for a stop within 1,500 m of the eye and none beyond 1,700, and the others once it has run", () => {
    // A stop with a trail (one without has no kit for the others to be named of); the stream's creation makes the near records at the start, so only the kit's warm job is left to begin.
    const e = trailEntriesOf(WIN).find((q) => q.state === 1) ?? trailEntriesOf(WIN)[0]!;
    // Back to unmade, for the stream to find.
    trailheadsForget();
    e.state = 0;
    e.items = [];
    e.kit = null;
    const begun: { name: string; slices: Generator }[] = [];
    const mk = (x: number, z: number): RenderHost =>
      ({
        pose: { x, y: 0, z },
        jobs: { begin: (_o: unknown, s: Generator, _p: boolean, name: string) => begun.push({ name, slices: s }), cancel: () => undefined },
        uploads: { dropped: () => undefined, hold: function* () { /* none */ }, stream: () => undefined, made: () => undefined },
        clock: () => 0,
      }) as unknown as RenderHost;
    // Far: nothing begins for this stop (others of the window may be within reach of the far point: only this one's job is looked for).
    const far = createForestStream(mk(e.warm.x + 3000, e.warm.z), {} as unknown as RailDraw, W.seed, false);
    far.seen([]);
    expect(begun.some((b) => b.name === "forest_trail_warm")).toBe(false);
    far.dispose();
    begun.length = 0;
    const stream = createForestStream(mk(e.warm.x + 1400, e.warm.z), {} as unknown as RailDraw, W.seed, false);
    stream.seen([]);
    const warm = begun.filter((b) => b.name === "forest_trail_warm");
    expect(warm.length).toBeGreaterThan(0);
    // Run every warm job to its end, then the stream names the post, the strip and the shelter of the stops made.
    for (const w of warm) while (w.slices.next().done !== true) { /* the scheduler's slices */ }
    begun.length = 0;
    // Stand at the shelter (a tower of cells in reach): the eye within the shelter's, the strip's and the post's reach.
    stream.dispose();
    const done = trailEntriesOf(WIN).filter((q) => q.state === 1);
    expect(done.length).toBeGreaterThan(0);
    const rec = done[0]!.kit!.rec;
    const near = createForestStream(mk(rec.x, rec.z), {} as unknown as RailDraw, W.seed, false);
    near.seen([]);
    const names = new Set(begun.map((b) => b.name));
    expect(names.has("forest_trail")).toBe(true);
    expect(names.has("forest_trail_strip")).toBe(true);
    expect(near.stats().pending).toBeGreaterThan(0);
    near.dispose();
  }, 300_000);
});
