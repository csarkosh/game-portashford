import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { end } from "../../../client/src/wood/world/progress.ts";
import { Run } from "../../../client/src/wood/world/run.ts";
import { churchFrame, churchPoint } from "../../../client/src/game/redhunt/churchFrame.ts";
import { PILLAR, gatePillars } from "../../../client/src/game/redhunt/church.ts";
import { linearOf } from "../../../client/src/game/redhunt/colour.ts";
import {
  HALO_STOPS, bellSwing, brassColour, brassIntensity, emberColour, haloOpacity, lampDim, lampFrame, lampGeometry, lampsOf, lensColourInto, LENS_REPAIRED, makeLampFrame, nearestInto, nearestLamps, LANTERN_AT,
  poolColour, poolIntensity, saturated, lanternPoles, poleFade, poolPlace,
} from "../../../client/src/game/redhunt/lamps.ts";
import { glowCode, glowStages } from "../../../client/src/game/redhunt/glowCode.ts";
import { runsOf, armAxis } from "../../../client/src/game/redhunt/line.ts";
import { GROUND_Y } from "../../../client/src/game/redhunt/redWorld.ts";
import { cellAt, onGround, wallSegments } from "../../../client/src/wood/world/walk.ts";
import { GATE_HALF } from "../../../client/src/wood/world/geom.ts";
import { gatesOf } from "../../../client/src/game/redhunt/gates.ts";
import { PHONE_LENS } from "../../../client/src/game/redhunt/phone.ts";
import { CALM_CAST, castOf } from "../../../client/src/game/redhunt/look.ts";
import { LANTERN_RED, nightFor, nightLeft } from "../../../client/src/game/redhunt/night.ts";
import { readFileSync } from "node:fs";
import { DISPLAY_CURVE_WGSL, LINEAR_COLOUR_WGSL, MATERIAL_PALETTE_WGSL, onColourPath } from "../../../node_modules/@csarkosh/engine/src/game/lite/displayCurve.ts";
import { FRAME_BLOCK, FRAME_CONTRAST_NAME, FRAME_EXPOSURE_NAME, FRAME_PROJECTION_NAME } from "../../../node_modules/@csarkosh/engine/src/game/lite/frameBlock.ts";
import { fill } from "../../../node_modules/@csarkosh/engine/src/game/shaders/shaderText.ts";

const SEEDS = [1, 7, 13, 17, 29, 48];
/** The limit the folder's other world-building tests use (`church.test.mjs`): a world or a mesh built under load can take a while. */
const T = 120000;
/** The seeds the gate-side tests run on: the six, and seed 2 as well, so that gate 0's bearing from the tower is strictly in each of the four quadrants (seeds 1 and 17 stand exactly on +z; 29 and 48 are both in the one). */
const GATE_SEEDS = [...SEEDS, 2];
const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};
const near = (a, b, tol = 1e-9) => expect(Math.abs(a - b)).toBeLessThan(tol);
const nearRgb = (a, b, tol = 1e-9) => a.forEach((v, i) => near(v, b[i], tol));

describe("the bell's swing", () => {
  const still = { sinceRing: 99, warned: false, remaining: 30 };
  it("is 0 at a toll's start and 0.48 sin(2.9 s) e^(-0.59 s) after it", () => {
    expect(bellSwing({ ...still, sinceRing: 0 }, null)).toBe(0);
    near(bellSwing({ ...still, sinceRing: 0.3 }, null), 0.48 * Math.sin(0.87) * Math.exp(-0.177));
  });
  it("is 0.21 sin((remaining - 2.65) 2.2) while warned, ahead of a toll's tail", () => {
    near(bellSwing({ sinceRing: 0.3, warned: true, remaining: 5 }, null), 0.21 * Math.sin((5 - 2.65) * 2.2));
  });
  it("is 0.49 sin(2.32 e) e^(-0.65 e) once answered, ahead of everything", () => {
    near(bellSwing({ sinceRing: 0.3, warned: true, remaining: 5 }, 2), 0.49 * Math.sin(2 * 2.32) * Math.exp(-2 * 0.65));
  });
  it("is still long after a toll", () => {
    expect(Math.abs(bellSwing(still, null))).toBeLessThan(1e-12);
  });
});

describe("the lamps' numbers", () => {
  it("lampDim stays within 0.87 and 1.13 and is the live sum", () => {
    for (let t = 0; t < 40; t += 0.37) for (const [x, z] of [[0, 0], [3.1, -7], [-20, 14]]) {
      const d = lampDim(x, z, t);
      expect(d).toBeGreaterThanOrEqual(0.87 - 1e-12);
      expect(d).toBeLessThanOrEqual(1.13 + 1e-12);
    }
    near(lampDim(1, 2, 3), 1 - 0.09 * Math.sin(1 + 2.16 * 3) - 0.038 * Math.cos(2 + 5.3 * 3));
  });
  it("the ember runs from the night's soft white to 0xff2403 in linear light, the pools from 0xfff4e6 to 0xff1607", () => {
    for (const tier of ["high", "low"]) {
      const n = nightFor(tier).lantern;
      nearRgb(emberColour(0, tier), n.lens);
      nearRgb(emberColour(1, tier), linearOf(0xff2403));
      nearRgb(poolColour(0, tier), linearOf(0xfff4e6));
      nearRgb(poolColour(1, tier), linearOf(0xff1607));
      nearRgb(emberColour(0.5, tier), [0, 1, 2].map((i) => (n.lens[i] + linearOf(0xff2403)[i]) / 2));
    }
    expect(LANTERN_RED).toEqual({ ember: 0xff2403, pool: 0xff1607, brass: 0xff2308 });
  });
  it("the night's lantern white is soft white: Low's lens is (1, 0.97, 0.92) and halo (0.95, 0.95, 0.92); High's is a little warmer going in (its cold grade takes it back to white); the ground light is 0xfff4e6 on both", () => {
    expect([...nightFor("low").lantern.lens]).toEqual([1.0, 0.97, 0.92]);
    expect([...nightFor("low").lantern.halo]).toEqual([0.95, 0.95, 0.92]);
    for (const tier of ["high", "low"]) {
      const n = nightFor(tier);
      for (const c of [n.lantern.lens, n.lantern.halo]) {
        expect(c[0] >= c[1] && c[1] >= c[2] && c[2] >= 0.6 && c[0] <= 1, tier).toBe(true);
      }
      expect(n.lantern.pool, tier).toBe(0xfff4e6);
      expect(n.lantern.brass, tier).toBe(0xfff4e6);
      // The warmth multipliers must not re-colour a white (1 leaves it).
      expect([n.lampWarmth, n.haloWarmth, n.poleLensWarmth], tier).toEqual([1, 1, 1]);
    }
  });
  it("lensColourInto is white at hell 0, the red target at 1, linear between, and writes into the object it is given", () => {
    for (const tier of ["high", "low"]) {
      const n = nightFor(tier).lantern, red = linearOf(LANTERN_RED.ember), out = { r: -1, g: -1, b: -1 };
      const got = (h) => { lensColourInto(tier, h, out); return [out.r, out.g, out.b]; };
      nearRgb(got(0), n.lens);
      nearRgb(got(1), red);
      nearRgb(got(0.25), [0, 1, 2].map((i) => n.lens[i] + 0.25 * (red[i] - n.lens[i])));
      expect(lensColourInto(tier, 0.5, out)).toBeUndefined();
    }
  });
  it("a pool's intensity is (6 + 5 hell) dim (1 - smooth(11, 22, d))", () => {
    near(poolIntensity(0, 1, 5), 6);
    near(poolIntensity(1, 1, 5), 11);
    near(poolIntensity(1, 1, 30), 0);
    near(poolIntensity(0, 0.9, 22), 0);
    const s = (16.5 - 11) / 11;
    near(poolIntensity(0, 1, 16.5), 6 * (1 - s * s * (3 - 2 * s)));
  });
  it("brass and the lens: the colours and the flare", () => {
    for (const tier of ["high", "low"]) {
      expect(brassColour(false, tier)).toBe(0xfff4e6);
      expect(brassColour(true, tier)).toBe(0xff2308);
    }
    expect(LENS_REPAIRED).toBe(0xe7faff);
    near(brassIntensity(0), 34);
    near(brassIntensity(99), 21);
    near(brassIntensity(1), 21 + 13 / Math.E);
  });
  it("the halo's opacity: the phone's, a gate's and the bloom's", () => {
    near(haloOpacity("phone", 10, 0, 0, false), 0.85);
    near(haloOpacity("phone", 72, 0, 0, true), 0.81 * 0.5);
    near(haloOpacity("phone", 0, 0, 0, true), 0.81);
    near(haloOpacity("gate", 5, 0, 1, false, 1.1), 0.67 * 1.1);
    expect(haloOpacity("gate", 40, 3, 1, false)).toBe(0);
    expect(haloOpacity("gate", 36, 3, 1, false)).toBe(0);
    near(haloOpacity("bloom", 3, Math.PI / 2, 4, false), 0.42 + 0.055);
  });
  it("the halo's stops are the live gradient", () => {
    expect(HALO_STOPS).toEqual([[0, 1], [0.035, 0.87], [0.09, 0.46], [0.2, 0.21], [0.47, 0.054], [1, 0]]);
  });
  it("nearestLamps picks the gate lanterns by distance and breaks a tie by index", () => {
    const lamps = [
      { x: 0, y: 2, z: 0, kind: "phone" },
      { x: 10, y: 3, z: 0, kind: "gate" },
      { x: -4, y: 3, z: 0, kind: "gate" },
      { x: 0, y: 3, z: 4, kind: "gate" },
    ];
    expect(nearestLamps(lamps, { x: 0, z: 0 }, 2)).toEqual([2, 3]);
    expect(nearestLamps(lamps, { x: 0, z: 0 }, 9)).toEqual([2, 3, 1]);
    expect(nearestLamps(lamps, { x: 12, z: 0 }, 1)).toEqual([1]);
    expect(nearestLamps(lamps.slice(0, 1), { x: 0, z: 0 }, 2)).toEqual([]);
  });
});

