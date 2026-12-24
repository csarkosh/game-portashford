import { describe, expect, it } from "vitest";
import { nightDigest } from "../../src/sim/ascent/digest";
import { keep, lanternsAt, makeNight, NIGHT, placesAt } from "../../src/sim/ascent/night";
import type { Kind, Leg, Night, NightInput } from "../../src/sim/ascent/types";
import { farJunction, grid, gridEndLamps, line, oneSide, shortHome, star, starLead, twoJunctions } from "./nightGrid";

const G = grid(7, 7, 50);
const seeds = (n: number): number[] => Array.from({ length: n }, (_, i) => 1000 + i * 7919);
const night = (inp: NightInput, seed: number): Night => {
  const n = makeNight(inp, seed);
  if (!n) throw new Error("no night");
  return n;
};
const dist = (ax: number, az: number, bx: number, bz: number): number => Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz));
const PINNED = [469597641, 3732573579, 1511292462];

/** The edge between two node indices, or -1. */
const edgeBetween = (inp: NightInput, p: number, q: number): number =>
  inp.edges.findIndex((e) => (e.a === p && e.b === q) || (e.a === q && e.b === p));
/** The edges a leg walks along: consecutive points that are both street nodes joined by an edge. */
function wayEdges(inp: NightInput, leg: Leg): number[] {
  const at = (x: number, z: number): number => inp.nodes.findIndex((n) => Math.abs(n.x - x) < 0.01 && Math.abs(n.z - z) < 0.01);
  const out: number[] = [];
  const pts = leg.way.pts;
  for (let i = 2; i < pts.length; i += 2) {
    const p = at(pts[i - 2]!, pts[i - 1]!);
    const q = at(pts[i]!, pts[i + 1]!);
    if (p >= 0 && q >= 0) {
      const e = edgeBetween(inp, p, q);
      if (e >= 0) out.push(e);
    }
  }
  return out;
}
const elen = (inp: NightInput, e: number): number => {
  const a = inp.nodes[inp.edges[e]!.a]!;
  const b = inp.nodes[inp.edges[e]!.b]!;
  return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z));
};
/** A small, independent shortest-path search over the edges not in `skip`. */
function dijkstra(inp: NightInput, skip: number[], src: number): { dist: number[]; prev: number[] } {
  const dist = inp.nodes.map(() => Infinity);
  const prev = inp.nodes.map(() => -1);
  const done = inp.nodes.map(() => false);
  dist[src] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < dist.length; i++) if (!done[i] && dist[i]! < Infinity && (u < 0 || dist[i]! < dist[u]!)) u = i;
    if (u < 0) break;
    done[u] = true;
    inp.edges.forEach((e, i) => {
      if (skip.includes(i) || (e.a !== u && e.b !== u)) return;
      const v = e.a === u ? e.b : e.a;
      if (dist[u]! + elen(inp, i) < dist[v]!) {
        dist[v] = dist[u]! + elen(inp, i);
        prev[v] = u;
      }
    });
  }
  return { dist, prev };
}
/** The length over which two polylines (x,z pairs) run along each other: collinear segments, summed. */
function overlap(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  for (let i = 2; i < a.length; i += 2) {
    const ax = a[i - 2]!, az = a[i - 1]!, bx = a[i]! - ax, bz = a[i + 1]! - az;
    const al = Math.sqrt(bx * bx + bz * bz);
    if (al < 1e-9) continue;
    for (let j = 2; j < b.length; j += 2) {
      const cx = b[j - 2]!, cz = b[j - 1]!, dx = b[j]! - cx, dz = b[j + 1]! - cz;
      // Both ends of b's segment must lie on a's line.
      const off1 = Math.abs((cx - ax) * bz - (cz - az) * bx) / al;
      const off2 = Math.abs((cx + dx - ax) * bz - (cz + dz - az) * bx) / al;
      if (off1 > 0.01 || off2 > 0.01) continue;
      const p1 = ((cx - ax) * bx + (cz - az) * bz) / al;
      const p2 = ((cx + dx - ax) * bx + (cz + dz - az) * bz) / al;
      const lo = Math.max(0, Math.min(p1, p2));
      const hi = Math.min(al, Math.max(p1, p2));
      if (hi > lo) sum += hi - lo;
    }
  }
  return sum;
}
const ends = (l: Leg): number[] => [l.way.pts[0]!, l.way.pts[1]!, l.way.pts[l.way.pts.length - 2]!, l.way.pts[l.way.pts.length - 1]!];

