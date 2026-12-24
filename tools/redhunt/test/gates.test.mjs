import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { GATE_HALF, segDist } from "../../../client/src/wood/world/geom.ts";
import { wallSegments, constrain } from "../../../client/src/wood/world/walk.ts";
import { BODY_R } from "../../../client/src/wood/world/step.ts";
import { GROUND_Y } from "../../../client/src/game/redhunt/redWorld.ts";
import { EYE_CLEAR, OPEN, SHUT, gap, standsNear } from "../../../client/src/game/redhunt/clearance.ts";
import { SITE_PLAQUES, GATE_PLAQUES, phoneSigns } from "../../../client/src/game/redhunt/phone.ts";
import { actionsFor, newProgress } from "../../../client/src/wood/world/progress.ts";
import { FENCE_PINS } from "./fencePins.mjs";
import { fenceFootprints, fenceGeometry, fenceRuns, fencePosts } from "../../../client/src/game/redhunt/fence.ts";
import {
  GATE, LEAF_NEAR, PLATE_TEXELS, PLATE_WORDS, ROW_PAD, frameGeometry, gateFootprints, gateFrameInto, gatePlates, gatesOf, leafBody, leafGeometry, leafLift, leafParts, leafShut, leafTravel, leavesOf, makeGateFrame,
  platesGeometry, stackPlates,
} from "../../../client/src/game/redhunt/gates.ts";

const SEEDS = [1, 7, 13, 17, 29, 48];
const T = 120000;
const LONG = 900000;
const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};
const frames = new Map();
const frameOf = (seed, i, tier) => {
  const key = seed + ":" + i + tier;
  if (!frames.has(key)) frames.set(key, frameGeometry(worldOf(seed), worldOf(seed).areas[i], tier));
  return frames.get(key);
};
const leafOf = (seed, k, tier) => leafGeometry(leavesOf(worldOf(seed))[k], tier);
const BUDGET = { high: 90000, low: 40000 };
/** What the gates alone may come to: far under their share of the budget. */
const TARGET = { high: 12000, low: 6000 };
/** The vertices of the gates of each tier (frames, leaves): every seed alike. The fences' own are `fencePins.mjs`. */
const GATE_PINS = { high: 4056, low: 3564 };
/** The leaves of each seed: locks (of the barred site) and shortcuts. */
const LEAVES = { 1: 5, 7: 5, 13: 5, 17: 5, 29: 5, 48: 5 };

const sidesOf = (area) => {
  const out = [];
  const cells = area.layout.cells;
  const DU = [0, 1, 0, -1], DV = [1, 0, -1, 0];
  cells.forEach((c, ci) => {
    for (let side = 0; side < 4; side++) {
      const nb = cells.findIndex((o) => o.u === c.u + DU[side] && o.v === c.v + DV[side]);
      if (nb >= 0 && nb < ci) continue;
      out.push({ ci, side, nb, kind: c.edges[side] });
    }
  });
  return out;
};
const ends = (g) => [
  { x: g.mid.x - g.along.x * GATE_HALF, z: g.mid.z - g.along.z * GATE_HALF },
  { x: g.mid.x + g.along.x * GATE_HALF, z: g.mid.z + g.along.z * GATE_HALF },
];

describe("the table", () => {
  it("holds survey A1's frame and leaf, and the brief's lift", () => {
    expect(GATE.post).toEqual({ along: 0.24, high: 2.88, across: 0.29, y: 1.3 });
    expect(GATE.lintel).toEqual({ long: 2.92, high: 0.24, across: 0.34, y: 2.64 });
    expect(GATE.band).toEqual({ along: 0.285, high: 0.19, across: 0.34, y: 2.32 });
    expect(GATE.leaf.boards).toBe(11);
    expect(GATE.leaf.step).toBe(0.212);
    expect(GATE.leaf.high).toBe(2.44);
    expect(GATE.leaf.deep).toBe(0.099);
    expect(GATE.leaf.timber).toBe(0.204);
    expect(GATE.leaf.iron).toBe(0.044);
    expect(GATE.leaf.rails).toEqual({ ys: [0.25, 1.04, 2.22], long: 2.35, high: 0.096, deep: 0.1 });
    expect(GATE.leaf.bar).toEqual({ long: 2.73, high: 0.103, deep: 0.065, y: 0.91 });
    expect(GATE.chain.links).toBe(13);
    expect(GATE.padlock).toMatchObject({ along: 0.22, high: 0.25, deep: 0.11 });
    expect(GATE.lock).toMatchObject({ along: 0.24, high: 0.34, deep: 0.05 });
    expect(GATE.travel).toEqual({ timber: 2.54, iron: -2.6, seconds: 0.61 });
    expect(GATE.plaque.lintel).toBe(1.46);
    expect(GATE.plaque.leaf).toBe(1.2);
    expect(GATE.plaque.leafY).toBe(1.59);
  });
  it("keeps the plates' words as constants beside SITE_PLAQUES in phone.ts, and lays out six distinct plates", () => {
    expect(GATE_PLAQUES).toEqual({ bolt: "BOLT CUTTERS", key: "IRON KEY", shortcut: "CHURCH PATH" });
    expect(PLATE_WORDS).toEqual([SITE_PLAQUES.mill, SITE_PLAQUES.well, SITE_PLAQUES.lodge, "BOLT CUTTERS", "IRON KEY", "CHURCH PATH"]);
    expect(new Set(PLATE_WORDS).size).toBe(6);
  });
});