describe("the lights' warmth", () => {
  it("saturated keeps a grey, scales the rest about its luminance and never goes below 0", () => {
    nearRgb(saturated([0.4, 0.4, 0.4], 3), [0.4, 0.4, 0.4]);
    nearRgb(saturated([1, 0.5, 0.2], 1), [1, 0.5, 0.2]);
    const c = saturated([1, 0.5, 0.05], 2);
    expect(c[0]).toBeGreaterThan(1);
    expect(c[2]).toBe(0);
  });
});

describe("where the lamps stand", () => {
  it("the seeds' gate 0 bearings from the tower cover all four quadrants, strictly", () => {
    const quadrants = new Set(GATE_SEEDS.map((seed) => {
      const w = worldOf(seed);
      const dx = w.gates[0].at.x - w.tower.x, dz = w.gates[0].at.z - w.tower.z;
      return (dx > 1e-9 ? "+" : dx < -1e-9 ? "-" : "0") + (dz > 1e-9 ? "+" : dz < -1e-9 ? "-" : "0");
    }));
    for (const q of ["++", "+-", "-+", "--"]) expect(quadrants.has(q), q).toBe(true);
  }, T);
  for (const seed of GATE_SEEDS) {
    it("seed " + seed + ": the phone's, then one on the left pillar of each gate as seen from outside", () => {
      const w = worldOf(seed);
      const lamps = lampsOf(w);
      expect(lamps.length).toBeGreaterThanOrEqual(4);
      expect(lamps.slice(1, 4).every((l) => l.kind === "gate")).toBe(true);
      expect(lamps[0].kind).toBe("phone");
      near(lamps[0].x, w.tower.x);
      near(lamps[0].z, w.tower.z);
      near(lamps[0].y, PHONE_LENS.y);
      const pillars = gatePillars(w);
      const top = PILLAR.height + PILLAR.cap.height;
      w.gates.forEach((g, i) => {
        const l = lamps[1 + i];
        expect(l.kind).toBe("gate");
        const pair = [pillars[i * 2], pillars[i * 2 + 1]];
        const d = pair.map((p) => Math.hypot(p.at.x - l.x, p.at.z - l.z));
        expect(Math.min(...d)).toBeLessThan(0.4);
        expect(l.y).toBeGreaterThan(top);
        expect(l.y).toBeLessThan(top + 0.4);
        // Outside the wall facing the tower: the facing f = tower - gate; the left of f is (-fz, fx) in the world's (x, z) read the way the walker's yaw turns (right = (fz, -fx)), so by a cross product f x (p - gate) the left is where it is negative in (x, z).
        const f = { x: w.tower.x - g.at.x, z: w.tower.z - g.at.z };
        const cross = (p) => f.x * (p.z - g.at.z) - f.z * (p.x - g.at.x);
        const chosen = d[0] <= d[1] ? pair[0] : pair[1];
        const other = d[0] <= d[1] ? pair[1] : pair[0];
        // right = (fz, -fx): dot(p - gate, right) = fz dx - fx dz = -cross(p). The left one is the one with the smaller dot.
        expect(-cross(chosen.at)).toBeLessThan(-cross(other.at));
        // The same by the church frame's logic: viewed from outside gate 0, the left pillar is on the frame's own left of the opening.
        if (i === 0) {
          const fr = churchFrame(w);
          const dx = chosen.at.x - g.at.x, dz = chosen.at.z - g.at.z;
          // Facing the tower from gate 0 is -forward; its right is `right` negated (a viewer looking along -forward has right = (-forward.z... ) = frame.right). The frame says: right = (-forward.z, forward.x) for a viewer at tower + forward * 10 looking at the tower.
          expect(dx * fr.right.x + dz * fr.right.z).toBeLessThan(0);
        }
      });
    }, T);
  }
});

describe("a pole lantern's mark of being inside a site", () => {
  it("is the rules' own: `site` is `cellAt(world, pole.at) !== null`, over every pole lantern of the six seeds", () => {
    const bad = [];
    let inside = 0;
    for (const seed of SEEDS) {
      const w = worldOf(seed), lamps = lampsOf(w);
      lanternPoles(w).forEach(({ run, pole }, n) => {
        const l = lamps[4 + n], inSite = cellAt(w, runsOf(w)[run].poles[pole].at) !== null;
        if (l.site !== inSite) bad.push(seed + " " + run + "/" + pole + " site " + l.site + " cell " + inSite);
        if (inSite !== (l.pool === undefined)) bad.push(seed + " " + run + "/" + pole + " pool " + (l.pool === undefined ? "missing" : "present"));
        if (inSite) inside++;
      });
    }
    expect(bad).toEqual([]);
    expect(inside).toBeGreaterThan(0);
  }, T);
  it("a pole near a wall or a gateway's line: on the six seeds there are none within 0.3 m, so none falls on either side of a site's boundary", () => {
    const got = {};
    for (const seed of SEEDS) {
      const w = worldOf(seed), found = [];
      const lines = [...wallSegments(w).map((q) => [q.ax, q.az, q.bx, q.bz]), ...gatesOf(w).map((g) => [g.mid.x - g.along.x * GATE_HALF, g.mid.z - g.along.z * GATE_HALF, g.mid.x + g.along.x * GATE_HALF, g.mid.z + g.along.z * GATE_HALF])];
      runsOf(w).forEach((r, run) => r.poles.forEach((p, k) => {
        for (const [ax, az, bx, bz] of lines) {
          const ex = bx - ax, ez = bz - az, t = Math.min(1, Math.max(0, ((p.at.x - ax) * ex + (p.at.z - az) * ez) / (ex * ex + ez * ez)));
          if (Math.hypot(ax + ex * t - p.at.x, az + ez * t - p.at.z) < 0.3) { found.push(run + "/" + k + (cellAt(w, p.at) !== null ? " in" : " out")); break; }
        }
      }));
      got[seed] = found;
    }
    expect(got).toEqual({ 1: [], 7: [], 13: [], 17: [], 29: [], 48: [] });
  }, T);
});

