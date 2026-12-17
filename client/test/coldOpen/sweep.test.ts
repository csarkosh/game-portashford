import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { PLAYER_EYE_OFFSET, PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { dockFor, type DockStart } from "../../src/game/coldOpen/dock.js";
import { homeFor, type Home } from "../../src/game/coldOpen/home.js";
import { aimAt, type LookTarget } from "../../src/game/coldOpen/lookSteer.js";
import { sightBlocked, skylineOf, townSkyline, type Skyline } from "../../src/game/coldOpen/skyline.js";
import { SWEEP, sweepEnd, sweepPath, sweepPlaces, sweepPoseAt, type CameraPose, type SweepPath } from "../../src/game/coldOpen/sweep.js";
import { walkGround } from "../../src/sim/car/start.js";
import { footGround } from "../../src/sim/footGround.js";
import { STRIDE } from "../../src/sim/town/solid.js";
import { ALL_SEEDS } from "../inside/seeds.js";

/**
 * The sweep: one camera move from her eye at the end of the pier, up over the town to home, a hold there, and back into her eye facing
 * home. Over the 26 worlds the tests name (`ALL_SEEDS`), and on a made town with one tall tower on the way.
 */

const STEP = 1 / 120;
const DEG = Math.PI / 180;

/** The signed difference of two yaws, the shorter way round. */
const yawGap = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** The town look the tests start from: a point 60 m inland of the dock along `inland`, 4 m up from the eye. */
function townLook(dock: DockStart, eye: number): LookTarget {
  return aimAt({ x: dock.x, y: eye, z: dock.z }, { x: dock.x + dock.inland.x * 60, y: eye + 4, z: dock.z + dock.inland.z * 60 });
}

/** The pose every 1/120 s from the start to the end, and the end itself. */
function samples(p: SweepPath): { t: number; pose: CameraPose }[] {
  const out: { t: number; pose: CameraPose }[] = [];
  const end = sweepEnd(p);
  for (let k = 0; ; k++) {
    const t = Math.min(k * STEP, end);
    out.push({ t, pose: sweepPoseAt(p, t, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }) });
    if (t >= end) break;
  }
  return out;
}

type Ground = { heightAt(x: number, z: number): number };

