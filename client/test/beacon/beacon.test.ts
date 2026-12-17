import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { BEACON, beaconFootFor, beaconGeometry } from "../../src/game/beacon/beacon.js";
import { beaconPlugin } from "../../src/game/beacon/beaconPlugin.js";
import { homeBox } from "../../src/game/coldOpen/coldLight.js";
import { homeFor } from "../../src/game/coldOpen/home.js";
import { stepGround } from "../../src/sim/town/steps/field.js";
import { buildingLevels, roofHeights } from "../../src/sim/town/steps/levels.js";

/**
 * The beam: a column of light over a place (the cold open's: home's roof), drawn as the inside of a cone frustum whose shader integrates
 * the eye's path through it. Its geometry is wound by the engine's rule with its front faces inside (the turn from a triangle's first
 * edge to its second runs against the inward side), its shader lives in its own file, cut in two at the smoke's marker, and its plugin
 * reads four uniforms written from the record it is handed.
 */

const here = dirname(fileURLToPath(import.meta.url));
const beaconDir = join(here, "../../src/game/beacon");
const SEEDS = [20261121, 1, 6];

type Held = { clock: number; fade: number; lowTier: boolean; foot: { x: number; y: number; z: number } };
const held = (lowTier: boolean): Held => ({ clock: 12.5, fade: 0.75, lowTier, foot: { x: 101, y: 22, z: -340 } });
const fragment = (p: ReturnType<typeof beaconPlugin>): Record<string, string> => p.getCustomCode?.("fragment") ?? {};

