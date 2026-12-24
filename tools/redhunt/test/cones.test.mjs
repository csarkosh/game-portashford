import { beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { CONE_STRIDE, coneGeometry, coneUnit, hoodY, nearestCones, writeCones, coneBrightness, eyeInCone, keepsWall, coneChanged, newConeSeen } from "../../../client/src/game/redhunt/cones.ts";
import { POLE, runsOf } from "../../../client/src/game/redhunt/line.ts";
import { EMBER_RISE } from "../../../client/src/game/redhunt/lantern.ts";
import { FIRST_POLE_LAMP, lampsOf, lanternPoles, lensColourInto, nearestInto } from "../../../client/src/game/redhunt/lamps.ts";
import { CONES, conesFor } from "../../../client/src/game/redhunt/night.ts";
import { CALM_CAST, castOf } from "../../../client/src/game/redhunt/look.ts";
import { SEE_THROUGH_ORDER } from "../../../node_modules/@csarkosh/engine/src/game/lite/drawOrder.ts";
import { GROUND_Y } from "../../../client/src/game/redhunt/redWorld.ts";

/** The limit the folder's other world-building tests use: a world built under load can take a while. */
const T = 120000;
const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};
const TIERS = ["high", "low"];

describe("a cone's geometry", () => {
  for (const tier of TIERS) {
    it(tier + ": the top ring is centred under the lens at the hood's height, the bottom ring on the floor, the ends open", () => {
      const cone = CONES[tier];
      const lamps = lampsOf(worldOf(17)).filter((l) => l.kind !== "phone");
      expect(lamps.length).toBeGreaterThan(10);
      const offenders = [];
      for (const l of lamps) {
        const g = coneGeometry(l, cone);
        const n = g.positions.length / 3;
        if (n !== (cone.sides + 1) * 2) offenders.push("vertex count " + n);
        for (let v = 0; v < n; v++) {
          const x = g.positions[v * 3], y = g.positions[v * 3 + 1], z = g.positions[v * 3 + 2];
          const top = v % 2 === 0;
          const radius = Math.hypot(x - l.x, z - l.z);
          if (Math.abs(y - (top ? l.y - EMBER_RISE : GROUND_Y)) > 1e-5) offenders.push("height " + v);
          if (Math.abs(radius - (top ? cone.top : cone.bottom)) > 1e-5) offenders.push("radius " + v);
        }
        // Open ends: every index belongs to the side, and no cap: indices are the facets' two triangles each.
        if (g.indices.length !== cone.sides * 6) offenders.push("indices " + g.indices.length);
        if (Math.max(...g.indices) >= n) offenders.push("index range");
      }
      expect(offenders).toEqual([]);
    }, T);

    it(tier + ": the cone never passes through its own pole: every vertex of a pole lantern's cone is at least the pole's foot radius from the pole's axis", () => {
      const cone = CONES[tier];
      const w = worldOf(17);
      const lamps = lampsOf(w);
      const offenders = [];
      let checked = 0;
      lanternPoles(w).forEach(({ run, pole }, j) => {
        const l = lamps[FIRST_POLE_LAMP + j], axis = runsOf(w)[run].poles[pole].at;
        const g = coneGeometry(l, cone);
        checked++;
        for (let v = 0; v < g.positions.length / 3; v++) {
          if (Math.hypot(g.positions[v * 3] - axis.x, g.positions[v * 3 + 2] - axis.z) < POLE.foot) offenders.push("pole " + j + " vertex " + v);
        }
      });
      expect(checked).toBeGreaterThan(10);
      expect(offenders).toEqual([]);
    }, T);
  }

  it("the unit cone stands on the origin from 0 down to -1: an instance's top centre and height make it the lantern's", () => {
    const cone = CONES.high;
    const unit = coneUnit(cone);
    const lamp = lampsOf(worldOf(17)).find((l) => l.kind === "pole");
    const real = coneGeometry(lamp, cone);
    const h = hoodY(lamp) - GROUND_Y;
    const offenders = [];
    for (let v = 0; v < real.positions.length / 3; v++) {
      const at = [lamp.x + unit.positions[v * 3], hoodY(lamp) + unit.positions[v * 3 + 1] * h, lamp.z + unit.positions[v * 3 + 2]];
      for (let k = 0; k < 3; k++) if (Math.abs(at[k] - real.positions[v * 3 + k]) > 1e-5) offenders.push(v + ":" + k);
    }
    expect(offenders).toEqual([]);
  }, T);
});

