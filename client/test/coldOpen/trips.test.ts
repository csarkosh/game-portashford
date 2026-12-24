import { describe, expect, it } from "vitest";
import { makeNight } from "../../src/sim/ascent/night";
import type { Leg, Night } from "../../src/sim/ascent/types";
import { candidates, choose, routePoints, tripsFor, type Trip } from "../../src/game/coldOpen/trips";
import { grid } from "../ascent/nightGrid";

const G = grid(7, 7, 50);
const ident = (p: readonly number[]): readonly number[] => p;
const night = (seed: number): Night => {
  const n = makeNight(G, seed);
  if (!n) throw new Error("no night");
  return n;
};
const d = (ax: number, az: number, bx: number, bz: number): number => Math.hypot(ax - bx, az - bz);
const pointAt = (t: Trip, path: number): { x: number; z: number } => {
  const i = t.route.findIndex((r) => r.path >= path);
  return t.route[i]!;
};
/** A hand-built night: a made one with some legs replaced (the way, lanterns and cross stay the made night's). */
const withLegs = (n: Night, change: (l: Leg) => Leg): Night => ({ ...n, legs: n.legs.map(change) });
const byId = (trips: Trip[], id: Trip["id"]): Trip => trips.find((t) => t.id === id)!;

describe("tripsFor", () => {
  const n = night(1);
  const trips = tripsFor(n, ident);

  it("makes the dock, three lantern trips and the road home, in order", () => {
    expect(trips.map((t) => t.id)).toEqual(["dock", 0, 1, 2, "home"]);
  });

  it("a lantern trip starts and ends at the crossroads and passes its lantern at turn", () => {
    for (const K of [0, 1, 2] as const) {
      const t = byId(trips, K);
      const L = n.lanterns[K];
      expect(d(t.route[0]!.x, t.route[0]!.z, n.cross.x, n.cross.z)).toBeLessThan(0.01);
      const e = t.route.at(-1)!;
      expect(d(e.x, e.z, n.cross.x, n.cross.z)).toBeLessThan(0.01);
      const p = pointAt(t, t.turn);
      expect(d(p.x, p.z, L.x, L.z)).toBeLessThan(4);
      expect(t.turn).toBeCloseTo(n.legs.find((l) => l.id === `out${K}`)!.way.length, 6);
      expect(t.length).toBeCloseTo(t.turn + n.legs.find((l) => l.id === `back${K}`)!.way.length, 6);
      expect(t.loop).toBe(L.loop);
      expect(t.lights[0]!.lantern).toBe(K);
      expect(t.lights[0]!.path).toBeCloseTo(t.turn, 6);
      expect(t.lights.at(-1)!.lantern).toBeUndefined();
      expect(t.lights.at(-1)!.path).toBeCloseTo(t.length, 6);
    }
  });

  it("the dock trip has the crossroads at its end, the home trip no light", () => {
    const dock = byId(trips, "dock"), home = byId(trips, "home");
    expect(dock.lights).toHaveLength(1);
    expect(dock.lights[0]!.path).toBeCloseTo(dock.length, 6);
    expect(dock.turn).toBe(-1);
    expect(dock.slots.every((s) => s.part === "dock" && s.kinds.length === 1)).toBe(true);
    expect(home.lights).toHaveLength(0);
    expect(home.slots.every((s) => s.part === "home")).toBe(true);
  });

  it("route points are at most 4 m apart", () => {
    for (const t of trips) for (let i = 1; i < t.route.length; i++) expect(t.route[i]!.path - t.route[i - 1]!.path).toBeLessThanOrEqual(4 + 1e-9);
  });

  it("a lantern placed on another's way appears in that trip's lights, in route order", () => {
    const t0 = byId(trips, 0);
    // Hand-built: lantern 2 moved onto trip 0's way, 40 m along it (well inside the out leg).
    const spot = t0.route.find((r) => r.path >= 40)!;
    const moved: Night = { ...n, lanterns: [n.lanterns[0], n.lanterns[1], { ...n.lanterns[2], x: spot.x, z: spot.z }] };
    const t = byId(tripsFor(moved, ident), 0);
    const mid = t.lights.filter((l) => l.lantern === 2);
    expect(mid).toHaveLength(1);
    expect(mid[0]!.path).toBeCloseTo(spot.path, 0);
    expect(t.lights.map((l) => l.path)).toEqual([...t.lights.map((l) => l.path)].sort((a, b) => a - b));
    expect(t.lights.map((l) => l.lantern)).toEqual([2, 0, undefined]);
    // 10 m from the leg's start is not enough (ruling 1: more than 12 m from both ends).
    const near = pointAt(t0, 8);
    const edge = byId(tripsFor({ ...n, lanterns: [n.lanterns[0], n.lanterns[1], { ...n.lanterns[2], x: near.x, z: near.z }] }, ident), 0);
    expect(edge.lights.some((l) => l.lantern === 2)).toBe(false);
  });

  it("two lanterns down one street share the start, with equal slots before it", () => {
    // seed 1: trips 0 and 1 go down the same street (a hand-built night gives both legs slots to compare).
    const a = byId(trips, 0), b = byId(trips, 1);
    expect(a.shared).toBe(0);
    // Measured here, independently: the routes stay within 1.5 m of each other, point for point, as far as this.
    let measured = 0;
    for (let q = 0.5; q <= Math.min(a.length, b.length); q += 0.5) {
      const pa = a.route.find((r) => r.path >= q)!, pb = b.route.find((r) => r.path >= q)!;
      if (d(pa.x, pa.z, pb.x, pb.z) > 2.5) break;
      measured = q;
    }
    expect(measured).toBeGreaterThan(40);
    expect(Math.abs(b.shared - measured)).toBeLessThan(6);
    const hand = withLegs(n, (l) => (l.id === "out0" || l.id === "out1" ? { ...l, ground: null, slots: [{ path: 20, kinds: [l.id === "out0" ? "watch" : "crowd", "duck", "crawl"] }, { path: 30, kinds: ["search", "wave", "follow"] }] } : l));
    const [, h0, h1] = tripsFor(hand, ident);
    const sh = h1!.shared;
    const before = (t: Trip): { path: number; kinds: unknown }[] => t.slots.filter((s) => s.path < sh).map((s) => ({ path: s.path, kinds: s.kinds }));
    expect(before(h1!).length).toBeGreaterThan(0);
    expect(before(h1!)).toEqual(before(h0!));
    expect(h1!.slots.find((s) => s.path === 20)!.kinds[0]).toBe("watch");
  });

  it("a ground that straddles the shared end is gone from both trips", () => {
    const probe = tripsFor(n, ident);
    const sh = byId(probe, 1).shared;
    const hand = withLegs(n, (l) =>
      l.id === "out0" ? { ...l, ground: { from: sh - 10, to: sh + 10 } }
      : l.id === "out1" ? { ...l, ground: { from: sh - 20, to: sh + 5 } }
      : l.id === "out2" ? { ...l, ground: { from: 70, to: 90 } } : l);
    const t = tripsFor(hand, ident);
    expect(byId(t, 0).grounds.filter((g) => g.part === "out")).toHaveLength(0);
    expect(byId(t, 1).grounds.filter((g) => g.part === "out")).toHaveLength(0);
    expect(byId(t, 2).grounds.some((g) => g.part === "out")).toBe(true);
  });

  it("streets that part at once share nothing and keep their own slots", () => {
    const t2 = byId(trips, 2);
    expect(t2.shared).toBe(0);
    const hand = withLegs(n, (l) => (l.id === "out0" || l.id === "out1" || l.id === "out2" ? { ...l, ground: null, slots: [{ path: 14, kinds: [l.id === "out2" ? "crowd" : "watch", "duck", "crawl"] }] } : l));
    const h2 = byId(tripsFor(hand, ident), 2);
    expect(h2.shared).toBe(0);
    expect(h2.slots.find((s) => s.part === "out" && s.path === 14)!.kinds[0]).toBe("crowd");
  });

  it("B's own ground that overlaps one copied from A on the shared start is dropped", () => {
    const sh = byId(trips, 1).shared;
    const hand = withLegs(n, (l) =>
      l.id === "out0" ? { ...l, ground: { from: sh + 5, to: sh + 30 } }
      : l.id === "out1" ? { ...l, ground: { from: sh + 16, to: sh + 25 } } : l);
    const g = byId(tripsFor(hand, ident), 1).grounds.filter((x) => x.part === "out");
    expect(g).toHaveLength(1);
    expect(g[0]!.from).toBeCloseTo(sh + 5, 6);
  });

  it("joins the back way at the out way's end when walk leaves a gap, with no bridge", () => {
    const back1 = n.legs.find((l) => l.id === "back1")!.way.pts;
    const nudge = (pts: readonly number[]): readonly number[] => (pts === back1 ? [pts[0]! + 0.3, ...pts.slice(1)] : pts);
    const polyLen = (p: readonly number[]): number => { let t = 0; for (let i = 2; i < p.length; i += 2) t += d(p[i]!, p[i + 1]!, p[i - 2]!, p[i - 1]!); return t; };
    const t = byId(tripsFor(n, nudge), 1);
    const out = n.legs.find((l) => l.id === "out1")!.way.pts;
    expect(Math.abs(t.length - (polyLen(out) + polyLen(nudge(back1))))).toBeLessThan(0.01);
    expect(t.turn).toBeCloseTo(polyLen(out), 6);
  });

  it("scales a leg's distances by its walked length over the night's", () => {
    const hand = withLegs(n, (l) => (l.id === "out2" ? { ...l, ground: null, slots: [{ path: 40, kinds: ["watch", "duck", "crawl"] }] } : l.id === "back2" ? { ...l, ground: null } : l));
    const out1 = hand.legs.find((l) => l.id === "out2")!.way.pts;
    const walk = (pts: readonly number[]): readonly number[] => {
      if (pts !== out1) return pts;
      const q = [...pts];
      for (let i = 0; i < q.length; i += 2) { q[i] = pts[0]! + (pts[i]! - pts[0]!) * 1.1; q[i + 1] = pts[1]! + (pts[i + 1]! - pts[1]!) * 1.1; }
      return q;
    };
    const base = byId(tripsFor(hand, ident), 2), long = byId(tripsFor(hand, walk), 2);
    expect(long.turn).toBeCloseTo(base.turn * 1.1, 6);
    expect(base.slots.find((s) => s.part === "out" && s.path === 40)).toBeDefined();
    expect(long.slots.find((s) => s.part === "out" && Math.abs(s.path - 44) < 1e-6)).toBeDefined();
    // The back leg starts where the longer out leg ends (offset B3).
    const backBase = base.slots.filter((s) => s.part === "back"), backLong = long.slots.filter((s) => s.part === "back");
    expect(backLong.length).toBe(backBase.length);
    backBase.forEach((s, i) => expect(backLong[i]!.path - s.path).toBeCloseTo(base.turn * 0.1, 6));
  });

  it("drops a slot inside its trip's ground or within 12 m of a light", () => {
    const hand = withLegs(n, (l) => (l.id === "out2" ? { ...l, ground: { from: 50, to: 70 }, slots: [{ path: 60, kinds: ["watch", "duck", "crawl"] }, { path: 40, kinds: ["watch", "duck", "crawl"] }, { path: l.way.length - 5, kinds: ["watch", "duck", "crawl"] }] } : l));
    const t = byId(tripsFor(hand, ident), 2);
    const outs = t.slots.filter((s) => s.part === "out").map((s) => s.path);
    expect(outs).toContain(40);
    expect(outs).not.toContain(60);
    expect(outs.some((p) => Math.abs(p - t.turn) < 12)).toBe(false);
  });

  it("over seeds 1 to 200, with a slot set inside a ground on every out leg: none survives", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const made = makeNight(G, seed);
      if (!made) continue;
      const hand = withLegs(made, (l) => (l.id.startsWith("out") ? { ...l, ground: { from: 40, to: 60 }, slots: [{ path: 50, kinds: ["watch", "duck", "crawl"] }, { path: 80, kinds: ["watch", "duck", "crawl"] }] } : l));
      for (const t of tripsFor(hand, ident)) {
        for (const s of t.slots) for (const g of t.grounds) expect(s.path >= g.from && s.path <= g.to).toBe(false);
      }
    }
  });

  it("over seeds 1 to 200: lights rise, no slot lies in a ground, turn meets the lantern's light", () => {
    let nights = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const made = makeNight(G, seed);
      if (!made) continue;
      nights++;
      for (const t of tripsFor(made, ident)) {
        for (let i = 1; i < t.lights.length; i++) expect(t.lights[i]!.path).toBeGreaterThanOrEqual(t.lights[i - 1]!.path);
        for (const s of t.slots) for (const g of t.grounds) expect(s.path >= g.from && s.path <= g.to).toBe(false);
        if (typeof t.id === "number") {
          const own = t.lights.find((l) => l.lantern === t.id)!;
          expect(Math.abs(t.turn - own.path)).toBeLessThan(0.01);
        }
      }
    }
    expect(nights).toBeGreaterThan(100);
  });
});