/** Every bar a sweep is held to, for one town. Returns the worst step, turn rate (degrees a second) and clearances found. */
function holdsTo(label: string, p: SweepPath, dock: DockStart, home: Pick<Home, "aim">, from: LookTarget, eye: number, sky: Skyline, ground: Ground) {
  const { rise, over, arrive, hold, back } = p.phases;
  expect([rise, arrive, hold], label).toEqual([SWEEP.rise, SWEEP.arrive, SWEEP.hold]);
  expect(over, label).toBeGreaterThanOrEqual(SWEEP.over);
  expect(back, label).toBeGreaterThanOrEqual(SWEEP.back);
  expect(sweepEnd(p), label).toBeCloseTo(rise + over + arrive + hold + back, 9);
  expect(p.seconds, label).toBe(sweepEnd(p));
  // The beam starts its fade as the camera arrives.
  expect(p.beamAt, label).toBeCloseTo(rise + over, 9);

  // Her eye at the start, with the town look.
  const first = sweepPoseAt(p, 0, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 });
  expect(first.x, label).toBeCloseTo(dock.x, 6);
  expect(first.y, label).toBeCloseTo(eye, 6);
  expect(first.z, label).toBeCloseTo(dock.z, 6);
  expect(Math.abs(yawGap(first.yaw, from.yaw)), label).toBeLessThan(1e-9);
  expect(first.pitch, label).toBeCloseTo(from.pitch, 9);

  // Her eye at the end, facing home: the hand-over has no jump.
  const end = sweepEnd(p);
  const last = sweepPoseAt(p, end, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 });
  const facing = aimAt({ x: dock.x, y: eye, z: dock.z }, home.aim);
  expect(last.x, label).toBeCloseTo(dock.x, 6);
  expect(last.y, label).toBeCloseTo(eye, 6);
  expect(last.z, label).toBeCloseTo(dock.z, 6);
  expect(Math.abs(yawGap(last.yaw, facing.yaw)), label).toBeLessThan(0.001);
  expect(Math.abs(last.pitch - facing.pitch), label).toBeLessThan(0.001);
  // Clamped either side.
  expect(sweepPoseAt(p, end + 5, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 })).toEqual(last);
  expect(sweepPoseAt(p, -1, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 })).toEqual(first);

  let worstStep = 0;
  let worstTurn = 0;
  let leastRoof = Infinity;
  let leastGround = Infinity;
  const all = samples(p);
  const holdFrom = rise + over + arrive;
  const backFrom = holdFrom + hold;
  for (let i = 0; i < all.length; i++) {
    const { t, pose } = all[i]!;
    if (i > 0) {
      const was = all[i - 1]!;
      const dt = t - was.t;
      const step = Math.hypot(pose.x - was.pose.x, pose.y - was.pose.y, pose.z - was.pose.z);
      expect(step, `${label} step at ${t.toFixed(3)} s`).toBeLessThanOrEqual(2);
      worstStep = Math.max(worstStep, step);
      if (dt > 0) {
        const yawRate = Math.abs(yawGap(pose.yaw, was.pose.yaw)) / dt / DEG;
        const pitchRate = Math.abs(pose.pitch - was.pose.pitch) / dt / DEG;
        expect(yawRate, `${label} yaw turn at ${t.toFixed(3)} s`).toBeLessThanOrEqual(SWEEP.turnMost);
        expect(pitchRate, `${label} pitch turn at ${t.toFixed(3)} s`).toBeLessThanOrEqual(SWEEP.turnMost);
        worstTurn = Math.max(worstTurn, yawRate, pitchRate);
      }
    }
    if (t >= rise && t <= backFrom) {
      // Never within `roofClear` over a roof, nor `groundClear` of the ground.
      expect(sightBlocked(sky, pose.x, pose.y, pose.z, pose.x, pose.y - SWEEP.roofClear, pose.z), `${label} over a roof at ${t.toFixed(3)} s`).toBe(false);
      const clear = pose.y - ground.heightAt(pose.x, pose.z);
      expect(clear, `${label} over the ground at ${t.toFixed(3)} s`).toBeGreaterThanOrEqual(SWEEP.groundClear);
      leastGround = Math.min(leastGround, clear);
      let gap = SWEEP.roofClear;
      while (gap < 200 && !sightBlocked(sky, pose.x, pose.y, pose.z, pose.x, pose.y - gap - 0.5, pose.z)) gap += 0.5;
      leastRoof = Math.min(leastRoof, gap);
    }
    if (t >= holdFrom && t <= backFrom) {
      // The hold: still, on the dock's side of the house, 15 to 25 m out from what she looks at, looking at it.
      const out = Math.hypot(pose.x - home.aim.x, pose.z - home.aim.z);
      expect(out, `${label} hold out at ${t.toFixed(3)} s`).toBeGreaterThanOrEqual(15);
      expect(out, `${label} hold out at ${t.toFixed(3)} s`).toBeLessThanOrEqual(25);
      expect((pose.x - home.aim.x) * (dock.x - home.aim.x) + (pose.z - home.aim.z) * (dock.z - home.aim.z), `${label} hold on the dock side`).toBeGreaterThan(0);
      const at = aimAt(pose, home.aim);
      expect(Math.abs(yawGap(pose.yaw, at.yaw)), `${label} hold looks at home`).toBeLessThan(1e-6);
      expect(pose.pitch, `${label} hold looks at home`).toBeCloseTo(at.pitch, 6);
    }
  }
  return { worstStep, worstTurn, leastRoof, leastGround };
}

/** Half the frame's width the nearest building is looked for across, and half its height, radians (the game's lens is 1.4 rad tall). */
const VIEW_ACROSS = (45 * Math.PI) / 180;
const VIEW_UP = 0.7;
/** How near (along the ground) a building must stand to the camera's ground point for the camera to be over the built town, metres. */
const OVER_TOWN = 40;
/** The slant the nearest building in view should be within, wherever the over leg crosses the town, metres. */
const NEAR_SLANT = 50;

/**
 * The nearest of the skyline's buildings in the middle of the frame from `pose`: its slant distance (from the camera to the nearest point of
 * its box, from the ground under its middle to its eave), the point's bearing within `VIEW_ACROSS` of the look and its rise within `VIEW_UP`
 * of the pitch; and the nearest along the ground from under the camera, whatever the look. Infinity where there is none.
 */