describe("which lanterns get a cone", () => {
  // Built when the file runs, not when it is collected.
  let w, lamps;
  beforeAll(() => {
    w = worldOf(17);
    lamps = lampsOf(w);
  }, T);
  const ranked = (eye) => lamps.map((l, i) => [Math.sqrt((l.x - eye.x) * (l.x - eye.x) + (l.z - eye.z) * (l.z - eye.z)), i]).filter(([, i]) => lamps[i].kind !== "phone").sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((e) => e[1]);

  it("are the `count` nearest by plan distance, nearest first, the rest -1", () => {
    const offenders = [];
    for (const at of [lamps[5], lamps[12], lamps[lamps.length - 1], { x: w.tower.x, z: w.tower.z }]) {
      for (const count of [1, 6, 12, lamps.length + 5]) {
        const out = new Int32Array(count);
        nearestCones(lamps, at, count, out);
        const want = ranked(at).slice(0, count);
        const got = Array.from(out);
        while (want.length < count) want.push(-1);
        if (JSON.stringify(got) !== JSON.stringify(want)) offenders.push(count + " " + got.join(",") + " vs " + want.join(","));
      }
    }
    expect(offenders).toEqual([]);
  }, T);

  it("rank as the pools' nearestInto does, but a lantern inside a site is eligible too", () => {
    const sites = lamps.map((l, i) => (l.site === true ? i : -1)).filter((i) => i >= 0);
    expect(sites.length).toBeGreaterThan(0);
    const pools = new Array(lamps.length).fill(-1);
    const offenders = [];
    for (const i of sites.slice(0, 6)) {
      const eye = { x: lamps[i].x + 0.5, z: lamps[i].z };
      const cones = new Int32Array(3);
      nearestCones(lamps, eye, 3, cones);
      if (cones[0] !== i) offenders.push("site lantern " + i + " is not the nearest cone: " + cones[0]);
      nearestInto(pools, lamps, eye);
      if (pools.includes(i)) offenders.push("the pools took a site lantern " + i);
      // Over the lanterns the pools may take, the two agree in order.
      const order = Array.from(cones).filter((j) => lamps[j].site !== true);
      if (JSON.stringify(order) !== JSON.stringify(pools.filter((j) => order.includes(j)))) offenders.push("order differs at " + i);
    }
    expect(offenders).toEqual([]);
  }, T);

  it("a tie goes to the lower index", () => {
    const pair = [{ x: 1, y: 3, z: 0, kind: "pole" }, { x: -1, y: 3, z: 0, kind: "pole" }, { x: 0, y: 3, z: 5, kind: "pole" }];
    const out = new Int32Array(2);
    nearestCones(pair, { x: 0, z: 0 }, 2, out);
    expect(Array.from(out)).toEqual([0, 1]);
    nearestCones([pair[1], pair[0], pair[2]], { x: 0, z: 0 }, 2, out);
    expect(Array.from(out)).toEqual([0, 1]);
  });

  it("never the phone's lens", () => {
    const out = new Int32Array(lamps.length);
    nearestCones(lamps, { x: w.tower.x, z: w.tower.z }, lamps.length, out);
    expect(Array.from(out).filter((i) => i >= 0 && lamps[i].kind === "phone")).toEqual([]);
  }, T);
});

