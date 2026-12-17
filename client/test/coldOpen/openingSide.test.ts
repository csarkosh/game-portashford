import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import type { ColdOpening } from "../../src/game/coldOpen/coldWorld.js";
import { BEAM_FADE, OPENING_LINES, type SceneDirector } from "../../src/game/coldOpen/coldSide.js";
import { emptyStage } from "../../src/game/coldOpen/director.js";
import type { DockStart } from "../../src/game/coldOpen/dock.js";
import type { Home } from "../../src/game/coldOpen/home.js";
import { herParts } from "../../src/game/coldOpen/herVoice.js";
import { aimAt } from "../../src/game/coldOpen/lookSteer.js";
import { skylineOf } from "../../src/game/coldOpen/skyline.js";
import { sweepEnd, sweepPath, sweepPoseAt, type CameraPose } from "../../src/game/coldOpen/sweep.js";
import { CALM_END, LINE1_AT, SWEEP_AT, wakeLookAt, wakeScript } from "../../src/game/coldOpen/wake.js";
import { HAND_SWITCH, resetHand } from "../../src/game/hand/handSwitch.js";
import { WATCH_SEEN, resetWatch } from "../../src/game/hand/watchSeen.js";
import { DT, EYE, FPS, angle, frames, scripted, settle, sideOn, visitBeat } from "./sideHarness.js";

/**
 * The waking opening wired, through the side (`coldSide.ts`): her look on the waking script from the sea to the town, the sweep's pose on
 * the stage from `sweepAt` to its end, the beam faded in from its `beamAt` and held, her lines at their times, and the controls hers at the
 * hand-over with her look where the sweep left the camera. A pause stands it all still. On a made town: a dock at the origin facing the sea
 * (+z), home inland behind her a little east, so her town look (a little west) has her yaw near -π before the sweep and the sweep's own
 * near +π at its end: the hand-over must still be no turn at all.
 */

const FLAT = { heightAt: () => 0 };
const DOCK: DockStart = { x: 0, z: 0, yaw: 0, root: { x: 0, z: -40 }, inland: { x: 0, z: -1 }, deck: 0, kind: "pier" };
const HOME = { aim: { x: 5, y: 3, z: -160 }, front: { x: 1, z: 0 } } as Home;
const TOWN = { x: -5, y: EYE + 4, z: -60 };
const START = { x: DOCK.x, z: DOCK.z, yaw: DOCK.yaw };

function openingOf(calm: boolean, home: Home | null = HOME): ColdOpening {
  const keys = wakeScript(DOCK, TOWN, home, calm, EYE);
  if (calm || home === null) return { keys, sweepAt: null, sweep: null, line1At: LINE1_AT, line2At: CALM_END, handOver: CALM_END, home };
  const sweep = sweepPath(DOCK, home, keys.at(-1)!.look, EYE, skylineOf([]), FLAT);
  const end = SWEEP_AT + sweepEnd(sweep);
  return { keys, sweepAt: SWEEP_AT, sweep, line1At: LINE1_AT, line2At: end, handOver: end, home };
}

const OPENING = openingOf(false);
const SWEEP = OPENING.sweep!;
const END = OPENING.handOver;
const BEAM_AT = SWEEP_AT + SWEEP.beamAt;
const pose = (t: number): CameraPose => sweepPoseAt(SWEEP, t, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 });

