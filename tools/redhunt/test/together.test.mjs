import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { POLE_R, wallSegments } from "../../../client/src/wood/world/walk.ts";
import { footGap } from "../../../client/src/game/redhunt/clearance.ts";
import { fenceFootprints } from "../../../client/src/game/redhunt/fence.ts";
import { GATE, gateFootprints, gatesOf, leafTravel } from "../../../client/src/game/redhunt/gates.ts";
import { GATE_HALF } from "../../../client/src/wood/world/geom.ts";
import { EMBER_RISE, PLATE, POLE_LANTERN } from "../../../client/src/game/redhunt/lantern.ts";
import { armAxis, lanternAt, lanternPoles, lineGeometry, poleFootprints, runsOf } from "../../../client/src/game/redhunt/line.ts";
import { markFootprints, markStats } from "../../../client/src/game/redhunt/marks.ts";
import { GROUND_Y } from "../../../client/src/game/redhunt/redWorld.ts";

// What the pieces of the way to a site do to each other: marks, poles, fences, gate frames, lanterns and cable, over the six seeds and a sweep of forty more.
const SIX = [1, 7, 13, 17, 29, 48];
const SWEEP = Array.from({ length: 40 }, (_, i) => 100 + i);
const T = 300000;
const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};

/** The fences' and gate frames' footprints of a world, each with the heights it stands between. Fences stop at 2.2 m (the post's cap), gate posts and their lintel at 2.9 m. */
const fixtures = (w) => {
  const fences = w.areas.flatMap((a) => fenceFootprints(w, a)).map((f) => ({ f, name: "fence", y0: 0, y1: 2.2 }));
  const frames = gateFootprints(w).map((f) => ({ f, name: "gate post", y0: 0, y1: 2.9 }));
  const lintels = gatesOf(w).map((g) => ({ f: { kind: "box", centre: g.mid, along: g.along, halfAlong: GATE.lintel.long / 2, halfAcross: GATE.lintel.across / 2 + 0.03 }, name: "lintel", y0: GATE.lintel.y - GATE.lintel.high / 2 - 0.1, y1: GATE.lintel.y + GATE.lintel.high / 2 + 0.2 }));
  // A leaf's travel volume: from its shut place to where it ends up, its whole height, its thickness and the furniture's.
  const leaves = gatesOf(w).filter((g) => g.kind !== "entrance").map((g) => {
    const travel = leafTravel(g);
    return { f: { kind: "box", centre: g.mid, along: g.along, halfAlong: GATE_HALF, halfAcross: GATE.padlock.off + GATE.padlock.deep / 2 }, name: "leaf", y0: Math.min(0, travel), y1: GATE.leaf.high + Math.max(0, travel) };
  });
  return { solids: [...fences, ...frames], lintels, leaves };
};

/** A lantern's cage and iron arm as footprints with their heights. */
const lanterns = (w) =>
  lanternPoles(w).flatMap(({ run, pole }) => {
    const p = runsOf(w)[run].poles[pole], e = lanternAt(p), ax = armAxis(p.dir), tag = run + "/" + pole;
    const low = e[1] - EMBER_RISE + PLATE.thick / 2 - PLATE.thick / 2;
    const ox = p.at.x + p.lean.x * POLE_LANTERN.armY, oz = p.at.z + p.lean.z * POLE_LANTERN.armY;
    return [
      { name: "cage " + tag, f: { kind: "box", centre: { x: e[0], z: e[2] }, along: { x: p.dir.x, z: p.dir.z }, halfAlong: PLATE.across / 2, halfAcross: PLATE.across / 2 }, y0: low, y1: low + PLATE.gap + PLATE.thick },
      { name: "arm " + tag, f: { kind: "box", centre: { x: (ox + e[0]) / 2, z: (oz + e[2]) / 2 }, along: { x: ax.x * p.side, z: ax.z * p.side }, halfAlong: Math.hypot(e[0] - ox, e[2] - oz) / 2 + POLE_LANTERN.arm, halfAcross: POLE_LANTERN.arm }, y0: GROUND_Y + POLE_LANTERN.armY - POLE_LANTERN.arm, y1: GROUND_Y + POLE_LANTERN.armY + POLE_LANTERN.arm },
    ];
  });

const hit = (a, b) => a.y0 < b.y1 && b.y0 < a.y1 && footGap(a.f, b.f) < 0;
const inside = (p, v) => v.y0 <= p[1] - GROUND_Y && p[1] - GROUND_Y <= v.y1 && footGap(v.f, { kind: "disc", centre: { x: p[0], z: p[2] }, r: 0 }) < 0;