describe("the gateways", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": one gate for every gateway of the rules, in the walk's order, with a leaf for each lock and shortcut and none for an open entrance", () => {
      const w = worldOf(seed);
      const gates = gatesOf(w);
      const want = [];
      w.areas.forEach((area) => {
        for (const e of sidesOf(area)) if (["entrance", "locked", "shortcut"].includes(area.layout.cells[e.ci].edges[e.side])) want.push(area.index + ":" + area.layout.cells[e.ci].edges[e.side]);
      });
      expect(gates.map((g) => g.area + ":" + g.kind)).toEqual(want);
      const leaves = leavesOf(w);
      expect(leaves.length).toBe(LEAVES[seed]);
      expect(leaves.every((g) => g.kind !== "entrance")).toBe(true);
      expect(leaves.length).toBe(gates.filter((g) => g.kind !== "entrance").length);
      // every area has exactly one shortcut and a way in; a barred site has two locks, one tool each
      for (const area of w.areas) {
        expect(gates.filter((g) => g.area === area.index && g.kind === "shortcut").length).toBe(1);
        expect(gates.filter((g) => g.area === area.index && g.kind === "locked").length).toBe(area.layout.locked.length);
      }
      for (const g of leaves) {
        const segs = wallSegments(w).filter((s) => s.kind === (g.kind === "locked" ? 1 : 2) && s.bit === g.bit);
        expect(segs.some((s) => Math.hypot((s.ax + s.bx) / 2 - g.mid.x, (s.az + s.bz) / 2 - g.mid.z) < 1e-6), g.kind + g.bit).toBe(true);
      }
      for (const g of gates) {
        expect(Math.hypot(g.along.x, g.along.z)).toBeCloseTo(1, 9);
        expect(Math.hypot(g.out.x, g.out.z)).toBeCloseTo(1, 9);
        expect(g.along.x * g.out.x + g.along.z * g.out.z).toBeCloseTo(0, 9);
        expect(g.tool).toBe(g.kind === "locked" ? g.bit : -1);
      }
    }, T);
  }

  it("a lock at a site's entrance is entered from outside and is named by its tool; the second lock is entered from inside the site", () => {
    let outside = 0, inside = 0;
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      for (const g of gatesOf(w).filter((x) => x.kind === "locked")) {
        const area = w.areas[g.area];
        if (g.bit === 0) {
          expect(g.entry).toBe(true);
          expect(g.face).toEqual(g.out);
          outside++;
        } else {
          expect(g.entry).toBe(false);
          expect(g.face.x).toBeCloseTo(-g.out.x, 9);
          expect(g.face.z).toBeCloseTo(-g.out.z, 9);
          inside++;
        }
        expect(area.layout.locked.length).toBe(2);
      }
    }
    expect(outside).toBeGreaterThan(0);
    expect(inside).toBeGreaterThan(0);
  }, T);

  it("faces the plates out of the site on an entrance, into it on the shortcut", () => {
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      for (const g of gatesOf(w)) {
        if (g.kind === "entrance") expect(g.face).toEqual(g.out);
        if (g.kind === "shortcut") {
          expect(g.face.x).toBeCloseTo(-g.out.x, 9);
          expect(g.face.z).toBeCloseTo(-g.out.z, 9);
        }
        if (g.entry) {
          // the entrance edge is toward the church: out of the cell is out of the site
          const area = w.areas[g.area];
          expect(g.out.x * area.ahead.x + g.out.z * area.ahead.z).toBeCloseTo(-1, 9);
        }
      }
    }
  }, T);
});

describe("the lift", () => {
  const timber = { kind: "shortcut", tool: -1 }, key = { kind: "locked", tool: 1 }, cutters = { kind: "locked", tool: 0 }, open = { kind: "entrance", tool: -1 };
  it("a timber leaf (the shortcut, the iron key's lock) rises 2.54 m and an iron one (the bolt cutters') sinks 2.6 m over 0.61 s, smoothstep", () => {
    for (const g of [timber, key]) {
      expect(leafTravel(g)).toBe(2.54);
      expect(leafLift(g, 0)).toBe(0);
      expect(leafLift(g, 0.61)).toBeCloseTo(2.54, 12);
      expect(leafLift(g, 3)).toBeCloseTo(2.54, 12);
      expect(leafLift(g, 0.3)).toBeCloseTo(2.54 * ((0.3 / 0.61) ** 2) * (3 - 2 * (0.3 / 0.61)), 9);
    }
    expect(leafTravel(cutters)).toBe(-2.6);
    expect(leafLift(cutters, 0)).toBe(0);
    expect(leafLift(cutters, 0.61)).toBeCloseTo(-2.6, 12);
    expect(leafLift(cutters, 0.3)).toBeCloseTo(-2.6 * ((0.3 / 0.61) ** 2) * (3 - 2 * (0.3 / 0.61)), 9);
  });
  it("is shut for a negative or missing time, in full at once for Infinity, monotone between, and never moves an entrance", () => {
    for (const g of [timber, cutters]) {
      expect(leafLift(g, -1)).toBe(0);
      expect(leafLift(g, undefined)).toBe(0);
      expect(leafLift(g, Number.NaN)).toBe(0);
      expect(leafLift(g, Infinity)).toBe(leafTravel(g));
      let last = 0;
      for (let k = 0; k <= 100; k++) {
        const v = Math.abs(leafLift(g, (k / 100) * 0.61));
        expect(v).toBeGreaterThanOrEqual(last - 1e-12);
        last = v;
      }
    }
    expect(leafLift(open, 5)).toBe(0);
    expect(leafTravel(open)).toBe(0);
  });
});