function nearestBuilding(sky: Skyline, ground: Ground, pose: CameraPose): { inView: number; under: number } {
  let inView = Infinity;
  let under = Infinity;
  const r = sky.rects;
  for (let i = 0; i < sky.count; i++) {
    const o = i * STRIDE;
    const cx = r[o]!, cz = r[o + 1]!, ux = r[o + 2]!, uz = r[o + 3]!, hu = r[o + 4]!, hv = r[o + 5]!;
    const top = sky.tops[i]!;
    const bottom = ground.heightAt(cx, cz);
    // The camera in the box's own axes, clamped to the box: its nearest point.
    const lu = (pose.x - cx) * ux + (pose.z - cz) * uz;
    const lv = (pose.x - cx) * uz - (pose.z - cz) * ux;
    const nu = Math.max(-hu, Math.min(hu, lu));
    const nv = Math.max(-hv, Math.min(hv, lv));
    const px = cx + nu * ux + nv * uz;
    const pz = cz + nu * uz - nv * ux;
    const py = Math.max(bottom, Math.min(top, pose.y));
    const flat = Math.hypot(px - pose.x, pz - pose.z);
    under = Math.min(under, flat);
    const slant = Math.hypot(flat, py - pose.y);
    if (slant >= inView) continue;
    const across = Math.abs(yawGap(Math.atan2(px - pose.x, pz - pose.z), pose.yaw));
    const down = Math.atan2(pose.y - py, flat);
    if (flat > 1e-6 && across > VIEW_ACROSS) continue;
    if (Math.abs(down - pose.pitch) > VIEW_UP) continue;
    inView = slant;
  }
  return { inView, under };
}

/** Over the over leg (the rise's end to the arrival's start), every 1/30 s: how many frames are over the built town, and how many of those have a building in view within `NEAR_SLANT`. */
function townReads(p: SweepPath, sky: Skyline, ground: Ground): { frames: number; overTown: number; near: number; slants: number[]; heights: number[] } {
  const from = p.phases.rise;
  const to = p.phases.rise + p.phases.over;
  let frames = 0;
  let overTown = 0;
  let near = 0;
  const slants: number[] = [];
  const heights: number[] = [];
  const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  for (let t = from; t <= to; t += 1 / 30) {
    sweepPoseAt(p, t, pose);
    const n = nearestBuilding(sky, ground, pose);
    heights.push(pose.y - ground.heightAt(pose.x, pose.z));
    frames++;
    if (n.under > OVER_TOWN) continue;
    overTown++;
    slants.push(n.inView);
    if (n.inView <= NEAR_SLANT) near++;
  }
  return { frames, overTown, near, slants, heights };
}

