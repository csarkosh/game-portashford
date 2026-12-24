import { describe, expect, it, vi } from "vitest";

// The GPU library stands in for the part's meshes: every call that makes, shows or frees something is recorded.
const calls = vi.hoisted(() => ({ dirty: 0, made: [], disposed: [], counts: new Map(), visible: new Map(), released: 0, intensity: [], flushed: 0, materials: [] }));
vi.mock("@babylonjs/lite", async (original) => ({
  ...(await original()),
  createMeshFromData: (_e, name) => { const mesh = { name }; calls.made.push(mesh); return mesh; },
  createPbrMaterial: (props) => { const m = { props }; calls.materials.push(m); return m; },
  createShaderMaterial: (props) => ({ props }),
  createTexture2DFromPixels: () => ({ texture: true }),
  addToScene: () => undefined,
  markMaterialUboDirty: () => { calls.dirty++; },
  removeFromScene: () => undefined,
  disposeMeshGpu: (mesh) => calls.disposed.push(mesh),
  releaseTexture: () => { calls.released++; return true; },
  setThinInstances: () => undefined,
  setThinInstanceCount: (mesh, n) => calls.counts.set(mesh.name, n),
  setMeshVisible: (mesh, on) => calls.visible.set(mesh.name, on),
  flushThinInstances: () => { calls.flushed++; },
  setLightIntensity: (_l, v) => calls.intensity.push(v),
}));

import { CROWD_LIMIT, SEXTON_LIMIT } from "../../../client/src/wood/world/pursuit.ts";
import { CREATURES } from "../../../client/src/game/redhunt/night.ts";
import { FLAT, STILL, flicker, newCreatureFrame, newCreatureState, newCreatureView, outOfView, shadeHeight, shadowMatrix, writeCreatures } from "../../../client/src/game/redhunt/creatures.ts";
import { RISE_SECONDS, newSextonFrame, poseSexton } from "../../../client/src/game/redhunt/sextonPose.ts";
import { createCreatures } from "../../../client/src/game/redhunt/creatureParts.ts";
import { createCreatureRig } from "../../../client/src/game/redhunt/creatureRig.ts";
import { shadeParts } from "../../../client/src/game/redhunt/shade.ts";
import { sextonParts } from "../../../client/src/game/redhunt/sexton.ts";

const look = CREATURES.high;
const run = (over = {}) => ({ player: { x: 0, z: 0 }, crowd: [], monsters: [], ...over });
const sexton = (x, z, age = 1) => ({ x, z, age, waiting: false });
const shadow = (x, z) => ({ x, z, pace: 1, area: 0 });
const fresh = () => ({ st: newCreatureState(), out: newCreatureFrame() });

