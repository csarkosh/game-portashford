import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { viewsOf } from "../../../client/src/game/redhunt/views.ts";
import { floorGeometry } from "../../../client/src/game/redhunt/floor.ts";
import { trailDistance } from "../../../client/src/game/redhunt/trails.ts";
import { woodOf, CROWN_BOTTOM, CROWN_RADIUS, CROWN_TOP, FIR_SINK } from "../../../client/src/game/redhunt/wood.ts";
import { MOON_CROWN_PASS, MOON_DIR, MOON_FEATHER, MOON_SHADE_FLOOR, shadeAt } from "../../../client/src/game/redhunt/moon.ts";

const T = 240000;
// One fir at the origin: trunk 0.4 m, crown scaled 1 across and 1 up.
const fir = { x: 0, z: 0, r: 0.4, width: 1, height: 1, turn: 0 };
const one = { cells: [{ cx: 0, cz: 0, firs: [fir], ferns: [], stones: [] }] };
// The moon's way along the ground, away from the moon, and the slope (ground run per metre of height).
const horiz = Math.hypot(MOON_DIR.x, MOON_DIR.z);
const away = { x: -MOON_DIR.x / horiz, z: -MOON_DIR.z / horiz };
const slope = horiz / MOON_DIR.y;
const at = (s, side = 0) => ({ x: away.x * s - away.z * side, z: away.z * s + away.x * side });

describe("the moon's direction", () => {
  it("is the unit vector of (12, 26, 24) in the engine's axes (the live game's z is the engine's, negated)", () => {
    expect(Math.hypot(MOON_DIR.x, MOON_DIR.y, MOON_DIR.z)).toBeCloseTo(1, 9);
    expect(MOON_DIR.x / MOON_DIR.y).toBeCloseTo(12 / 26, 9);
    expect(MOON_DIR.z / MOON_DIR.y).toBeCloseTo(24 / 26, 9);
  });
});

describe("shadeAt on one fir", () => {
  const mid = ((CROWN_BOTTOM + CROWN_TOP) / 2) - FIR_SINK;
  it("is 1 far from any fir", () => {
    expect(shadeAt(one, { x: 40, z: 40 })).toBe(1);
    expect(shadeAt(one, at(60))).toBe(1);
  });
  it("passes MOON_CROWN_PASS at the middle of the crown's shadow", () => {
    const p = at(mid * slope);
    expect(Math.abs(shadeAt(one, p) - MOON_CROWN_PASS)).toBeLessThan(0.05);
  });
  it("is darker on the trunk's strip (a few centimetres long: the lowest foliage is 0.3 h - 0.26 m up)", () => {
    const p = at(0.02);
    expect(shadeAt(one, p)).toBeLessThan(MOON_CROWN_PASS - 0.1);
    expect(shadeAt(one, p)).toBeGreaterThanOrEqual(MOON_SHADE_FLOOR);
  });
  it("is 1 on the moon's side at the same distance", () => {
    expect(shadeAt(one, at(-mid * slope))).toBe(1);
  });
  it("is the crown's radius wide, and open past it", () => {
    expect(shadeAt(one, at(mid * slope, CROWN_RADIUS - 0.2))).toBeLessThan(1);
    expect(shadeAt(one, at(mid * slope, CROWN_RADIUS + 0.2))).toBe(1);
  });
  it("feathers over MOON_FEATHER metres to the ellipse's edge along its long axis too", () => {
    const half = (CROWN_TOP - CROWN_BOTTOM) / 2;
    const tip = mid * slope + CROWN_RADIUS + half * slope;
    expect(shadeAt(one, at(tip - MOON_FEATHER / 2))).toBeGreaterThan(0.7);
    expect(shadeAt(one, at(tip - MOON_FEATHER / 2))).toBeLessThan(0.85);
    expect(Math.abs(shadeAt(one, at(tip - 1.5 * MOON_FEATHER)) - MOON_CROWN_PASS)).toBeLessThan(0.05);
    expect(shadeAt(one, at(tip + 0.1))).toBe(1);
  });
  it("is deterministic", () => {
    const p = at(5, 0.3);
    expect(shadeAt(one, p)).toBe(shadeAt(one, p));
  });
});

