import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { coldSpawn, redWindows, sceneRedFor, openingFor } from "../../src/game/coldOpen/coldWorld.js";
import { dockFor } from "../../src/game/coldOpen/dock.js";
import { homeFor } from "../../src/game/coldOpen/home.js";
import { aimAt } from "../../src/game/coldOpen/lookSteer.js";
import { DOCK_RED_FAR, lookedAsAPerson } from "../../src/game/coldOpen/redLook.js";
import { sweepEnd } from "../../src/game/coldOpen/sweep.js";
import { LINE1_AT, SWEEP_AT, TOWN_AT, TURN_AT, dockEyeY, wakeLookAt, wakeScript } from "../../src/game/coldOpen/wake.js";
import { walkGround } from "../../src/sim/car/start.js";
import { ALL_SEEDS } from "../inside/seeds.js";

/**
 * The waking script: she wakes at the dock's end facing the sea, turns to the town at 3.0 s so her look lands on a red window by 4.6 s, and
 * the sweep to home follows at 5.0 s. Over the 26 worlds the tests name (`ALL_SEEDS`).
 */

const yawGap = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b));

describe("the waking script", () => {
  const dock = { x: 10, z: 20, yaw: 0.7, root: { x: 10, z: 0 }, inland: { x: 0, z: -1 }, deck: 1, kind: "pier" as const };
  const town = { x: 10, y: 9, z: -40 };
  const home = { aim: { x: 80, y: 12, z: -90 } } as never;

  it("keeps the sea until 3.0 s, then turns to the town look by 4.6 s", () => {
    const keys = wakeScript(dock, town, home, false, 3);
    expect(keys.map((k) => k.at)).toEqual([0, TURN_AT, TOWN_AT]);
    expect(TURN_AT).toBe(3);
    expect(TOWN_AT).toBeCloseTo(4.6, 9);
    expect(SWEEP_AT).toBe(5);
    expect(LINE1_AT).toBe(1);
    for (let i = 1; i < keys.length; i++) expect(keys[i]!.at).toBeGreaterThan(keys[i - 1]!.at);
    expect(keys[0]!.look).toEqual({ yaw: dock.yaw, pitch: 0 });
    expect(keys[1]!.look).toEqual(keys[0]!.look);
    expect(keys.at(-1)!.look).toEqual(aimAt({ x: dock.x, y: 3, z: dock.z }, town));
  });

  it("turns the shorter way, softly, over 1.6 s", () => {
    const keys = wakeScript({ ...dock, yaw: 3 }, { x: 10, y: 3, z: 20 + 1 }, null, false, 3);
    const a = wakeLookAt(keys, TURN_AT);
    expect(a.yaw).toBe(3);
    const end = keys.at(-1)!.look;
    expect(Math.abs(yawGap(end.yaw, 3))).toBeLessThan(Math.PI);
    const mid = wakeLookAt(keys, (TURN_AT + TOWN_AT) / 2);
    expect(Math.abs(yawGap(mid.yaw, 3)) + Math.abs(yawGap(mid.yaw, end.yaw))).toBeCloseTo(Math.abs(yawGap(end.yaw, 3)), 9);
    expect(Math.abs(yawGap(mid.yaw, 3))).toBeCloseTo(Math.abs(yawGap(end.yaw, 3)) / 2, 9);
    const early = wakeLookAt(keys, TURN_AT + 0.1);
    expect(Math.abs(yawGap(early.yaw, 3))).toBeLessThan(0.01 * Math.abs(yawGap(end.yaw, 3)) * 10);
    expect(wakeLookAt(keys, 99)).toEqual(end);
    expect(wakeLookAt(keys, -1)).toEqual(keys[0]!.look);
  });

  it("under calm, ends looking at home at 8.0 s after a 3 s turn from 5.0 s", () => {
    const keys = wakeScript(dock, town, home, true, 3);
    expect(keys.map((k) => k.at)).toEqual([0, 5, 8]);
    expect(keys.at(-1)!.look).toEqual(aimAt({ x: dock.x, y: 3, z: dock.z }, (home as { aim: { x: number; y: number; z: number } }).aim));
  });
});

