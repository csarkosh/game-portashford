/**
 * The ground a turnout lays (`sim/valleyStops/ground.ts`), as the terrain's own sample gives it (the engine's, with the place's shape and the road inland's corridor over it): within 2 cm of the road's plane on the lot, no
 * step over 5 cm in 25 cm from the road's bed across the lot and its blend (and along the road, across a lot's ends), the ground with no turnout beyond 6 m from the lot (to the bit), the highway's and the town's ground
 * untouched, the partials the height's, and the feature mask shut on the lot and not beyond its reach.
 */
import "../../src/terrain.js";
import { inlandRoadAt, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt, terrainVariant } from "@csarkosh/engine/sim/terrain";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { describe, expect, it } from "vitest";
import { shapeD } from "../../src/sim/town/place.js";
import { setValleyStopHooks } from "../../src/sim/town/valleyStopHooks.js";
import { VS_APRON_DEEP, VS_BLEND, VS_DEPTH, VS_LEN, VS_TAPER, VS_TREE_RAMP, VS_TREE_SHUT } from "../../src/sim/town/valleyStopTuning.js";
import { dropTurnouts } from "../../src/sim/valleyStops/lookup.js";
import { registerValleyStopHooks } from "../../src/sim/valleyStops/hooks.js";
import { turnoutPlaneAt, turnoutZ, type Turnout } from "../../src/sim/valleyStops/record.js";
import { SEEDS, turnoutsOf } from "./worlds.js";

const SEED = SEEDS[0] as number;

/** The terrain's sample with no turnout laid. */
function natural(seed: number, x: number, z: number): { h: number; dx: number; dz: number } {
  setValleyStopHooks(null);
  try {
    return elevationSampleAt(seed, x, z);
  } finally {
    registerValleyStopHooks();
  }
}

/** The first three turnouts of valleys 1 and -1, and some of the others. */
function samples(): Turnout[] {
  const all = turnoutsOf(SEED);
  return [...all.filter((t) => t.k === 1).slice(0, 3), ...all.filter((t) => t.k === -1).slice(0, 3), ...all.filter((t) => t.k === 2).slice(0, 2)];
}

/** The world point of (a, b) of a turnout's frame. */
const at = (t: Turnout, a: number, b: number): [number, number] => [t.x0 + a, turnoutZ(t, a, b)];

