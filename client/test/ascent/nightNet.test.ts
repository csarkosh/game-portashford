import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { netFor, nightFor } from "../../src/ascent/nightNet.js";
import { nightDigest } from "../../src/sim/ascent/digest";
import { NIGHT_LONGEST, NIGHT_TRIES, playableNight, proveNight, shapeFaults } from "../../src/ascent/nightProof.js";

// night23 and night26 give no night under the generator of 01cee58a (all five layouts null); night15 is the town that must give one.
describe.each(["night23", "night26", "night15"])("the net and the night of %s", (token) => {
  const seed = seedFromToken(token);

  it("reads the same input twice, in centimetres", () => {
    const a = netFor(seed);
    const b = netFor(seed);
    expect(a).not.toBeNull();
    expect(b).toEqual(a);
    const cm = (v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
    for (const n of a!.nodes) { expect(cm(n.x)).toBe(true); expect(cm(n.z)).toBe(true); }
    for (const l of a!.lamps) { expect(cm(l.x)).toBe(true); expect(cm(l.z)).toBe(true); expect(l.edge).toBeLessThan(a!.edges.length); }
    for (const v of [...a!.dock.lead, ...a!.home.tail]) expect(cm(v)).toBe(true);
  }, timeLimit(300_000));

  it("starts at a real street node and ends at one", () => {
    const net = netFor(seed)!;
    expect(net.nodes[net.dock.node]).toBeDefined();
    expect(net.nodes[net.home.node]).toBeDefined();
    const l = net.dock.lead;
    expect([l.at(-2), l.at(-1)]).toEqual([net.nodes[net.dock.node]!.x, net.nodes[net.dock.node]!.z]);
    expect([net.home.tail[0], net.home.tail[1]]).toEqual([net.nodes[net.home.node]!.x, net.nodes[net.home.node]!.z]);
  }, timeLimit(300_000));

  it("makes a night for some layout of 0..4, and proves it with plain faults", () => {
    let made = 0;
    for (let layout = 0; layout < 5; layout++) {
      const night = nightFor(seed, layout);
      expect(nightFor(seed, layout)).toBe(night);
      if (!night) continue;
      made++;
      const proof = proveNight(seed, night);
      expect(proof.ok).toBe(proof.faults.length === 0);
      for (const f of proof.faults) expect(typeof f).toBe("string");
      expect(proof.arms).toBe(night.arms);
      expect(proof.length).toBeCloseTo(night.length, 6);
    }
    if (token === "night15") expect(made).toBeGreaterThan(0);
  }, timeLimit(600_000));

});

describe("the faults a night's own shape shows", () => {
  const way = (id: string, pts: number[]) => ({ id, way: { pts, length: Math.hypot(pts.at(-2)! - pts[0]!, pts.at(-1)! - pts[1]!) }, ground: null, slots: [], dread: [] });
  const lantern = (x: number, z: number) => ({ x, z, lamp: -1, edge: 0, t: 0.5, arm: 0, dist: 100, loop: false });
  const night = (lanterns: ReturnType<typeof lantern>[], legs: ReturnType<typeof way>[]) => ({ lanterns, legs }) as never;
  const legs = [way("dock", [0, 0, 0, 100]), way("home", [200, 0, 200, 100])];

  it("is silent for lanterns well away from both legs", () => {
    expect(shapeFaults(night([lantern(100, 50), lantern(100, 80), lantern(100, 20)], legs))).toEqual([]);
  });
  it("names a lantern within 15 m of the dock leg or the road home", () => {
    const f = shapeFaults(night([lantern(10, 50), lantern(100, 50), lantern(190, 99)], legs));
    expect(f).toEqual(["lantern 0 stands within 15 m of the dock leg", "lantern 2 stands within 15 m of the home leg"]);
  });
  it("names a leg with no length and one with two equal points", () => {
    const f = shapeFaults(night([], [way("dock", [5, 5, 5, 5]), way("home", [0, 0, 3, 3, 3, 3, 9, 9])]));
    expect(f.some(m => m.startsWith("dock: the leg has no length"))).toBe(true);
    expect(f.some(m => m.startsWith("home: two equal consecutive points"))).toBe(true);
  });
});

// night197's lead and tail both run along a street, so both lists are filled (night005's are empty and would pass any test).
describe("the streets of the dock's lead and home's tail (night197)", () => {
  const seed = seedFromToken("night197");
  /** Samples every metre along a polyline that lie within 2 m of an edge's segment: measured here, apart from the reader. */
  const near = (net: NonNullable<ReturnType<typeof netFor>>, pts: readonly number[], e: number): number => {
    const a = net.nodes[net.edges[e]!.a]!, b = net.nodes[net.edges[e]!.b]!;
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
    let count = 0;
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const sx = pts[i + 2]! - pts[i]!, sz = pts[i + 3]! - pts[i + 1]!;
      const n = Math.max(1, Math.floor(Math.hypot(sx, sz)));
      for (let k = 0; k < n; k++) {
        const x = pts[i]! + (sx * k) / n, z = pts[i + 1]! + (sz * k) / n;
        const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / l2));
        if (Math.hypot(a.x + dx * t - x, a.z + dz * t - z) <= 2) count++;
      }
    }
    return count;
  };
  it("names real edges that the lead and the tail run along, each once, in order", () => {
    const net = netFor(seed)!;
    expect(net.dock.edges.length).toBeGreaterThan(0);
    expect(net.home.edges.length).toBeGreaterThan(0);
    for (const [list, pts] of [[net.dock.edges, net.dock.lead], [net.home.edges, net.home.tail]] as const) {
      expect([...list]).toEqual([...new Set(list)].sort((x, y) => x - y));
      for (const e of list) {
        expect(net.edges[e]).toBeDefined();
        expect(near(net, pts, e)).toBeGreaterThanOrEqual(3);
      }
    }
  }, timeLimit(300_000));
});

describe("a real town's night, and the night a run plays (night005)", () => {
  const seed = seedFromToken("night005");
  it("is pinned: the same net and generator give the same night", () => {
    // A change here means the town's net or the generator changed: raise NET_GEN or NIGHT_GEN and re-screen the towns.
    expect(nightDigest(nightFor(seed, 0)!)).toBe(3074912007);
  }, timeLimit(300_000));

  it("plays a proved night of at most 1600 m at run numbers 0 and 4294967295", () => {
    expect(NIGHT_LONGEST).toBe(1600);
    for (const run of [0, 4294967295]) {
      const got = playableNight(seed, run);
      expect(got).not.toBeNull();
      expect(got!.proof.ok).toBe(true);
      expect(got!.night.length).toBeLessThanOrEqual(NIGHT_LONGEST);
      expect(proveNight(seed, got!.night).ok).toBe(true);
      const behind = (got!.layout - run) >>> 0;
      expect(behind).toBeLessThan(NIGHT_TRIES);
      expect(got!.night).toBe(nightFor(seed, got!.layout));
    }
  }, timeLimit(300_000));

  it("wraps past 4294967295 as an unsigned number", () => {
    const got = playableNight(seed, 4294967295 + 1);
    expect(got).toEqual(playableNight(seed, 0));
  }, timeLimit(300_000));
});