/** The poles' distance (centre to wall line) and the poles whose foot meets a fence or a gate frame, with the depth. */
const poleFacts = (w) => {
  const { solids } = fixtures(w);
  const near = [], meets = [];
  const walls = wallSegments(w);
  runsOf(w).forEach((r, run) => r.poles.forEach((p, k) => {
    for (const s of walls) {
      const ex = s.bx - s.ax, ez = s.bz - s.az, t = Math.min(1, Math.max(0, ((p.at.x - s.ax) * ex + (p.at.z - s.az) * ez) / s.len2));
      if (Math.hypot(s.ax + ex * t - p.at.x, s.az + ez * t - p.at.z) < POLE_R) { near.push(run + "/" + k); break; }
    }
    const disc = { kind: "disc", centre: { x: p.at.x, z: p.at.z }, r: POLE_R };
    let worst = 0;
    for (const s of solids) worst = Math.max(worst, -footGap(disc, s.f));
    if (worst > 0) meets.push({ pole: run + "/" + k, depth: worst });
  }));
  return { near, meets };
};

describe("marks keep clear of poles, fences and gate frames", () => {
  for (const seed of [...SIX, ...SWEEP]) {
    it("seed " + seed + ": no mark's part is within 3 cm of a pole's foot, a fence or a gate frame", () => {
      const w = worldOf(seed), { solids } = fixtures(w), bad = [];
      const feet = markFootprints(w), poles = poleFootprints(w);
      for (const f of feet) {
        for (const p of poles) if (footGap(f, p) < 0.03) bad.push("pole at " + p.centre.x.toFixed(2) + "," + p.centre.z.toFixed(2) + " gap " + footGap(f, p).toFixed(3));
        for (const s of solids) if (footGap(f, s.f) < 0.03) bad.push(s.name + " gap " + footGap(f, s.f).toFixed(3));
      }
      expect(bad).toEqual([]);
    }, T);
  }
});

describe("the lanterns and the cable stand clear of the sites' frames", () => {
  for (const seed of [...SIX, ...SWEEP]) {
    it("seed " + seed + ": no lantern cage or arm meets a fence, gate frame, lintel or leaf's travel; no cable point is in a lintel or a leaf's travel", () => {
      const w = worldOf(seed), fx = fixtures(w), bad = [];
      const targets = [...fx.solids, ...fx.lintels, ...fx.leaves];
      for (const l of lanterns(w)) for (const t of targets) if (hit(l, t)) bad.push(l.name + " in " + t.name);
      for (const tier of ["high", "low"]) {
        const g = lineGeometry(w, tier);
        for (const [name, p] of [["cable", g.cable.positions], ...g.last.flatMap((l, i) => [["broken " + i, l.broken.positions], ["joined " + i, l.joined.positions]])]) {
          for (let i = 0; i < p.length; i += 3) for (const v of [...fx.lintels, ...fx.leaves]) if (inside([p[i], p[i + 1], p[i + 2]], v)) bad.push(tier + " " + name + " vertex " + i / 3 + " in " + v.name);
        }
      }
      expect(KNOWN[seed] ?? []).toEqual([...new Set(bad)].sort());
    }, T);
  }
});

/** What these found on the seeds that have any (named, for the project's ruling: nothing is changed for them here), by seed. */
const KNOWN = {};

describe("poles against walls", () => {
  it("no pole of the six seeds or the sweep stands with its centre within the pole's radius of a wall's line", () => {
    const bad = [];
    for (const seed of [...SIX, ...SWEEP]) for (const n of poleFacts(worldOf(seed)).near) bad.push(seed + ": " + n);
    expect(bad).toEqual([]);
  }, T);
  it("the poles whose foot only meets a fence's foot rail or a gate frame: pinned on the six seeds, bounded on the sweep", () => {
    const got = {};
    for (const seed of SIX) {
      const m = poleFacts(worldOf(seed)).meets;
      got[seed] = { count: m.length, worst: Math.round(Math.max(0, ...m.map((x) => x.depth)) * 1000) / 1000 };
    }
    expect(got).toEqual(MEETS);
    const sweep = SWEEP.map((s) => poleFacts(worldOf(s)).meets.length);
    expect(Math.max(...sweep)).toBeLessThanOrEqual(SWEEP_MAX);
  }, T);
});
/** No pole of these seeds stands with its foot on a fence's foot rail or a gate frame (the rules' pole keeps 3.3 or 4.2 m from a path, whose line keeps 3.56 m from a wall, and the foot rail's face is 0.185 m from the wall's line). */
const MEETS = { 1: { count: 0, worst: 0 }, 7: { count: 0, worst: 0 }, 13: { count: 0, worst: 0 }, 17: { count: 0, worst: 0 }, 29: { count: 0, worst: 0 }, 48: { count: 0, worst: 0 } };
const SWEEP_MAX = 0;

describe("the marks' counts", () => {
  it("per seed: drawn, moved, left, road", () => {
    const got = {};
    for (const seed of SIX) { const s = markStats(worldOf(seed)); got[seed] = s.drawn + "/" + s.moved + "/" + s.left + "/" + s.road; }
    expect(got).toEqual({ 1: "45/0/0/3", 7: "40/1/0/2", 13: "46/0/1/2", 17: "43/1/3/3", 29: "40/0/0/3", 48: "44/0/2/3" });
  }, T);
});