describe("the frame", () => {
  for (const tier of ["high", "low"]) {
    it(tier + ": arrays consistent and finite; a post stands on the wall's side of each end point, its inner face on it; the lintel's underside is at least 2.4 m up", () => {
      for (const seed of SEEDS) {
        const w = worldOf(seed);
        w.areas.forEach((area, i) => {
          const g = frameOf(seed, i, tier);
          const n = g.positions.length / 3;
          expect(n).toBeGreaterThan(0);
          expect(g.normals.length).toBe(g.positions.length);
          expect(g.colors.length / 4).toBe(n);
          expect(g.uvs.length / 2).toBe(n);
          expect(g.surface.length / 12).toBe(n);
          expect(g.indices.length % 3).toBe(0);
          let bad = 0;
          for (const v of g.indices) if (!(v < n)) bad++;
          for (const arr of [g.positions, g.normals, g.colors, g.uvs, g.surface]) for (const v of arr) if (!Number.isFinite(v)) bad++;
          expect(bad).toBe(0);
        });
      }
    }, T);
  }

  it("the posts: two a gateway, on the wall's side of each end point with the inner face on it; none is nearer the gap than the end point", () => {
    const bad = [];
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      for (const area of w.areas) {
        const gates = gatesOf(w).filter((g) => g.area === area.index);
        const feet = gateFootprints(w, false).filter((f) => f.kind === "box");
        for (const g of gates) {
          const posts = feet.filter((f) => Math.hypot(f.centre.x - g.mid.x, f.centre.z - g.mid.z) < GATE_HALF + 0.5);
          if (posts.length !== 2) bad.push(seed + " " + g.kind + " posts " + posts.length);
          for (const f of posts) {
            const along = (f.centre.x - g.mid.x) * g.along.x + (f.centre.z - g.mid.z) * g.along.z;
            if (Math.abs(Math.abs(along) - (GATE_HALF + GATE.post.along / 2)) > 1e-9 || Math.abs(f.halfAlong - 0.12) > 1e-12 || Math.abs(f.halfAcross - 0.145) > 1e-12) bad.push(seed + " " + g.kind + " post at " + along);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  }, T);

  /** A frame's vertices round one gate, as (along, up, across) in its own axes. */
  const aroundGate = (g, gate, reach) => {
    const out = [];
    for (let k = 0; k < g.positions.length; k += 3) {
      const dx = g.positions[k] - gate.mid.x, dz = g.positions[k + 2] - gate.mid.z;
      const a = dx * gate.along.x + dz * gate.along.z, n = dx * gate.out.x + dz * gate.out.z;
      if (Math.abs(a) <= reach && Math.abs(n) <= 0.6) out.push({ a, y: g.positions[k + 1] - GROUND_Y, n });
    }
    return out;
  };

  it("from the frame's own mesh: the post faces nearest each gap stand 1.2 m (+-0.005) from the gate's middle on both sides, and nothing hangs in the gap lower than 2.4 m but the braces, which are no lower than 1.95 m (the bands 0.0225 m proud of the posts excepted)", () => {
    const bad = [];
    let gateways = 0;
    for (const tier of ["high", "low"])
      for (const seed of SEEDS) {
        const w = worldOf(seed);
        w.areas.forEach((area, i) => {
          const g = frameOf(seed, i, tier);
          for (const gate of gatesOf(w).filter((x) => x.area === area.index)) {
            gateways++;
            const near = aroundGate(g, gate, 2);
            // the posts' faces: a post is a box, so its feet (the only vertices under the ground, the posts' own) nearest the gap on each side
            const post = near.filter((v) => v.y < 0);
            for (const e of [-1, 1]) {
              const face = Math.min(...post.filter((v) => v.a * e > 0).map((v) => v.a * e));
              if (Math.abs(face - GATE_HALF) > 0.005) bad.push(tier + " " + seed + " post face " + e + " at " + face);
            }
            // the gap, in plan: between the two end points; a vertex lower than 2.4 m there must be on a brace (the segment from the post's inner face at 2.0 to 0.65 m from the middle at 2.54, radius 0.05, in the (along, up) plane)
            const B = GATE.brace;
            // (the iron bands stand 0.0225 m proud of the post faces, y 2.225 to 2.415, and are allowed)
            const proud = GATE.band.along - GATE.post.along;
            for (const v of near.filter((q) => Math.abs(q.a) < GATE_HALF - 0.005 && q.y < 2.4 && !(Math.abs(q.a) > GATE_HALF - proud - 0.005 && q.y > GATE.band.y - GATE.band.high / 2 - 0.005))) {
              const x = Math.abs(v.a);
              const t = Math.min(1, Math.max(0, (x - B.to) / (GATE_HALF - B.to)));
              const dy = v.y - (B.top + (B.from - B.top) * t);
              if (Math.abs(dy) > B.r * Math.hypot(1, (B.top - B.from) / (GATE_HALF - B.to)) + 0.01 || v.y < B.from - B.r - 0.005) bad.push(tier + " " + seed + " low vertex at " + v.a.toFixed(3) + "," + v.y.toFixed(3));
            }
            // and the lintel: a box, so its corners (at its ends, 1.46 m from the middle, 0.17 m either side of the wall's line, the iron band's own range of height set aside) say where its underside is: 2.4 m or more, and 2.52 as the table has it
            const L = GATE.lintel;
            const corners = near.filter((q) => Math.abs(Math.abs(q.a) - L.long / 2) < 0.005 && Math.abs(q.n) > L.across / 2 - 0.005 && !(q.y > GATE.band.y - GATE.band.high / 2 - 0.005 && q.y < GATE.band.y + GATE.band.high / 2 + 0.005)).map((q) => q.y);
            const under = Math.min(...corners);
            if (corners.length < 4 || under < 2.4 || Math.abs(under - (L.y - L.high / 2)) > 0.005) bad.push(tier + " " + seed + " lintel underside " + under + " of " + corners.length);
          }
        });
      }
    expect(gateways).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  }, LONG);

  it("nothing of the frame hangs in the gap below 1.9 m: every vertex of it that is over the gap (between the end points) is above 1.9 m", () => {
    const low = [];
    for (const tier of ["high", "low"])
      for (const seed of SEEDS) {
        const w = worldOf(seed);
        w.areas.forEach((area, i) => {
          const g = frameOf(seed, i, tier);
          for (const gate of gatesOf(w).filter((x) => x.area === area.index))
            for (const v of aroundGate(g, gate, GATE_HALF - 0.01)) if (v.y < 1.9) low.push(tier + " " + seed + " at " + v.a.toFixed(2));
        });
      }
    expect(low).toEqual([]);
  }, LONG);
});

describe("the leaves", () => {
  for (const tier of ["high", "low"]) {
    it(tier + ": a mesh of consistent finite arrays for each leaf, shut inside the rules' gateway segment, lying in its plane", () => {
      for (const seed of SEEDS) {
        const w = worldOf(seed);
        leavesOf(w).forEach((gate, k) => {
          const g = leafOf(seed, k, tier);
          const n = g.positions.length / 3;
          expect(n).toBeGreaterThan(0);
          expect(g.normals.length).toBe(g.positions.length);
          expect(g.colors.length / 4).toBe(n);
          expect(g.surface.length / 12).toBe(n);
          let bad = 0;
          for (const v of g.indices) if (!(v < n)) bad++;
          for (const arr of [g.positions, g.normals, g.colors, g.uvs, g.surface]) for (const v of arr) if (!Number.isFinite(v)) bad++;
          expect(bad).toBe(0);
          // the leaf's body is within 0.06 m of the segment's line (the shortcut's bar runs into the posts, the locks' furniture stands on the face side)
          const stray = [];
          for (let v = 0; v < n; v++) {
            const dx = g.positions[v * 3] - gate.mid.x, dz = g.positions[v * 3 + 2] - gate.mid.z;
            const across = Math.abs(dx * gate.out.x + dz * gate.out.z), along = Math.abs(dx * gate.along.x + dz * gate.along.z);
            if (across >= (gate.kind === "shortcut" ? 0.075 : 0.14) || along >= GATE.leaf.bar.long / 2 + 0.01) stray.push(v);
          }
          expect(stray).toEqual([]);
        });
      }
    }, T);
  }

  it("the body of a shut leaf lies inside the rules' solid segment: centred on it, its width, no more than 0.06 m thick each way", () => {
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      for (const gate of leavesOf(w)) {
        const b = leafBody(gate);
        expect(b.kind).toBe("box");
        expect(b.halfAlong).toBeCloseTo(GATE_HALF, 9);
        expect(b.halfAcross).toBeLessThanOrEqual(0.06);
        const seg = wallSegments(w).find((s) => s.kind === (gate.kind === "locked" ? 1 : 2) && s.bit === gate.bit && Math.hypot((s.ax + s.bx) / 2 - gate.mid.x, (s.az + s.bz) / 2 - gate.mid.z) < 1e-6);
        expect(seg).toBeDefined();
        for (const e of [-1, 1]) expect(segDist({ x: b.centre.x + b.along.x * b.halfAlong * e, z: b.centre.z + b.along.z * b.halfAlong * e }, { x: seg.ax, z: seg.az }, { x: seg.bx, z: seg.bz })).toBeLessThan(1e-6);
      }
    }
  }, T);

  it("a sunk iron leaf's top is at or below the ground and nothing of it is left above; a risen timber leaf's bottom is at least 2.4 m up", () => {
    for (const tier of ["high", "low"])
      for (const seed of SEEDS) {
        const w = worldOf(seed);
        leavesOf(w).forEach((gate, k) => {
          const g = leafOf(seed, k, tier);
          const travel = leafTravel(gate);
          let lo = Infinity, hi = -Infinity;
          for (let v = 1; v < g.positions.length; v += 3) {
            lo = Math.min(lo, g.positions[v] - GROUND_Y);
            hi = Math.max(hi, g.positions[v] - GROUND_Y);
          }
          if (travel < 0) expect(hi + travel, "iron leaf " + seed).toBeLessThanOrEqual(1e-9);
          else expect(lo + travel, "timber leaf " + seed).toBeGreaterThanOrEqual(2.4);
        });
      }
  }, T);

  it("at full travel a risen timber leaf stays inside the lintel's across and along where it meets the lintel's height, and its lowest vertex is at least 2.4 m up (from the leaf's mesh)", () => {
    const L = GATE.lintel;
    const bad = [];
    let meets = 0, risen = 0;
    for (const tier of ["high", "low"])
      for (const seed of SEEDS) {
        const w = worldOf(seed);
        leavesOf(w).forEach((gate, k) => {
          if (leafTravel(gate) < 0) return;
          risen++;
          const g = leafOf(seed, k, tier);
          let lowest = Infinity;
          for (let v = 0; v < g.positions.length / 3; v++) {
            const y = g.positions[v * 3 + 1] - GROUND_Y + leafTravel(gate);
            lowest = Math.min(lowest, y);
            if (y < L.y - L.high / 2 || y > L.y + L.high / 2) continue;
            meets++;
            const dx = g.positions[v * 3] - gate.mid.x, dz = g.positions[v * 3 + 2] - gate.mid.z;
            const across = Math.abs(dx * gate.out.x + dz * gate.out.z), along = Math.abs(dx * gate.along.x + dz * gate.along.z);
            if (across > L.across / 2 + 0.005 || along > L.long / 2 + 0.005) bad.push(tier + " " + seed + " leaf " + k + " vertex " + v + " across " + across.toFixed(3) + " along " + along.toFixed(3));
          }
          if (lowest < 2.4) bad.push(tier + " " + seed + " leaf " + k + " lowest " + lowest);
        });
      }
    expect(risen).toBeGreaterThan(0);
    expect(meets).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  }, LONG);

  /** The extent of a part of a leaf's mesh in the leaf's own axes (along, up, across), and the mean of its colours' red, green and blue. */
  const partBox = (g, gate, p) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let tone = 0;
    for (let v = p.from; v < p.from + p.count; v++) {
      const dx = g.positions[v * 3] - gate.mid.x, dz = g.positions[v * 3 + 2] - gate.mid.z;
      const at = [dx * gate.along.x + dz * gate.along.z, g.positions[v * 3 + 1] - GROUND_Y, dx * gate.out.x + dz * gate.out.z];
      for (let c = 0; c < 3; c++) {
        lo[c] = Math.min(lo[c], at[c]);
        hi[c] = Math.max(hi[c], at[c]);
      }
      tone += (g.colors[v * 4] + g.colors[v * 4 + 1] + g.colors[v * 4 + 2]) / 3;
    }
    return { size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], centre: [(hi[0] + lo[0]) / 2, (hi[1] + lo[1]) / 2, (hi[2] + lo[2]) / 2], tone: tone / p.count };
  };
  const near = (a, b, tol = 0.005) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= tol);

  it("each kind of leaf is made of its parts, named, with their vertices adding up to the mesh: the bolt cutters' has 13 links, one padlock and iron bars; the iron key's has timber boards, a lock plate and a darker keyhole; the shortcut's has timber boards and the iron bar at 0.91 m", () => {
    const bad = [];
    const seen = new Set();
    for (const tier of ["high", "low"])
      for (const seed of SEEDS) {
        const w = worldOf(seed);
        leavesOf(w).forEach((gate, k) => {
          const g = leafOf(seed, k, tier);
          const parts = leafParts(gate, tier);
          const kind = gate.kind === "shortcut" ? "shortcut" : gate.tool === 0 ? "cutters" : "key";
          seen.add(kind);
          const named = (name) => parts.filter((p) => p.name === name);
          const here = tier + " " + seed + " " + kind;
          // the parts tile the mesh, in order
          let at = 0;
          for (const p of parts) {
            if (p.from !== at || p.count <= 0) bad.push(here + " part " + p.name + " from " + p.from);
            at += p.count;
          }
          if (at !== g.positions.length / 3) bad.push(here + " parts sum " + at + " of " + g.positions.length / 3);
          const count = (name) => named(name).length;
          const shape = JSON.stringify([count("board"), count("bar"), count("rail"), count("crossbar"), count("link"), count("padlock"), count("lockplate"), count("keyhole"), count("plaque")]);
          const want = { cutters: [0, 11, 3, 0, 13, 1, 0, 0, 1], key: [11, 0, 3, 0, 0, 0, 1, 1, 1], shortcut: [11, 0, 3, 1, 0, 0, 0, 0, 1] }[kind];
          if (shape !== JSON.stringify(want)) bad.push(here + " parts " + shape);
          if (kind === "cutters") {
            const pad = named("padlock")[0];
            if (pad !== undefined && !near(partBox(g, gate, pad).size, [GATE.padlock.along, GATE.padlock.high, GATE.padlock.deep])) bad.push(here + " padlock " + partBox(g, gate, pad).size);
          }
          if (kind === "key") {
            const plate = named("lockplate")[0], hole = named("keyhole")[0];
            if (plate !== undefined && !near(partBox(g, gate, plate).size, [GATE.lock.along, GATE.lock.high, GATE.lock.deep])) bad.push(here + " lock plate " + partBox(g, gate, plate).size);
            if (plate !== undefined && hole !== undefined && !(partBox(g, gate, hole).tone < partBox(g, gate, plate).tone)) bad.push(here + " keyhole not darker " + partBox(g, gate, hole).tone + " vs " + partBox(g, gate, plate).tone);
          }
          if (kind === "shortcut") {
            const bar = named("crossbar")[0];
            if (bar !== undefined) {
              const b = partBox(g, gate, bar);
              if (Math.abs(b.centre[1] - GATE.leaf.bar.y) > 0.005 || Math.abs(b.size[0] - GATE.leaf.bar.long) > 0.01) bad.push(here + " crossbar " + b.centre[1] + " " + b.size[0]);
            }
          }
        });
      }
    expect([...seen].sort()).toEqual(["cutters", "key", "shortcut"]);
    expect(bad).toEqual([]);
  }, LONG);
});