describe("candidates", () => {
  const trips = tripsFor(night(1), ident);
  it("gives three, two, one lantern trips, then home", () => {
    expect(candidates(trips, [false, false, false]).map((t) => t.id)).toEqual([0, 1, 2]);
    expect(candidates(trips, [false, true, false]).map((t) => t.id)).toEqual([0, 2]);
    expect(candidates(trips, [true, true, false]).map((t) => t.id)).toEqual([2]);
    expect(candidates(trips, [true, true, true]).map((t) => t.id)).toEqual(["home"]);
  });
});

describe("choose", () => {
  const trips = tripsFor(night(1), ident);
  const all = candidates(trips, [false, false, false]);
  const [t0, t1, t2] = all as [Trip, Trip, Trip];
  it("is null at the crossroads when none is held", () => {
    expect(choose(all, t0.route[0]!, null, 6)).toBeNull();
  });
  it("picks the nearer street's trip 10 m out", () => {
    expect(choose(all, pointAt(t2, 12), null, 6)).toBe(t2);
  });
  it("keeps the held trip on the shared start", () => {
    const p = pointAt(t1, 12);
    expect(choose(all, p, t1, 6)).toBe(t1);
    expect(choose(all, p, t0, 6)).toBe(t0);
  });
  it("switches after the streets part", () => {
    expect(t1.shared).toBeGreaterThan(8);
    expect(choose(all, pointAt(t1, t1.shared + 8), t0, 6)).toBe(t1);
  });
  it("with nothing held, 30 m down the shared street the lower-numbered trip wins; 10 m past the parting, B's own street", () => {
    expect(t1.shared).toBeGreaterThan(40);
    expect(choose(all, pointAt(t1, 30), null, 6)).toBe(t0);
    expect(choose(all, pointAt(t1, t1.shared + 10), null, 6)).toBe(t1);
  });
  it("is null when no candidate is within 8 m", () => {
    expect(choose(all, { x: 5000, z: 5000 }, t0, 6)).toBeNull();
  });
});

describe("routePoints", () => {
  it("steps at most 4 m and sums the length", () => {
    const r = routePoints([0, 0, 10, 0, 10, 3]);
    expect(r.at(-1)!.path).toBeCloseTo(13, 9);
    expect(r).toHaveLength(1 + 3 + 1);
  });
});