describe("a turnout's lot as ground", () => {
  it("is the road's plane to 2 cm over the lot, and the plane is the engine's grade line", () => {
    for (const t of samples()) {
      let n = 0;
      for (let row = 0; row <= 8; row++) {
        const b = 0.5 + ((VS_DEPTH - 1) * row) / 8;
        const inset = (VS_TAPER * b) / VS_DEPTH + 0.3;
        for (let col = 0; col <= 8; col++) {
          const a = inset + ((VS_LEN - 2 * inset) * col) / 8;
          const [x, z] = at(t, a, b);
          const h = elevationSampleAt(SEED, x, z).h;
          const road = inlandRoadAt(SEED, t.k, x) as NonNullable<ReturnType<typeof inlandRoadAt>>;
          expect(Math.abs(h - turnoutPlaneAt(t, x)), `turnout ${t.name} at a ${a.toFixed(1)}, b ${b.toFixed(1)}`).toBeLessThan(0.02);
          expect(Math.abs(h - road.grade)).toBeLessThan(0.02);
          n++;
        }
      }
      expect(n).toBe(81);
    }
  });

  it("is continuous from the road's bed across the lot and its blend, and across the lot's ends: no step over 5 cm in 25 cm on the lot, and in the blend none that the ease's own slope and the land's do not explain", () => {
    for (const t of samples()) {
      // The blend's cubic ease falls at most 1.5 / VS_BLEND of the gap a metre: a quarter metre steps by that and the land's own step.
      const easeStep = (0.25 * 1.5 * Math.max(t.cut, t.fill)) / VS_BLEND;
      const line = (b: (i: number) => [number, number], n: number, what: string): void => {
        let last = Number.NaN;
        let lastNatural = Number.NaN;
        for (let i = 0; i <= n; i++) {
          const [x, z] = b(i);
          const h = elevationSampleAt(SEED, x, z).h;
          const nat = natural(SEED, x, z).h;
          if (!Number.isNaN(last)) {
            expect(Math.abs(h - last - (nat - lastNatural)), `turnout ${t.name}, ${what} ${i}`).toBeLessThanOrEqual(easeStep + 0.005);
          }
          last = h;
          lastNatural = nat;
        }
      };
      for (const a of [2, 5, 10, 16, 22, 28, 31]) line((i) => at(t, a, -3 + i * 0.25), (VS_DEPTH + VS_BLEND + 11) * 4, `across at a ${a}, step`);
      for (const b of [1, 6.5, 12]) line((i) => at(t, -15 + i * 0.25, b), (VS_LEN + 30) * 4, `along at b ${b}, step`);
      // On the lot itself, from the bed's edge to the back, and along it: the plane, level across and following the grade: no step over 5 cm in 25 cm.
      for (const a of [10, 16, 22]) {
        let last = Number.NaN;
        for (let b = -3; b <= VS_DEPTH; b += 0.25) {
          const [x, z] = at(t, a, b);
          const h = elevationSampleAt(SEED, x, z).h;
          if (!Number.isNaN(last)) expect(Math.abs(h - last), `turnout ${t.name}, lot at a ${a}, b ${b}`).toBeLessThanOrEqual(0.05);
          last = h;
        }
      }
    }
  });

  it("changes nothing more than 6 m from the lot: the ground is the ground with no turnout, to the bit", () => {
    let outside = 0;
    let inside = 0;
    for (const t of samples()) {
      for (let a = -30; a <= VS_LEN + 30; a += 3) {
        for (let b = -4; b <= VS_DEPTH + 30; b += 1.5) {
          const [x, z] = at(t, a, b);
          // The distance from the lot in the frame, by hand: the polygon is a trapezoid (a, b).
          const insideLot = b >= 0 && b <= VS_DEPTH && a * VS_DEPTH - b * VS_TAPER >= 0 && (VS_LEN - a) * VS_DEPTH - b * VS_TAPER >= 0;
          const withHook = elevationSampleAt(SEED, x, z);
          const without = natural(SEED, x, z);
          const far = a < -VS_BLEND - 0.5 || a > VS_LEN + VS_BLEND + 0.5 || b > VS_DEPTH + (t.kind === 1 ? VS_APRON_DEEP : 0) + VS_BLEND + 0.5;
          if (far) {
            expect(withHook, `turnout ${t.name}, a ${a}, b ${b}`).toEqual(without);
            outside++;
          } else if (insideLot) inside++;
        }
      }
    }
    expect(outside).toBeGreaterThan(500);
    expect(inside).toBeGreaterThan(100);
  });

  it("leaves the highway's and the town's ground exactly as it was", () => {
    let n = 0;
    for (const z of [-3000, -1800, -900, -300, -100, 0, 60, 150, 400, 900, 1700, 2600, 5000, 9429, 9700]) {
      const cx = roadCenterX(SEED, z);
      for (const u of [-60, -30, -12, -4, 0, 5, 9, 14, 20, 40, 120, 400, 900, 2500]) {
        const x = cx + u;
        expect(elevationSampleAt(SEED, x, z), `highway offset ${u} at z ${z}`).toEqual(natural(SEED, x, z));
        n++;
      }
    }
    expect(n).toBeGreaterThan(200);
  });

  it("has the height's partials: finite differences of the sample over the lot and its blend", () => {
    const h = 0.05;
    for (const t of samples().slice(0, 4)) {
      for (const [a, b] of [[16, 6], [3, 2], [-2, 4], [16, 16], [34, 3], [16, 18.5], [10, 21]] as const) {
        const [x, z] = at(t, a, b);
        const p = elevationSampleAt(SEED, x, z);
        const dx = (elevationSampleAt(SEED, x + h, z).h - elevationSampleAt(SEED, x - h, z).h) / (2 * h);
        const dz = (elevationSampleAt(SEED, x, z + h).h - elevationSampleAt(SEED, x, z - h).h) / (2 * h);
        expect(Math.abs(p.dx - dx), `dx at a ${a}, b ${b}`).toBeLessThan(0.02);
        expect(Math.abs(p.dz - dz), `dz at a ${a}, b ${b}`).toBeLessThan(0.02);
      }
    }
  });

  it("answers no turnout where the ground is read for the town's site", async () => {
    const { whileReadingSite } = await import("../../src/sim/town/reading.js");
    const t = samples()[0] as Turnout;
    const [x, z] = at(t, 16, 6);
    const laid = elevationSampleAt(SEED, x, z).h;
    const bare = whileReadingSite(() => elevationSampleAt(SEED, x, z).h);
    expect(bare).not.toBe(laid);
    expect(bare).toBe(natural(SEED, x, z).h);
  });

  it("shuts the feature mask on the lot, opens it past its reach, and leaves a point with no turnout alone", () => {
    const t = samples()[0] as Turnout;
    const maskAt = (a: number, b: number): { tree: number; clutter: number } => {
      const [x, z] = at(t, a, b);
      const m = terrainVariant("olympic")?.featureMask;
      expect(m).toBeDefined();
      return (m as unknown as (s: number, x: number, z: number) => { tree: number; clutter: number })(SEED, x, z);
    };
    for (const [a, b] of [[16, 6], [16, 12], [5, 3], [28, 3], [10, 1]] as const) {
      const m = maskAt(a, b);
      expect(m.tree, `tree at ${a}, ${b}`).toBe(0);
      expect(m.clutter, `clutter at ${a}, ${b}`).toBe(0);
    }
    // Far out: what the world's own mask is with no turnout.
    setValleyStopHooks(null);
    const far: [number, number][] = [[16, VS_DEPTH + VS_TREE_SHUT + VS_TREE_RAMP + 2], [-VS_TREE_SHUT - VS_TREE_RAMP - 3, 6], [40, 6]];
    const bare = far.map(([a, b]) => maskAt(a, b));
    registerValleyStopHooks();
    far.forEach(([a, b], i) => expect(maskAt(a, b)).toEqual(bare[i]));
    // Midway through the ramp the tree is partly open.
    const mid = maskAt(16, VS_DEPTH + VS_TREE_SHUT + VS_TREE_RAMP / 2);
    expect(mid.tree).toBeGreaterThan(0);
    expect(mid.tree).toBeLessThan(1);
  });

  it("is the same through the place's own `shapeD` with the hook, so the engine's final ground is the plane", () => {
    const t = samples()[0] as Turnout;
    const [x, z] = at(t, 16, 6);
    const base = { h: 50, dx: 0.1, dz: -0.2 };
    const placed = shapeD(SEED, x, z, 0, 0, base);
    expect(placed.h).toBeCloseTo(turnoutPlaneAt(t, x), 6);
    void ROAD_BED_HALF;
  });

  it("is the same when the cell is made inside the sample that first asks (no engine register is left wrong), whatever order the samples come in", () => {
    const ts = samples();
    const pts: [number, number][] = [];
    for (const t of ts) for (const [a, b] of [[16, 6], [3, 2], [-2, 4], [16, 16], [34, 3], [16, 18.5], [10, 21], [16, -3]] as const) pts.push(at(t, a, b));
    const warm = pts.map(([x, z]) => elevationSampleAt(SEED, x, z));
    dropTurnouts();
    // Cold, forward: each cell is made inside the first sample that reaches it.
    pts.forEach(([x, z], i) => expect(elevationSampleAt(SEED, x, z), `forward ${i}`).toEqual(warm[i]));
    dropTurnouts();
    for (let i = pts.length - 1; i >= 0; i--) expect(elevationSampleAt(SEED, (pts[i] as [number, number])[0], (pts[i] as [number, number])[1]), `backward ${i}`).toEqual(warm[i]);
  });
});