describe("the vertex budget", () => {
  for (const tier of ["high", "low"]) {
    it(tier + ": fences and gates together stay inside the budget and the gates alone far under their share; counts pinned", () => {
      const out = {};
      for (const seed of SEEDS) {
        const w = worldOf(seed);
        let gates = 0, fences = 0;
        w.areas.forEach((area, i) => {
          gates += frameOf(seed, i, tier).positions.length / 3;
          fences += fenceGeometry(w, area, tier).positions.length / 3;
        });
        leavesOf(w).forEach((_, k) => (gates += leafOf(seed, k, tier).positions.length / 3));
        out[seed] = { gates, fences };
        expect(gates).toBeLessThan(TARGET[tier]);
        expect(gates + fences).toBeLessThanOrEqual(BUDGET[tier]);
      }
      expect(out).toEqual(Object.fromEntries(SEEDS.map((seed) => [seed, { gates: GATE_PINS[tier], fences: FENCE_PINS[tier][seed] }])));
    }, T);
  }
  it("Low has fewer vertices than High", () => {
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      w.areas.forEach((_, i) => expect(frameOf(seed, i, "low").positions.length).toBeLessThan(frameOf(seed, i, "high").positions.length));
      leavesOf(w).forEach((g, k) => (g.kind === "locked" && g.tool === 0 ? expect(leafOf(seed, k, "low").positions.length).toBeLessThan(leafOf(seed, k, "high").positions.length) : expect(leafOf(seed, k, "low").positions.length).toBeLessThanOrEqual(leafOf(seed, k, "high").positions.length)));
    }
  }, T);
});