describe("the sweep", () => {
  it("names its numbers", () => {
    expect(SWEEP).toEqual({ rise: 2.5, over: 4, arrive: 1.5, hold: 1.5, back: 2.5, high: 30, homeUp: 25, homeOut: 20, roofClear: 8, groundClear: 10, turnMost: 60 });
  });

  it("on a made town, keeps the brief's times where they fit, and lifts over a tower on the way", () => {
    const flat = { heightAt: () => 0 };
    const dock = { x: 0, z: 0, yaw: Math.PI, root: { x: 0, z: 40 }, inland: { x: 0, z: 1 }, deck: 0, kind: "pier" } as DockStart;
    const home = { aim: { x: 0, y: 3, z: 160 }, front: { x: 1, z: 0 } } as Home;
    const eye = 4.2;
    const from = townLook(dock, eye);
    // A tower 60 m tall half way along, over the line the camera flies.
    const tall = skylineOf([{ x: 0, z: 70, ux: 1, uz: 0, hu: 12, hv: 12, top: 72 }]);
    const p = sweepPath(dock, home, from, eye, tall, flat);
    holdsTo("made town", p, dock, home, from, eye, tall, flat);
    // Nothing in the way and a short way: the brief's times as they are.
    const open = sweepPath(dock, home, from, eye, skylineOf([]), flat);
    expect(open.phases).toEqual({ rise: SWEEP.rise, over: SWEEP.over, arrive: SWEEP.arrive, hold: SWEEP.hold, back: SWEEP.back });
    expect(sweepEnd(open)).toBeCloseTo(12, 9);
    expect(open.length).toBeGreaterThan(2 * 160);
    holdsTo("open town", open, dock, home, from, eye, skylineOf([]), flat);
  });

  it("names its way as places a few metres apart, from her eye out to the hold and back, near every pose it flies", () => {
    const flat = { heightAt: () => 0 };
    const dock = { x: 0, z: 0, yaw: Math.PI, root: { x: 0, z: 40 }, inland: { x: 0, z: 1 }, deck: 0, kind: "pier" } as DockStart;
    const home = { aim: { x: 0, y: 3, z: 160 }, front: { x: 1, z: 0 } } as Home;
    const p = sweepPath(dock, home, townLook(dock, 4.2), 4.2, skylineOf([]), flat);
    const places = sweepPlaces(p, 16);
    expect(places[0]).toEqual({ x: expect.closeTo(0, 6) as number, z: expect.closeTo(0, 6) as number });
    for (let i = 1; i < places.length; i++) expect(Math.hypot(places[i]!.x - places[i - 1]!.x, places[i]!.z - places[i - 1]!.z)).toBeLessThanOrEqual(16 + 1e-6);
    // Along the way's length, out and back.
    expect(places.length).toBeGreaterThanOrEqual(Math.floor(p.length / 16));
    // Every pose it flies stands within 16 m of a place on the ground's plane, the hold among them.
    for (const { pose } of samples(p)) expect(Math.min(...places.map((q) => Math.hypot(q.x - pose.x, q.z - pose.z)))).toBeLessThanOrEqual(16);
  });

  it(`over every world named, is smooth end to end, clear of roofs and ground, holds on home and hands over to her eye, in 10 to 16 s`, () => {
    const ends: number[] = [];
    let worstStep = 0;
    let worstTurn = 0;
    let leastRoof = Infinity;
    let leastGround = Infinity;
    const lines: string[] = [];
    const reads: ({ seed: number } & ReturnType<typeof townReads>)[] = [];
    for (const seed of ALL_SEEDS) {
      const dock = dockFor(seed);
      const home = homeFor(seed)!;
      const ground = walkGround(seed);
      const sky = townSkyline(seed, ground);
      // Her eye as the engine places it: the player's middle over what she stands on, and the eye over that.
      const eye = footGround(seed).heightAt(dock.x, dock.z) + PLAYER_HALF.y + PLAYER_EYE_OFFSET;
      const from = townLook(dock, eye);
      const p = sweepPath(dock, home, from, eye, sky, ground);
      const got = holdsTo(`seed ${seed}`, p, dock, home, from, eye, sky, ground);
      const end = sweepEnd(p);
      expect(end, `seed ${seed}`).toBeGreaterThanOrEqual(10);
      expect(end, `seed ${seed}`).toBeLessThanOrEqual(16);
      ends.push(end);
      const town = townReads(p, sky, ground);
      reads.push({ seed, ...town });
      worstStep = Math.max(worstStep, got.worstStep);
      worstTurn = Math.max(worstTurn, got.worstTurn);
      leastRoof = Math.min(leastRoof, got.leastRoof);
      leastGround = Math.min(leastGround, got.leastGround);
      const med = [...town.slants].sort((a, b) => a - b)[Math.floor(town.slants.length / 2)] ?? Infinity;
      const high = [...town.heights].sort((a, b) => a - b);
      lines.push(`${seed}: over the town ${town.overTown}/${town.frames}, near ${town.near}/${town.overTown}, median slant ${med.toFixed(0)} m, over the ground ${high[0]!.toFixed(0)}-${high[Math.floor(high.length / 2)]!.toFixed(0)}-${high.at(-1)!.toFixed(0)} m; ${end.toFixed(2)} s (over ${p.phases.over.toFixed(2)}, back ${p.phases.back.toFixed(2)}), ${p.length.toFixed(0)} m, step ${got.worstStep.toFixed(2)} m, turn ${got.worstTurn.toFixed(1)} deg/s, roof ${got.leastRoof.toFixed(1)} m, ground ${got.leastGround.toFixed(1)} m`);
    }
    // The town reads as it passes under: wherever the over leg is over the town, a building in the frame within `NEAR_SLANT` most of the time.
    const overTown = reads.reduce((a, r) => a + r.overTown, 0);
    const nearAll = reads.reduce((a, r) => a + r.near, 0);
    expect(nearAll / overTown).toBeGreaterThanOrEqual(0.55);
    expect(reads.filter((r) => r.overTown > 0 && r.near >= r.overTown / 2).length).toBeGreaterThanOrEqual(22);
    if (process.env.SWEEP_TABLE) {
      process.stdout.write(`${lines.join("\n")}\nsweepEnd ${Math.min(...ends).toFixed(2)} to ${Math.max(...ends).toFixed(2)} s; worst step ${worstStep.toFixed(3)} m; worst turn ${worstTurn.toFixed(2)} deg/s; least roof ${leastRoof.toFixed(1)} m; least ground ${leastGround.toFixed(1)} m\n`);
      const meadow = reads.filter((r) => r.overTown < r.frames / 2).map((r) => r.seed);
      const all = reads.reduce((a, r) => a + r.overTown, 0);
      const near = reads.reduce((a, r) => a + r.near, 0);
      const reading = reads.filter((r) => r.overTown > 0 && r.near >= r.overTown / 2).length;
      process.stdout.write(`over the town: ${all} frames of ${reads.reduce((a, r) => a + r.frames, 0)}; a building within ${NEAR_SLANT} m in view in ${near} of them (${((100 * near) / Math.max(1, all)).toFixed(0)} %); seeds with most frames over the town near: ${reading} of ${reads.length}; seeds mostly over meadow: ${meadow.length} (${meadow.join(", ")})\n`);
    }
  }, timeLimit(600_000));
});