describe("the creatures' frame", () => {
  it("draws nothing with no run, and no light", () => {
    const { st, out } = fresh();
    writeCreatures(null, 1, look, st, out);
    expect([out.sextons, out.shadows, out.light.intensity]).toEqual([0, 0, 0]);
  });

  it("counts a run's 3 Sextons and 40 shadows, and the Sextons' matrices are poseSexton's", () => {
    const { st, out } = fresh();
    const monsters = [sexton(5, 0), sexton(0, 7), sexton(-6, -6)];
    const r = run({ monsters, crowd: Array.from({ length: 40 }, (_, i) => shadow(10 + (i % 8), -10 + Math.floor(i / 8))) });
    writeCreatures(r, 3, look, st, out);
    expect([out.sextons, out.shadows]).toEqual([3, 40]);
    const want = newSextonFrame();
    const offenders = [];
    monsters.forEach((m, i) => {
      poseSexton({ x: m.x, z: m.z, facing: Math.atan2(0 - m.x, 0 - m.z), age: m.age }, 3 + 1.71 * i, 0, FLAT, want);
      const same = (got, from) => got.every((v, j) => v === Math.fround(from[j]) || Math.abs(v - from[j]) < 1e-6);
      if (!same(out.body.subarray(i * 16, i * 16 + 16), want.body)) offenders.push("body " + i);
      if (!same(out.head.subarray(i * 16, i * 16 + 16), want.head)) offenders.push("head " + i);
      for (let k = 0; k < 6; k++) {
        if (!same(out.upper[k].subarray(i * 16, i * 16 + 16), want.upper.subarray(k * 16, k * 16 + 16))) offenders.push("upper " + i + "/" + k);
        if (!same(out.lower[k].subarray(i * 16, i * 16 + 16), want.lower.subarray(k * 16, k * 16 + 16))) offenders.push("lower " + i + "/" + k);
        if (!same(out.hand[k].subarray(i * 16, i * 16 + 16), want.hand.subarray(k * 16, k * 16 + 16))) offenders.push("hand " + i + "/" + k);
      }
    });
    expect(offenders).toEqual([]);
  });

  it("never draws more than the caps", () => {
    const { st, out } = fresh();
    const r = run({ monsters: Array.from({ length: SEXTON_LIMIT + 1 }, (_, i) => sexton(i + 3, 0)), crowd: Array.from({ length: 500 }, (_, i) => shadow(i % 20, -(i % 7))) });
    writeCreatures(r, 1, look, st, out);
    expect([out.sextons, out.shadows]).toEqual([SEXTON_LIMIT, look.shadows.cap]);
    expect(look.shadows.cap).toBeLessThanOrEqual(CROWD_LIMIT);
  });

  it("goes to nothing in the frame the run reports none: a run gone, or a run with no creatures left (a death, a new game)", () => {
    const { st, out } = fresh();
    const r = run({ monsters: [sexton(4, 0)], crowd: [shadow(3, 3), shadow(-3, 3)] });
    writeCreatures(r, 1, look, st, out);
    expect([out.sextons, out.shadows]).toEqual([1, 2]);
    r.monsters = []; r.crowd = [];
    writeCreatures(r, 1.016, look, st, out);
    expect([out.sextons, out.shadows, out.light.intensity]).toEqual([0, 0, 0]);
    r.monsters = [sexton(4, 0)]; r.crowd = [shadow(3, 3)];
    writeCreatures(r, 1.03, look, st, out);
    expect([out.sextons, out.shadows]).toEqual([1, 1]);
    writeCreatures(null, 1.05, look, st, out);
    expect([out.sextons, out.shadows, out.light.intensity]).toEqual([0, 0, 0]);
  });

  it("skips a Sexton that has not arrived (age under 0), and lights the nearest, 1.13 m over its root, 8 (1 - rise): out when it is buried, 8 when it is up", () => {
    const { st, out } = fresh();
    writeCreatures(run({ monsters: [sexton(9, 0, 1), sexton(3, 0, -0.1), sexton(5, 0, RISE_SECONDS / 2)] }), 1, look, st, out);
    expect(out.sextons).toBe(2);
    // The nearest visible one is the third (at 5), half risen: smoothstep(0.5) = 0.5.
    expect(out.light.x).toBe(5);
    expect(out.light.intensity).toBeCloseTo(8 * 0.5, 6);
    expect(out.light.y).toBeCloseTo(-6 * 0.5 + 1.13, 6);
    writeCreatures(run({ monsters: [sexton(5, 0, 1)] }), 1.1, look, st, out);
    expect(out.light.intensity).toBe(8);
    expect(out.light.y).toBeCloseTo(1.13, 6);
  });

  it("faces the way a Sexton moves, counts its stride, turns to the player when it stands still, and starts again with a new Sexton in a slot", () => {
    const { st, out } = fresh();
    const m = sexton(10, 0);
    const r = run({ monsters: [m] });
    writeCreatures(r, 1, look, st, out);
    expect(st.facing[0]).toBeCloseTo(Math.atan2(-10, 0), 9);
    m.x = 10; m.z = 2;
    writeCreatures(r, 1.1, look, st, out);
    expect(st.facing[0]).toBeCloseTo(0, 9);
    expect(st.stride[0]).toBeCloseTo(2, 9);
    writeCreatures(r, 1.1 + STILL / 2, look, st, out);
    expect(st.facing[0]).toBeCloseTo(0, 9);
    writeCreatures(r, 1.1 + STILL * 1.5, look, st, out);
    expect(st.facing[0]).toBeCloseTo(Math.atan2(-10, -2), 9);
    r.monsters = [sexton(1, 1)];
    writeCreatures(r, 3, look, st, out);
    expect(st.stride[0]).toBe(0);
    writeCreatures(null, 3.1, look, st, out);
    writeCreatures(run({ monsters: [sexton(1, 1)] }), 3.2, look, st, out);
    expect(st.stride[0]).toBe(0);
  });

  it("draws the shadows within 36 m only, rising from 2.65 m under over 0.76 s after the delay, scaled by shadeHeight, facing the player", () => {
    const { st, out } = fresh();
    const near = shadow(6, 8), far = shadow(40, 0);
    const r = run({ crowd: [near, far] });
    writeCreatures(r, 5, look, st, out);
    expect(out.shadows).toBe(1);
    expect(out.bones[13]).toBeCloseTo(-2.65, 6);
    writeCreatures(r, 5 + 0.17 * 2 + 0.76 + 0.01, look, st, out);
    expect(out.bones[13]).toBeCloseTo(0, 6);
    // Column 1's length is the height; column 2's horizontal direction points at the player (0, 0) from (6, 8).
    const m = out.bones, len = (o) => Math.hypot(m[o], m[o + 1], m[o + 2]);
    expect(len(4)).toBeCloseTo(shadeHeight(0), 5);
    const zx = m[8], zz = m[10], l = Math.hypot(zx, zz);
    expect(zx / l).toBeCloseTo(-0.6, 1);
    expect(zz / l).toBeCloseTo(-0.8, 1);
    expect([m[12], m[14]]).toEqual([6, 8]);
    // The z-flip: the matrix is a mirror.
    const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
    expect(det).toBeLessThan(0);
    // A shadow that has stood out of range keeps its age: it is not made to rise again on coming near.
    const far2 = shadow(40, 0);
    const r2 = run({ crowd: [far2] });
    const { st: s2, out: o2 } = fresh();
    writeCreatures(r2, 1, look, s2, o2);
    r2.player = { x: 40, z: 0 };
    writeCreatures(r2, 20, look, s2, o2);
    expect(o2.bones[13]).toBeCloseTo(0, 6);
  });

  it("gives the eyes the shadows' matrices, with the phase and the flicker in the free elements", () => {
    const { st, out } = fresh();
    writeCreatures(run({ crowd: [shadow(3, 4), shadow(-3, 4)] }), 9, look, st, out);
    const offenders = [];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 16; j++) {
      const a = out.bones[i * 16 + j], b = out.eyes[i * 16 + j];
      if (j === 3 || j === 7) continue;
      if (a !== b) offenders.push(i + ":" + j);
    }
    expect(offenders).toEqual([]);
    expect(out.eyes[3 + 16]).toBe(1);
    const f = out.eyes[7];
    expect(f).toBeGreaterThanOrEqual(0.21);
    expect(f).toBeLessThanOrEqual(1);
    expect(flicker(1, 2, 0.87)).toBe(flicker(1, 2, 0.87));
  });

  it("shadowMatrix is a pure function of its numbers", () => {
    const a = new Float32Array(16), b = new Float32Array(16);
    shadowMatrix(a, 0, 1, 2, -0.5, 3, 4, 7, 8);
    shadowMatrix(b, 0, 1, 2, -0.5, 3, 4, 7, 8);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  for (const tier of ["high", "low"]) it(tier + ": allocates no array in a thousand frames, and the buffers stay the same ones", () => {
    const l = CREATURES[tier];
    const { st, out } = fresh();
    const monsters = [sexton(5, 0), sexton(0, 7), sexton(-6, -6)];
    const crowd = Array.from({ length: 200 }, (_, i) => shadow(-20 + (i % 20) * 2, -10 + Math.floor(i / 20) * 2));
    const r = run({ monsters, crowd });
    for (let i = 0; i < 20; i++) writeCreatures(r, i / 60, l, st, out);
    const keep = [out.body, out.head, out.bones, out.eyes, ...out.upper, ...out.lower, ...out.hand, out.light, st.born];
    const seen = {};
    const saved = [];
    const wrap = (owner, name) => {
      const original = owner[name];
      saved.push([owner, name, original]);
      owner[name] = function (...args) { seen[name] = (seen[name] ?? 0) + 1; return original.apply(this, args); };
    };
    try {
      for (const name of ["map", "filter", "slice", "sort", "concat", "forEach", "push", "splice"]) wrap(Array.prototype, name);
      wrap(Array, "from");
      wrap(Float32Array.prototype, "subarray");
      for (const k of Object.keys(seen)) delete seen[k];
      for (let i = 0; i < 1000; i++) {
        monsters[0].x = 5 + (i % 10) * 0.1;
        writeCreatures(r, 1 + i / 60, l, st, out);
      }
    } finally {
      for (const [owner, name, original] of saved) owner[name] = original;
    }
    expect(seen).toEqual({});
    expect([out.body, out.head, out.bones, out.eyes, ...out.upper, ...out.lower, ...out.hand, out.light, st.born].map((x, i) => x === keep[i])).toEqual(keep.map(() => true));
  });
});

describe("the creatures' meshes", () => {
  const build = async (tier = "high") => {
    calls.made.length = 0; calls.disposed.length = 0; calls.counts.clear(); calls.visible.clear(); calls.released = 0; calls.intensity.length = 0; calls.materials.length = 0;
    const light = { position: { x: 0, y: 0, z: 0 } };
    const c = createCreatures({}, {}, tier, {
      air: () => ({}), shared: {}, chained: true, light, beakUrl: "beak.png", signal: new AbortController().signal,
      decode: async (_u, size) => new Uint8ClampedArray(size * size * 4),
    });
    await c.done;
    return { c, light };
  };

  it("makes a mesh for each Sexton part, the shadows' bones and eyes, draws the counts it is given, and shows nothing when none", async () => {
    const { c } = await build();
    expect(calls.made.length).toBe(1 + 1 + 1 + 18 + 4);
    const { st, out } = fresh();
    const r = run({ monsters: [sexton(4, 0), sexton(0, 5)], crowd: Array.from({ length: 40 }, (_, i) => shadow(8 + (i % 8), -8 + Math.floor(i / 8))) });
    writeCreatures(r, 1, look, st, out);
    c.frame(out);
    expect(calls.counts.get("red_sexton_body")).toBe(2);
    expect(calls.counts.get("red_sexton_skull")).toBe(2);
    expect(calls.counts.get("red_sexton_hand_5")).toBe(2);
    // The near ones with the whole figure, the rest with the plain one, and every one in its smoke.
    expect(out.close).toBeGreaterThan(0);
    expect([calls.counts.get("red_shadow_bones"), calls.counts.get("red_shadow_bones_far")]).toEqual([out.close, 40 - out.close]);
    expect(calls.counts.get("red_shadow_smoke")).toBe(40);
    expect(calls.counts.get("red_shadow_eyes")).toBe(40);
    // The skull's veil drifts with the clock: the skull's block is told when the second changed, not when it did not.
    const dirty = calls.dirty;
    c.frame(out);
    expect(calls.dirty).toBe(dirty);
    writeCreatures(r, 1.5, look, st, out);
    c.frame(out);
    expect(calls.dirty).toBe(dirty + 1);
    writeCreatures(r, 1, look, st, out);
    writeCreatures(null, 1.02, look, st, out);
    c.frame(out);
    const nonzero = [...calls.counts].filter(([, n]) => n !== 0).map(([k]) => k);
    expect(nonzero).toEqual([]);
    expect([...calls.visible].filter(([, on]) => on).map(([k]) => k)).toEqual([]);
  });

  it("dispose frees every mesh and texture and puts the light out", async () => {
    const { c } = await build();
    const { st, out } = fresh();
    writeCreatures(run({ monsters: [sexton(4, 0)] }), 1, look, st, out);
    c.frame(out);
    expect(calls.intensity.at(-1)).toBeGreaterThan(0);
    c.dispose();
    expect(calls.disposed.length).toBe(calls.made.length);
    expect(calls.released).toBe(1);
    expect(calls.intensity.at(-1)).toBe(0);
  });

  it("makes no view of a matrix in a frame, and dispose drops every material's plugins", async () => {
    const { c } = await build();
    const { st, out } = fresh();
    const r = run({ monsters: [sexton(4, 0), sexton(0, 5)], crowd: Array.from({ length: 40 }, (_, i) => shadow(8 + (i % 8), -8 + Math.floor(i / 8))) });
    writeCreatures(r, 1, look, st, out);
    c.frame(out);
    const seen = [];
    const original = Float32Array.prototype.subarray;
    Float32Array.prototype.subarray = function (...args) { seen.push(args); return original.apply(this, args); };
    try {
      for (let i = 0; i < 200; i++) { writeCreatures(r, 1 + i / 60, look, st, out); c.frame(out); }
    } finally {
      Float32Array.prototype.subarray = original;
    }
    expect(seen).toEqual([]);
    const kept = calls.materials.filter((m) => !(Array.isArray(m.plugins) && m.plugins.length > 0));
    expect(kept.length).toBe(0);
    c.dispose();
    expect(calls.materials.filter((m) => m.plugins.length !== 0).map((m) => m.props.baseColorTexture !== undefined)).toEqual([]);
  });

  it("Low uses the halved hair and a smaller portrait", async () => {
    let side = 0;
    const high = await build("high"), hairHigh = calls.made.length;
    high.c.dispose();
    calls.made.length = 0;
    const c = createCreatures({}, {}, "low", { air: () => ({}), shared: {}, chained: false, light: undefined, beakUrl: "b", signal: new AbortController().signal, decode: async (_u, s) => { side = s; return new Uint8ClampedArray(s * s * 4); } });
    await c.done;
    expect(side).toBe(CREATURES.low.beak);
    expect(CREATURES.low.beak).toBeLessThan(CREATURES.high.beak);
    expect(calls.made.length).toBe(hairHigh);
  });
});

/** A camera at the origin looking along `yaw` (0 faces +z), a 60 degree vertical field and a 16:9 canvas, as the rig fills it. */
const viewFacing = (yaw) => {
  const v = newCreatureView();
  v.on = true;
  v.fx = Math.sin(yaw); v.fz = Math.cos(yaw); v.fy = 0;
  v.rx = Math.cos(yaw); v.rz = -Math.sin(yaw); v.ry = 0;
  v.tanH = Math.tan(Math.PI / 6); v.tanW = v.tanH * 16 / 9;
  return v;
};

describe("the crowd's cost", () => {
  // A full crowd: 240 shadows in rings round the player, 5 to 40 m out.
  const ring = Array.from({ length: 240 }, (_, i) => {
    const hash = (k) => { const v = Math.sin(k * 12.9898) * 43758.5453; return v - Math.floor(v); };
    const a = hash(i) * Math.PI * 2, d = 5 + 35 * hash(i + 1000);
    return shadow(Math.sin(a) * d, Math.cos(a) * d);
  });
  const drawn = (tier, yaw) => {
    const { st, out } = fresh();
    writeCreatures(run({ crowd: ring }), 50, CREATURES[tier], st, out, viewFacing(yaw));
    return out.shadows;
  };

  it("culls the shadows behind the camera and past its sides, as the live view does, and the front and back views differ", () => {
    const front = drawn("high", 0), back = drawn("high", Math.PI);
    expect(front).toBeGreaterThan(0);
    expect(front).toBeLessThan(150);
    expect(back).toBeLessThan(150);
    const none = (() => { const { st, out } = fresh(); writeCreatures(run({ crowd: ring }), 50, look, st, out); return out.shadows; })();
    expect(none).toBeGreaterThan(front * 2);
  });

  it("outOfView: ahead is in, behind and far to the side are out, a sphere that straddles the edge is in", () => {
    const v = viewFacing(0);
    expect([outOfView(v, 0, 0, 10, 1), outOfView(v, 0, 0, -10, 1), outOfView(v, 40, 0, 10, 1), outOfView(v, 0, 0, -0.5, 1.6)]).toEqual([false, true, true, false]);
    v.on = false;
    expect(outOfView(v, 0, 0, -10, 1)).toBe(false);
  });

  it("Low draws clearly fewer shadows than High in the same view, and a shadow figure with fewer vertices", () => {
    const heavy = [];
    for (const yaw of [0, Math.PI]) if (!(drawn("low", yaw) < drawn("high", yaw) * 0.75)) heavy.push(yaw);
    expect(heavy).toEqual([]);
    expect(CREATURES.low.shadows.cap).toBeLessThan(CREATURES.high.shadows.cap);
    expect(CREATURES.low.shadows.range).toBeLessThan(CREATURES.high.shadows.range);
    const hi = shadeParts("high").bones.positions.length, lo = shadeParts("low").bones.positions.length;
    expect(lo).toBeLessThan(hi * 0.85);
    expect(shadeParts().bones.positions.length).toBe(hi);
  });

  it("a cap takes the far ones: the near stand first in the buffers whatever their place in the crowd", () => {
    const { st, out } = fresh();
    const crowd = Array.from({ length: 300 }, (_, i) => shadow(-10 + (i % 20), 14 + Math.floor(i / 20) * 0.5)).concat([shadow(0, 6), shadow(1, 7)]);
    writeCreatures(run({ crowd }), 50, CREATURES.low, st, out, viewFacing(0));
    expect([out.close, out.bones[14], out.bones[30], out.bones[3]]).toEqual([2, 6, 7, 300]);
  });

  it("the back rows' plain figure has less than a third of the whole one's vertices, and stands as tall", () => {
    const whole = shadeParts("high").bones.positions, plain = shadeParts("far").bones.positions;
    const top = (p) => { let y = -Infinity; for (let i = 1; i < p.length; i += 3) y = Math.max(y, p[i]); return y; };
    expect(plain.length).toBeLessThan(whole.length / 3);
    expect(top(plain)).toBeCloseTo(top(whole), 6);
  });

  it("never draws past a tier's cap", () => {
    const { st, out } = fresh();
    const near = Array.from({ length: 240 }, (_, i) => shadow(-10 + (i % 20), 5 + Math.floor(i / 20)));
    writeCreatures(run({ crowd: near }), 50, CREATURES.low, st, out, viewFacing(0));
    expect(out.shadows).toBe(CREATURES.low.shadows.cap);
  });

  it("draws the same instances in the same frame count of vertices on both tiers' Sextons: Low's is lighter", () => {
    const verts = (d) => { const s = sextonParts(d); const v = (p) => p.positions.length; return v(s.body) + v(s.hair) + v(s.cranium) + s.legs.reduce((n, l) => n + v(l.upper) + v(l.lower) + v(l.hand), 0); };
    expect(verts("low")).toBeLessThan(verts("high"));
  });
});

describe("the mirror", () => {
  it("every Sexton matrix is a mirror (determinant -1), so the skin is drawn two-sided: its material is doubleSided and the parts keep the live winding", async () => {
    const { st, out } = fresh();
    writeCreatures(run({ monsters: [sexton(5, 0), sexton(0, 7)] }), 3, look, st, out);
    const det = (m, o) => m[o] * (m[o + 5] * m[o + 10] - m[o + 6] * m[o + 9]) - m[o + 4] * (m[o + 1] * m[o + 10] - m[o + 2] * m[o + 9]) + m[o + 8] * (m[o + 1] * m[o + 6] - m[o + 2] * m[o + 5]);
    const offenders = [];
    for (const [name, buf] of [["body", out.body], ["head", out.head], ["upper", out.upper[2]], ["hand", out.hand[5]]]) for (let i = 0; i < 2; i++) if (!(det(buf, i * 16) < 0)) offenders.push(name + i);
    expect(offenders).toEqual([]);
    calls.made.length = 0;
    const c = createCreatures({}, {}, "high", { air: () => ({}), shared: {}, chained: true, light: undefined, beakUrl: "b", signal: new AbortController().signal, decode: async (_u, n) => new Uint8ClampedArray(n * n * 4) });
    await c.done;
    const shadows = calls.made.filter((m) => m.name.startsWith("red_shadow_"));
    expect(shadows.filter((m) => m.material.props.backFaceCulling !== false).map((m) => m.name)).toEqual([]);
    const lit = calls.made.filter((m) => !m.name.startsWith("red_shadow_"));
    expect(lit.length).toBe(calls.made.length - 4);
    expect(lit.filter((m) => m.material.props.doubleSided !== true).map((m) => m.name)).toEqual([]);
  });
});

describe("the renderer's wiring (the rig the renderer hands its points to)", () => {
  const engine = { canvas: { width: 1280, height: 720 } };
  const deps = (decode) => ({ air: () => ({}), shared: {}, chained: true, beakUrl: "b", signal: new AbortController().signal, decode });
  const reset = () => { calls.made.length = 0; calls.disposed.length = 0; calls.counts.clear(); calls.visible.clear(); calls.released = 0; calls.intensity.length = 0; };

  it("makes the Sexton's light once with the scene's lights, off, range 7; a second late keeps it", async () => {
    reset();
    const rig = createCreatureRig("high");
    expect(rig.light).toBeUndefined();
    rig.lights({});
    const light = rig.light;
    expect(light.range).toBe(7);
    expect(light.intensity).toBe(0);
    rig.late(engine, {}, deps(async (_u, n) => new Uint8ClampedArray(n * n * 4)));
    await rig.ready();
    rig.late(engine, {}, deps(async (_u, n) => new Uint8ClampedArray(n * n * 4)));
    expect(rig.light).toBe(light);
  });

  it("makes the Sexton's light on High and none on Low, where the hunt is red already", () => {
    reset();
    const high = createCreatureRig("high"), low = createCreatureRig("low");
    high.lights({});
    low.lights({});
    expect([high.light !== undefined, low.light === undefined]).toEqual([true, true]);
    expect(CREATURES.low.light).toBeNull();
    const { st, out } = fresh();
    writeCreatures(run({ monsters: [sexton(4, 0)] }), 1, CREATURES.low, st, out);
    expect(out.sextons).toBe(1);
    expect(out.light.intensity).toBe(0);
  });

  it("waits for the skull's portrait: waiting() is 1 until it is decoded, ready() settles true after", async () => {
    reset();
    const rig = createCreatureRig("high");
    rig.lights({});
    let release;
    rig.late(engine, {}, deps(() => new Promise((res) => { release = () => res(new Uint8ClampedArray(512 * 512 * 4)); })));
    expect(rig.waiting()).toBe(1);
    release();
    expect(await rig.ready()).toBe(true);
    expect(rig.waiting()).toBe(0);
    expect(calls.made.map((m) => m.name)).toContain("red_sexton_skull");
  });

  it("a second late lets the first creatures go; release frees every mesh and texture and puts the light out; a frame after draws nothing", async () => {
    reset();
    const rig = createCreatureRig("high");
    rig.lights({});
    const decode = async (_u, n) => new Uint8ClampedArray(n * n * 4);
    rig.late(engine, {}, deps(decode));
    await rig.ready();
    const first = calls.made.length;
    rig.late(engine, {}, deps(decode));
    await rig.ready();
    expect(calls.disposed.length).toBe(first);
    expect(calls.released).toBe(1);
    const r = run({ monsters: [sexton(4, 0)], crowd: [shadow(3, 3)] });
    rig.frame(r, 1);
    expect(calls.intensity.at(-1)).toBeGreaterThan(0);
    rig.release();
    expect(calls.disposed.length).toBe(calls.made.length);
    expect(calls.released).toBe(2);
    expect(calls.intensity.at(-1)).toBe(0);
    expect(() => rig.frame(r, 1.1)).not.toThrow();
    expect(rig.waiting()).toBe(0);
  });

  it("frame follows the run: the counts are 0 in the frame the run is gone, and the camera's look culls the shadows behind it", async () => {
    reset();
    const rig = createCreatureRig("high");
    rig.lights({});
    rig.late(engine, {}, deps(async (_u, n) => new Uint8ClampedArray(n * n * 4)));
    await rig.ready();
    const crowd = [shadow(0, 10), shadow(0, -10)];
    const r = run({ crowd, monsters: [sexton(0, 6)] });
    rig.look({ x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, roll: 0 }, Math.PI / 3);
    rig.frame(r, 1);
    expect(calls.counts.get("red_shadow_bones")).toBe(1);
    expect(calls.counts.get("red_sexton_body")).toBe(1);
    rig.look({ x: 0, y: 1.6, z: 0, yaw: Math.PI, pitch: 0, roll: 0 }, Math.PI / 3);
    rig.frame(r, 1.02);
    expect(calls.counts.get("red_shadow_bones")).toBe(1);
    rig.frame(null, 1.04);
    expect([calls.counts.get("red_shadow_bones"), calls.counts.get("red_sexton_body"), calls.counts.get("red_shadow_eyes")]).toEqual([0, 0, 0]);
    expect(calls.intensity.at(-1)).toBe(0);
  });
});