/** The footprints that stand at a gate: its posts and the fence's runs of the area, with the leaf shut or not. */
const feetFor = (w, gate, shut) => [...gateFootprints(w, shut), ...fenceFootprints(w, w.areas[gate.area])];

describe("the eye's clearance", () => {
  it("every gateway's posts keep the eye's clearance from every place a walker can stand round both end points, with the leaf shut and with it open; the least gap is recorded", () => {
    let least = Infinity;
    const bad = [];
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      for (const gate of gatesOf(w)) {
        const shutPossible = gate.kind !== "entrance";
        for (const shut of shutPossible ? [true, false] : [false]) {
          const feet = feetFor(w, gate, shut);
          for (const p of ends(gate)) for (const s of standsNear(w, p, 1.0, 0.1, shut ? SHUT : OPEN)) for (const f of feet) {
            const g = gap(f, s);
            least = Math.min(least, g);
            if (g < EYE_CLEAR) bad.push(seed + " gate " + gate.area + gate.kind + " shut " + shut + " gap " + g);
          }
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(least).toBeGreaterThanOrEqual(EYE_CLEAR);
  }, LONG);

  it("walking through an open gateway: the 2.4 m gap is clear of every footprint by BODY_R + EYE_CLEAR on its centre line", () => {
    const bad = [];
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      for (const gate of gatesOf(w)) {
        const feet = feetFor(w, gate, false);
        for (let s = -3; s <= 3.0001; s += 0.1) {
          const p = { x: gate.mid.x + gate.out.x * s, z: gate.mid.z + gate.out.z * s };
          for (const f of feet) if (gap(f, p) < BODY_R + EYE_CLEAR) bad.push(seed + " " + gate.kind + " at " + s.toFixed(1));
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  }, T);

  /** The stands round a gate got from the rules by a grid of its own (not the footprints): its whole width and 0.6 m beyond each end. */
  const standsOfGate = (w, gate, doors) => standsNear(w, gate.mid, GATE_HALF + 0.6, 0.1, doors);
  const nearest = (stands, x, z) => {
    let m = Infinity;
    for (const s of stands) m = Math.min(m, Math.hypot(s.x - x, s.z - z));
    return m;
  };
  for (const tier of ["high", "low"]) {
    it(tier + ": every vertex between 0.2 and 1.9 m of the site meshes' frames and of each leaf mesh, at its shut place and at its fully open one, is " + EYE_CLEAR + " m or more from every place a walker can stand", () => {
      let least = Infinity;
      const bad = [];
      let eye = 0;
      for (const seed of SEEDS) {
        const w = worldOf(seed);
        const gates = gatesOf(w);
        const frameMeshes = w.areas.map((_, i) => frameOf(seed, i, tier));
        const leaves = leavesOf(w);
        gates.forEach((gate) => {
          const open = standsOfGate(w, gate, OPEN);
          const shut = gate.kind === "entrance" ? open : standsOfGate(w, gate, SHUT);
          // the frame, against the stands of its own gate, open (the frame stands whatever the leaf does) and shut
          const g = frameMeshes[gate.area];
          for (const stands of gate.kind === "entrance" ? [open] : [open, shut])
            for (let k = 0; k < g.positions.length; k += 3) {
              const y = g.positions[k + 1] - GROUND_Y;
              if (y < 0.2 || y > 1.9) continue;
              const dx = g.positions[k] - gate.mid.x, dz = g.positions[k + 2] - gate.mid.z;
              if (Math.hypot(dx, dz) > GATE_HALF + 0.6) continue;
              eye++;
              const d = nearest(stands, g.positions[k], g.positions[k + 2]);
              least = Math.min(least, d);
              if (d < EYE_CLEAR) { bad.push(seed + " frame " + gate.area + gate.kind + " " + d); break; }
            }
          if (gate.kind === "entrance") return;
          const k = leaves.indexOf(gate);
          const lg = leafOf(seed, k, tier);
          const travel = leafTravel(gate);
          for (const [stands, lift] of [[shut, 0], [open, travel]])
            for (let v = 0; v < lg.positions.length; v += 3) {
              const y = lg.positions[v + 1] - GROUND_Y + lift;
              if (y < 0.2 || y > 1.9) continue;
              eye++;
              const d = nearest(stands, lg.positions[v], lg.positions[v + 2]);
              least = Math.min(least, d);
              if (d < EYE_CLEAR) { bad.push(seed + " leaf " + k + " lift " + lift + " " + d); break; }
            }
        });
      }
      expect(eye).toBeGreaterThan(0);
      expect(bad.slice(0, 5)).toEqual([]);
      expect(least).toBeGreaterThanOrEqual(EYE_CLEAR);
    }, LONG);
  }
});

describe("the plates", () => {
  const quadOf = (g, q) => ({
    p: [0, 1, 2, 3].map((c) => [g.positions[q * 12 + c * 3], g.positions[q * 12 + c * 3 + 1], g.positions[q * 12 + c * 3 + 2]]),
    uv: [0, 1, 2, 3].map((c) => [g.uvs[q * 8 + c * 2], g.uvs[q * 8 + c * 2 + 1]]),
    n: [g.normals[q * 12], g.normals[q * 12 + 1], g.normals[q * 12 + 2]],
  });
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
  const handed = (f, rows) => {
    const winding = unit(crs(sub(f.p[1], f.p[0]), sub(f.p[2], f.p[1])));
    const u = unit(sub(f.p[1], f.p[0]));
    const dv = f.uv[3][1] - f.uv[0][1];
    const up = unit(sub(f.p[3], f.p[0]).map((x) => x * Math.sign(-dv)));
    return { winding: dot(winding, f.n), letters: dot(crs(u, up), f.n), rows };
  };

  it("the plates of a world: the site's name on the lintel of each way in, the tool's name on each lock's leaf, CHURCH PATH on each shortcut's; each word is one of six", () => {
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      const plates = gatePlates(w);
      for (const gate of gatesOf(w)) {
        const mine = plates.filter((s) => s.area === gate.area && Math.hypot(s.centre.x - gate.mid.x, s.centre.z - gate.mid.z) < 0.5);
        if (gate.entry) {
          const lintel = mine.filter((s) => s.leaf === -1);
          expect(lintel.length).toBe(1);
          expect(lintel[0].word).toBe(SITE_PLAQUES[w.areas[gate.area].theme]);
          expect(lintel[0].width).toBe(1.46);
          expect(lintel[0].y).toBeCloseTo(GATE.lintel.y, 9);
        }
        if (gate.kind === "locked") {
          const p = mine.filter((s) => s.leaf >= 0);
          expect(p.length).toBe(1);
          expect(p[0].word).toBe(gate.tool === 0 ? "BOLT CUTTERS" : "IRON KEY");
          expect(p[0].width).toBe(1.2);
          expect(p[0].y).toBe(1.59);
        }
        if (gate.kind === "shortcut") {
          const p = mine.filter((s) => s.leaf >= 0);
          expect(p.length).toBe(1);
          expect(p[0].word).toBe("CHURCH PATH");
        }
        for (const s of mine) expect(PLATE_WORDS).toContain(s.word);
      }
      expect(plates.length).toBe(gatesOf(w).filter((g) => g.entry).length + leavesOf(w).length);
    }
  }, T);

  it("faces each plate out of the site on an entrance and a lock entered from outside, and into it on the shortcut and a lock entered from inside", () => {
    const bad = [];
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      for (const s of gatePlates(w)) {
        const gate = gatesOf(w).find((g) => g.area === s.area && Math.hypot(s.centre.x - g.mid.x, s.centre.z - g.mid.z) < 0.5);
        const want = s.leaf === -1 ? gate.out : gate.face;
        if (Math.hypot(s.normal.x - want.x, s.normal.z - want.z) > 1e-9) bad.push(seed + " " + s.word);
      }
    }
    expect(bad).toEqual([]);
  }, T);

  it("lays the lettering as the switchboard's plaques are laid (the engine's winding, a picture that reads left to right), every quad of every area, on one atlas of six rows", () => {
    const phone = phoneSigns(worldOf(17)).find((s) => s.id === "site0");
    const ref = handed({ p: [0, 1, 2, 3].map((c) => [...phone.geometry.positions.slice(c * 3, c * 3 + 3)]), uv: [0, 1, 2, 3].map((c) => [...phone.geometry.uvs.slice(c * 2, c * 2 + 2)]), n: [...phone.geometry.normals.slice(0, 3)] });
    const bad = [];
    let quads = 0;
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      for (const area of w.areas) {
        const g = platesGeometry(w, area);
        const n = g.positions.length / 12;
        expect(g.normals.length).toBe(n * 12);
        expect(g.uvs.length).toBe(n * 8);
        expect(g.indices.length).toBe(n * 6);
        expect(g.positions.every(Number.isFinite)).toBe(true);
        for (let q = 0; q < n; q++) {
          quads++;
          const f = quadOf(g, q);
          const h = handed(f);
          if (Math.abs(h.winding - ref.winding) > 1e-4) bad.push(seed + "/" + area.index + "/" + q + " winding " + h.winding);
          if (Math.abs(h.letters - ref.letters) > 1e-4) bad.push(seed + "/" + area.index + "/" + q + " letters " + h.letters);
          const geometric = unit(crs(sub(f.p[1], f.p[0]), sub(f.p[2], f.p[1])).map((c) => -c * Math.sign(-ref.winding)));
          if (Math.hypot(geometric[0] - f.n[0], geometric[1] - f.n[1], geometric[2] - f.n[2]) > 1e-4) bad.push(seed + "/" + area.index + "/" + q + " normal");
          // the uvs lie inside the plate's own texels of one row of the atlas (six rows of the plate's height and its padding), never in the padding
          const stride = PLATE_TEXELS + 2 * ROW_PAD;
          const texels = f.uv.map((t) => t[1] * 6 * stride);
          const rows = texels.map((t) => Math.floor(t / stride));
          if (new Set(rows).size !== 1) bad.push(seed + "/" + area.index + "/" + q + " rows " + rows);
          for (const t of texels) if (t - rows[0] * stride < ROW_PAD || t - rows[0] * stride > ROW_PAD + PLATE_TEXELS) bad.push(seed + "/" + area.index + "/" + q + " in padding " + t);
          for (const t of f.uv) if (t[0] < 0 || t[0] > 1) bad.push("u " + t[0]);
        }
      }
    }
    expect(quads).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  }, T);

  it("a leaf's plate stands off its face by the plate's body and moves with the leaf: the plate quad of leaf k is the only one of its leaf, and its lift is written over its shut y", () => {
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      const leaves = leavesOf(w);
      const seen = new Set();
      for (const area of w.areas) {
        const g = platesGeometry(w, area);
        expect(g.leafQuad.length).toBe(leaves.length);
        expect(g.base.length).toBe(g.positions.length / 3);
        g.leafQuad.forEach((q, k) => {
          if (q < 0) return;
          expect(seen.has(k)).toBe(false);
          seen.add(k);
          expect(leaves[k].area).toBe(area.index);
          for (let c = 0; c < 4; c++) {
            expect(g.base[q * 4 + c]).toBe(g.positions[(q * 4 + c) * 3 + 1]);
            const across = (g.positions[(q * 4 + c) * 3] - leaves[k].mid.x) * leaves[k].out.x + (g.positions[(q * 4 + c) * 3 + 2] - leaves[k].mid.z) * leaves[k].out.z;
            expect(Math.abs(across)).toBeGreaterThan(GATE.leaf.deep / 2);
            expect(Math.abs(across)).toBeLessThan(0.1);
          }
        });
      }
      expect([...seen].sort()).toEqual(leaves.map((_, k) => k));
    }
  }, T);

  it("stacks six painted plates into one picture, row after row with four rows of each one's edge above and below it, and refuses none missing: null if any is", () => {
    const rowOf = (v, y) => v * 20 + (y % 9);
    const px = (v) => {
      const pixels = new Uint8Array(512 * PLATE_TEXELS * 4);
      for (let y = 0; y < PLATE_TEXELS; y++) pixels.fill(rowOf(v, y), y * 512 * 4, (y + 1) * 512 * 4);
      return { pixels, width: 512, height: PLATE_TEXELS };
    };
    const parts = [1, 2, 3, 4, 5, 6].map(px);
    const a = stackPlates(parts);
    const stride = PLATE_TEXELS + 2 * ROW_PAD;
    expect(PLATE_TEXELS).toBe(132);
    expect(ROW_PAD).toBe(4);
    expect(a.width).toBe(512);
    expect(a.height).toBe(stride * 6);
    const bad = [];
    for (let r = 0; r < 6; r++)
      for (let y = 0; y < stride; y++) {
        const own = Math.min(PLATE_TEXELS - 1, Math.max(0, y - ROW_PAD));
        if (a.pixels[(r * stride + y) * 512 * 4 + 7] !== rowOf(r + 1, own)) bad.push(r + ":" + y);
      }
    expect(bad).toEqual([]);
    expect(stackPlates([...parts.slice(0, 5), null])).toBeNull();
  });
});