describe("the lamps' frame is made for three gates", () => {
  it("a world with another number of gates is refused by name, in `lampsOf` and so in `makeLampFrame`", () => {
    const w = worldOf(17);
    const two = { ...w, gates: w.gates.slice(0, 2) }, four = { ...w, gates: [...w.gates, w.gates[0]] };
    expect(() => lampsOf(two)).toThrow(/lamps: .*2 gates.*3/);
    expect(() => lampsOf(four)).toThrow(/lamps: .*4 gates.*3/);
    expect(() => makeLampFrame(two, "high")).toThrow(/lamps: .*gates/);
  }, T);
});

describe("the lamps' geometry", () => {
  for (const tier of ["high", "low"]) {
    it(tier + ": cages for three lanterns, a lens at the phone's height and three embers", () => {
      const w = worldOf(17);
      const g = lampGeometry(w, tier);
      expect(g.cages.positions.length).toBeGreaterThan(0);
      expect(g.cages.indices.length % 3).toBe(0);
      const ys = (a) => a.positions.filter((_, i) => i % 3 === 1);
      const lens = ys(g.phoneLens);
      near(Math.min(...lens), PHONE_LENS.y - PHONE_LENS.h / 2, 1e-5);
      near(Math.max(...lens), PHONE_LENS.y + PHONE_LENS.h / 2, 1e-5);
      const e = ys(g.embers);
      const lamps = lampsOf(w).filter((l) => l.kind === "gate");
      for (const l of lamps) {
        expect(e.some((y) => Math.abs(y - (l.y - 0.14)) < 1e-4)).toBe(true);
        expect(e.some((y) => Math.abs(y - (l.y + 0.14)) < 1e-4)).toBe(true);
      }
      for (const solid of [g.phoneLens, g.embers]) {
        for (const i of solid.indices) expect(i).toBeLessThan(solid.positions.length / 3);
      }
    }, T);
  }
});