describe("the night generator", () => {
  it("same input and seed give the same night", () => {
    const a = night(G, 5);
    const b = night(G, 5);
    expect(a).toEqual(b);
    expect(nightDigest(a)).toBe(nightDigest(b));
  });

  it("another seed gives another digest", () => {
    const ds = seeds(10).map((s) => nightDigest(night(G, s)));
    const distinct = ds.filter((d, i) => ds.indexOf(d) === i).length;
    expect(distinct).toBeGreaterThanOrEqual(8);
  });

  it("the crossroads is a junction 60 to 320 m from the dock by street", () => {
    const d = dijkstra(G, [], G.dock.node);
    for (const s of seeds(10)) {
      const n = night(G, s);
      const edgesAt = G.edges.filter((e) => e.a === n.cross.node || e.b === n.cross.node).length;
      expect(edgesAt).toBeGreaterThanOrEqual(3);
      const total = 40 + d.dist[n.cross.node]!;
      expect(total).toBeGreaterThanOrEqual(60);
      expect(total).toBeLessThanOrEqual(320);
    }
  });

  it("each lantern is 60 to 150 m from the crossroads by street, each pair is 60 m apart, and each pair shares at most 40% of the shorter way", () => {
    for (const s of seeds(20)) {
      const n = night(G, s);
      const away = wayEdges(G, n.legs[0]!).concat(wayEdges(G, n.legs[7]!));
      const d = dijkstra(G, away, n.cross.node);
      const reach: number[] = [];
      const dd: number[] = [];
      for (const l of n.lanterns) {
        const ed = G.edges[l.edge]!;
        const len = elen(G, l.edge);
        const da = d.dist[ed.a]! + l.t * len;
        const db = d.dist[ed.b]! + (1 - l.t) * len;
        const dist = Math.min(da, db);
        expect(dist).toBeGreaterThanOrEqual(NIGHT.lanternNear - 1e-6);
        expect(dist).toBeLessThanOrEqual(NIGHT.lanternFar + 1e-6);
        expect(l.dist).toBeCloseTo(dist, 6);
        reach.push(da <= db ? ed.a : ed.b);
        dd.push(dist);
      }
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
        expect(dist(n.lanterns[i]!.x, n.lanterns[i]!.z, n.lanterns[j]!.x, n.lanterns[j]!.z)).toBeGreaterThanOrEqual(NIGHT.apart);
        // The shared way, measured on the legs' own points: the length where the two out legs run along each other.
        const li = n.legs[1 + 2 * i]!.way;
        const lj = n.legs[1 + 2 * j]!.way;
        expect(overlap(li.pts, lj.pts)).toBeLessThanOrEqual(0.4 * Math.min(li.length, lj.length) + 1e-6);
      }
    }
  });

  it("no lantern stands on the dock way or the road home", () => {
    for (const s of seeds(20)) {
      const n = night(G, s);
      const away = wayEdges(G, n.legs[0]!).concat(wayEdges(G, n.legs[7]!));
      expect(away.length).toBeGreaterThan(0);
      for (const l of n.lanterns) expect(away).not.toContain(l.edge);
    }
  });

  it("the road home uses no edge of the dock way", () => {
    for (const s of seeds(20)) {
      const n = night(G, s);
      const dock = wayEdges(G, n.legs[0]!);
      for (const e of wayEdges(G, n.legs[7]!)) expect(dock).not.toContain(e);
    }
  });

  it("no lantern within 15 m of the dock leg or the road home", () => {
    // Measured here, apart from the generator: the least distance from a point to any segment of a polyline.
    const toWay = (pts: readonly number[], x: number, z: number): number => {
      let best = Infinity;
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const ax = pts[i]!, az = pts[i + 1]!, dx = pts[i + 2]! - ax, dz = pts[i + 3]! - az;
        const l2 = dx * dx + dz * dz;
        const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
        best = Math.min(best, dist(ax + dx * t, az + dz * t, x, z));
      }
      return best;
    };
    let lanterns = 0;
    for (let s = 1; s <= 300; s++) {
      const n = night(G, s);
      for (const l of n.lanterns) {
        lanterns++;
        expect(toWay(n.legs[0]!.way.pts, l.x, l.z)).toBeGreaterThanOrEqual(NIGHT.lightClear);
        expect(toWay(n.legs[7]!.way.pts, l.x, l.z)).toBeGreaterThanOrEqual(NIGHT.lightClear);
      }
    }
    expect(lanterns).toBe(900);
  });

  // The grid, but the lead and the tail come in along streets, so the dock way and the road home are tempted to walk them again.
  const leadGrid = (): NightInput => ({ ...G, dock: { lead: [100, 225, 150, 225, 150, 200], node: 31, edges: [edgeBetween(G, 31, 38)] } });
  const tailGrid = (): NightInput => ({ ...G, home: { node: 45, tail: [150, 300, 150, 275], edges: [edgeBetween(G, 38, 45)] } });

  it("the dock leg never walks back over its lead's street", () => {
    const inp = leadGrid();
    expect(inp.dock.edges[0]).toBeGreaterThanOrEqual(0);
    let seen = 0;
    for (let s = 1; s <= 60; s++) {
      const n = makeNight(inp, s);
      if (!n) continue;
      seen++;
      const pts = n.legs[0]!.way.pts;
      const lead = inp.dock.lead;
      expect(overlap(lead, pts.slice(lead.length - 2))).toBe(0);
      expect(wayEdges(inp, n.legs[0]!)).not.toContain(inp.dock.edges[0]);
    }
    expect(seen).toBeGreaterThan(30);
  });

  it("the road home never walks its tail's street twice", () => {
    const inp = tailGrid();
    expect(inp.home.edges[0]).toBeGreaterThanOrEqual(0);
    let seen = 0;
    for (let s = 1; s <= 60; s++) {
      const n = makeNight(inp, s);
      if (!n) continue;
      seen++;
      const pts = n.legs[7]!.way.pts;
      const tail = inp.home.tail;
      expect(overlap(tail, pts.slice(0, pts.length - (tail.length - 2)))).toBe(0);
      expect(wayEdges(inp, n.legs[7]!)).not.toContain(inp.home.edges[0]);
    }
    expect(seen).toBeGreaterThan(30);
  });

  it("a crossroads that only the lead's own street reaches is no candidate", () => {
    // The lead runs along edge 0 to node 1; the only junction near is node 0, behind the lead's end. With the lead's street declared, no dock way reaches it but the one that doubles back.
    const nodes = [{ x: 0, z: 0 }, { x: 0, z: 100 }, { x: -150, z: 0 }, { x: 150, z: 0 }, { x: 0, z: -150 }, { x: 0, z: 400 }, { x: 100, z: -100 }];
    const edges = [{ a: 0, b: 1 }, { a: 0, b: 2 }, { a: 0, b: 3 }, { a: 0, b: 4 }, { a: 1, b: 5 }, { a: 5, b: 3 }, { a: 0, b: 6 }];
    const inp: NightInput = { nodes, edges, lamps: [], dock: { lead: [-30, 50, 0, 50, 0, 100], node: 1, edges: [0] }, home: { node: 5, tail: [0, 400, 0, 420], edges: [] } };
    for (let s = 1; s <= 10; s++) expect(makeNight(inp, s)).toBeNull();
    expect(makeNight({ ...inp, dock: { ...inp.dock, edges: [] } }, 1)).not.toBeNull();
  });

  it("no slot or dread within 15 m of a leg's end", () => {
    let slots = 0, dreads = 0;
    for (let s = 1; s <= 150; s++) {
      for (const l of night(G, s).legs) {
        for (const sl of l.slots) {
          slots++;
          expect(sl.path).toBeGreaterThanOrEqual(NIGHT.lightClear);
          expect(sl.path).toBeLessThanOrEqual(l.way.length - NIGHT.lightClear);
        }
        for (const d of l.dread) {
          dreads++;
          expect(d.path).toBeGreaterThanOrEqual(NIGHT.lightClear);
          expect(d.path).toBeLessThanOrEqual(l.way.length - NIGHT.lightClear);
        }
      }
    }
    expect(slots).toBeGreaterThan(500);
    expect(dreads).toBeGreaterThan(500);
  });

  it("one stream does not move another: without the dread stage, crossroads, lanterns, grounds and slots are the same", () => {
    let dreads = 0;
    for (let s = 1; s <= 40; s++) {
      const a = night(G, s);
      const b = makeNight(G, s, { skipDread: true })!;
      expect(b.cross).toEqual(a.cross);
      expect(b.lanterns).toEqual(a.lanterns);
      expect(b.prefs).toEqual(a.prefs);
      expect(b.legs.map((l) => l.ground)).toEqual(a.legs.map((l) => l.ground));
      expect(b.legs.map((l) => l.slots)).toEqual(a.legs.map((l) => l.slots));
      expect(b.legs.map((l) => l.way)).toEqual(a.legs.map((l) => l.way));
      for (const l of b.legs) expect(l.dread.length).toBe(0);
      for (const l of a.legs) dreads += l.dread.length;
    }
    expect(dreads).toBeGreaterThan(100);
  });

  it("a lamp is preferred: lanterns stand under lamps well above their share of the places", () => {
    let lamp = 0;
    let total = 0;
    let places = 0;
    let lampPlaces = 0;
    for (let sd = 1; sd <= 20; sd++) {
      const n = night(G, sd);
      for (const l of n.lanterns) {
        total++;
        if (l.lamp >= 0) lamp++;
      }
      for (const pl of placesAt(G, n.cross.node)!) {
        places++;
        if (pl.lamp >= 0) lampPlaces++;
      }
    }
    expect(lamp / total).toBeGreaterThan(lampPlaces / places + 0.2);
    const bare = grid(7, 7, 50, false);
    for (let sd = 1; sd <= 20; sd++) for (const l of night(bare, sd).lanterns) expect(l.lamp).toBe(-1);
  });

  it("the same town gives different crossroads over seeds", () => {
    const nodes = seeds(20).map((s) => night(G, s).cross.node);
    expect(nodes.filter((v, i) => nodes.indexOf(v) === i).length).toBeGreaterThanOrEqual(2);
  });

  it("dead-end streets give lanterns that are not loops", () => {
    for (const s of seeds(6)) {
      const n = night(star(), s);
      expect(n.arms).toBe(3);
      for (const l of n.lanterns) expect(l.loop).toBe(false);
    }
  });

  it("two lanterns never stand on one dead-end street", () => {
    let made = 0;
    for (let s = 1; s <= 200; s++) {
      const n = makeNight(star(), s);
      if (!n) continue;
      made++;
      const edges = n.lanterns.map((l) => l.edge);
      expect(edges.filter((e, i) => edges.indexOf(e) === i).length).toBe(3);
    }
    expect(made).toBeGreaterThan(100);
  });

  it("a lead that runs along a street keeps lanterns off it", () => {
    const net = starLead();
    let made = 0;
    for (let s = 1; s <= 100; s++) {
      const n = makeNight(net, s);
      if (!n) continue;
      made++;
      for (const l of n.lanterns) {
        expect(net.dock.edges).not.toContain(l.edge);
        expect(net.home.edges).not.toContain(l.edge);
      }
    }
    expect(made).toBeGreaterThan(50);
  });

  it("a lamp at a junction is not a place", () => {
    const net = gridEndLamps();
    for (let s = 1; s <= 40; s++) {
      const n = night(net, s);
      for (const l of n.lanterns) {
        if (l.lamp >= 0) {
          const lamp = net.lamps[l.lamp]!;
          expect(lamp.t).toBeGreaterThan(0);
          expect(lamp.t).toBeLessThan(1);
        }
        expect(l.t).toBeGreaterThan(0);
        expect(l.t).toBeLessThan(1);
      }
      for (const leg of n.legs) {
        expect(leg.way.length).toBeGreaterThan(0);
        for (let i = 2; i < leg.way.pts.length; i += 2) {
          expect(Math.abs(leg.way.pts[i]! - leg.way.pts[i - 2]!) + Math.abs(leg.way.pts[i + 1]! - leg.way.pts[i - 1]!)).toBeGreaterThan(0.001);
        }
      }
    }
  });

  it("every night has at least two arms, and a crossroads with one side street gives none", () => {
    for (let s = 1; s <= 100; s++) expect(night(G, s).arms).toBeGreaterThanOrEqual(2);
    for (let s = 1; s <= 200; s++) expect(makeNight(oneSide(), s)).toBeNull();
  });

  it("the lantern stream does not depend on the crossroads tried before", () => {
    const net = twoJunctions();
    expect(lanternsAt(net, 1, 1)).toBeNull();
    let seen = 0;
    for (let s = 1; s <= 40; s++) {
      const n = night(net, s);
      expect(n.cross.node).toBe(2);
      const direct = lanternsAt(net, s, 2)!;
      expect(n.lanterns.map((l) => [l.x, l.z, l.lamp, l.edge, l.t])).toEqual(direct.map((l) => [l.x, l.z, l.lamp, l.edge, l.t]));
      seen++;
    }
    expect(seen).toBe(40);
  });

  it("the crossroads cut keeps the first half, at least six", () => {
    expect([3, 6, 11, 12, 13, 20, 30].map(keep)).toEqual([3, 6, 6, 6, 6, 10, 15]);
  });

  it("a single street gives null", () => {
    expect(makeNight(line(), 3)).toBeNull();
  });

  it("a town whose only junction is 500 m from the dock gives null", () => {
    expect(makeNight(farJunction(), 3)).toBeNull();
  });

  it("every out leg ends at its lantern and every back leg ends at the crossroads", () => {
    for (const s of seeds(6)) {
      const n = night(G, s);
      for (let k = 0; k < 3; k++) {
        const out = n.legs.find((l) => l.id === `out${k}`)!;
        const back = n.legs.find((l) => l.id === `back${k}`)!;
        const lan = n.lanterns[k]!;
        const o = ends(out);
        const b = ends(back);
        expect(dist(o[2]!, o[3]!, lan.x, lan.z)).toBeLessThan(0.01);
        expect(dist(o[0]!, o[1]!, n.cross.x, n.cross.z)).toBeLessThan(0.01);
        expect(dist(b[0]!, b[1]!, lan.x, lan.z)).toBeLessThan(0.01);
        expect(dist(b[2]!, b[3]!, n.cross.x, n.cross.z)).toBeLessThan(0.01);
      }
    }
  });

  it("a ground lies inside its leg, 15 m from both ends, 25 to 70 m long", () => {
    let seen = 0;
    for (const s of seeds(10)) {
      for (const l of night(G, s).legs) {
        if (!l.ground) continue;
        seen++;
        expect(l.ground.from).toBeGreaterThanOrEqual(NIGHT.lightClear - 1e-9);
        expect(l.ground.to).toBeLessThanOrEqual(l.way.length - NIGHT.lightClear + 1e-9);
        const len = l.ground.to - l.ground.from;
        expect(len).toBeGreaterThanOrEqual(NIGHT.groundLeast - 1e-9);
        expect(len).toBeLessThanOrEqual(NIGHT.groundMax + 1e-9);
      }
    }
    expect(seen).toBeGreaterThan(10);
    expect(night(G, 1).legs[0]!.ground).toBeNull();
  });

  it("a short leg gets no ground", () => {
    let examined = 0;
    for (let sd = 1; sd <= 20; sd++) {
      const n = night(shortHome(), sd);
      for (const l of n.legs) {
        if (l.id === "dock" || l.way.length >= 55) continue;
        examined++;
        expect(l.ground).toBeNull();
      }
    }
    expect(examined).toBeGreaterThan(0);
  });

  it("slots never stand in a ground or within 15 m of an end", () => {
    let seen = 0;
    for (const s of seeds(10)) {
      for (const l of night(G, s).legs) {
        for (const sl of l.slots) {
          seen++;
          expect(sl.path).toBeGreaterThanOrEqual(NIGHT.slotEdge);
          expect(sl.path).toBeLessThanOrEqual(l.way.length - NIGHT.slotEdge);
          if (l.ground) expect(sl.path < l.ground.from || sl.path > l.ground.to).toBe(true);
        }
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it("the three areas' orders differ", () => {
    for (const s of seeds(10)) {
      const p = night(G, s).prefs;
      expect(p.length).toBe(3);
      expect(p[0]!.join()).not.toBe(p[1]!.join());
      expect(p[1]!.join()).not.toBe(p[2]!.join());
      expect(p[0]!.join()).not.toBe(p[2]!.join());
      for (const o of p) expect(o.length).toBe(10);
    }
  });

  it("kinds at lit 0 are only watch, duck, wave", () => {
    const ok: Kind[] = ["watch", "duck", "wave"];
    for (const s of seeds(10)) {
      for (const l of night(G, s).legs) {
        for (const sl of l.slots) {
          if (l.id === "home") continue;
          expect(ok).toContain(sl.kinds[0]);
          if (l.id === "dock") expect(sl.kinds.length).toBe(1);
          else expect(sl.kinds.length).toBe(3);
        }
      }
    }
  });

  it("the home leg may hold cross and the others never do", () => {
    let home = 0;
    for (const s of seeds(30)) {
      for (const l of night(G, s).legs) {
        for (const sl of l.slots) {
          if (l.id === "home") {
            expect(sl.kinds.length).toBe(1);
            if (sl.kinds[0] === "cross") home++;
          } else expect(sl.kinds).not.toContain("cross");
        }
      }
    }
    expect(home).toBeGreaterThan(0);
  });

  it("a way back along a second street is marked a loop", () => {
    let loops = 0;
    for (const s of seeds(30)) for (const l of night(G, s).lanterns) if (l.loop) loops++;
    expect(loops).toBeGreaterThan(0);
  });

  it("kinds at lit 1 are only watch, duck, wave, search, follow, shadow, and at lit 2 never cross", () => {
    const ok: Kind[] = ["watch", "duck", "wave", "search", "follow", "shadow"];
    for (const s of seeds(10)) {
      for (const l of night(G, s).legs) {
        if (l.id === "dock" || l.id === "home") continue;
        for (const sl of l.slots) {
          expect(ok).toContain(sl.kinds[1]);
          expect(sl.kinds[2]).not.toBe("cross");
        }
      }
    }
  });

  it("dock slots follow lantern 0's order and home slots lantern 2's", () => {
    let seen = 0;
    for (const s of seeds(10)) {
      const n = night(G, s);
      const lit0: Kind[] = ["watch", "duck", "wave"];
      const dockOrder = n.prefs[0]!.filter((k) => lit0.includes(k));
      n.legs[0]!.slots.forEach((sl, i) => {
        seen++;
        expect(sl.kinds).toEqual([dockOrder[i % 3]]);
      });
      n.legs[7]!.slots.forEach((sl, i) => {
        seen++;
        expect(sl.kinds).toEqual([n.prefs[2]![i % 10]]);
      });
    }
    expect(seen).toBeGreaterThan(10);
  });

  it("the ground stream is its own: another seed gives other grounds", () => {
    const a = night(G, 11).legs.map((l) => JSON.stringify(l.ground));
    const b = night(G, 12).legs.map((l) => JSON.stringify(l.ground));
    expect(a.some((g, i) => g !== b[i])).toBe(true);
  });

  // Raise NIGHT_GEN and re-pin when the same input gives another night.
  it("pins the 7x7 grid's digests at seeds 1, 2, 3", () => {
    expect([1, 2, 3].map((s) => nightDigest(night(G, s)))).toEqual(PINNED);
  });

  it("the legs add up and dread stays out of grounds", () => {
    const n = night(G, 9);
    expect(n.legs.map((l) => l.id)).toEqual(["dock", "out0", "back0", "out1", "back1", "out2", "back2", "home"]);
    let sum = 0;
    for (const l of n.legs) {
      sum += l.way.length;
      if (l.id === "dock") expect(l.dread.length).toBe(0);
      for (const d of l.dread) {
        expect(d.path).toBeGreaterThan(0);
        expect(d.path).toBeLessThan(l.way.length);
        if (l.ground) expect(d.path < l.ground.from || d.path > l.ground.to).toBe(true);
      }
    }
    expect(n.length).toBeCloseTo(sum, 6);
  });

  it("the digest changes when NIGHT_GEN would", () => {
    const n = night(G, 4);
    expect(nightDigest({ ...n, version: n.version + 1 })).not.toBe(nightDigest(n));
  });
});