/** Frames of the opening from its first, each with the scene's played time at its end, the stage's sweep, beam and beam clock, and the command. */
async function run(o: ColdOpening, until: number, opts: { pauseAt?: number; pauseFor?: number; mouse?: number } = {}) {
  const r = sideOn(scripted({}), { opening: o, start: START });
  await settle();
  const rows: { t: number; paused: boolean; sweep: CameraPose | null; beam: number | null; reveal: number; clock: number; cmd: InputCommand }[] = [];
  let t = 0;
  let pausedLeft = -1;
  while (t < until - 1e-9 || pausedLeft > 0) {
    if (opts.pauseAt !== undefined && pausedLeft < 0 && t >= opts.pauseAt - 1e-9) {
      pausedLeft = Math.round((opts.pauseFor ?? 0) * FPS);
      r.live.engaged = false;
    }
    const paused = pausedLeft > 0;
    const cmd = r.frame(opts.mouse ?? 0);
    if (paused) {
      pausedLeft--;
      if (pausedLeft === 0) r.live.engaged = true;
    } else t += DT;
    const s = r.stageOf();
    rows.push({ t, paused, sweep: s.sweep ? { ...s.sweep } : null, beam: s.beam ?? null, reveal: s.streetReveal ?? 0, clock: s.beamClock ?? 0, cmd });
  }
  return { r, rows };
}

