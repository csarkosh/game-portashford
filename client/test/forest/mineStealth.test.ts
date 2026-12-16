import "../../src/terrain.js";
import { afterEach, describe, it, expect } from "vitest";
import { descentMaze, grade } from "../../src/sim/forest/descent.js";
import { mineDesign } from "../../src/sim/inside/designs/mine.js";
import { fitsDesign } from "../../src/sim/inside/designWalk.js";
import {
  cancelPress,
  screened,
  CROUCH,
  GUARDS,
  HOLD_MS,
  postureInput,
  PRONE,
  resetSneak,
  requestSprint, STAND,
  RETRY,
  SNEAK,
  stepGuard,
  stepPosture,
} from "../../src/game/forest/mineInside/stealth.js";
import { WALK_SPEED } from "@csarkosh/engine/sim/constants";
import { manyMines } from "./mines.js";

const at = (s: number, d: number) => new Float64Array([s, d]);
afterEach(() => resetSneak());
describe("mine cover and clearance", () => {
  it("stands on a sprint request from crouch, but respects crawl clearance and capture", () => {
    SNEAK.enabled = true;
    SNEAK.stance = CROUCH;
    expect(requestSprint(false)).toBe(false);
    expect(SNEAK.stance).toBe(CROUCH);
    expect(requestSprint(true)).toBe(true);
    expect(SNEAK.stance).toBe(STAND);
    SNEAK.stance = CROUCH;
    SNEAK.sprintHeld = true;
    expect(requestSprint(false)).toBe(true);
    expect(SNEAK.stance).toBe(STAND);
    SNEAK.stance = PRONE;
    expect(requestSprint(true)).toBe(false);
    SNEAK.stance = CROUCH;
    SNEAK.under = true;
    expect(requestSprint(true)).toBe(false);
    SNEAK.under = false;
    SNEAK.caught = 1;
    expect(requestSprint(true)).toBe(false);
    expect(SNEAK.stance).toBe(CROUCH);
  });
  it("shares tap, hold, cancel and release behaviour across C and the HUD", () => {
    SNEAK.enabled = true;
    for (const source of [1, 2]) {
      postureInput(source, true, 0);
      postureInput(source, false, 60);
      expect(SNEAK.stance).toBe(CROUCH);
      postureInput(source, true, 100);
      cancelPress();
      postureInput(source, false, 180);
      expect(SNEAK.stance).toBe(CROUCH);
      postureInput(source, true, 200);
      postureInput(source, false, 200 + HOLD_MS);
      expect(SNEAK.stance).toBe(PRONE);
      for (const pose of [CROUCH, 0]) {
        postureInput(source, true, 800);
        postureInput(source, false, 837);
        expect(SNEAK.stance).toBe(pose);
      }
    }
  });
  it("prevents walking into a header and standing up inside it", () => {
    const plan = manyMines()[0]!.plan;
    const maze = descentMaze(213, plan.hash),
      work = maze.descent!,
      design = mineDesign(maze, plan);
    const b = work.beams[0]!,
      y = grade(work, b.s, b.d);
    const fits = () => fitsDesign(design, b.s, b.d, y, 0.33, 0);
    SNEAK.enabled = true;
    postureInput(1, true, 0);
    stepPosture(work, at(b.s - 2, b.d), 0.05, 480);
    expect(fits()).toBe(false);
    for (let j = 0; j < 10; j++) stepPosture(work, at(b.s - 2, b.d), 0.05, 510 + j * 50);
    postureInput(1, false, 1000);
    expect(fits()).toBe(true);
    stepPosture(work, at(b.s, b.d), 0.05, 1020);
    postureInput(1, true, 1050);
    postureInput(1, false, 1110);
    expect(SNEAK.stance).toBe(PRONE);
    stepPosture(work, at(b.s + 2, b.d), 0.05, 1200);
    postureInput(1, true, 1250);
    postureInput(1, false, 1300);
    stepPosture(work, at(b.s + 2, b.d), 0.05, 1310);
    expect(fits()).toBe(false);
  });
  it("catches a rush down the track and grants another attempt", () => {
    const work = descentMaze(21, 50).descent!,
      v = work.vaults[2]!;
    let retry = false;
    for (let i = 0; i < 180; i++) {
      if (stepGuard(work, 2, at(v.s + Math.max(0.1, 9 - i * 0.19), v.d), 1 / 60) === RETRY) retry = true;
    }
    expect(retry).toBe(true);
    expect(SNEAK.cleared).toBe(0);
  });
  it("cannot see a crouched head behind an ore bin, but can see over the rim when the player stands", () => {
    const work = descentMaze(21, 50).descent!;
    const v = work.vaults[2]!,
      post = work.posts[0]!;
    const bin = work.stacks.find((p) => p.s > v.s && p.height < 2)!;
    const p = at(bin.s + 0.95, bin.d);
    expect(screened(work, post, p)).toBe(false);
    SNEAK.drop = 0.57;
    expect(screened(work, post, p)).toBe(true);
    p[1] = v.d;
    expect(screened(work, post, p)).toBe(false);
  });
  it("ramps suspicion only in view and lets someone break contact behind cover", () => {
    const work = descentMaze(21, 50).descent!,
      v = work.vaults[2]!;
    const p = at(v.s + 5.57, v.d);
    for (let j = 0; j < 65; j++) stepGuard(work, 2, p, 1 / 60);
    expect(SNEAK.seen).toBe(true);
    expect(SNEAK.alarm).toBeGreaterThan(0.32);
    SNEAK.stance = CROUCH;
    SNEAK.drop = 0.57;
    p[1] = work.stacks[0]!.d;
    for (let j = 0; j < 38; j++) stepGuard(work, 2, p, 1 / 60);
    expect(SNEAK.hidden).toBe(true);
    expect(SNEAK.seen).toBe(false);
    expect(SNEAK.alarm).toBe(0);
    expect(SNEAK.markD).toBe(v.d);
  });
  it("stages searches under different lamps and gives a safe opening without tracking the hidden player", () => {
    const work = descentMaze(21, 50).descent!;
    for (const i of [0, 1]) {
      resetSneak(work);
      const v = work.vaults[GUARDS[i]!]!;
      const p = at(v.s - 7.5 * v.dir, v.d);
      const stations = new Set<number>();
      let rest = false;
      for (let j = 0; j < 1000; j++) {
        const old = SNEAK.post;
        stepGuard(work, 3, p, 1 / 60);
        stations.add(SNEAK.post);
        if (j > 0 && old !== SNEAK.post) expect(Math.abs(SNEAK.shift - 0.46)).toBeLessThan(0.03);
        if (SNEAK.resting && Math.abs(SNEAK.turn) > 1.7) rest = true;
      }
      expect(stations.size).toBeGreaterThan(1);
      expect(rest).toBe(true);
      expect(SNEAK.alarm).toBe(0);
    }
  });
  it("holds each run stable but rerolls cover, crawl side, walls and sentries for the same world", () => {
    const signatures = new Set<string>();
    const flanks = new Set<string>();
    const counts = new Set<number>();
    for (let run = 0; run < 64; run++) {
      const plan = descentMaze(42, 70, run);
      const w = plan.descent!;
      expect(w).toEqual(descentMaze(42, 70, run).descent);
      expect(w.landings).toEqual(descentMaze(42, 70).descent!.landings);
      counts.add(w.stacks.length);
      signatures.add(JSON.stringify([w.beams, w.outcrops, w.posts, w.stacks]));
      flanks.add(w.beams.map((b, i) => Math.sign(b.d - w.vaults[GUARDS[i]!]!.d)).join(","));
    }
    expect(signatures.size).toBe(64);
    expect(flanks.size).toBe(4);
    expect(counts.size).toBeGreaterThanOrEqual(4);
  });
  it("holds between abrupt turns, and uses continuous motion for the calm setting", () => {
    const work = descentMaze(21, 50).descent!, v = work.vaults[2]!;
    for (const calm of [true, false]) {
      resetSneak(work);
      SNEAK.calm = calm;
      let held = 0, kicks = 0;
      for (let frame = 0; frame < 240; frame++) {
        const before = SNEAK.turn;
        stepGuard(work, 2, at(v.s + 8, v.d), 1/60);
        if (frame > 100 && before === SNEAK.turn) held++;
        if (Math.abs(SNEAK.recoil) > 0.05) kicks++;
      }
      expect(held > 95).toBe(!calm);
      expect(kicks > 8).toBe(!calm);
    }
  });
  for (const prone of [false, true])
    it("can pass both guards " + (prone ? "under the beams" : "behind stone") + " in every layout", () => {
      const plan = manyMines()[0]!.plan;
      for (let seed = 0; seed < 48; seed++) {
        const maze = descentMaze(seed, plan.hash),
          work = maze.descent!,
          design = mineDesign(maze, plan);
        for (let i = 0; i < GUARDS.length; i++) {
          const v = work.vaults[GUARDS[i]!]!;
          const side = Math.sign(work.beams[i]!.d - v.d) * (prone ? 1 : -1);
          const pinch = work.outcrops.find(r => Math.abs(r.s - v.s) < 4 && Math.abs(r.d - v.d) < 7 && (r.d - v.d) * side > 5);
          const run = pinch ? (pinch.s - v.s) * v.dir : 0;
          const route = [
            [-7.5, 0], [-6.45, 0], [-6.45, prone ? 5.6 : 6.48],
            // The wall-side route has to come in around its rockfall.
            [run - 1.41, prone ? 5.6 : 6.48], [run - 1.41, prone ? 5.4 : 4.55],
            [run + 1.41, prone ? 5.4 : 4.55], [run + 1.41, prone ? 5.6 : 6.48],
            [6.45, prone ? 5.6 : 6.48], [6.45, 0], [7.5, 0],
          ];
          // Try different departures from the safe threshold. Crouched
          // players may need to wait for the guard to turn away.
          const speed = WALK_SPEED * (prone ? .125 : .205);
          let clear = false;
          const catches: string[] = [];
          for (let wait = 0; wait < 18 && !clear; wait++) {
            resetSneak(work);
            SNEAK.enabled = true;
            SNEAK.stance = prone ? PRONE : CROUCH;
            for (let j = 0; j < wait * 15; j++) stepGuard(work, i + 2, at(v.s - 7.5*v.dir, v.d), 1/30);
            for (let k = 1; k < route.length && !SNEAK.caught; k++) {
              const a = route[k - 1]!, b = route[k]!;
              const frames = Math.ceil(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) * 30 / speed);
              for (let j = 0; j <= frames; j++) {
                const t = j / frames;
                const s = v.s + v.dir * (a[0]! * (1 - t) + b[0]! * t),
                  d = v.d + side * (a[1]! * (1 - t) + b[1]! * t);
                stepPosture(work, at(s, d), 1 / 30, 0);
                stepGuard(work, i + 2, at(s, d), 1 / 30);
                if (!fitsDesign(design, s, d, grade(work, s, d), 0.33, 0)) throw Error([seed, i, k, j, s, d, run].join(" "));
                if (SNEAK.caught) {catches.push(k+"@"+j);break;}
              }
            }
            clear = SNEAK.cleared === 1 << i;
          }
          expect(clear, "seed " + seed + " chamber " + i + " caught " + catches.join(", ")).toBe(true);
        }
      }
    });
});