describe("the frame's instances", () => {
  // Built when the file runs, not when it is collected.
  let w, lamps;
  beforeAll(() => {
    w = worldOf(17);
    lamps = lampsOf(w);
  }, T);
  for (const tier of TIERS) {
    it(tier + ": the lens colour of the frame times the gain, at the hood, as tall as the hood is high; white at night and red in the hunt", () => {
      const cone = conesFor(tier);
      const near = new Int32Array(cone.count), data = new Float32Array(cone.count * CONE_STRIDE);
      const eye = { x: lamps[8].x + 3, z: lamps[8].z };
      const colour = { r: 0, g: 0, b: 0 };
      const offenders = [];
      for (const hell of [0, 0.5, 1]) {
        const shown = writeCones(data, near, lamps, eye, tier, hell, 1, cone);
        if (shown !== cone.count) offenders.push("shown " + shown);
        lensColourInto(tier, hell, colour);
        for (let k = 0; k < cone.count; k++) {
          const o = k * CONE_STRIDE, l = lamps[near[k]];
          const want = [l.x, hoodY(l), l.z, hoodY(l) - GROUND_Y, colour.r * cone.gain, colour.g * cone.gain, colour.b * cone.gain, 1, cone.edge, cone.fadeNear, cone.fog, cone.top];
          want.forEach((v, j) => { if (Math.abs(data[o + j] - v) > 1e-5 * Math.max(1, Math.abs(v))) offenders.push(hell + " " + k + " " + j); });
        }
      }
      expect(offenders).toEqual([]);
      writeCones(data, near, lamps, eye, tier, 0, 1, cone);
      expect(data[4]).toBeGreaterThan(0);
      expect(data[5]).toBeGreaterThan(0.6 * data[4]);
      expect(data[6]).toBeGreaterThan(0.5 * data[4]);
      writeCones(data, near, lamps, eye, tier, 1, 1, cone);
      expect(data[4]).toBeGreaterThan(data[5] * 4);
    }, T);

    it(tier + ": the dawn takes them away (no night left: collapsed, none shown), and fewer lanterns than cones leaves the rest collapsed", () => {
      const cone = conesFor(tier);
      const near = new Int32Array(cone.count), data = new Float32Array(cone.count * CONE_STRIDE);
      expect(writeCones(data, near, lamps, { x: 0, z: 0 }, tier, 0, 0, cone)).toBe(0);
      expect(Array.from(data).filter((v) => v !== 0)).toEqual([]);
      const few = [lamps[5], lamps[6]];
      expect(writeCones(data, near, few, { x: 0, z: 0 }, tier, 0, 1, cone)).toBe(2);
      for (let k = 2; k < cone.count; k++) expect(Array.from(data.subarray(k * CONE_STRIDE, k * CONE_STRIDE + CONE_STRIDE)).every((v) => v === 0)).toBe(true);
    }, T);

    it(tier + ": allocates no array in a thousand frames, and the buffers stay the same ones", () => {
      const cone = conesFor(tier);
      const near = new Int32Array(cone.count), data = new Float32Array(cone.count * CONE_STRIDE);
      for (let i = 0; i < 50; i++) writeCones(data, near, lamps, { x: lamps[8].x + i, z: lamps[8].z }, tier, 0.3, 1, cone);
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
        for (const k of Object.keys(calls)) delete calls[k];
        const at = { x: 0, z: 0 };
        for (let i = 0; i < 1000; i++) {
          at.x = lamps[8].x + (i % 90);
          at.z = lamps[8].z;
          writeCones(data, near, lamps, at, tier, (i % 10) / 10, 1, cone);
        }
      } finally {
        for (const [owner, name, original] of saved) owner[name] = original;
      }
      expect(calls).toEqual({});
    }, T);
  }
});

describe("the strength the cones are written at", () => {
  it("a calm player at full hell sees the 0.6 cone colour, not the full red", () => {
    const w = worldOf(17), lamps = lampsOf(w);
    const offenders = [];
    for (const tier of TIERS) {
      const cone = conesFor(tier), near = new Int32Array(cone.count), data = new Float32Array(cone.count * CONE_STRIDE), want = { r: 0, g: 0, b: 0 }, full = { r: 0, g: 0, b: 0 };
      const eye = { x: lamps[8].x + 3, z: lamps[8].z };
      writeCones(data, near, lamps, eye, tier, castOf(1, true), 1, cone);
      lensColourInto(tier, CALM_CAST, want);
      lensColourInto(tier, 1, full);
      const got = [data[4], data[5], data[6]], ink = [want.r, want.g, want.b].map((v) => v * cone.gain);
      got.forEach((v, j) => { if (Math.abs(v - ink[j]) > 1e-6) offenders.push(tier + " " + j + " " + v + " != " + ink[j]); });
      if (Math.abs(data[4] - full.r * cone.gain) < 1e-6 && Math.abs(data[5] - full.g * cone.gain) < 1e-6) offenders.push(tier + " is the full red");
    }
    expect(offenders).toEqual([]);
  }, T);
});