describe("the waking opening, through the side", () => {
  it("hides the street effects from the dock through hand-over, then eases them in by played time", async () => {
    const { rows, r } = await run(OPENING, END + 3, { pauseAt: END + 1.2, pauseFor: 1 });
    expect(rows.filter(row => row.t <= END).every(row => row.reveal === 0)).toBe(true);
    const held = rows.filter(row => row.paused);
    expect(held[0]!.reveal).toBeGreaterThan(.46);
    expect(held[0]!.reveal).toBeLessThan(.54);
    expect(held.every(row => row.reveal === held[0]!.reveal)).toBe(true);
    for (let i=1; i<rows.length; i++) {
      const change = rows[i]!.reveal - rows[i-1]!.reveal;
      expect(change).toBeGreaterThanOrEqual(0);
      expect(change).toBeLessThan(DT);
    }
    expect(rows.at(-1)!.reveal).toBe(1);
    r.side.dispose();
    expect(r.stageOf().streetReveal).toBe(0);
  });

  it("puts the sweep's pose on the stage from 5.0 s to its end, by played time, and none before or after", async () => {
    const { rows } = await run(OPENING, END + 2);
    let seen = 0;
    for (const row of rows) {
      if (row.t < SWEEP_AT - 1.5 * DT) expect(row.sweep, `${row.t.toFixed(3)}`).toBeNull();
      else if (row.t > SWEEP_AT + 1.5 * DT && row.t < END - 1.5 * DT) {
        expect(row.sweep, `${row.t.toFixed(3)}`).not.toBeNull();
        const want = pose(row.t - SWEEP_AT);
        expect(Math.hypot(row.sweep!.x - want.x, row.sweep!.y - want.y, row.sweep!.z - want.z), `${row.t.toFixed(3)}`).toBeLessThan(1e-6);
        expect(angle(row.sweep!.yaw, want.yaw)).toBeLessThan(1e-9);
        expect(row.sweep!.pitch).toBeCloseTo(want.pitch, 9);
        seen++;
      } else if (row.t > END + 1.5 * DT) expect(row.sweep, `${row.t.toFixed(3)}`).toBeNull();
    }
    expect(seen).toBeGreaterThan((sweepEnd(SWEEP) - 0.1) * FPS);
  });

  it("keeps the scene's clock running through the whole sweep: never held by the input's suppression, the beam's clock a frame on each frame", async () => {
    const { r, rows } = await run(OPENING, END + 1);
    expect(r.log.filter((l) => l.startsWith("suppressed"))).toEqual([]);
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.clock - rows[i - 1]!.clock, `${rows[i]!.t.toFixed(3)}`).toBeCloseTo(DT, 9);
    expect(rows.at(-1)!.clock).toBeCloseTo(rows.at(-1)!.t, 6);
  });

  it(`fades the beam in from the sweep's beamAt over ${1.2} s and holds it to the scene's end`, async () => {
    expect(BEAM_FADE).toBe(1.2);
    const { rows } = await run(OPENING, END + 10);
    for (const row of rows) {
      if (row.t < BEAM_AT - 1e-9) expect(row.beam, `${row.t.toFixed(3)}`).toBe(0);
      else if (row.t >= BEAM_AT + BEAM_FADE + 1e-9) expect(row.beam, `${row.t.toFixed(3)}`).toBe(1);
      else {
        expect(row.beam!).toBeGreaterThanOrEqual(0);
        expect(row.beam!).toBeLessThanOrEqual(1);
      }
    }
    // Rising the whole way, softly: never down, and no step of more than a soft ease's at 60 a second.
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i]!.beam!).toBeGreaterThanOrEqual(rows[i - 1]!.beam!);
      expect(rows[i]!.beam! - rows[i - 1]!.beam!).toBeLessThan((1.5 / BEAM_FADE) * DT + 1e-9);
    }
  });

  it("stands the sweep still through a pause of 3 s at its middle, and goes on from the same pose", async () => {
    const at = SWEEP_AT + sweepEnd(SWEEP) / 2;
    const { rows } = await run(OPENING, END + 0.5, { pauseAt: at, pauseFor: 3 });
    const paused = rows.filter((r) => r.paused);
    expect(paused.length).toBe(3 * FPS);
    const first = rows.indexOf(paused[0]!);
    const held = rows[first - 1]!;
    for (const p of paused) {
      expect(p.sweep).toEqual(held.sweep);
      expect(p.beam).toBe(held.beam);
      expect(p.clock).toBe(held.clock);
    }
    // The frame after: one frame of the sweep on from where it stood.
    const after = rows[first + paused.length]!;
    const want = pose(held.t + DT - SWEEP_AT);
    expect(Math.hypot(after.sweep!.x - want.x, after.sweep!.y - want.y, after.sweep!.z - want.z)).toBeLessThan(1e-6);
    // Still a sweep as long as it had to run: over 3 s after its unpaused end.
    expect(rows.filter((r) => r.sweep !== null).length).toBeGreaterThan((sweepEnd(SWEEP) - 0.1) * FPS);
  });

  it("gives the keys and the mouse nothing until the hand-over, then hands her the controls from the look the sweep ended on", async () => {
    const r = sideOn(scripted({}), { opening: OPENING, start: START });
    await settle();
    let t = 0;
    for (; t < END - 2 * DT; t += DT) {
      // The mouse pushed every frame, the keys held forward with sprint and jump: none of it reaches her. Her command is the look the side
      // wrote on the frame before (the engine samples before the frame is stepped); on the first frame, the waking script's own.
      const written = r.looks.at(-1) ?? wakeLookAt(OPENING.keys, 0);
      const cmd = r.frame(0.2);
      expect(angle(cmd.yaw, written.yaw), `${t.toFixed(3)}`).toBeLessThan(1e-9);
      expect(cmd.moveX).toBe(0);
      expect(cmd.moveZ).toBe(0);
      expect(cmd.buttons & (8 | 2)).toBe(0);
      // Before the sweep, her look is the waking script's.
      if (t < SWEEP_AT - 1e-9) expect(angle(cmd.yaw, wakeLookAt(OPENING.keys, t).yaw), `${t.toFixed(3)}`).toBeLessThan(1e-9);
    }
    for (let i = 0; i < 4; i++) r.frame(0);
    const handed = r.looks.length;
    const last = r.looks.at(-1)!;
    const home = aimAt({ x: DOCK.x, y: EYE, z: DOCK.z }, HOME.aim);
    expect(angle(last.yaw, home.yaw)).toBeLessThan(0.002);
    const free = r.frame(0.1);
    expect(r.looks.length).toBe(handed);
    expect(free.moveZ).toBe(1);
    expect(free.buttons & 8).toBe(8);
    expect(free.yaw).toBeCloseTo(last.yaw + 0.1, 9);
  });

  it("hands the look over with no turn: the player's yaw within 1° of the sweep's last frame the shorter way, and never a full turn in the yaw kept", async () => {
    const { rows } = await run(OPENING, END + 1);
    // The yaw written into her look is kept near the one before it: no frame's step is anywhere near a turn.
    for (let i = 1; i < rows.length; i++) expect(Math.abs(rows[i]!.cmd.yaw - rows[i - 1]!.cmd.yaw), `${rows[i]!.t.toFixed(3)}`).toBeLessThan(0.5);
    const lastSweep = rows.filter((r) => r.sweep !== null).at(-1)!;
    const firstHers = rows.find((r) => r.sweep === null && r.t > SWEEP_AT + 1)!;
    expect(angle(firstHers.cmd.yaw, lastSweep.sweep!.yaw) * (180 / Math.PI)).toBeLessThan(1);
    expect(Math.abs(firstHers.cmd.pitch - lastSweep.sweep!.pitch)).toBeLessThan(0.02);
    // The made town is laid so the two are a turn apart as numbers: her look kept near -π, the sweep's near +π.
    expect(firstHers.cmd.yaw).toBeLessThan(-3);
    expect(lastSweep.sweep!.yaw).toBeGreaterThan(3);
    // And the sweep's first frame is the waking script's last look.
    const firstSweep = rows.find((r) => r.sweep !== null)!;
    expect(angle(firstSweep.sweep!.yaw, OPENING.keys.at(-1)!.look.yaw)).toBeLessThan(0.01);
  });

  it(`says line 2 (by its key) at the sweep's end, and line 1 at ${LINE1_AT} s where it has a key; a part cut by a pause is spoken again from its start`, async () => {
    const r = sideOn(scripted({}), { opening: OPENING, start: START });
    await settle();
    const spokeAt: number[] = [];
    let t = 0;
    for (; t < END + 1; t += DT) {
      const before = r.log.length;
      r.frame(0);
      if (r.log.slice(before).some((l) => l.startsWith("speak "))) spokeAt.push(t + DT);
    }
    const said = [...(OPENING_LINES.line1 === null ? [] : [LINE1_AT]), ...(OPENING_LINES.line2 === null ? [] : [END])];
    expect(spokeAt.length).toBeGreaterThanOrEqual(said.length);
    for (let i = 0; i < said.length; i++) {
      expect(spokeAt[i]!).toBeGreaterThanOrEqual(said[i]! - DT);
      expect(spokeAt[i]!).toBeLessThan(said[i]! + 2 * DT);
    }
    // A pause under line 2: the part it cut spoken again from its start as play comes back.
    if (OPENING_LINES.line2 !== "opening") return;
    const parts = herParts()!;
    const into = t - spokeAt.find((s) => s >= END - DT)!;
    let part = 0;
    while (part + 1 < parts.length && parts[part + 1]!.at <= into + 1e-9) part++;
    r.live.engaged = false;
    for (let i = 0; i < FPS; i++) r.frame(0);
    r.live.engaged = true;
    const resumed = r.log.length;
    r.frame(0);
    expect(r.log.slice(resumed).filter((l) => l.startsWith("speak "))[0]).toBe(`speak ${parts[part]!.seconds} 1`);
  });

  it("hides her arms while the sweep has the camera, and gives them back as they were at the hand-over", async () => {
    resetHand();
    resetWatch();
    const r = sideOn(scripted({}), { opening: OPENING, start: START });
    await settle();
    let t = 0;
    for (; t < SWEEP_AT - 1; t += DT) r.frame(0);
    // Raised by the console before the sweep (the cold open never raises them itself).
    HAND_SWITCH.forced = true;
    WATCH_SEEN.on = true;
    for (; t < SWEEP_AT + 1; t += DT) r.frame(0);
    expect(r.stageOf().sweep).not.toBeNull();
    expect(HAND_SWITCH.forced).toBe(false);
    expect(WATCH_SEEN.on).toBe(false);
    for (; t < END + 0.5; t += DT) r.frame(0);
    expect(r.stageOf().sweep ?? null).toBeNull();
    expect(HAND_SWITCH.forced).toBe(true);
    expect(WATCH_SEEN.on).toBe(true);
    resetHand();
    resetWatch();
  });

  it("under the calm choice: no sweep, her look turned to home by 8.0 s, the beam faded in from her turn's start, the controls hers at 8.0 s", async () => {
    const calm = openingOf(true);
    const { r, rows } = await run(calm, CALM_END + 3);
    expect(rows.every((row) => row.sweep === null)).toBe(true);
    for (const row of rows) {
      if (row.t < SWEEP_AT - 1e-9) expect(row.beam).toBe(0);
      if (row.t >= SWEEP_AT + BEAM_FADE + 1e-9) expect(row.beam).toBe(1);
    }
    const home = aimAt({ x: DOCK.x, y: EYE, z: DOCK.z }, HOME.aim);
    const handedRow = rows.find((row) => row.t >= CALM_END + 2 * DT)!;
    expect(angle(handedRow.cmd.yaw, home.yaw)).toBeLessThan(0.002);
    // The controls: the mouse moves her look once it is hers.
    const free = r.frame(0.1);
    expect(free.yaw).toBeCloseTo(r.looks.at(-1)!.yaw + 0.1, 9);
    expect(free.moveZ).toBe(1);
  });

  it("with no home: no sweep and no beam, the controls hers at 8.0 s", async () => {
    const { rows } = await run(openingOf(false, null), CALM_END + 1);
    expect(rows.every((row) => row.sweep === null && row.beam === null)).toBe(true);
    expect(rows.find((row) => row.t > CALM_END + 2 * DT)!.cmd.moveZ).toBe(1);
  });

  it("logs nothing of the old opening: no door, no murmur", async () => {
    const { r } = await run(OPENING, END + 1);
    expect(frames(r.log).flat().filter((l) => l.startsWith("indoor") || l === "door")).toEqual([]);
  });

  it("holds the beam whole through the catch and the scare after it, its clock a frame on for each frame played (once on the catch's own frame) and held by a pause", async () => {
    const stage = emptyStage();
    let frame = 0;
    const holdAt = Math.round((END + 1) * FPS);
    const head = { x: 3, y: 9.6, z: 8 };
    const director: SceneDirector = {
      stage,
      step: () => {
        frame++;
        if (frame >= holdAt) {
          stage.creature = { x: 3, y: 0, z: 8, yaw: Math.PI };
          stage.figure = 7;
          stage.inView = true;
        }
        if (frame === holdAt) return [visitBeat(7, head, 0), { kind: "hold", head }];
        if (frame === holdAt + 30) return [{ kind: "catch", x: head.x, z: head.z }];
        return [];
      },
      state: () => ({ phase: "hold", played: 0, visits: 7, on: 7, distance: 8, fade: 1, searching: null, how: "rule", record: [], calm: false }),
      next: () => undefined,
    };
    const scare = () => ({
      calm: false, anchor: () => undefined, expect: () => undefined, gate: () => undefined, prime: () => undefined,
      step: () => undefined, dispose: () => undefined, trace: () => undefined, picture: () => null, endsIn: () => null,
      readout: () => ({ section: null, frame: null, ready: true, decoded: 0, frames: 0, pictureLit: null }),
      whenOver: () => () => undefined, afterEnd: () => null,
    });
    const r = sideOn(director, { opening: OPENING, start: START, scare });
    await settle();
    for (let i = 0; i < holdAt + 29; i++) r.frame();
    expect(r.heard.some((b) => b.kind === "catch")).toBe(false);
    expect(stage.beam).toBe(1);
    let clock = stage.beamClock!;
    // The catch's frame: the clock a frame on, once.
    r.frame();
    expect(r.heard.some((b) => b.kind === "catch")).toBe(true);
    expect(stage.beamClock! - clock).toBeCloseTo(DT, 9);
    clock = stage.beamClock!;
    // After it, while the scare shows the game's frame: whole, a frame on each frame played; a pause holds it.
    for (let i = 0; i < 60; i++) {
      const paused = i >= 20 && i < 40;
      r.live.engaged = !paused;
      r.frame();
      expect(stage.beam, `frame ${i}`).toBe(1);
      expect(stage.beamClock! - clock, `frame ${i}`).toBeCloseTo(paused ? 0 : DT, 9);
      clock = stage.beamClock!;
    }
  });
});
