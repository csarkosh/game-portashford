import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";

/** The Ascent's safe light's motes: one set of cards, one draw, laid out by a hash, risen and swayed in the vertex stage from a clock. */
type FakeMesh = { name: string; renderOrder?: number; material?: { plugins: { name: string; getCustomCode(stage: string): Record<string, string> | null }[] }; thin?: { matrices: Float32Array; count: number } };
const lite = vi.hoisted(() => ({ visible: new Map<string, boolean>(), dirty: 0 }));
vi.mock("@babylonjs/lite", async (original) => {
  const real = await original<typeof import("@babylonjs/lite")>();
  return {
    ...real,
    createMeshFromData: (_e: unknown, name: string) => ({ name }),
    createPbrMaterial: () => ({ plugins: [] }),
    markMaterialUboDirty: () => void lite.dirty++,
    setMeshVisible: (m: FakeMesh, on: boolean) => void lite.visible.set(m.name, on),
    setThinInstances: (m: FakeMesh, matrices: Float32Array, count: number) => void (m.thin = { matrices, count }),
  };
});

const SRC = fileURLToPath(new URL("../../src/", import.meta.url));
const read = (name: string): string => readFileSync(SRC + name, "utf8");
const { shelterMotes, moteHash, moteMatrices, MOTES } = await import("../../src/game/coldOpen/shelterMotes.js");
const { SEE_THROUGH_ORDER } = await import("@csarkosh/engine/game/lite/drawOrder");
const fakeMake = { engine: {}, shared: {}, air: () => ({ name: "air", priority: 500 }) } as unknown as RenderMakeLate;
const lamp = { x: 10, y: 4, z: -6 };

describe("the safe light's motes", () => {
  it("lays out the same motes every run, from a hash, with no randomness", () => {
    expect(moteHash(7)).toBe(moteHash(7));
    for (let i = 0; i < 500; i++) {
      expect(moteHash(i)).toBeGreaterThanOrEqual(0);
      expect(moteHash(i)).toBeLessThan(1);
    }
    expect(new Set(Array.from({ length: 300 }, (_, i) => moteHash(i))).size).toBe(300);
    const a = moteMatrices(96, 24), b = moteMatrices(96, 24);
    expect([...a]).toEqual([...b]);
    expect(read("game/coldOpen/shelterMotes.ts") + read("game/coldOpen/shaders/shelterMotes.wgsl")).not.toContain("Math.random");
  });

  it("is 96 cards (24 of them glints) on the high tier and half of that on the low, in one draw", () => {
    expect(MOTES.high).toEqual({ total: 96, glints: 24 });
    expect(MOTES.low.total * 2).toBe(MOTES.high.total);
    expect(MOTES.low.glints * 2).toBe(MOTES.high.glints);
    for (const [low, tier] of [[false, MOTES.high], [true, MOTES.low]] as const) {
      const set = shelterMotes(fakeMake, () => 0, low);
      const mesh = set.mesh as unknown as FakeMesh;
      expect(mesh.thin!.count).toBe(tier.total);
      // The kind rides in the fourth float of each card's first column: the last `glints` are glints.
      const kinds = Array.from({ length: tier.total }, (_, i) => mesh.thin!.matrices[16 * i + 3]);
      expect(kinds.filter((k) => k === 1)).toHaveLength(tier.glints);
      expect(mesh.renderOrder).toBe(SEE_THROUGH_ORDER.spray - .35);
      expect(mesh.renderOrder!).toBeGreaterThan(SEE_THROUGH_ORDER.spray - .4);
      expect(mesh.renderOrder!).toBeLessThan(SEE_THROUGH_ORDER.spray - .3);
    }
  });

  it("is drawn at the lit lantern nearest the eye, and nowhere else or when nothing is lit", () => {
    const set = shelterMotes(fakeMake, (x, z) => 0.5 + 0 * x * z, false);
    const mesh = set.mesh as unknown as FakeMesh;
    set.frame(undefined, { x: 0, z: 0 }, 1, 1);
    expect(lite.visible.get(mesh.name)).toBe(false);
    set.frame([lamp], { x: 80, z: 80 }, 1, 1);
    expect(lite.visible.get(mesh.name)).toBe(false);
    set.frame([lamp], { x: 12, z: -4 }, 1, 1);
    expect(lite.visible.get(mesh.name)).toBe(true);
    set.frame([lamp], { x: 12, z: -4 }, 1, 0);
    expect(lite.visible.get(mesh.name)).toBe(false);
  });

  it("writes its uniforms only when they change, and nothing else per frame", () => {
    const set = shelterMotes(fakeMake, () => 0, false);
    set.frame([lamp], { x: 12, z: -4 }, 1, 1);
    const before = lite.dirty;
    set.frame([lamp], { x: 12, z: -4 }, 1, 1);
    set.frame([lamp], { x: 13, z: -4 }, 1, 1);
    expect(lite.dirty).toBe(before);
    set.frame([lamp], { x: 13, z: -4 }, 1.02, 1);
    expect(lite.dirty).toBe(before + 1);
  });

  it("rises at 0.15 to 0.4 m/s, sways a little, shines over two to four seconds, and holds still when the clock is held", () => {
    const wgsl = read("game/coldOpen/shaders/shelterMotes.wgsl");
    expect(wgsl).toContain("let mtSpeed=0.15+0.25*mtSeed.y;");
    // The clock is a term only where the still flag is down.
    expect(wgsl).toContain("(1.0-mtStill)*mtTime*mtSpeed/6.0");
    expect(wgsl).toContain("let mtSway=(1.0-mtStill)*");
    expect(wgsl).toContain("(2.0+2.0*mtSeed.z)");
    expect(wgsl).toContain("mix(smoothstep(0.08,0.95,mtShine),0.6,mtStill)");
    // Fades at the light's edge and with distance; none from far away.
    expect(wgsl).toContain("let mtEdge=1.0-smoothstep(0.6,1.0,mtFrac);");
    expect(wgsl).toContain("let mtNear=1.0-smoothstep(24.0,44.0,mtDistance);");
    // Reduced flashing hands the lights a clock of 0, which is what holds them: `time === 0` is the still flag.
    expect(read("game/coldOpen/shelterMotes.ts")).toContain("const still = time === 0 ? 1 : 0;");
  });

  it("is made with the Ascent's mist only, behind the loading screen", () => {
    const parts = read("game/coldOpen/creatureParts.ts");
    expect(parts).toContain("motes = mist ? shelterMotes(make,drawnGround,low) : null;");
    expect(parts).toContain("motes?.frame(lights?.lamps,pose,lights?.time ?? 0,reveal);");
  });
});