describe("the frame", () => {
  const w = worldOf(17);
  const run = new Run({ seed: 17 }, undefined, w);
  const eye = { x: w.tower.x + 8, z: w.tower.z + 3 };
  it("at the night's hour the phone halo is the soft white halo (warmed by the tier's halo warmth) and the lights burn", () => {
    const f = lampFrame(run, 19.5, 1.5, eye, "high", w);
    // At a warmth of 1 the card is the live colour itself; the frame carries the warmed colour, which is what is drawn.
    nearRgb([f.halos[0].r, f.halos[0].g, f.halos[0].b], saturated(nightFor("high").lantern.halo, nightFor("high").haloWarmth));
    expect(f.halos[0].opacity).toBeGreaterThan(0);
    expect(f.lights[0].intensity).toBeGreaterThan(0);
    expect(f.lights.length).toBe(2 + nightFor("high").pools);
    expect(makeLampFrame(w, "low").lights.length).toBe(2 + nightFor("low").pools);
    expect(nightFor("high").pools).toBe(2);
    expect(nightFor("low").pools).toBe(1);
  });
  it("with the hour at 6.5 every light's intensity and halo's opacity is 0", () => {
    for (const tier of ["high", "low"]) {
      const f = lampFrame(run, 6.5, 1.5, eye, tier, w);
      for (const l of f.lights) expect(l.intensity).toBe(0);
      for (const h of f.halos) expect(h.opacity).toBe(0);
    }
  });
  it("from 5.0 through 5.75 to 6.5 every light's intensity and halo's opacity only falls, and is 0 at 6.5, on both tiers (lit a little at 5.5, out at the dawn)", () => {
    for (const tier of ["high", "low"]) {
      const at = (h) => { const f = lampFrame(run, h, 1.5, eye, tier, w); return [f.lights.map((l) => l.intensity), f.halos.map((x) => x.opacity)].flat(); };
      const a = at(5.0), b = at(5.5), c = at(5.75), d = at(6.5);
      for (let i = 0; i < a.length; i++) {
        expect(b[i], tier).toBeLessThanOrEqual(a[i] + 1e-12);
        expect(c[i], tier).toBeLessThanOrEqual(b[i] + 1e-12);
        expect(d[i], tier).toBeLessThanOrEqual(c[i] + 1e-12);
        expect(d[i], tier).toBe(0);
      }
      expect(a.some((v) => v > 0), tier).toBe(true);
      expect(b.some((v) => v > 0), tier).toBe(true);
    }
  });
  it("the lights stand where the survey says, the pools at the nearest lanterns", () => {
    const f = lampFrame(run, 19.5, 0, eye, "high", w);
    const fr = churchFrame(w);
    const world = (x, z) => [fr.origin.x + fr.right.x * x + fr.forward.x * z, fr.origin.z + fr.right.z * x + fr.forward.z * z];
    const [bx, bz] = world(-1.43, 2.05);
    near(f.lights[0].x, bx, 1e-9);
    near(f.lights[0].z, bz, 1e-9);
    near(f.lights[0].y, 4.36);
    const [lx, lz] = world(0.39, 0.63);
    near(f.lights[1].x, lx, 1e-9);
    near(f.lights[1].y, 2.67);
    near(f.lights[1].z, lz, 1e-9);
    const lamps = lampsOf(w);
    expect(f.poolAt).toEqual(nearestLamps(lamps, eye, 2));
    f.poolAt.forEach((i, p) => {
      near(f.lights[2 + p].x, lamps[i].x);
      near(f.lights[2 + p].y, lamps[i].y + 0.03);
    });
  });
  it("at the night's hour every lens is today's colour: its warmed lit colour times the lens gain", () => {
    for (const tier of ["high", "low"]) {
      const n = nightFor(tier);
      const f = lampFrame(run, 19.5, 1.5, eye, tier, w);
      const lens = saturated(n.lantern.lens, n.lampWarmth);
      nearRgb(f.phoneLens, lens.map((v) => v * n.lensGain));
      const ember = saturated(emberColour(0, tier), n.lampWarmth);
      nearRgb(f.embers, ember.map((v) => v * n.lensGain));
    }
  });
  it("at 06:30 every lens is the tier's pale glass, not black, and at 05:30 it is between the lit colour and the glass", () => {
    for (const tier of ["high", "low"]) {
      const n = nightFor(tier);
      expect(n.dawnGlass.every((v) => v > 0 && Number.isFinite(v)), tier).toBe(true);
      const dawn = lampFrame(run, 6.5, 1.5, eye, tier, w);
      expect(dawn.phoneLens, tier).toEqual([...n.dawnGlass]);
      expect(dawn.embers, tier).toEqual([...n.dawnGlass]);
      const night = lampFrame(run, 19.5, 1.5, eye, tier, w);
      const mid = lampFrame(run, 5.5, 1.5, eye, tier, w);
      const left = nightLeft(5.5);
      expect(left).toBeGreaterThan(0);
      expect(left).toBeLessThan(1);
      for (const [a, b] of [[mid.phoneLens, night.phoneLens], [mid.embers, night.embers]]) {
        for (let i = 0; i < 3; i++) near(a[i], b[i] * left + n.dawnGlass[i] * (1 - left));
      }
    }
  });
  it("a gate halo's colour is the soft white halo at night and 0xff2403 at full red, warmed, on both tiers", () => {
    for (const tier of ["high", "low"]) {
      const warmth = nightFor(tier).haloWarmth;
      const night = lampFrame(run, 19.5, 0, eye, tier, w);
      const hot = lampFrame({ ...run, phase: "walk", bell: { hell: 1, active: true, sinceRing: 2, warned: false, remaining: 20 }, world: w, progress: run.progress }, 19.5, 0, eye, tier, w);
      for (const i of [1, 2, 3]) {
        nearRgb([night.halos[i].r, night.halos[i].g, night.halos[i].b], saturated(nightFor(tier).lantern.halo, warmth));
        nearRgb([hot.halos[i].r, hot.halos[i].g, hot.halos[i].b], saturated(linearOf(0xff2403), warmth));
      }
      // The phone's and the belfry's halos are the same soft white at night and redden the same way.
      for (const i of [0, 4]) {
        nearRgb([night.halos[i].r, night.halos[i].g, night.halos[i].b], saturated(nightFor(tier).lantern.halo, warmth));
        nearRgb([hot.halos[i].r, hot.halos[i].g, hot.halos[i].b], saturated(linearOf(0xff2403), warmth));
      }
    }
  });
  it("a hunt's hell reddens the embers and the pools, and its active brass", () => {
    const hot = { ...run, phase: "walk", bell: { hell: 1, active: true, sinceRing: 2, warned: false, remaining: 20 }, world: w, progress: run.progress };
    const f = lampFrame(hot, 19.5, 0, eye, "high", w);
    const warm = nightFor("high").lampWarmth;
    const e = saturated(emberColour(1, "high"), warm);
    const hg = nightFor("high").lensGain * nightFor("high").lantern.redGain;
    nearRgb(f.embers, [e[0] * hg, e[1] * hg, e[2] * hg]);
    nearRgb([f.lights[0].r, f.lights[0].g, f.lights[0].b], saturated(linearOf(0xff2308), warm));
    nearRgb([f.lights[2].r, f.lights[2].g, f.lights[2].b], saturated(poolColour(1, "high"), warm));
  });
  it("lanterns are white at hell 0 and the red targets at hell 1, in lens, halo, pool and brass, on both tiers; the lens colour is lensColourInto's", () => {
    const hotRun = (hell) => ({ ...run, phase: "walk", bell: { hell, active: hell > 0, sinceRing: 2, warned: false, remaining: 20 }, world: w, progress: run.progress });
    const bad = [];
    for (const tier of ["high", "low"]) {
      const n = nightFor(tier), g = (got, label, want) => got.forEach((v, i) => { if (!(Math.abs(v - want[i]) < 1e-9)) bad.push(`${tier} ${label} [${i}] ${v} != ${want[i]}`); });
      const cold = lampFrame(hotRun(0), 19.5, 0, eye, tier, w, makeLampFrame(w, tier));
      const hot = lampFrame(hotRun(1), 19.5, 0, eye, tier, w, makeLampFrame(w, tier));
      const lens = { r: 0, g: 0, b: 0 };
      lensColourInto(tier, 0, lens);
      g([cold.embers[0], cold.embers[1], cold.embers[2]], "ember 0", [lens.r, lens.g, lens.b].map((v) => v * n.lensGain));
      lensColourInto(tier, 1, lens);
      g([hot.embers[0], hot.embers[1], hot.embers[2]], "ember 1", linearOf(LANTERN_RED.ember).map((v) => v * n.lensGain * n.lantern.redGain));
      g([cold.phoneLens[0], cold.phoneLens[1], cold.phoneLens[2]], "phone lens 0", [...n.lantern.lens].map((v) => v * n.lensGain));
      g([hot.phoneLens[0], hot.phoneLens[1], hot.phoneLens[2]], "phone lens 1", linearOf(LANTERN_RED.ember).map((v) => v * n.lensGain * n.lantern.redGain));
      for (const i of [0, 1, 2, 3, 4]) {
        g([cold.halos[i].r, cold.halos[i].g, cold.halos[i].b], "halo 0 #" + i, n.lantern.halo);
        g([hot.halos[i].r, hot.halos[i].g, hot.halos[i].b], "halo 1 #" + i, linearOf(LANTERN_RED.ember));
      }
      g([cold.lights[0].r, cold.lights[0].g, cold.lights[0].b], "brass 0", linearOf(0xfff4e6));
      g([hot.lights[0].r, hot.lights[0].g, hot.lights[0].b], "brass 1", linearOf(LANTERN_RED.brass));
      for (let p = 0; p < n.pools; p++) {
        g([cold.lights[2 + p].r, cold.lights[2 + p].g, cold.lights[2 + p].b], "pool 0 #" + p, linearOf(0xfff4e6));
        g([hot.lights[2 + p].r, hot.lights[2 + p].g, hot.lights[2 + p].b], "pool 1 #" + p, linearOf(LANTERN_RED.pool));
      }
    }
    expect(bad).toEqual([]);
  }, T);
  it("a calm player at full hell sees the 0.6 lens, halo and pool colours, not the full red, in the frame's one strength", () => {
    const hot = { ...run, phase: "walk", bell: { hell: 1, active: true, sinceRing: 2, warned: false, remaining: 20 }, world: w, progress: run.progress };
    const bad = [];
    for (const tier of ["high", "low"]) {
      const calm = lampFrame(hot, 19.5, 0, eye, tier, w, makeLampFrame(w, tier), null, castOf(1, true));
      const want = lampFrame({ ...hot, bell: { ...hot.bell, hell: CALM_CAST } }, 19.5, 0, eye, tier, w, makeLampFrame(w, tier));
      const full = lampFrame(hot, 19.5, 0, eye, tier, w, makeLampFrame(w, tier));
      if (JSON.stringify(calm) !== JSON.stringify(want)) bad.push(tier + " calm is not the 0.6 frame");
      if (JSON.stringify(calm) === JSON.stringify(full)) bad.push(tier + " calm is the full red");
    }
    expect(bad).toEqual([]);
  }, T);
  it("a new game after a hunt: the same frame object, with hell back at 0, is white everywhere in that very frame (no red kept)", () => {
    const hotRun = (hell) => ({ ...run, phase: "walk", bell: { hell, active: hell > 0, sinceRing: 2, warned: false, remaining: 20 }, world: w, progress: run.progress });
    const bad = [];
    for (const tier of ["high", "low"]) {
      const out = makeLampFrame(w, tier);
      const fresh = lampFrame(hotRun(0), 19.5, 0, eye, tier, w, makeLampFrame(w, tier));
      const want = JSON.stringify(fresh);
      lampFrame(hotRun(1), 19.5, 0, eye, tier, w, out);
      if (JSON.stringify(out) === want) bad.push(tier + " the hunt frame is the hunt-free frame");
      lampFrame(hotRun(0), 19.5, 0, eye, tier, w, out);
      if (JSON.stringify(out) !== want) bad.push(tier + " frame after the hunt is not the hunt-free frame");
      // And with no run at all (a game being made): white as well.
      lampFrame(hotRun(1), 19.5, 0, eye, tier, w, out);
      lampFrame(null, 19.5, 0, eye, tier, w, out);
      if (JSON.stringify(out) !== JSON.stringify(lampFrame(null, 19.5, 0, eye, tier, w, makeLampFrame(w, tier)))) bad.push(tier + " null run keeps red");
    }
    expect(bad).toEqual([]);
  }, T);
  it("hands back the frame it was given, with every array and object inside it the same ones after a second call", () => {
    const out = makeLampFrame(w, "high");
    expect(lampFrame(run, 19.5, 2, eye, "high", w, out)).toBe(out);
    const held = new Map();
    const walk = (o, path) => {
      if (o === null || typeof o !== "object") return;
      held.set(path, o);
      for (const k of Object.keys(o)) walk(o[k], `${path}.${k}`);
    };
    walk(out, "frame");
    const before = JSON.stringify(out);
    // A different time, place and hunt: the numbers change, and the objects holding them do not.
    expect(lampFrame(run, 20.1, 7.3, { x: eye.x + 9, z: eye.z - 4 }, "high", w, out)).toBe(out);
    const now = new Map();
    const again = (o, path) => {
      if (o === null || typeof o !== "object") return;
      now.set(path, o);
      for (const k of Object.keys(o)) again(o[k], `${path}.${k}`);
    };
    again(out, "frame");
    expect([...now.keys()]).toEqual([...held.keys()]);
    for (const [path, o] of held) expect(now.get(path), path).toBe(o);
    expect(JSON.stringify(out)).not.toBe(before);
  });
  it("calls no array method that makes a new array and no Math.hypot while it fills a warmed frame", () => {
    // What this cannot see: array literals and closures made inline. It counts the library calls the old form made (map, filter, slice, sort, concat, forEach, hypot);
    // it is not proof that nothing is allocated, and the frame-identity test above is the other half.
    const out = makeLampFrame(w, "high");
    for (let i = 0; i < 50; i++) lampFrame(run, 19.5, i * 0.016, eye, "high", w, out);
    const calls = {};
    const saved = [];
    const wrap = (owner, name, label) => {
      const original = owner[name];
      saved.push([owner, name, original]);
      owner[name] = function (...args) { calls[label] = (calls[label] ?? 0) + 1; return original.apply(this, args); };
    };
    try {
      for (const name of ["map", "filter", "slice", "sort", "concat", "forEach"]) wrap(Array.prototype, name, name);
      wrap(Math, "hypot", "hypot");
      const at = { x: eye.x, z: eye.z };
      for (let i = 0; i < 1000; i++) {
        at.x = eye.x + (i % 7);
        lampFrame(run, 19.5 + (i % 50) * 0.01, i * 0.016, at, "high", w, out);
      }
    } finally {
      for (const [owner, name, original] of saved) owner[name] = original;
    }
    expect(calls).toEqual({});
  });
  it("two builds of a frame from the same moment agree: nothing the first call kept changes the second", () => {
    const a = JSON.parse(JSON.stringify(lampFrame(run, 19.5, 2, eye, "high", w, makeLampFrame(w, "high"))));
    lampFrame(run, 20.1, 7, { x: eye.x + 5, z: eye.z }, "high", w, makeLampFrame(w, "high"));
    const b = lampFrame(run, 19.5, 2, eye, "high", w, makeLampFrame(w, "high"));
    expect(b).toEqual(a);
  });
});