describe("a frame that is the last one again", () => {
  it("coneChanged says so only when the lanterns, the eye, the strength or the night differ, and allocates nothing", () => {
    const seen = newConeSeen(), a = [{ x: 0 }], b = [{ x: 1 }], eye = { x: 1, z: 2 };
    const got = [
      coneChanged(seen, a, eye, 0.5, 1), coneChanged(seen, a, eye, 0.5, 1),
      coneChanged(seen, a, { x: 2, z: 2 }, 0.5, 1), coneChanged(seen, a, { x: 2, z: 2 }, 0.5, 1),
      coneChanged(seen, a, { x: 2, z: 3 }, 0.5, 1), coneChanged(seen, a, { x: 2, z: 3 }, 0.6, 1), coneChanged(seen, a, { x: 2, z: 3 }, 0.6, 0.5), coneChanged(seen, b, { x: 2, z: 3 }, 0.6, 0.5),
      coneChanged(seen, b, { x: 2, z: 3 }, 0.6, 0.5),
    ];
    expect(got).toEqual([true, false, true, false, true, true, true, true, false]);
  });
});

describe("the look", () => {
  it("a cone's edge is a little soft (more than a line, well short of half the radius: a shaft, not a glow), the tiers share its shape and Low's gain is lower, the cone is as wide at the floor as the pool's reach", () => {
    for (const tier of TIERS) {
      const c = conesFor(tier);
      expect(c.edge).toBeGreaterThan(0.15);
      expect(c.edge).toBeLessThanOrEqual(0.35);
      expect(c.bottom).toBeGreaterThan(c.top);
      expect(c.fog).toBeGreaterThan(0);
    }
    expect(CONES.low.count).toBeLessThan(CONES.high.count);
    expect(CONES.low.gain).toBeLessThanOrEqual(CONES.high.gain);
    expect(conesFor("anything")).toBe(CONES.high);
  });
});