describe("the frame's per-frame numbers", () => {
  // the world is made inside the tests, never while the file is collected
  const ctx = () => {
    const w = worldOf(17);
    const leaves = leavesOf(w);
    return { w, leaves, shortcut: leaves.findIndex((g) => g.kind === "shortcut"), lockIndex: (bit) => leaves.findIndex((g) => g.kind === "locked" && g.bit === bit) };
  };
  const far = { x: 1e6, z: 1e6 };
  it("a bit already set on the first frame is open, with no motion replayed; a bit set later runs 0.61 s", () => {
    const { w, leaves, shortcut, lockIndex } = ctx();
    const f = makeGateFrame(w);
    const done = 1 << leaves[shortcut].area;
    gateFrameInto(f, 0, done, 100, far.x, far.z);
    expect(f.lift[shortcut]).toBe(leafTravel(leaves[shortcut]));
    for (let k = 0; k < leaves.length; k++) if (k !== shortcut) expect(f.lift[k]).toBe(0);
    // a lock opened at 101: moving until 101.61
    const bit = lockIndex(0);
    const f2 = makeGateFrame(w);
    gateFrameInto(f2, 0, 0, 100, far.x, far.z);
    for (const t of [100.5, 101]) expect(gateFrameInto(f2, 0, 0, t, far.x, far.z)).toBe(0);
    expect(gateFrameInto(f2, 1, 0, 101, far.x, far.z)).toBe(0);
    expect(f2.lift[bit]).toBe(0);
    gateFrameInto(f2, 1, 0, 101.3, far.x, far.z);
    expect(f2.lift[bit]).toBeCloseTo(leafLift(leaves[bit], 0.3), 6);
    gateFrameInto(f2, 1, 0, 101.61, far.x, far.z);
    expect(f2.lift[bit]).toBeCloseTo(leafTravel(leaves[bit]), 5);
  });
  it("counts a leaf only on the frames its lift changes, and none when nothing moves", () => {
    const { w, lockIndex } = ctx();
    const f = makeGateFrame(w);
    gateFrameInto(f, 0, 0, 10, far.x, far.z);
    expect(gateFrameInto(f, 0, 0, 10.016, far.x, far.z)).toBe(0);
    expect(gateFrameInto(f, 1, 0, 11, far.x, far.z)).toBe(0);
    expect(gateFrameInto(f, 1, 0, 11.2, far.x, far.z)).toBe(1);
    expect(f.moved[lockIndex(0)]).toBe(1);
    expect(gateFrameInto(f, 1, 0, 12, far.x, far.z)).toBe(1);
    expect(gateFrameInto(f, 1, 0, 12.5, far.x, far.z)).toBe(0);
    expect(f.moved[lockIndex(0)]).toBe(0);
  });
  it("a bit cleared again (a wake that undoes a splice, a new game) shuts the leaf at once", () => {
    const { w, lockIndex } = ctx();
    const f = makeGateFrame(w);
    gateFrameInto(f, 0, 0, 0, far.x, far.z);
    gateFrameInto(f, 1, 0, 1, far.x, far.z);
    gateFrameInto(f, 1, 0, 5, far.x, far.z);
    expect(f.lift[lockIndex(0)]).not.toBe(0);
    expect(gateFrameInto(f, 0, 0, 6, far.x, far.z)).toBe(1);
    expect(f.lift[lockIndex(0)]).toBe(0);
  });
  it("an eye within LEAF_NEAR of a leaf that is moving clears it at once (full travel, and it stays so); a walker who is further sees it move", () => {
    const { w, leaves, lockIndex } = ctx();
    const gate = leaves[lockIndex(0)];
    const near = { x: gate.mid.x + gate.face.x * (LEAF_NEAR - 0.05), z: gate.mid.z + gate.face.z * (LEAF_NEAR - 0.05) };
    const away = { x: gate.mid.x + gate.face.x * (LEAF_NEAR + 0.5), z: gate.mid.z + gate.face.z * (LEAF_NEAR + 0.5) };
    const f = makeGateFrame(w);
    gateFrameInto(f, 0, 0, 0, away.x, away.z);
    gateFrameInto(f, 1, 0, 1, away.x, away.z);
    gateFrameInto(f, 1, 0, 1.2, away.x, away.z);
    expect(Math.abs(f.lift[lockIndex(0)])).toBeLessThan(Math.abs(leafTravel(gate)));
    gateFrameInto(f, 1, 0, 1.3, near.x, near.z);
    expect(f.lift[lockIndex(0)]).toBe(leafTravel(gate));
    gateFrameInto(f, 1, 0, 1.35, away.x, away.z);
    expect(f.lift[lockIndex(0)]).toBe(leafTravel(gate));
    // a leaf that is shut stays shut for a walker beside it (he is held off it by the rules)
    const g2 = makeGateFrame(w);
    gateFrameInto(g2, 0, 0, 0, near.x, near.z);
    gateFrameInto(g2, 0, 0, 1, near.x, near.z);
    expect(g2.lift[lockIndex(0)]).toBe(0);
  });
  it("the leaves of a walker at a run: 5.6 m/s over 0.61 s is 3.4 m, so the eye can meet a leaf in motion unless it is cleared (the numbers the report quotes)", () => {
    const run = 5.6 * GATE.travel.seconds;
    expect(run).toBeCloseTo(3.416, 3);
    // the least a walker's centre is from a shut leaf is BODY_R; the eye meets the leaf's slab after BODY_R - leaf half - EYE_CLEAR
    const reach = (BODY_R - GATE.leaf.deep / 2 - EYE_CLEAR) / 5.6;
    expect(reach).toBeLessThan(0.05);
    expect(LEAF_NEAR).toBeGreaterThan(BODY_R + 0.14 + EYE_CLEAR);
  });
  it("allocates nothing in a thousand frames: no array method that makes an array, and the frame's arrays stay the same ones", () => {
    const { w, leaves, lockIndex } = ctx();
    const f = makeGateFrame(w);
    const held = [f.first, f.lift, f.moved, f.seen, f.ends];
    for (let i = 0; i < 50; i++) gateFrameInto(f, 0, 0, i * 0.016, far.x, far.z);
    const calls = {};
    let cleared = 0;
    const saved = [];
    const wrap = (owner, name, label) => {
      const original = owner[name];
      saved.push([owner, name, original]);
      owner[name] = function (...args) { calls[label] = (calls[label] ?? 0) + 1; return original.apply(this, args); };
    };
    try {
      for (const name of ["map", "filter", "slice", "sort", "concat", "forEach", "push", "find", "indexOf"]) wrap(Array.prototype, name, name);
      wrap(Array, "from", "Array.from");
      wrap(Math, "hypot", "hypot");
      for (const k of Object.keys(calls)) delete calls[k];
      // a cycle of 16 frames: the bolt cutters' bit rises at frame 2 with the eye beside the leaf (the near branch clears it) and falls at 10, with the eye away for the last eight; the other bits and sites ride on the frame count
      const gate = leaves[lockIndex(0)];
      const lock = lockIndex(0);
      const eyeX = gate.mid.x + gate.face.x * 0.3, eyeZ = gate.mid.z + gate.face.z * 0.3;
      for (let i = 0; i < 1000; i++) {
        const phase = i & 15;
        const nearEye = phase < 8;
        gateFrameInto(f, (phase >= 2 && phase < 10 ? 1 : 0) | (((i >> 6) & 1) << 1), (i >> 7) & 7, 100 + i * 0.016, nearEye ? eyeX : far.x + (i % 90), nearEye ? eyeZ : far.z);
        if (phase === 3 && f.lift[lock] === leafTravel(gate)) cleared++;
      }
    } finally {
      for (const [owner, name, original] of saved) owner[name] = original;
    }
    expect(calls).toEqual({});
    // the near branch ran: the leaf went to full travel on the frame after its bit rose in most of the 62 cycles
    expect(cleared).toBeGreaterThan(50);
    expect([f.first, f.lift, f.moved, f.seen, f.ends].every((o, k) => o === held[k])).toBe(true);
  });
});