describe("the halo's shader text", () => {
  it("carries every stop of the gradient with no placeholder left", () => {
    const body = readFileSync(new URL("../../../client/src/game/redhunt/shaders/glow.wgsl", import.meta.url), "utf8");
    const text = glowCode(body);
    expect(text).not.toMatch(/__[A-Z_]+__/);
    for (const [at, a] of HALO_STOPS) {
      expect(text).toContain(String(at));
      expect(text).toContain(String(a));
    }
    expect(text).not.toMatch(/NaN|Infinity|undefined/);
  });
});

describe("the halo's stages by tier", () => {
  const body = readFileSync(new URL("../../../client/src/game/redhunt/shaders/glow.wgsl", import.meta.url), "utf8");
  const tools = { fill, onColourPath, slots: { varyings: "struct GlowOut{@builtin(position)position:vec4<f32>,@location(0)uv:vec2<f32>,@location(1)colour:vec4<f32>}", frameBlock: FRAME_BLOCK, frameProjectionName: FRAME_PROJECTION_NAME, frameExposureName: FRAME_EXPOSURE_NAME, frameContrastName: FRAME_CONTRAST_NAME, displayCurve: DISPLAY_CURVE_WGSL } };
  it("Low's fragment goes through the display curve and the material path's grade, with no palette (an additive card was invisible with it)", () => {
    const { fragment, vertex } = glowStages(body, tools, false);
    // The control: the engine's own material path does lay the palette on when asked, so its absence below is the stage's.
    expect(onColourPath(DISPLAY_CURVE_WGSL, false, true)).toContain(MATERIAL_PALETTE_WGSL.trim().slice(0, 80));
    expect(fragment).toContain(DISPLAY_CURVE_WGSL);
    expect(fragment).toContain("displayShown(");
    expect(fragment).not.toContain(MATERIAL_PALETTE_WGSL.trim().slice(0, 80));
    expect(fragment).not.toContain(LINEAR_COLOUR_WGSL);
    expect(fragment).not.toMatch(/\$\{|__[A-Z_]+__/);
    expect(vertex).not.toMatch(/\$\{|__[A-Z_]+__/);
  });
  it("High's fragment hands on the linear colour: no display curve, no grade, no palette", () => {
    const { fragment } = glowStages(body, tools, true);
    expect(fragment).toContain(LINEAR_COLOUR_WGSL);
    expect(fragment).not.toContain("displayShown(");
    expect(fragment).not.toContain(MATERIAL_PALETTE_WGSL.trim().slice(0, 80));
    expect(fragment).not.toMatch(/\$\{|__[A-Z_]+__/);
  });
});

describe("the pole lens's stages by tier", () => {
  const body = readFileSync(new URL("../../../client/src/game/redhunt/shaders/lens.wgsl", import.meta.url), "utf8");
  const tools = { fill, onColourPath, slots: { varyings: "struct GlowOut{@builtin(position)position:vec4<f32>,@location(0)uv:vec2<f32>,@location(1)colour:vec4<f32>}", frameBlock: FRAME_BLOCK, frameProjectionName: FRAME_PROJECTION_NAME, frameExposureName: FRAME_EXPOSURE_NAME, frameContrastName: FRAME_CONTRAST_NAME, displayCurve: DISPLAY_CURVE_WGSL } };
  it("Low's lens goes through the display curve with no palette, High's hands on the linear colour, and both are opaque", () => {
    const low = glowStages(body, tools, false), high = glowStages(body, tools, true);
    expect(low.fragment).toContain(DISPLAY_CURVE_WGSL);
    expect(low.fragment).toContain("displayShown(");
    expect(low.fragment).not.toContain(MATERIAL_PALETTE_WGSL.trim().slice(0, 80));
    expect(high.fragment).toContain(LINEAR_COLOUR_WGSL);
    expect(high.fragment).not.toContain("displayShown(");
    for (const st of [low, high]) {
      expect(st.vertex + st.fragment).not.toMatch(/\$\{|__[A-Z_]+__/);
      expect(st.fragment).toContain("1.0);\n}");
      expect(st.vertex).toContain("input.world0.w");
    }
  });
});

describe("the pool light at a pole lantern", () => {
  const near3 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  // The nearest point of any path's centre line to a point, and its distance.
  const toLine = (w, at) => {
    let best = Infinity, q = null;
    for (const path of w.paths) for (let i = 1; i < path.line.length; i++) {
      const a = path.line[i - 1], b = path.line[i];
      const ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez;
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((at.x - a.x) * ex + (at.z - a.z) * ez) / l2)) : 0;
      const c = { x: a.x + ex * t, z: a.z + ez * t };
      if (near3(c, at) < best) { best = near3(c, at); q = c; }
    }
    return { d: best, q };
  };
  for (const seed of SEEDS) {
    it("seed " + seed + ": on both tiers every outside pole lantern's light stays in the corridor, off the pole's axis, lower than the lens", () => {
      const w = worldOf(seed), lamps = lampsOf(w), poles = lanternPoles(w);
      const bad = [];
      for (const tier of ["high", "low"]) {
        const sh = nightFor(tier).poleShift;
        poles.forEach(({ run, pole }, n) => {
          const l = lamps[4 + n], p = runsOf(w)[run].poles[pole];
          // A lantern inside a site has no ground light (see below).
          if (l.site) return;
          const at = poolPlace(l, tier);
          const tag = tier + " " + run + "/" + pole;
          if (!onGround(w, { x: at[0], z: at[2] })) bad.push("off the ground " + tag);
          const before = toLine(w, l), after = toLine(w, { x: at[0], z: at[2] });
          if (after.d > before.d + 1e-9) bad.push("further from the path " + tag);
          // On the lens's side of the centre line: the move does not pass it.
          if ((at[0] - after.q.x) * (l.x - before.q.x) + (at[2] - after.q.z) * (l.z - before.q.z) < -1e-9) bad.push("across the path " + tag);
          // At least 0.6 m from the pole's axis, or at the limit (the path's centre line or the cell's edge), where the light stands nearer the pole.
          const reach = Math.hypot(at[0] - l.x, at[2] - l.z);
          if (Math.hypot(at[0] - p.at.x, at[2] - p.at.z) < 0.6 - 1e-9 && Math.abs(reach - Math.max(0, l.pool.max)) > 1e-9) bad.push("too near the pole and not at the limit " + tag);
          if (Math.abs(at[1] - (l.y - sh.down)) > 1e-9 || at[1] <= GROUND_Y) bad.push("height " + tag);
        });
      }
      expect(bad).toEqual([]);
    }, T);
  }
  it("an outside pole lantern's light place and strength are pinned (seed 17, three lanterns, both tiers)", () => {
    const w = worldOf(17), run = new Run({ seed: 17 }, undefined, w), lamps = lampsOf(w);
    const pins = {
      high: [[4, -0.30458619998879705, 1.2, 25.883591951331294, 13.495095321355862], [5, 0.5130651319899111, 1.2, 50.19290000447087, 14.266745526865744], [6, 19.14967508537527, 1.2, 61.8927410463375, 15.683261753855515]],
      low: [[4, -0.274585544400207, 1, 26.683029228836073, 22.491825535593104], [5, -0.18230246985576448, 1, 50.11096781886127, 23.777909211442907], [6, 19.127211143622777, 1, 62.006933859660286, 26.138769589759193]],
    };
    const bad = [];
    for (const tier of ["high", "low"]) for (const [i, x, y, z, k] of pins[tier]) {
      if (lamps[i].site !== false) bad.push(tier + i + " is in a site");
      const at = poolPlace(lamps[i], tier);
      const f = lampFrame(run, 19.5, 1.5, { x: at[0] + 1.5, z: at[2] }, tier, w, makeLampFrame(w, tier));
      const p = f.poolAt.indexOf(i);
      if (p < 0) { bad.push(tier + i + " not lit"); continue; }
      const got = [at[0], at[1], at[2], f.lights[2 + p].intensity], want = [x, y, z, k];
      got.forEach((g, n) => { if (!(Math.abs(g - want[n]) < 1e-6)) bad.push(tier + i + " value " + n + " " + g + " != " + want[n]); });
    }
    expect(bad).toEqual([]);
  }, T);
  it("a pole lantern inside a site carries no ground light: with the eye beside one, the lights go to the nearest eligible lanterns by the same ranking", () => {
    const w = worldOf(17), run = new Run({ seed: 17 }, undefined, w), lamps = lampsOf(w);
    const inSite = lamps.map((l, i) => (l.kind === "pole" && l.site ? i : -1)).filter((i) => i >= 0);
    expect(inSite.length).toBeGreaterThan(0);
    let outsideTook = 0;
    const bad = [];
    for (const tier of ["high", "low"]) {
      const rec = nightFor(tier);
      for (const i of inSite) {
        const eye = { x: lamps[i].x + 1.5, z: lamps[i].z };
        const f = lampFrame(run, 19.5, 1.5, eye, tier, w, makeLampFrame(w, tier));
        const eligible = lamps.map((l, k) => k).filter((k) => lamps[k].kind !== "phone" && !(lamps[k].kind === "pole" && lamps[k].site));
        const ranked = nearestInto(new Array(rec.pools).fill(-1), eligible.map((k) => lamps[k]), eye, rec.poleShift.out).map((k) => (k < 0 ? -1 : eligible[k]));
        if (JSON.stringify(Array.from(f.poolAt)) !== JSON.stringify(ranked)) bad.push(tier + " " + i + " ranked " + Array.from(f.poolAt) + " not " + ranked);
        for (const k of f.poolAt) if (k >= 0) { if (inSite.includes(k)) bad.push(tier + " " + i + " lit in-site lamp " + k); outsideTook++; }
      }
    }
    expect(bad).toEqual([]);
    expect(outsideTook).toBeGreaterThan(0);
  }, T);
  it("where an in-site lantern is nearer than an outside one, the outside one takes the light", () => {
    const w = worldOf(17), run = new Run({ seed: 17 }, undefined, w), lamps = lampsOf(w);
    const i = lamps.findIndex((l) => l.kind === "pole" && l.site);
    const eye = { x: lamps[i].x + 1.5, z: lamps[i].z };
    const f = lampFrame(run, 19.5, 1.5, eye, "high", w, makeLampFrame(w, "high"));
    const k = f.poolAt[0];
    expect(k).toBeGreaterThanOrEqual(0);
    expect(lamps[k].site === true).toBe(false);
    expect(Math.hypot(lamps[k].x - eye.x, lamps[k].z - eye.z)).toBeGreaterThan(Math.hypot(lamps[i].x - eye.x, lamps[i].z - eye.z));
  }, T);
  it("a gate lantern's light is where it was, and the frame's lights are `poolPlace`", () => {
    const w = worldOf(17), run = new Run({ seed: 17 }, undefined, w), lamps = lampsOf(w);
    for (const tier of ["high", "low"]) {
      const eye = { x: lamps[8].x + 3, z: lamps[8].z };
      const f = lampFrame(run, 19.5, 0, eye, tier, w, makeLampFrame(w, tier));
      let poles = 0;
      f.poolAt.forEach((i, p) => {
        const l = lamps[i], light = f.lights[2 + p];
        if (l.kind === "pole") {
          poles++;
          const at = poolPlace(l, tier);
          near(light.x, at[0]); near(light.y, at[1]); near(light.z, at[2]);
        } else {
          near(light.x, l.x); near(light.z, l.z); near(light.y, l.y + 0.03);
        }
      });
      expect(poles, tier).toBeGreaterThan(0);
    }
  }, T);
  it("pools are ranked by the light's own place for a pole lantern, not the lens's: an eye where the lens order and the light order differ", () => {
    const flat = (a, x, z) => Math.hypot(a[0] - x, a[1] - z);
    let found = null;
    for (const seed of SEEDS) {
      const w = worldOf(seed), lamps = lampsOf(w);
      const lens = lamps.map((l) => [l.x, l.z]), light = lamps.map((l) => { const at = poolPlace(l, "high"); return [at[0], at[2]]; });
      const ids = lamps.map((l, i) => i).filter((i) => lamps[i].kind !== "phone");
      for (const c of ids) {
        if (lamps[c].kind !== "pole") continue;
        for (let dx = -7; dx <= 7 && found === null; dx += 0.5) for (let dz = -7; dz <= 7 && found === null; dz += 0.5) {
          const x = lamps[c].x + dx, z = lamps[c].z + dz;
          const byLens = ids.reduce((a, b) => (flat(lens[b], x, z) < flat(lens[a], x, z) ? b : a));
          const byLight = ids.reduce((a, b) => (flat(light[b], x, z) < flat(light[a], x, z) ? b : a));
          if (byLens !== byLight && flat(lens[byLens], x, z) <= flat(lens[byLight], x, z) - 0.2 && flat(light[byLight], x, z) <= flat(light[byLens], x, z) - 0.2) found = { seed, x, z, A: byLens, B: byLight };
        }
        if (found !== null) break;
      }
      if (found !== null) break;
    }
    expect(found, "a real world with an eye where the two orders differ by 0.2 m each way").not.toBeNull();
    const w = worldOf(found.seed), run = new Run({ seed: found.seed }, undefined, w);
    const f = lampFrame(run, 19.5, 0, { x: found.x, z: found.z }, "high", w, makeLampFrame(w, "high"));
    expect(f.poolAt[0]).toBe(found.B);
    expect(f.poolAt[0]).not.toBe(found.A);
  }, T);
});

describe("the lanterns on the poles", () => {
  const near2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  for (const seed of SEEDS) {
    it("seed " + seed + ": the old four first, then a lantern on each chosen pole, on the path's side and close to it", () => {
      const w = worldOf(seed);
      const lamps = lampsOf(w);
      const poles = lanternPoles(w);
      expect(lamps.length).toBe(4 + poles.length);
      expect(lamps.slice(0, 4).map((l) => l.kind)).toEqual(["phone", "gate", "gate", "gate"]);
      expect(lamps.slice(4).every((l) => l.kind === "pole")).toBe(true);
      const bad = [];
      poles.forEach(({ run, pole }, n) => {
        const p = runsOf(w)[run].poles[pole], l = lamps[4 + n];
        const inside = cellAt(w, p.at) !== null;
        if (!inside && pole % 2 !== 0) bad.push("odd outside pole chosen " + run + "/" + pole);
        if (near2(l, p.at) > 0.6) bad.push("far from its pole " + run + "/" + pole);
        if (Math.abs(l.y - GROUND_Y - 3.0) > 1e-9) bad.push("height");
        // The path's side: the lantern is offset from the pole's axis toward the nearest point of any path's centre line (where a path is near enough to have a side).
        let best = 6, q = null;
        for (const path of w.paths) for (let i = 1; i < path.line.length; i++) {
          const a = path.line[i - 1], b = path.line[i];
          const ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez;
          const t = l2 > 0 ? Math.min(1, Math.max(0, ((p.at.x - a.x) * ex + (p.at.z - a.z) * ez) / l2)) : 0;
          const c = { x: a.x + ex * t, z: a.z + ez * t };
          if (near2(c, p.at) < best) { best = near2(c, p.at); q = c; }
        }
        if (inside) {
          // In a site the lantern hangs on the side of the arm that faces the mean of the site's cell centres.
          const a = w.areas[cellAt(w, p.at).area];
          let mx = 0, mz = 0;
          for (const c of a.layout.cells) { mx += a.origin.x + a.right.x * a.cell * c.u + a.ahead.x * a.cell * (c.v + 0.5); mz += a.origin.z + a.right.z * a.cell * c.u + a.ahead.z * a.cell * (c.v + 0.5); }
          const dot = (mx / a.layout.cells.length - p.at.x) * armAxis(p.dir).x + (mz / a.layout.cells.length - p.at.z) * armAxis(p.dir).z;
          if (Math.abs(dot) > 1e-6 && p.side * dot < 0) bad.push("in-site lantern faces away from the site " + run + "/" + pole);
        } else if (q !== null && p.side * (armAxis(p.dir).x * (q.x - p.at.x) + armAxis(p.dir).z * (q.z - p.at.z)) < 0) bad.push("wrong side " + run + "/" + pole);
      });
      expect(bad).toEqual([]);
      // Every pole inside a site has one, and the lanterns outside every site stand at least 8 m from every other lantern on a pole (inside a site the poles are one cell, 6 m, apart and all lit).
      const inside = new Set(poles.filter(({ run, pole }) => cellAt(w, runsOf(w)[run].poles[pole].at) !== null).map(({ run, pole }) => run + "/" + pole));
      runsOf(w).forEach((r, run) => r.poles.forEach((p, pole) => { if (cellAt(w, p.at) !== null && !inside.has(run + "/" + pole)) bad.push("inside pole without a lantern"); }));
      const tight = [];
      const outside = poles.map(({ run, pole }, n) => ({ n, out: cellAt(w, runsOf(w)[run].poles[pole].at) === null }));
      for (const a of outside) for (const b of outside) if (a.n < b.n && (a.out || b.out) && near2(lamps[4 + a.n], lamps[4 + b.n]) < 8) tight.push(a.n + "-" + b.n);
      expect(bad).toEqual([]);
      expect(tight).toEqual([]);
    }, T);
  }
  const w = worldOf(17);
  const run = new Run({ seed: 17 }, undefined, w);
  const lamps = lampsOf(w);
  const fromLamp = (i, off = 3) => ({ x: lamps[i].x + off, z: lamps[i].z });
  const d3 = (l, e) => Math.hypot(l.x - e.x, l.y - GROUND_Y - 1.6, l.z - e.z);
  it("poleFade is 1 inside the first distance, 0 beyond the second and smooth between, by tier", () => {
    for (const tier of ["high", "low"]) {
      const [a, b] = nightFor(tier).poleFade;
      expect(poleFade(0, tier)).toBe(1);
      expect(poleFade(a, tier)).toBe(1);
      expect(poleFade(b, tier)).toBe(0);
      expect(poleFade(b + 50, tier)).toBe(0);
      near(poleFade((a + b) / 2, tier), 0.5);
    }
    expect(nightFor("high").poleFade).toEqual([45, 75]);
    expect(nightFor("low").poleFade).toEqual([35, 60]);
  });
  it("at the night's hour a pole lantern's lens and halo are the gate's colours times its flicker and its fade", () => {
    for (const tier of ["high", "low"]) {
      const n = nightFor(tier);
      for (const i of [4, 10, 20]) {
        const eye = fromLamp(i, 30);
        const powered={...run,progress:{...run.progress,stages:[0,1,2].map(site=>end(w,site))}};
        const f = lampFrame(powered, 19.5, 1.5, eye, tier, w, makeLampFrame(w, tier));
        const l = lamps[i], m = poleFade(d3(l, eye), tier) * lampDim(l.x, l.z, 1.5);
        expect(m, tier).toBeGreaterThan(0.3);
        const ember = saturated(saturated(emberColour(0, tier), n.lampWarmth), n.poleLensWarmth);
        nearRgb([f.lenses[i - 4].r, f.lenses[i - 4].g, f.lenses[i - 4].b], ember.map((v) => v * n.lensGain * n.poleLens * m));
        expect(f.lenses[i - 4].size).toBe(1);
        const gate = f.halos[1], h = f.halos[5 + i - 4];
        nearRgb([h.r, h.g, h.b], [gate.r, gate.g, gate.b]);
        near(h.gain, n.haloGain * n.poleGain);
        near(gate.gain, n.haloGain);
        near(h.opacity, 0.67 * m);
        near(h.size, n.poleHalo);
      }
    }
  }, T);
  it("at full red they are the gate's red numbers", () => {
    const hot = { ...run, phase: "walk", bell: { hell: 1, active: true, sinceRing: 2, warned: false, remaining: 20 }, world: w, progress: run.progress };
    const n = nightFor("high"), eye = fromLamp(6, 20);
    const f = lampFrame(hot, 19.5, 0, eye, "high", w, makeLampFrame(w, "high"));
    const m = poleFade(d3(lamps[6], eye), "high") * lampDim(lamps[6].x, lamps[6].z, 0);
    nearRgb([f.lenses[2].r, f.lenses[2].g, f.lenses[2].b], saturated(saturated(emberColour(1, "high"), n.lampWarmth), n.poleLensWarmth).map((v) => v * n.lensGain * n.lantern.redGain * n.poleLens * m));
    nearRgb([f.halos[7].r, f.halos[7].g, f.halos[7].b], saturated(linearOf(0xff2403), n.haloWarmth));
  });
  it("at 06:30 the lens is the tier's pale glass inside the fade distance and the halo is 0", () => {
    for (const tier of ["high", "low"]) {
      const f = lampFrame(run, 6.5, 1.5, fromLamp(5, 10), tier, w, makeLampFrame(w, tier));
      expect(f.lenses[1].size).toBe(1);
      expect([f.lenses[1].r, f.lenses[1].g, f.lenses[1].b]).toEqual([...nightFor(tier).dawnGlass]);
      for (const h of f.halos) expect(h.opacity).toBe(0);
    }
  });
  it("a lantern beyond the fade distance has a halo of exactly 0 and no lens drawn", () => {
    for (const tier of ["high", "low"]) {
      const [, far] = nightFor(tier).poleFade;
      const eye = fromLamp(4, 10);
      const f = lampFrame(run, 19.5, 1.5, eye, tier, w, makeLampFrame(w, tier));
      let beyond = 0, within = 0;
      for (let i = 4; i < lamps.length; i++) {
        const d = d3(lamps[i], eye);
        if (d >= far) {
          beyond++;
          expect(f.halos[i + 1].opacity, tier + " halo " + i).toBe(0);
          expect(f.lenses[i - 4].size, tier + " lens " + i).toBe(0);
        } else if (d < far - 1) {
          within++;
          expect(f.lenses[i - 4].size).toBe(1);
        }
      }
      expect(beyond).toBeGreaterThan(0);
      expect(within).toBeGreaterThan(0);
    }
  });
  it("the pool lights go to the nearest of the gate and outside pole lanterns, never the phone nor a lantern inside a site, for an eye on a path 100 m from the tower", () => {
    for (const path of w.paths) {
      const pt = path.line.find((p) => Math.hypot(p.x - w.tower.x, p.z - w.tower.z) > 100);
      if (pt === undefined) continue;
      const out = makeLampFrame(w, "high");
      lampFrame(run, 19.5, 0, pt, "high", w, out);
      const order = lamps.map((l, i) => [Math.hypot(l.x - pt.x, l.z - pt.z), i]).filter(([, i]) => lamps[i].kind !== "phone" && lamps[i].site !== true).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, i]) => i);
      expect(out.poolAt).toEqual(order.slice(0, 2));
      expect(out.poolAt.some((i) => lamps[i].kind === "pole")).toBe(true);
      expect(out.lights.length).toBe(4);
      return;
    }
    throw new Error("no path point 100 m from the tower");
  }, T);
  it("a frame made for one world is refused by another", () => {
    const other = worldOf(1);
    expect(() => lampFrame(null, 19.5, 0, { x: 0, z: 0 }, "high", other, makeLampFrame(w, "high"))).toThrow(/another world/);
    expect(makeLampFrame(w, "high").lenses.length).toBe(lamps.length - 4);
    expect(makeLampFrame(w, "high").halos.length).toBe(lamps.length + 1);
  });
  for (const tier of ["low", "high"]) it("a world of at least thirty lamps allocates no array in a thousand frames, and the frame's objects stay the same ones (" + tier + ")", () => {
    expect(lamps.length).toBeGreaterThanOrEqual(30);
    const out = makeLampFrame(w, tier);
    const held = [out.halos, out.lenses, out.lights, out.poolAt, ...out.halos, ...out.lenses];
    for (let i = 0; i < 50; i++) lampFrame(run, 19.5, i * 0.016, fromLamp(8), tier, w, out);
    const calls = {};
    const saved = [];
    const wrap = (owner, name, label) => {
      const original = owner[name];
      saved.push([owner, name, original]);
      owner[name] = function (...args) { calls[label] = (calls[label] ?? 0) + 1; return original.apply(this, args); };
    };
    try {
      for (const name of ["map", "filter", "slice", "sort", "concat", "forEach", "push"]) wrap(Array.prototype, name, name);
      wrap(Array, "from", "Array.from");
      wrap(Math, "hypot", "hypot");
      // The wrapping itself pushed to `saved`: count from here.
      for (const k of Object.keys(calls)) delete calls[k];
      const at = { x: 0, z: 0 };
      for (let i = 0; i < 1000; i++) {
        at.x = lamps[8].x + (i % 90);
        at.z = lamps[8].z;
        lampFrame(run, 19.5 + (i % 50) * 0.01, i * 0.016, at, tier, w, out);
      }
    } finally {
      for (const [owner, name, original] of saved) owner[name] = original;
    }
    expect(calls).toEqual({});
    expect([out.halos, out.lenses, out.lights, out.poolAt, ...out.halos, ...out.lenses].every((o, k) => o === held[k])).toBe(true);
  }, T);
});