describe("the beam", () => {
  it("is a cone frustum along +y from its foot to its top, its radii at its ends, uv.y its height's share", () => {
    const g = beaconGeometry();
    let foot = 0;
    let top = 0;
    for (let i = 0; i < g.positions.length / 3; i++) {
      const x = g.positions[3 * i]!;
      const y = g.positions[3 * i + 1]!;
      const z = g.positions[3 * i + 2]!;
      const r = Math.hypot(x, z);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(BEACON.top + 1e-3);
      expect(g.uvs[2 * i + 1]!).toBeCloseTo(y / BEACON.top, 5);
      // A side vertex lies on the frustum; a cap's middle on the axis.
      if (r < 1e-4) continue;
      const want = BEACON.footRadius + ((BEACON.topRadius - BEACON.footRadius) * y) / BEACON.top;
      expect(r).toBeCloseTo(want, 4);
      if (y === 0) foot++;
      if (Math.abs(y - BEACON.top) < 1e-3) top++;
    }
    expect(foot).toBeGreaterThanOrEqual(BEACON.sides);
    expect(top).toBeGreaterThanOrEqual(BEACON.sides);
    expect(BEACON).toEqual({ top: 600, topRadius: 2.5, footRadius: 3.5, core: 0.3, sides: 48, rings: 24 });
  });

  it("faces inward: every vertex's normal and every triangle's front turned into the column, so it is drawn from within too", () => {
    const g = beaconGeometry();
    const p = (i: number): [number, number, number] => [g.positions[3 * i]!, g.positions[3 * i + 1]!, g.positions[3 * i + 2]!];
    /** The way into the column from a point on its skin: up from its foot's cap, down from its top's, toward the axis from its side. */
    const inward = (x: number, y: number, z: number, cap: number): [number, number, number] => {
      if (cap !== 0) return [0, cap, 0];
      const r = Math.hypot(x, z);
      return [-x / r, 0, -z / r];
    };
    for (let i = 0; i < g.normals.length / 3; i++) {
      const [x, y, z] = p(i);
      // A cap's vertex has the cap's normal (up at the foot, down at the top); a side's points toward the axis.
      const n = [g.normals[3 * i]!, g.normals[3 * i + 1]!, g.normals[3 * i + 2]!];
      expect(Math.hypot(n[0]!, n[1]!, n[2]!)).toBeCloseTo(1, 4);
      if (Math.abs(n[1]!) > 0.99) expect(n[1]! * (y === 0 ? 1 : -1)).toBeGreaterThan(0.99);
      else expect(n[0]! * -x + n[2]! * -z).toBeGreaterThan(0);
    }
    expect(g.indices.length % 3).toBe(0);
    expect(g.indices.length / 3).toBeGreaterThanOrEqual(2 * BEACON.sides * (BEACON.rings - 1) + 2 * BEACON.sides);
    for (let t = 0; t < g.indices.length; t += 3) {
      const a = p(g.indices[t]!);
      const b = p(g.indices[t + 1]!);
      const c = p(g.indices[t + 2]!);
      const cap = a[1] === b[1] && b[1] === c[1] ? (a[1] === 0 ? 1 : -1) : 0;
      const m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3] as const;
      const w = inward(m[0], m[1], m[2], cap);
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const turn = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
      // The engine's rule: the turn runs against the front, which is the inside.
      expect(turn[0]! * w[0] + turn[1]! * w[1] + turn[2]! * w[2], `triangle ${t / 3}`).toBeLessThan(0);
    }
  });

  it("keeps its shader in its own file, cut in two at the smoke's marker; no file of the beam's code holds a shader in a string", () => {
    const source = readFileSync(join(beaconDir, "shaders/beacon.wgsl"), "utf8");
    const parts = source.split("/*@body*/");
    expect(parts).toHaveLength(2);
    expect(parts[0]!).toContain("fn ");
    expect(parts[1]!.trim().length).toBeGreaterThan(0);
    const code = fragment(beaconPlugin(held(false)));
    expect(Object.keys(code).sort()).toEqual(["CUSTOM_FRAGMENT_BEFORE_LIGHTS", "CUSTOM_FRAGMENT_DEFINITIONS"]);
    for (const text of Object.values(code)) expect(text).not.toMatch(/__[A-Z_]+__/);
    expect(beaconPlugin(held(false)).getCustomCode?.("vertex") ?? null).toBeNull();
    const ts = readdirSync(beaconDir).filter((f) => f.endsWith(".ts"));
    expect(ts.sort()).toEqual(["beacon.ts", "beaconPlugin.ts"]);
    for (const f of ts) {
      const text = readFileSync(join(beaconDir, f), "utf8");
      expect(text.includes("fn "), f).toBe(false);
      expect(text.includes("@fragment"), f).toBe(false);
    }
  });

  it("reads exactly its four uniforms, written from the record it is handed, and stands before the air's plugin", () => {
    const h = held(false);
    const p = beaconPlugin(h);
    expect(p.priority).toBe(100);
    expect(p.getUniforms?.().ubo).toEqual([
      { name: "beaconClock", type: "f32" },
      { name: "beaconFade", type: "f32" },
      { name: "beaconFoot", type: "vec3<f32>" },
      { name: "beaconLow", type: "f32" },
    ]);
    const offsets = new Map([["beaconClock", 0], ["beaconFade", 4], ["beaconFoot", 16], ["beaconLow", 28]]);
    const data = new Float32Array(8);
    p.writeUbo?.(data, offsets);
    expect([...data]).toEqual([12.5, 0.75, 0, 0, 101, 22, -340, 0]);
    // Read again each time it is written: the record moves, the plugin does not.
    h.clock = 13;
    h.fade = 1;
    h.foot.y = 23.5;
    p.writeUbo?.(data, offsets);
    expect([...data]).toEqual([13, 1, 0, 0, 101, 23.5, -340, 0]);
    const low = new Float32Array(8);
    beaconPlugin(held(true)).writeUbo?.(low, offsets);
    expect(low[7]).toBe(1);
  });

  it("on the low tier is the low variant: the define its body reads says so, and the pipeline's key with it", () => {
    const high = beaconPlugin(held(false));
    const low = beaconPlugin(held(true));
    expect(high.defines).toEqual({ BEACON_LOW: false });
    expect(low.defines).toEqual({ BEACON_LOW: true });
    expect(fragment(low).CUSTOM_FRAGMENT_BEFORE_LIGHTS).toContain("const BEACON_LOW: bool = true;");
    expect(fragment(high).CUSTOM_FRAGMENT_BEFORE_LIGHTS).toContain("const BEACON_LOW: bool = false;");
    // Its definitions are the same on every tier: only the body's define differs.
    expect(fragment(low).CUSTOM_FRAGMENT_DEFINITIONS).toBe(fragment(high).CUSTOM_FRAGMENT_DEFINITIONS);
  });

  it("comes down onto home's roof on every seed: its foot in the middle of the building at the walls' top, inside the roof", () => {
    for (const seed of SEEDS) {
      const home = homeFor(seed);
      const box = homeBox(seed);
      expect(home, `seed ${seed}`).not.toBeNull();
      expect(box, `seed ${seed}`).not.toBeNull();
      const ground = stepGround(seed);
      const foot = beaconFootFor(home!, ground);
      const b = ground.plan.buildings[home!.building]!;
      const roof = roofHeights(b, buildingLevels(ground, b));
      // At the eaves, so the depth hides its end in the roof; never over the ridge, nor at a flat roof's own depth.
      expect(Math.abs(foot.y - roof.wallTop), `seed ${seed}`).toBeLessThan(0.5);
      expect(foot.y, `seed ${seed}`).toBeLessThan(roof.wallTop);
      expect(foot.y, `seed ${seed}`).toBeLessThan(roof.H);
      // Over the building's own footprint: within the wash's box about it, short of the box's reach out over the door.
      const dx = foot.x - box!.cx;
      const dz = foot.z - box!.cz;
      const along = dx * box!.tx + dz * box!.tz;
      const across = -dx * box!.tz + dz * box!.tx;
      expect(Math.abs(along), `seed ${seed}`).toBeLessThan(box!.halfT);
      expect(Math.abs(across), `seed ${seed}`).toBeLessThan(box!.halfN);
    }
  });
});