describe("the trail is dappled", () => {
  for (const seed of [1, 7, 17]) {
    it(`seed ${seed}`, () => {
      const world = makeWorld(seed);
      const wood = woodOf(world, false);
      const view = viewsOf(world).find((v) => v.name === "path-mid");
      // The trail the view stands on: all main-path pieces of the site whose piece passes nearest the view, sampled every 0.5 m along each piece.
      let site = null, bd = Infinity;
      for (const path of world.paths) {
        if (path.kind !== "main") continue;
        for (const q of path.line) {
          const d = Math.hypot(q.x - view.x, q.z - view.z);
          if (d < bd) { bd = d; site = path.site; }
        }
      }
      const samples = [];
      for (const path of world.paths) {
        if (path.kind !== "main" || path.site !== site) continue;
        const l = path.line;
        for (let k = 1; k < l.length; k++) {
          const len = Math.hypot(l[k].x - l[k - 1].x, l[k].z - l[k - 1].z);
          for (let s = 0; s < len; s += 0.5) samples.push(shadeAt(wood, { x: l[k - 1].x + (l[k].x - l[k - 1].x) * (s / len), z: l[k - 1].z + (l[k].z - l[k - 1].z) * (s / len) }));
        }
      }
      const dark = samples.filter((v) => v < 0.8).length / samples.length;
      const open = samples.filter((v) => v >= 0.95).length / samples.length;
      expect(dark).toBeGreaterThan(0.6);
      // The ruled band (the coordinator's, from the measured numbers): 60% to 92% of the trail below 0.8, and at least 5% open.
      expect(dark).toBeLessThan(0.92);
      expect(open).toBeGreaterThanOrEqual(0.05);
    }, T);
  }
});

describe("the floor carries the shade where its material reads it", () => {
  it("scales the tint (the surface record's floats 4 to 6, which the town material multiplies the texture by) and the flat colour by shadeAt, vertex by vertex", () => {
    const world = makeWorld(17);
    const wood = woodOf(world, false);
    const shaded = floorGeometry(world, false, wood);
    const bare = floorGeometry(world, false, { cells: [] });
    const view = viewsOf(world).find((v) => v.name === "path-mid");
    const found = { dark: null, lit: null };
    let checked = 0, trail = 0, wrong = 0;
    const first = [];
    const off = (what) => {
      wrong++;
      if (first.length < 4) first.push(what);
    };
    // `toBeCloseTo(b, digits)`'s own bound.
    const close = (a, b, digits) => Math.abs(a - b) < 0.5 * 10 ** -digits;
    shaded.forEach((cell, c) => {
      const g = cell.geo, h = bare[c].geo, n = g.positions.length / 3;
      for (let v = 0; v < n; v++) {
        const x = g.positions[v * 3], z = g.positions[v * 3 + 2];
        const f = shadeAt(wood, { x, z });
        for (const k of [4, 5, 6]) if (!close(g.surface[v * 12 + k], h.surface[v * 12 + k] * f, 4)) off(`surface ${k} at ${x},${z}`);
        for (const k of [0, 1, 2]) if (!close(g.colors[v * 4 + k], h.colors[v * 4 + k] * f, 5)) off(`colour ${k} at ${x},${z}`);
        // The layer, wear, kind and positions are the shade's business never.
        for (const k of [0, 1, 2, 3]) if (g.surface[v * 12 + k] !== h.surface[v * 12 + k]) off(`surface ${k} (not the shade's) at ${x},${z}`);
        checked++;
        if (trailDistance(world, { x, z }) < 0.3 && Math.hypot(x - view.x, z - view.z) < 20) {
          trail++;
          if (f <= MOON_SHADE_FLOOR + 1e-9 && found.dark === null) found.dark = { x, z, f, g, h, v };
          if (f > 0.999 && found.lit === null) found.lit = { x, z, f, g, h, v };
        }
      }
    });
    expect(wrong, first.join("; ")).toBe(0);
    expect(checked).toBeGreaterThan(100000);
    expect(trail).toBeGreaterThan(20);
    // Both kinds stand on the trail near the view: a shaded and a lit one are told apart by the tint by their shade.
    expect(found.dark, "a shaded trail vertex within 20 m of path-mid").not.toBeNull();
    expect(found.lit, "a lit trail vertex within 20 m of path-mid").not.toBeNull();
    expect(found.dark.g.surface[found.dark.v * 12 + 4] / found.dark.h.surface[found.dark.v * 12 + 4]).toBeCloseTo(found.dark.f, 4);
  }, T);
});