describe("the shader and the mesh's life", () => {
  const source = readFileSync(new URL("../../../client/src/game/redhunt/shaders/cone.wgsl", import.meta.url), "utf8");
  it("is a vertex stage, the fragment marker, and the shape constants and the instance's look written in by name, not by value", () => {
    expect(source).toContain("/*@fragment*/");
    expect(source).toContain("input.world2");
    expect(source).toContain("__CHORD_FLOOR__");
    expect(source).toContain("__FALL__");
    expect(source).toContain("__MIST_POW__");
    expect(source).not.toMatch(/\b2\.2\b|\b2\.5\b|\b0\.35\b/);
    expect(source).toContain("discard");
    for (const tier of TIERS) {
      const c = conesFor(tier);
      expect(c.chordFloor).toBeGreaterThan(0.2);
      expect(c.chordFloor).toBeLessThan(0.5);
      expect(c.fall).toBeGreaterThan(1);
      expect(c.mistPow).toBe(2.2);
    }
  });

  it("makes one mesh for every cone and frees it on dispose; the frame sends instances only while any shows", async () => {
    const calls = [];
    const mesh = { name: "mesh" };
    vi.resetModules();
    vi.doMock("@babylonjs/lite", () => ({
      addToScene: (scene, m) => calls.push(["add", m]),
      removeFromScene: (scene, m) => calls.push(["remove", m]),
      disposeMeshGpu: (m) => calls.push(["dispose", m]),
      flushThinInstances: (m, a, n) => calls.push(["flush", m, a, n]),
      setThinInstances: (m, data, n) => calls.push(["instances", m, data, n]),
      createMeshFromData: (engine, name, positions, normals, indices) => (calls.push(["mesh", name, positions.length, normals.length, indices.length]), mesh),
      createShaderMaterial: (o) => (calls.push(["material", o]), o),
    }));
    const { createCones } = await import("../../../client/src/game/redhunt/conesParts.ts");
    const lamps = lampsOf(worldOf(17));
    for (const tier of TIERS) {
      calls.length = 0;
      const cones = createCones({}, {}, tier, { shared: {}, chained: tier !== "low" });
      expect(calls.filter((c) => c[0] === "mesh").length).toBe(1);
      const material = calls.find((c) => c[0] === "material")[1];
      const look = conesFor(tier);
      expect(material.fragmentSource).not.toMatch(/__[A-Z_]+__/);
      for (const v of [look.fall, look.chordFloor, look.mistPow]) expect(material.fragmentSource).toContain(v.toFixed(3));
      expect(material.blendMode).toBe("additive");
      expect(material.depthWrite).toBe(false);
      expect(material.backFaceCulling).toBe(false);
      expect(mesh.renderOrder).toBe(SEE_THROUGH_ORDER.wayLight);
      expect(mesh.renderOrder).toBeGreaterThan(SEE_THROUGH_ORDER.mist);
      expect(calls.filter((c) => c[0] === "instances")[0][3]).toBe(conesFor(tier).count);
      calls.length = 0;
      cones.frame(lamps, { x: lamps[8].x, z: lamps[8].z }, 0, 1);
      expect(calls.filter((c) => c[0] === "flush").length).toBe(1);
      cones.frame(lamps, { x: lamps[8].x, z: lamps[8].z }, 0, 0);
      cones.frame(lamps, { x: lamps[8].x, z: lamps[8].z }, 0, 0);
      expect(calls.filter((c) => c[0] === "flush").length).toBe(2);
      // The same frame again sends nothing; a step of the eye or a change of the hunt's strength sends.
      calls.length = 0;
      cones.frame(lamps, { x: lamps[8].x, z: lamps[8].z }, 0, 1);
      cones.frame(lamps, { x: lamps[8].x, z: lamps[8].z }, 0, 1);
      cones.frame(lamps, { x: lamps[8].x, z: lamps[8].z }, 0, 1);
      expect(calls.filter((c) => c[0] === "flush").length).toBe(1);
      cones.frame(lamps, { x: lamps[8].x + 1, z: lamps[8].z }, 0, 1);
      cones.frame(lamps, { x: lamps[8].x + 1, z: lamps[8].z }, 0.4, 1);
      expect(calls.filter((c) => c[0] === "flush").length).toBe(3);
      calls.length = 0;
      cones.dispose();
      expect(calls.map((c) => c[0])).toEqual(["remove", "dispose"]);
      expect(calls.every((c) => c[1] === mesh)).toBe(true);
    }
    vi.doUnmock("@babylonjs/lite");
  }, T);
});