describe("the fence's end beside a gateway", () => {
  it("a run's end has no post of its own beside a gateway (the frame's post is its end) and keeps it beside an open edge or a corner", () => {
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      for (const area of w.areas) {
        const gates = gatesOf(w).filter((g) => g.area === area.index);
        const gateEnds = gates.flatMap((g) => ends(g));
        const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < 1e-6;
        for (const r of fenceRuns(area)) {
          [r.a, r.b].forEach((p, e) => expect(r.ends[e], seed + "/" + area.index).toBe(!gateEnds.some((q) => near(q, p))));
        }
        for (const q of gateEnds) expect(fenceRuns(area).some((r) => near(r.a, q) || near(r.b, q))).toBe(true);
        // no post of the fence within 0.5 m of a gateway end
        for (const p of fencePosts(area)) for (const q of gateEnds) expect(Math.hypot(p.at.x - q.x, p.at.z - q.z)).toBeGreaterThan(0.5);
      }
    }
  }, T);
});

describe("the doors", () => {
  it("a leaf stands exactly while its door is shut (by the bits the walk reads), and the walk holds a body at it exactly then", () => {
    const states = [
      { gates: 0, done: 0 }, { gates: 1, done: 0 }, { gates: 2, done: 0 }, { gates: 3, done: 1 << 1 }, { gates: 3, done: 0 }, { gates: 3, done: 7 }, { gates: 0, done: 5 },
    ];
    let barred = 0;
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      const leaves = leavesOf(w);
      if (w.areas.some((a) => a.layout.locked.length > 0)) barred++;
      expect(leaves.map((g) => g.kind + ":" + g.bit).sort()).toEqual(
        w.areas.flatMap((a) => [...a.layout.locked.map((_, k) => "locked:" + k), "shortcut:" + a.index]).sort(),
      );
      for (const doors of states)
        for (const g of leaves) {
          const n = g.out;
          const from = { x: g.mid.x - n.x * 0.7, z: g.mid.z - n.z * 0.7 };
          const to = { x: g.mid.x + n.x * 0.7, z: g.mid.z + n.z * 0.7 };
          const got = constrain(w, doors, to, from, BODY_R);
          const across = (got.x - g.mid.x) * n.x + (got.z - g.mid.z) * n.z > 0;
          expect(across, g.kind + ":" + g.bit + " in world " + seed).toBe(!leafShut(g, doors));
        }
    }
    expect(barred).toBeGreaterThan(0);
  }, T);

  /** Where a body walked straight through the gateway's middle ends up under `doors`: through (true) or held (false). */
  const walksThrough = (w, g, doors) => {
    const n = g.out;
    const from = { x: g.mid.x - n.x * 0.7, z: g.mid.z - n.z * 0.7 };
    const to = { x: g.mid.x + n.x * 0.7, z: g.mid.z + n.z * 0.7 };
    const got = constrain(w, doors, to, from, BODY_R);
    return (got.x - g.mid.x) * n.x + (got.z - g.mid.z) * n.z > 0;
  };
  /** The door states: all shut, each lock bit alone, both, each area's site mended alone, all open. */
  const STATES = [
    { gates: 0, done: 0 }, { gates: 1, done: 0 }, { gates: 2, done: 0 }, { gates: 3, done: 0 },
    { gates: 0, done: 1 }, { gates: 0, done: 2 }, { gates: 0, done: 4 }, { gates: 3, done: 7 },
  ];

  it("what the renderer draws is what the rules do: after gateFrameInto settles (at 0 s and again at 1 s) a gate's lift is not zero exactly when a body walked through its middle gets through, and exactly when leafShut says it is open", () => {
    const far = 1e6;
    const bad = [];
    let checked = 0;
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      const leaves = leavesOf(w);
      for (const doors of STATES) {
        const f = makeGateFrame(w);
        gateFrameInto(f, doors.gates, doors.done, 0, far, far);
        gateFrameInto(f, doors.gates, doors.done, 1, far, far);
        leaves.forEach((g, k) => {
          checked++;
          const lifted = f.lift[k] !== 0;
          const through = walksThrough(w, g, doors);
          if (lifted !== through || lifted !== !leafShut(g, doors)) bad.push(seed + " " + g.kind + ":" + g.bit + " in " + JSON.stringify(doors) + " lifted " + lifted + " walk " + through + " leafShut " + leafShut(g, doors));
        });
      }
    }
    expect(checked).toBe(SEEDS.length * STATES.length * 5);
    expect(bad).toEqual([]);
  }, LONG);

  it("the lock plate, chain and padlock of every lock face the side its gate action stands on (the rules' `actionsFor`, tools held, the lock shut), and the locked gateways of the six seeds all match a lock of the rules", () => {
    const bad = [];
    let locks = 0;
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      const actions = actionsFor(w, { ...newProgress(), tools: 3, gates: 0 }).filter((a) => a.kind === "gate");
      for (const g of gatesOf(w).filter((x) => x.kind === "locked")) {
        locks++;
        const a = actions.find((x) => x.area === g.area && x.part === g.bit);
        if (a === undefined) {
          bad.push(seed + " lock " + g.bit + " has no gate action");
          continue;
        }
        const side = (a.at.x - g.mid.x) * g.out.x + (a.at.z - g.mid.z) * g.out.z;
        const faces = g.face.x * g.out.x + g.face.z * g.out.z;
        if (Math.sign(side) !== Math.sign(faces) || Math.abs(side) < 0.5) bad.push(seed + " lock " + g.bit + " action at " + side.toFixed(2) + " face " + faces);
      }
    }
    expect(locks).toBe(SEEDS.length * 2);
    expect(bad).toEqual([]);
    expect(() => SEEDS.forEach((seed) => gatesOf(worldOf(seed)))).not.toThrow();
  }, T);

  it("a locked gateway that matches no lock of the rules throws, naming it", () => {
    const w = worldOf(17);
    const bare = { ...w, areas: w.areas.map((a) => (a.layout.locked.length > 0 ? { ...a, layout: { ...a.layout, locked: [] } } : a)) };
    expect(() => gatesOf(bare)).toThrow(/matches no lock of the rules/);
  }, T);
});
