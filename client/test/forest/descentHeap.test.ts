import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
v8.setFlagsFromString("--expose_gc");
// The hot lookups are held to allocate nothing wherever V8 does not fold a call into its caller (it does not always, and it varies from run to run), so the loops below are compiled with that folding off:
// a function that hands back a fraction then allocates in every run, not in some. Set here, before any loop runs; the flag is this process's only (vitest runs each file in its own forked process).
v8.setFlagsFromString("--max-inlined-bytecode-size=0");
const gcNow = vm.runInNewContext("gc") as () => void;

/** What `n` calls of `run` cost the heap: the bytes it grew by from a collected heap and the minor collections it made. */
async function cost(run: (n: number) => number, n: number): Promise<{ grew: number; minors: number }> {
  let minors = 0;
  const watch = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
  });
  watch.observe({ entryTypes: ["gc"] });
  gcNow();
  await new Promise((r) => setImmediate(r));
  // The collection just asked for is not this run's: its records are taken out before the count starts.
  watch.takeRecords();
  minors = 0;
  const before = v8.getHeapStatistics().used_heap_size;
  const sink = run(n);
  const grew = v8.getHeapStatistics().used_heap_size - before;
  await new Promise((r) => setImmediate(r));
  // An observer is told of its records a turn of the loop after they are queued, which is after this: the ones still queued are counted here, or a collection made by the run would never be.
  for (const e of watch.takeRecords()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
  watch.disconnect();
  if (sink === 0.123) throw new Error("unreachable");
  return { grew, minors };
}

import { seedFromToken } from "@csarkosh/engine/game/seed";
import { townStart } from "../../src/sim/town/start.js";
import { activeWorking, openWorking, nearestOpenMine } from "../../src/sim/inside/mineRooms.js";
import { SNEAK, CROUCH, stepPosture, stepGuard, screened, resetSneak } from "../../src/game/forest/mineInside/stealth.js";
import { CatchPicture } from "../../src/game/forest/mineScare/caught.js";
import type { ClipFrames } from "../../src/game/scare/frames.js";
import type { ScareSurface } from "../../src/game/scare/layers.js";
import { stepRace, startRace, resetRace, RACE } from "../../src/game/forest/mineInside/race.js";
import { ThoughtVoice } from "../../src/game/forest/mineScare/thoughtVoice.js";
import { stepThoughts } from "../../src/game/forest/mineInside/thoughts.js";
import { stepMineCaption } from "../../src/game/forest/mineInside/captions.js";
import { Encounter, sight } from "../../src/game/forest/mineScare/encounter.js";
import { CASE, locate, animateWorks, resetVisit } from "../../src/game/forest/mineInside/case.js";

describe("mine frame budget", () => {
  it("keeps new frame paths free of allocation syntax", () => {
    const check = (src: string) => /\bnew\s|\.\.\.|=>|\.(map|filter|reduce|forEach|push|slice|find)\(|=\s*\[|=\s*\{/.test(src);
    const src = readFileSync(new URL("../../src/game/forest/mineInside/case.ts", import.meta.url), "utf8");
    const stealth = readFileSync(new URL("../../src/game/forest/mineInside/stealth.ts", import.meta.url), "utf8");
    for (const body of [
      stealth.slice(stealth.indexOf("function enterWatch"), stealth.indexOf("export function stepGuard")),
      CatchPicture.prototype.step.toString(),
      src.slice(src.indexOf("consume(press"), src.indexOf("dispose()")),
      stepRace.toString(),
      stepMineCaption.toString(),
      stepThoughts.toString(),
      ThoughtVoice.prototype.frame.toString(),
      locate.toString(),
      animateWorks.toString(),
      stepPosture.toString(),
      screened.toString(),
      stepGuard.toString(),
      sight.toString(),
      Encounter.prototype.tick.toString(),
    ]) {
      expect(check(body)).toBe(false);
      expect(check(body + " const leak = [];")).toBe(true);
    }
  });
  it("measures passage, machinery and the scare in motion and catches a retained object", async () => {
    const seed = seedFromToken("qabtrmqem"),
      a = townStart(seed);
    openWorking(seed, nearestOpenMine(seed, a.x, a.z, 12)!.id);
    const room = activeWorking.room!,
      work = activeWorking.maze!.descent!;
    const q = work.landings[0]!,
      s = q.s + 25,
      d = q.d;
    const eye = new Float64Array([room.ox + s * room.tx - d * room.nx, room.floorY + 1.6, room.oz + s * room.tz - d * room.nz, -room.tx, -room.tz]);
    const lamps = Array.from({ length: 17 }, (_, j) => ({ x: eye[0]! - room.tx * (5 + j * 2), z: eye[2]! - room.tz * (5 + j * 2), y: room.floorY + 2.5 }));
    const e = new Encounter(23, false);
    resetVisit(1, work);
    CASE.opened = 2;
    const v = work.vaults[2]!;
    SNEAK.enabled = true;
    SNEAK.stance = CROUCH;
    const frames = { count: 30, decoded: 30, image: () => null } as unknown as ClipFrames;
    const layers = { size: () => {}, clear: () => {}, show: () => {} } as unknown as ScareSurface;
    const picture = new CatchPicture(frames, false, layers);
    const speech = new ThoughtVoice();
    const ctx = { currentTime: 0 } as AudioContext;
    const bus = {} as AudioNode;
    // Exercise the steady-state frame before a recording has decoded.
    speech.frame(ctx, bus, false);
    const run = (n: number) => {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        CASE.at[0] = s - (i % 16) * 0.03125;
        CASE.at[1] = d;
        locate(work, CASE.at);
        animateWorks(work, 0.016);
        if ((i & 255) === 0) e.reset();
        // Exercise clearance and unobstructed/blocked lines of sight,
        // alternating between the guarded chamber and the original walk.
        if (i & 128) {
          CASE.at[0] = v.s + 3.36;
          CASE.at[1] = v.d + (i % 32) * 0.15625;
          stepPosture(work, CASE.at, 0.016, i * 16);
          stepGuard(work, CASE.opened, CASE.at, 0.016);
        } else SNEAK.room = -1;
        e.tick(0.016, eye, lamps);
        stepMineCaption(.016, (i & 255) === 0 ? 9 : e.cue);
        stepThoughts(CASE, work, 1, .016);
        speech.frame(ctx, bus, (i & 64) !== 0);
        picture.step(SNEAK.caught, e.watching && e.visible);
        if ((i & 2047) === 1024) startRace(0,0,false,!!(i&2048));
        if (RACE.phase) {
          const end=work.landings[3]!;
          CASE.at[0]=end.s; CASE.at[1]=end.d;
          stepRace(work,room,CASE.at,CASE,.032,false);
          if (RACE.done || RACE.retry) resetRace();
        }
        sum += sight(eye, lamps, 13, false) + e.mill;
      }
      return sum;
    };
    // Train both entry states across collection boundaries. 50k ends
    // outside the room, 100k ends under the sentry lamp.
    run(50000);
    await cost(run, 100000);
    await cost(run, 100000);
    const result = await cost(run, 100000);
    resetRace();
    resetSneak(work);
    openWorking(0, 0);
    CASE.visit = 0;
    const keep: unknown[] = new Array(64);
    const mutant = await cost((n) => {
      for (let i = 0; i < n; i++) keep[i % 64] = { i };
      return keep.length;
    }, 100000);
    expect(mutant.grew > 500000 || mutant.minors > 0).toBe(true);
    expect(result.minors).toBe(0);
    expect(result.grew).toBeLessThan(500000);
  });
});