describe("where the phone's lantern light stands, by tier", () => {
  for (const seed of [17, 29]) {
    for (const tier of ["high", "low"]) {
      it("seed " + seed + ", " + tier + ": the lantern's place plus the tier's offset in the church frame", () => {
        const w = worldOf(seed);
        const fr = churchFrame(w);
        const shift = nightFor(tier).lanternShift;
        const out = lampFrame(null, 19.5, 1, { x: w.tower.x + 4, z: w.tower.z }, tier, w, makeLampFrame(w, tier));
        const l = out.lights[1];
        const p = churchPoint(fr, LANTERN_AT[0] + shift[0], LANTERN_AT[2] + shift[2]);
        near(l.x, p.x);
        near(l.z, p.z);
        near(l.y, LANTERN_AT[1] + shift[1]);
      }, T);
    }
  }
  it("High's offset is exactly zero and Low's moves the light toward gate 0 and down", () => {
    expect(nightFor("high").lanternShift).toEqual([0, 0, 0]);
    const low = nightFor("low").lanternShift;
    expect(low[2]).toBeGreaterThanOrEqual(0);
    expect(low[1]).toBeLessThanOrEqual(0);
  });
  it("on Low the phone's halo stays on the lantern, and the brass and pool lights stay where High has them", () => {
    const w = worldOf(17);
    const eyeAt = { x: w.tower.x + 4, z: w.tower.z };
    const low = lampFrame(null, 19.5, 1, eyeAt, "low", w, makeLampFrame(w, "low"));
    const high = lampFrame(null, 19.5, 1, eyeAt, "high", w, makeLampFrame(w, "high"));
    const phone = lampsOf(w)[0];
    expect(low.halos[0].x).toBe(phone.x);
    expect(low.halos[0].y).toBe(phone.y);
    expect(low.halos[0].z).toBe(phone.z);
    // Only the phone post's lantern light moves: the brass light and the pool (Low has one: the nearest lantern's) are the lamps' own places.
    for (const i of [0, 2]) {
      expect(low.lights[i].x).toBe(high.lights[i].x);
      expect(low.lights[i].y).toBe(high.lights[i].y);
      expect(low.lights[i].z).toBe(high.lights[i].z);
    }
  }, T);
});