describe("the wall the shader keeps, and when the eye is inside a cone", () => {
  const c = CONES.high, topY = 3, height = 3, x = 10, z = 20;
  const eyeAt = (dx, y) => ({ x: x + dx, y, z });
  it("the eye is inside where it is nearer the axis than the radius at its height (the cone widens downward)", () => {
    const radiusAt1_5 = c.top + (c.bottom - c.top) * 0.5;
    expect(eyeInCone(c.top, c.bottom, x, z, topY, height, eyeAt(0, 1.6))).toBe(true);
    expect(eyeInCone(c.top, c.bottom, x, z, topY, height, eyeAt(radiusAt1_5 * 0.95, 1.5))).toBe(true);
    expect(eyeInCone(c.top, c.bottom, x, z, topY, height, eyeAt(radiusAt1_5 * 1.05, 1.5))).toBe(false);
    // The same plan offset is outside high up where the cone is narrow.
    expect(eyeInCone(c.top, c.bottom, x, z, topY, height, eyeAt(radiusAt1_5 * 0.95, 2.9))).toBe(false);
    // Above the hood and below the floor are outside.
    expect(eyeInCone(c.top, c.bottom, x, z, topY, height, eyeAt(0, 3.5))).toBe(false);
    expect(eyeInCone(c.top, c.bottom, x, z, topY, height, eyeAt(0, -0.5))).toBe(false);
  });
  it("from outside the wall facing the eye is kept and the far wall dropped; from inside the reverse, so a wall is always drawn around the player", () => {
    expect(keepsWall(false, -0.4)).toBe(true);
    expect(keepsWall(false, 0.4)).toBe(false);
    expect(keepsWall(true, 0.4)).toBe(true);
    expect(keepsWall(true, -0.4)).toBe(false);
    // Under a lantern, looking any way, the wall ahead has its outward direction along the ray: kept.
    const offenders = [];
    for (let a = 0; a < 360; a += 15) {
      const ray = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
      // The eye is 0.3 m off the axis; the ray meets the wall at a point whose outward direction is (point - axis) normalised.
      const e = [0.3, 0];
      const r = c.top + (c.bottom - c.top) * 0.5;
      // Solve |e + t ray| = r for t > 0.
      const b = e[0] * ray[0] + e[1] * ray[1], t = -b + Math.sqrt(b * b - (e[0] * e[0] + e[1] * e[1] - r * r));
      const p = [e[0] + t * ray[0], e[1] + t * ray[1]];
      if (!keepsWall(true, (p[0] * ray[0] + p[1] * ray[1]) / Math.hypot(p[0], p[1]))) offenders.push(a);
    }
    expect(offenders).toEqual([]);
  });
});

describe("the cone's brightness (the shader's arithmetic, `coneBrightness`)", () => {
  const cone = { ...CONES.high, edge: 0.06, fadeNear: 0.8, fog: 0.03 };
  const at = (across, v, dist) => coneBrightness(cone, across, v, dist);
  it("falls from the hood to the floor: gone at the floor, the top quarter at least 1.8 times the bottom quarter", () => {
    expect(at(0, 1, 5)).toBe(0);
    expect(at(0, 0.125, 5) / at(0, 0.875, 5)).toBeGreaterThan(1.8);
    expect(at(0, 0, 5)).toBeGreaterThan(at(0, 0.5, 5));
    expect(at(0, 0.5, 5)).toBeGreaterThan(at(0, 0.9, 5));
  });
  it("is the chord's, above a floor: thickest in the middle, a share (the floor) at the outline's inside, none at the silhouette", () => {
    const mid = at(0, 0.2, 5), rim = at(0.94, 0.2, 5);
    expect(mid).toBeGreaterThan(rim);
    expect(rim / mid).toBeGreaterThan(cone.chordFloor);
    expect(rim / mid).toBeLessThan(0.6);
    expect(at(1, 0.2, 5)).toBe(0);
    expect(at(0.99, 0.2, 5)).toBeLessThan(rim);
  });
  it("has an edge of its own width: from full to none within `edge` of the radius", () => {
    const full = at(1 - cone.edge, 0.2, 5), out = at(1, 0.2, 5);
    expect(full).toBeGreaterThan(0);
    expect(out).toBe(0);
    expect(at(1 - cone.edge / 2, 0.2, 5) / full).toBeLessThan(0.6);
    // Eased at both ends: it leaves full light and meets nothing without a line.
    const drop = (a, b) => (at(a, 0.2, 5) - at(b, 0.2, 5)) / full;
    const step = cone.edge / 10;
    expect(drop(1 - step, 1)).toBeLessThan(drop(1 - 5 * step, 1 - 4 * step) / 2);
  });
  it("sits in the mist with distance (the scene's law) and is gone at the eye", () => {
    const near = at(0, 0.2, 5), far = at(0, 0.2, 20);
    expect(far / near).toBeCloseTo(Math.pow(Math.exp(-0.36) / Math.exp(-0.0225), 2.2), 6);
    expect(far).toBeLessThan(0.5 * near);
    expect(at(0, 0.2, 0)).toBe(0);
    expect(at(0, 0.2, 0.4)).toBeLessThan(at(0, 0.2, 0.8));
  });
});