describe("the waking opening on each world", () => {
  it("starts at the dock", () => {
    for (const seed of ALL_SEEDS) {
      const d = dockFor(seed);
      expect(coldSpawn(seed), `seed ${seed}`).toEqual({ x: d.x, z: d.z, yaw: d.yaw });
    }
  });

  it("turns her look to the nearest red window a person looks at from the dock start, (the 60 m inland point is a safety net only)", () => {
    let seen = 0;
    const ends: number[] = [];
    const dists: string[] = [];
    for (const seed of ALL_SEEDS) {
      const ground = walkGround(seed);
      const town = directorTown(seed, ground);
      const dock = dockFor(seed);
      const eye = dockEyeY(seed, dock);
      expect(sceneRedFor(seed), `seed ${seed}`).not.toBeNull();
      const reds = redWindows(seed, { x: dock.x, y: eye, z: dock.z }, town, DOCK_RED_FAR);
      const inSight = reds.filter((r) => r.seen !== false && Math.hypot(r.x - dock.x, r.z - dock.z) <= DOCK_RED_FAR);
      if (inSight.length > 0) seen++;
      const o = openingFor(seed, false, town);
      expect(o.line1At).toBe(LINE1_AT);
      expect(o.sweepAt).toBe(homeFor(seed) === null ? null : SWEEP_AT);
      // The look she turns to is the nearest red window a person looks at (every world has one); the inland net is not used.
      const last = o.keys.at(-1)!;
      const nearestD = Math.min(...inSight.map((r) => Math.hypot(r.x - dock.x, r.z - dock.z)));
      dists.push(`${seed}: ${nearestD.toFixed(0)}`);
      const person = reds.filter((r) => lookedAsAPerson(dock, eye, r, DOCK_RED_FAR));
      expect(person.length, `seed ${seed}`).toBeGreaterThan(0);
      const near = person.reduce((a, b) => (Math.hypot(a.x - dock.x, a.z - dock.z) <= Math.hypot(b.x - dock.x, b.z - dock.z) ? a : b));
      const want = aimAt({ x: dock.x, y: eye, z: dock.z }, near);
      expect(Math.abs(yawGap(last.look.yaw, want.yaw)), `seed ${seed}`).toBeLessThan(1e-9);
      expect(last.look.pitch, `seed ${seed}`).toBeCloseTo(want.pitch, 9);
      if (o.sweep === null) continue;
      const end = SWEEP_AT + sweepEnd(o.sweep);
      expect(o.line2At, `seed ${seed}`).toBe(end);
      expect(o.handOver, `seed ${seed}`).toBe(end);
      ends.push(end);
    }
    // Her line 2 asks "Why are the windows red?": every world shows her one, and the town look lands on it.
    expect(seen).toBe(ALL_SEEDS.length);
    if (process.env.WAKE_TABLE) process.stdout.write(`red in sight ${seen}/${ALL_SEEDS.length}; handOver ${Math.min(...ends).toFixed(2)} to ${Math.max(...ends).toFixed(2)} s\n${dists.join("; ")}\n`);
  });

  it("looks 60 m inland, 4 m over her eye, where the buildings hide every red window (the safety net)", () => {
    for (const seed of [20261121, 8, 13]) {
      const town = { ...directorTown(seed, walkGround(seed)), blocked: () => true };
      const dock = dockFor(seed);
      const eye = dockEyeY(seed, dock);
      const o = openingFor(seed, false, town);
      const want = aimAt({ x: dock.x, y: eye, z: dock.z }, { x: dock.x + dock.inland.x * 60, y: eye + 4, z: dock.z + dock.inland.z * 60 });
      const last = o.keys.at(-1)!;
      expect(last.at, `seed ${seed}`).toBeCloseTo(TOWN_AT, 9);
      expect(Math.abs(yawGap(last.look.yaw, want.yaw)), `seed ${seed}`).toBeLessThan(1e-9);
      expect(last.look.pitch, `seed ${seed}`).toBeCloseTo(want.pitch, 9);
    }
  });

  it("under calm: no sweep, line 2 and the hand-over at 8.0 s", () => {
    for (const seed of ALL_SEEDS) {
      const o = openingFor(seed, true, directorTown(seed, walkGround(seed)));
      expect(o.sweep).toBeNull();
      expect(o.sweepAt).toBeNull();
      expect([o.line2At, o.handOver]).toEqual([8, 8]);
      expect(o.home).toEqual(homeFor(seed));
    }
  });
});
