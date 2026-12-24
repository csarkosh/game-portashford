import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { GATE_HALF, segDist } from "../../../client/src/wood/world/geom.ts";
import { constrain, onGround, wallSegments } from "../../../client/src/wood/world/walk.ts";
import { BODY_R } from "../../../client/src/wood/world/step.ts";
import { GROUND_Y } from "../../../client/src/game/redhunt/redWorld.ts";
import { EYE_CLEAR, footGap, gap, standsNear } from "../../../client/src/game/redhunt/clearance.ts";
import { edgeLine } from "../../../client/src/game/redhunt/siteFrame.ts";
import { FENCE_PINS } from "./fencePins.mjs";
import { FENCE, FOOT, POST, fenceBars, fenceFootprints, fenceGeometry, fencePosts, fencePostsLeft, fenceRuns, postsFor, railBoxes } from "../../../client/src/game/redhunt/fence.ts";

const SEEDS = [1, 7, 13, 17, 29, 48];
const T = 120000;
const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};
const geos = new Map();
const geoOf = (seed, i, tier) => {
  const key = seed + ":" + i + tier;
  if (!geos.has(key)) geos.set(key, fenceGeometry(worldOf(seed), worldOf(seed).areas[i], tier));
  return geos.get(key);
};
const BUDGET = { high: 70000, low: 30000 };
const len = (r) => Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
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

describe("the table", () => {
  it("holds survey A1's perimeter pieces", () => {
    expect(FOOT).toEqual({ across: 0.37, high: 0.54, y: 0.17 });
    expect(POST.across).toBe(0.35);
    expect(POST.high).toBe(2.19);
    expect(FENCE.mill.spacing).toBe(0.24);
    expect(FENCE.mill.board).toEqual({ across: 0.073, base: 1.45, spread: 0.46, roll: 0.012, gap: 0.015 });
    expect(FENCE.well.bar).toEqual({ every: 4, r: 0.07, from: 0.3, to: 1.44, collar: { r: 0.097, from: 1.25, to: 1.4 } });
    expect(FENCE.lodge.rod).toEqual({ r: 0.026, from: 0.38, base: 1.55, spread: 0.21, spike: { r: 0.063, high: 0.19 } });
  });
});

describe("the runs", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": they cover the rules' wall and nothing else: no gap, no open edge", () => {
      const w = worldOf(seed);
      const segs = wallSegments(w).filter((s) => s.kind === 0);
      const runs = w.areas.flatMap((a) => fenceRuns(a));
      const rules = segs.reduce((n, s) => n + Math.hypot(s.bx - s.ax, s.bz - s.az), 0);
      expect(Math.abs(runs.reduce((n, r) => n + len(r), 0) - rules)).toBeLessThan(1e-6);
      const bad = [];
      for (const s of segs) {
        const m = { x: (s.ax + s.bx) / 2, z: (s.az + s.bz) / 2 };
        if (!runs.some((r) => segDist(m, r.a, r.b) < 1e-6)) bad.push("no run at " + m.x + "," + m.z);
      }
      expect(bad).toEqual([]);
      for (const area of w.areas) {
        const mine = fenceRuns(area);
        const gaps = [], opens = [];
        for (const e of sidesOf(area)) {
          const l = edgeLine(area, e.ci, e.side);
          const m = { x: (l.a.x + l.b.x) / 2, z: (l.a.z + l.b.z) / 2 };
          if (e.kind === "open" && e.nb >= 0) opens.push(m);
          else if (e.kind !== "wall" && e.kind !== "open") gaps.push(m);
        }
        expect(gaps.length).toBeGreaterThan(0);
        for (const m of gaps) for (const r of mine) expect(segDist(m, r.a, r.b)).toBeGreaterThan(GATE_HALF - 1e-6);
        for (const m of opens) for (const r of mine) expect(segDist(m, r.a, r.b)).toBeGreaterThan(2.9);
        for (const r of mine) {
          // an end beside a gateway has no post of the fence's own (the gate's frame stands there): exactly the ends within a gateway's reach (the end point, 1.2 m from its middle)
          const gateEnd = (p) => gaps.some((m) => Math.abs(Math.hypot(p.x - m.x, p.z - m.z) - GATE_HALF) < 1e-6);
          expect(r.ends).toEqual([!gateEnd(r.a), !gateEnd(r.b)]);
          expect(Math.hypot(r.out.x, r.out.z)).toBeCloseTo(1, 9);
        }
        // no two runs overlap or touch end to end on one line (they were merged)
        for (let i = 0; i < mine.length; i++)
          for (let j = i + 1; j < mine.length; j++) {
            const a = mine[i], b = mine[j];
            const par = Math.abs((a.b.x - a.a.x) * (b.b.z - b.a.z) - (a.b.z - a.a.z) * (b.b.x - b.a.x)) < 1e-6 * len(a) * len(b);
            if (!par) continue;
            const d = Math.min(segDist(a.a, b.a, b.b), segDist(a.b, b.a, b.b), segDist(b.a, a.a, a.b), segDist(b.b, a.a, a.b));
            expect(d).toBeGreaterThan(1e-3);
          }
      }
    }, T);

    it("seed " + seed + ": no run comes within 0.5 m of a pole", () => {
      const w = worldOf(seed);
      const bad = [];
      for (const area of w.areas)
        for (const r of fenceRuns(area)) for (const run of w.poles) for (const p of run) if (segDist(p, r.a, r.b) < 0.5) bad.push(area.index + " " + segDist(p, r.a, r.b));
      expect(bad).toEqual([]);
    }, T);

    it("seed " + seed + ": a post stands at every end of a run that has one (not beside a gateway), once, and no two are within 0.2 m", () => {
      const w = worldOf(seed);
      for (const area of w.areas) {
        const posts = fencePosts(area);
        for (let i = 0; i < posts.length; i++)
          for (let j = i + 1; j < posts.length; j++) expect(Math.hypot(posts[i].at.x - posts[j].at.x, posts[i].at.z - posts[j].at.z)).toBeGreaterThan(0.2);
        for (const r of fenceRuns(area)) [r.a, r.b].forEach((p, e) => {
          // an end that keeps a post has exactly one within 0.2 m; a gateway end is a run's end only (no other wall meets it), and no post of the fence's stands within the wider 0.5 m of it
          const within = (m) => posts.filter((q) => Math.hypot(q.at.x - p.x, q.at.z - p.z) < m).length;
          expect(within(r.ends[e] ? 0.2 : 0.5)).toBe(r.ends[e] ? 1 : 0);
        });
      }
    }, T);
  }

  it("both a barred site (a locked entrance) and an open one are among the six seeds", () => {
    let barred = 0, open = 0;
    for (const seed of SEEDS)
      for (const area of worldOf(seed).areas) {
        const entrance = area.layout.cells[area.layout.main[0]].edges[2];
        if (entrance === "locked") barred++;
        else if (entrance === "entrance") open++;
      }
    expect(barred).toBeGreaterThan(0);
    expect(open).toBeGreaterThan(0);
  }, T);
});

describe("the uprights", () => {
  it("a board's height is 1.45 to 1.91, a rod's 1.55 to 1.76, a well post's 1.44, and the heights differ by the seed", () => {
    const heights = [];
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      const hs = [];
      for (const area of w.areas) {
        const bars = fenceBars(w, area, "high");
        expect(bars.length).toBeGreaterThan(0);
        for (const b of bars) {
          if (area.theme === "mill") { expect(b.height).toBeGreaterThanOrEqual(1.45); expect(b.height).toBeLessThanOrEqual(1.91); }
          else if (area.theme === "lodge") { expect(b.height).toBeGreaterThanOrEqual(1.55); expect(b.height).toBeLessThanOrEqual(1.76); }
          else expect(b.height).toBe(1.44);
        }
        hs.push(bars.slice(0, 8).map((b) => b.height.toFixed(4)).join());
      }
      heights.push(hs.join("|"));
    }
    expect(new Set(heights).size).toBe(SEEDS.length);
  }, T);

  it("Low draws every second board and rod (from the first) with the same heights, and every well post, High's", () => {
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      for (const area of w.areas) {
        const hi = fenceBars(w, area, "high"), lo = fenceBars(w, area, "low");
        if (area.theme === "well") {
          expect(lo.map((b) => [b.at.x, b.at.z])).toEqual(hi.map((b) => [b.at.x, b.at.z]));
          continue;
        }
        const want = fenceRuns(area).reduce((c, r) => c + Math.ceil(Math.max(1, Math.ceil(len(r) / FENCE[area.theme].spacing)) / 2), 0);
        expect(hi.length).toBe(fenceRuns(area).reduce((c, r) => c + Math.max(1, Math.ceil(len(r) / FENCE[area.theme].spacing)), 0));
        expect(lo.length).toBe(want);
        // the heights are the even ones'
        const byRun = (list, k) => list.filter((b) => b.run === k).map((b) => b.height);
        fenceRuns(area).forEach((_, k) => {
          const h = byRun(hi, k), l = byRun(lo, k);
          expect(l).toEqual(h.filter((_, j) => j % 2 === 0));
        });
      }
    }
  }, T);
});

describe("the geometry", () => {
  for (const tier of ["high", "low"]) {
    it(tier + ": arrays are consistent and finite, ground at GROUND_Y, within the budget; counts pinned", () => {
      const counts = {};
      for (const seed of SEEDS) {
        let total = 0;
        for (let i = 0; i < 3; i++) {
          const g = geoOf(seed, i, tier);
          const n = g.positions.length / 3;
          expect(n).toBeGreaterThan(0);
          expect(g.normals.length).toBe(g.positions.length);
          expect(g.colors.length / 4).toBe(n);
          expect(g.uvs.length / 2).toBe(n);
          expect(g.surface.length / 12).toBe(n);
          expect(g.indices.length % 3).toBe(0);
          let bad = 0, low = Infinity;
          for (const v of g.indices) if (!(v < n)) bad++;
          for (const arr of [g.positions, g.normals, g.colors, g.uvs, g.surface]) for (const v of arr) if (!Number.isFinite(v)) bad++;
          for (let k = 1; k < g.positions.length; k += 3) low = Math.min(low, g.positions[k]);
          expect(bad).toBe(0);
          expect(low).toBeGreaterThan(GROUND_Y - 0.2);
          total += n;
        }
        counts[seed] = total;
        expect(total).toBeLessThanOrEqual(BUDGET[tier]);
      }
      expect(counts).toEqual(FENCE_PINS[tier]);
    }, T);
  }

  it("Low has fewer vertices than High", () => {
    for (const seed of SEEDS) for (let i = 0; i < 3; i++) expect(geoOf(seed, i, "low").positions.length).toBeLessThan(geoOf(seed, i, "high").positions.length);
  }, T);
});

/** Where a walker's centre can stand within 0.8 m of points along each run (every metre), at its ends and at its posts, by a grid of the walk's own. */
function standsAround(w, area) {
  const stands = [];
  const sample = (p) => { for (const s of standsNear(w, p, 0.8, 0.1)) stands.push(s); };
  for (const r of fenceRuns(area)) {
    const l = len(r);
    const n = Math.max(1, Math.ceil(l / 1.0));
    for (let k = 0; k <= n; k++) sample({ x: r.a.x + ((r.b.x - r.a.x) * k) / n, z: r.a.z + ((r.b.z - r.a.z) * k) / n });
  }
  for (const p of fencePosts(area)) sample(p.at);
  return stands;
}
const grid = (stands) => {
  const m = new Map();
  for (const s of stands) {
    const key = Math.floor(s.x / 0.5) + ":" + Math.floor(s.z / 0.5);
    if (!m.has(key)) m.set(key, []);
    m.get(key).push(s);
  }
  return m;
};
const nearest = (m, x, z) => {
  let best = Infinity;
  const cx = Math.floor(x / 0.5), cz = Math.floor(z / 0.5);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of m.get(cx + i + ":" + (cz + j)) ?? []) best = Math.min(best, Math.hypot(s.x - x, s.z - z));
  return best;
};

describe("the eye's clearance", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": the footprints keep " + EYE_CLEAR + " m from every place a walker can stand (inside, outside, round every end and corner)", () => {
      const w = worldOf(seed);
      const bad = [];
      for (const area of w.areas) {
        const feet = fenceFootprints(w, area);
        expect(feet.length).toBe(fenceRuns(area).length + fencePosts(area).length);
        for (const s of standsAround(w, area)) for (const f of feet) { const g = gap(f, s); if (g < EYE_CLEAR) bad.push(area.index + " gap " + g); }
      }
      expect(bad.slice(0, 5)).toEqual([]);
    }, T);

    for (const tier of ["high", "low"]) {
      it("seed " + seed + " " + tier + ": every vertex between 0.2 and 1.9 m up is " + EYE_CLEAR + " m or more from every place a walker can stand", () => {
        const w = worldOf(seed);
        const bad = [];
        w.areas.forEach((area, i) => {
          const m = grid(standsAround(w, area));
          const g = geoOf(seed, i, tier);
          for (let k = 0; k < g.positions.length; k += 3) {
            const y = g.positions[k + 1] - GROUND_Y;
            if (y < 0.2 || y > 1.9) continue;
            const d = nearest(m, g.positions[k], g.positions[k + 2]);
            if (d < EYE_CLEAR) { bad.push(area.index + " vertex " + d); break; }
          }
        });
        expect(bad).toEqual([]);
      }, T);
    }
  }
});

// ---- the cases the clearance rests on: classified from the cell layout alone, probed on their own ----

const R = BODY_R + 1e-4;
const OPEN = { gates: 7, done: 7 };
const KINDS = ["interior", "convex", "concave", "corner", "T", "straight", "freeEnd", "gateEnd", "pinch", "cross"];

/** The wall pieces of an area as the rules make them (an edge whole, or the two 1.8 m pieces beside a gateway), from the cell layout only, in the area's frame (u, v in metres from its origin). */
function piecesOf(area) {
  const o = area.origin;
  const fr = (p) => ({ u: (p.x - o.x) * area.right.x + (p.z - o.z) * area.right.z, v: (p.x - o.x) * area.ahead.x + (p.z - o.z) * area.ahead.z });
  const out = [];
  for (const e of sidesOf(area)) {
    if (e.kind === "open" && e.nb >= 0) continue;
    const l = edgeLine(area, e.ci, e.side);
    const a = fr(l.a), b = fr(l.b);
    if (e.kind === "wall" || e.kind === "open") out.push({ a, b, ga: false, gb: false });
    else {
      const k = (3 - GATE_HALF) / 6;
      out.push({ a, b: { u: a.u + (b.u - a.u) * k, v: a.v + (b.v - a.v) * k }, ga: false, gb: true });
      out.push({ a: { u: b.u - (b.u - a.u) * k, v: b.v - (b.v - a.v) * k }, b, ga: true, gb: false });
    }
  }
  return { out, fr };
}

/** Every point where wall pieces meet (or one ends), what kind of place it is by the pieces and the cells round it, and where it is in the world. */
function classify(area) {
  const { out } = piecesOf(area);
  const pts = [];
  const at = (q) => {
    let h = pts.find((p) => Math.hypot(p.u - q.u, p.v - q.v) < 1e-3);
    if (!h) pts.push((h = { u: q.u, v: q.v, dirs: [], gate: false }));
    return h;
  };
  const unit = (a, b) => { const l = Math.hypot(b.u - a.u, b.v - a.v); return { u: (b.u - a.u) / l, v: (b.v - a.v) / l }; };
  for (const p of out) {
    const h0 = at(p.a), h1 = at(p.b);
    h0.dirs.push(unit(p.a, p.b));
    h1.dirs.push(unit(p.b, p.a));
    if (p.ga) h0.gate = true;
    if (p.gb) h1.gate = true;
  }
  return pts.map((p) => {
    const cells = area.layout.cells.filter((c) => Math.abs(c.u * 6 - p.u) < 3.001 && Math.abs(c.u * 6 - p.u) > 2.999 && Math.abs((c.v + 0.5) * 6 - p.v) < 3.001 && Math.abs((c.v + 0.5) * 6 - p.v) > 2.999).length;
    const n = p.dirs.length;
    let kind;
    if (n === 1) kind = p.gate ? "gateEnd" : "freeEnd";
    else if (n === 2) kind = Math.abs(p.dirs[0].u * p.dirs[1].u + p.dirs[0].v * p.dirs[1].v) > 0.5 ? "straight" : cells === 1 ? "convex" : cells === 3 ? "concave" : "corner";
    else if (n === 3) kind = "T";
    else kind = cells === 2 ? "pinch" : "cross";
    const w = (d) => ({ x: area.right.x * d.u + area.ahead.x * d.v, z: area.right.z * d.u + area.ahead.z * d.v });
    return { kind, at: { x: area.origin.x + area.right.x * p.u + area.ahead.x * p.v, z: area.origin.z + area.right.z * p.u + area.ahead.z * p.v }, dirs: p.dirs.map(w) };
  });
}

/** Whether the rules let a body's centre stand at `p`: a walker is walked in to it from 1.5 m further out on the line from `from` (the walk is a rule about steps; a point asked for from inside a wall is no answer) and must arrive. */
function allows(world, from, p) {
  const d = Math.hypot(p.x - from.x, p.z - from.z);
  const start = { x: from.x + ((p.x - from.x) / d) * (d + 1.5), z: from.z + ((p.z - from.z) / d) * (d + 1.5) };
  let prev = start;
  for (let k = 1; k <= 60; k++) prev = constrain(world, OPEN, { x: start.x + ((p.x - start.x) * k) / 60, z: start.z + ((p.z - start.z) * k) / 60 }, prev, BODY_R);
  return Math.hypot(prev.x - p.x, prev.z - p.z) < 1e-6 && onGround(world, p, BODY_R);
}

/** The places a walker's centre could stand round a classified point that the fence must keep clear of: the quadrant points at `BODY_R` from both walls, and sixteen round the point, kept where the rules allow a body there. */
function probesOf(world, c) {
  const raw = [];
  const d = c.dirs;
  for (const sa of [1, -1]) for (const sb of [1, -1]) {
    const a = d[0], b = d.find((q) => Math.abs(q.x * a.x + q.z * a.z) < 0.5) ?? { x: -a.z, z: a.x };
    raw.push({ x: c.at.x + R * (sa * a.x + sb * b.x), z: c.at.z + R * (sa * a.z + sb * b.z) });
  }
  for (let k = 0; k < 16; k++) raw.push({ x: c.at.x + Math.cos((k / 16) * Math.PI * 2) * R, z: c.at.z + Math.sin((k / 16) * Math.PI * 2) * R });
  const allowed = raw.filter((p) => allows(world, c.at, p));
  return { raw, allowed };
}

const countsOf = (areas) => {
  const n = Object.fromEntries(KINDS.map((k) => [k, 0]));
  for (const a of areas) {
    for (const c of classify(a)) n[c.kind]++;
    n.interior += sidesOf(a).filter((e) => e.kind === "wall" && e.nb >= 0).length;
  }
  return n;
};
/** What each seed's three sites hold, by kind of place (exact). */
const KIND_PINS = {
  1: { T: 4, concave: 7, convex: 20, corner: 0, cross: 0, freeEnd: 2, gateEnd: 14, interior: 2, pinch: 0, straight: 15 },
  7: { T: 3, concave: 6, convex: 18, corner: 2, cross: 0, freeEnd: 1, gateEnd: 14, interior: 3, pinch: 0, straight: 17 },
  13: { T: 4, concave: 6, convex: 18, corner: 1, cross: 0, freeEnd: 2, gateEnd: 14, interior: 4, pinch: 0, straight: 15 },
  17: { T: 4, concave: 6, convex: 19, corner: 0, cross: 0, freeEnd: 2, gateEnd: 14, interior: 2, pinch: 0, straight: 15 },
  29: { T: 3, concave: 7, convex: 19, corner: 0, cross: 0, freeEnd: 1, gateEnd: 14, interior: 1, pinch: 0, straight: 13 },
  48: { T: 3, concave: 4, convex: 17, corner: 1, cross: 0, freeEnd: 1, gateEnd: 14, interior: 2, pinch: 0, straight: 16 },
};

const POSTED = new Set(["convex", "concave", "corner", "T", "freeEnd"]);

/**
 * What must hold at every place of a site: a post once (within 0.5 m) at the kinds that have one and none at the others; none left out; the footprints and every fence vertex between 0.2 and 1.9 m at least
 * `EYE_CLEAR` from every probe (the quadrant points and the sixteen round each place, where the rules let a body stand), and from the grid's stands; each place has at least what the rules allow round it (`LEAST`).
 */
// What the rules allow round each kind of place, as a minimum per place (an `exact` where the count is the rules' own). Outside a site's wall is not ground (`onGround` is false from the wall's line out), so the
// only places a body can stand are inside the site: a convex corner has the one quadrant point inside it (at least: seed 1's corner at 135.00,15.00 has a path by it and three), a concave corner the three quadrant points on its 270 degrees (the wedge between its walls is outside),
// a pinch the two quadrants of its two cells (its two empty quadrants are outside), a crossing all four (four cells). A free end beside an open edge and an end beside a gateway have their half circle
// round the end on ground; a T has the two points on its stub's side.
const LEAST = {
  convex: { quad: 1, notch: 1 },
  concave: { quad: { exact: 3 } },
  freeEnd: { half: 5 },
  T: { all: 2 },
  pinch: { quad: { exact: 2 } },
  cross: { quad: { exact: 4 } },
  gateEnd: { half: 3 },
};
function checkSite(world, area, tiers) {
  const places = classify(area);
  const posts = fencePosts(area);
  expect(fencePostsLeft(area)).toBe(0);
  const bad = [];
  for (const c of places) {
    const here = posts.filter((q) => Math.hypot(q.at.x - c.at.x, q.at.z - c.at.z) < 0.5).length;
    if (here !== (POSTED.has(c.kind) ? 1 : 0)) bad.push(c.kind + " has " + here + " posts");
  }
  expect(bad).toEqual([]);
  const feet = fenceFootprints(world, area);
  const probes = [];
  // What the rules allow round each place, counted per place (`LEAST` is the least each kind of place must have allowed: the quadrant probes are the first four, the sixteen round the place the rest;
  // a free end's or a gateway's half circle is the points of the sixteen that are not on its wall's side).
  const few = [];
  for (const c of places) {
    if (c.kind === "straight") continue;
    const pr = probesOf(world, c);
    probes.push(...pr.allowed);
    const quad = pr.raw.slice(0, 4).filter((p) => pr.allowed.includes(p)).length;
    const round = pr.raw.slice(4).filter((p) => pr.allowed.includes(p));
    const half = round.filter((p) => (p.x - c.at.x) * c.dirs[0].x + (p.z - c.at.z) * c.dirs[0].z <= 1e-9).length;
    const got = { quad, all: pr.allowed.length, half, notch: pr.allowed.includes(pr.raw[0]) ? 1 : 0 };
    const want = LEAST[c.kind];
    if (want !== undefined && Object.entries(want).some(([k, n]) => (typeof n === "object" ? got[k] !== n.exact : got[k] < n))) few.push(c.kind + " at " + c.at.x.toFixed(2) + "," + c.at.z.toFixed(2) + " " + JSON.stringify(got));
  }
  expect(few).toEqual([]);
  expect(probes.length).toBeGreaterThan(0);
  const stands = standsAround(world, area);
  for (const s of [...probes, ...stands]) for (const f of feet) if (gap(f, s) < EYE_CLEAR) bad.push("footprint gap " + gap(f, s));
  expect(bad.slice(0, 5)).toEqual([]);
  const m = grid([...probes, ...stands]);
  for (const tier of tiers) {
    const g = fenceGeometry(world, area, tier);
    let least = Infinity;
    for (let k = 0; k < g.positions.length; k += 3) {
      const y = g.positions[k + 1] - GROUND_Y;
      if (y < 0.2 || y > 1.9) continue;
      least = Math.min(least, nearest(m, g.positions[k], g.positions[k + 2]));
    }
    expect(least).toBeGreaterThanOrEqual(EYE_CLEAR);
  }
  return places;
}

describe("the places the clearance rests on", () => {
  it("each seed's sites hold these kinds of place (exact); pinches and crossings are in none, so they are covered below by synthetic sites", () => {
    const got = {};
    for (const seed of SEEDS) got[seed] = countsOf(worldOf(seed).areas);
    expect(got).toEqual(KIND_PINS);
    const total = (k) => SEEDS.reduce((n, seed) => n + KIND_PINS[seed][k], 0);
    for (const k of ["interior", "convex", "concave", "corner", "T", "straight", "freeEnd", "gateEnd"]) expect(total(k), k).toBeGreaterThan(0);
    expect(total("pinch") + total("cross")).toBe(0);
  }, T);

  for (const seed of SEEDS) {
    it("seed " + seed + ": every place of every site has its post once or none, none is left out, and the probes keep " + EYE_CLEAR + " m from every fence vertex and footprint, on both tiers", () => {
      const w = worldOf(seed);
      for (const area of w.areas) checkSite(w, area, ["high", "low"]);
    }, T);
  }

  // Sites made by hand in the rules' own types, standing in a real site's frame (and ground) with its cells replaced.
  const E = { w: "wall", o: "open", e: "entrance" };
  const synth = (seed, cells) => {
    const w = worldOf(seed);
    const real = w.areas[0];
    const area = { ...real, layout: { ...real.layout, cells: cells.map(([u, v, e]) => ({ u, v, role: "passage", edges: [...e].map((c) => E[c]) })) } };
    return { world: { ...w, areas: [area, w.areas[1], w.areas[2]] }, area };
  };
  const SYNTH = {
    pinch: { cells: [[0, 0, "wwww"], [1, 1, "wwww"]], want: { pinch: 1 } },
    cross: { cells: [[0, 0, "wwww"], [1, 0, "wwww"], [0, 1, "wwww"], [1, 1, "wwww"]], want: { cross: 1 } },
    L: { cells: [[0, 0, "ooww"], [1, 0, "wwwo"], [0, 1, "wwow"]], want: { concave: 1 } },
    "an interior wall between two cells": { cells: [[0, 0, "wwww"], [1, 0, "wwww"]], want: { T: 2 } },
    "a free end beside an open edge": { cells: [[0, 0, "owww"], [1, 0, "owww"], [0, 1, "woow"], [1, 1, "wwoo"]], want: { freeEnd: 1, T: 1 } },
  };
  for (const [name, { cells, want }] of Object.entries(SYNTH)) {
    it("a synthetic site with " + name + ": its place is classified, posted once (or not at all) and clear of every probe", () => {
      const { world, area } = synth(1, cells);
      const places = checkSite(world, area, ["high", "low"]);
      const got = {};
      for (const c of places) got[c.kind] = (got[c.kind] ?? 0) + 1;
      for (const [k, n] of Object.entries(want)) expect(got[k], name + " " + k).toBe(n);
    }, T);
  }

  for (const name of ["pinch", "cross"]) {
    it("a synthetic " + name + ": where two runs cross, no two rail boxes share a horizontal face within their overlap, and only the second run's are set down", () => {
      const { area } = synth(1, SYNTH[name].cells);
      const boxes = railBoxes(area);
      const foot = (b) => ({ kind: "box", centre: b.at, along: b.t, halfAlong: b.body / 2, halfAcross: b.across / 2 });
      const faces = (b) => (b.name === "foot" ? [b.y + b.high / 2] : [b.y + b.high / 2, b.y - b.high / 2]);
      const shared = [];
      let overlaps = 0;
      const runs = fenceRuns(area);
      // Two runs cross where their centre lines meet well inside both (a corner or a T is not a crossing: a post stands over it).
      const meet = (p, q) => {
        const dp = { x: p.b.x - p.a.x, z: p.b.z - p.a.z }, dq = { x: q.b.x - q.a.x, z: q.b.z - q.a.z };
        const det = dp.x * dq.z - dp.z * dq.x;
        if (Math.abs(det) < 1e-9) return false;
        const u = ((q.a.x - p.a.x) * dq.z - (q.a.z - p.a.z) * dq.x) / det, v = ((q.a.x - p.a.x) * dp.z - (q.a.z - p.a.z) * dp.x) / det;
        return u > 0.05 && u < 0.95 && v > 0.05 && v < 0.95;
      };
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
        if (a.run === b.run || !meet(runs[a.run], runs[b.run]) || footGap(foot(a), foot(b)) >= 0) return;
        overlaps++;
        for (const ya of faces(a)) for (const yb of faces(b)) if (Math.abs(ya - yb) < 5e-4) shared.push(a.run + "/" + a.name + " and " + b.run + "/" + b.name + " at " + ya);
      }));
      expect(overlaps).toBeGreaterThan(0);
      expect(shared).toEqual([]);
      // only the crossed runs are set down, by a millimetre; a run nothing crosses stands at the pieces' own heights
      const lowered = new Set(boxes.filter((b) => (b.name === "foot" ? Math.abs(b.y - 0.17) > 1e-9 : ![0.58, 1.36].some((y) => Math.abs(b.y - y) < 1e-9))).map((b) => b.run));
      expect([...lowered].length).toBe(name === "pinch" ? 1 : lowered.size);
      expect(lowered.size).toBeGreaterThan(0);
    }, T);
  }
  it("a site with no crossing runs has every box at the pieces' own heights", () => {
    const bad = [];
    for (const seed of SEEDS) for (const area of worldOf(seed).areas) for (const b of railBoxes(area)) if (![0.17, 0.58, 1.36].some((y) => Math.abs(b.y - y) < 1e-12)) bad.push(seed + " " + b.run + " " + b.y);
    expect(bad).toEqual([]);
  }, T);

  it("where the directions at a post cancel (a pinch's crossing, a straight-through point) the post is still checked: put down where it keeps the eye clear, else left out and counted", () => {
    const { area } = synth(1, SYNTH.pinch.cells);
    // the pinch's point: the two cells' shared corner, with its walls cut into runs that end there from opposite sides (the merged runs of `fenceRuns` have no end there, so a hand-made pair stands in)
    const o = area.origin, f = (u, v) => ({ x: o.x + area.right.x * u + area.ahead.x * v, z: o.z + area.right.z * u + area.ahead.z * v });
    const run = (a, b) => ({ a, b, out: area.ahead, ends: [true, true] });
    const at = f(3, 6);
    // long runs: the wall passes through, the post stands on it, unmoved
    const long = postsFor(area, [run(f(3 - 3, 6), at), run(at, f(3 + 3, 6))]);
    expect(long.left).toBe(0);
    expect(long.posts.filter((p) => Math.hypot(p.at.x - at.x, p.at.z - at.z) < 1e-9).length).toBe(1);
    // stubs of 5 cm: no place round the point is held on every side of the post's corners, nor if moved either way across: left out, and counted, not put down unchecked
    const stub = postsFor(area, [run(f(3 - 0.05, 6), at), run(at, f(3 + 0.05, 6))]);
    expect(stub.left).toBe(3); // the crossing and each stub's far end
    expect(stub.posts.length).toBe(0);
    // the nudge: the same crossing of stubs with a long wall 0.25 m beside it. The post is not clear where the stubs cross (they are too short to hold its far corners), and is clear a few centimetres across, toward the
    // wall: the search moves it there along the perpendicular, and its place is checked here independently of the search (every corner's ball held by a wall), as is that it was not clear where it stood.
    const side = postsFor(area, [run(f(3 - 0.05, 6), at), run(at, f(3 + 0.05, 6)), run(f(0, 6.25), f(6, 6.25))]);
    const walls = [[f(3 - 0.05, 6), at], [at, f(3 + 0.05, 6)], [f(0, 6.25), f(6, 6.25)]];
    const held = (q) => walls.some(([a, b]) => segDist(q, a, b) < BODY_R - 1e-9);
    const clear = (c) => [-1, 1].every((i) => [-1, 1].every((j) => {
      const q = { x: c.x + area.right.x * i * 0.175 + area.ahead.x * j * 0.175, z: c.z + area.right.z * i * 0.175 + area.ahead.z * j * 0.175 };
      return held(q) && Array.from({ length: 48 }, (_, k) => held({ x: q.x + Math.cos((k / 48) * Math.PI * 2) * 0.095, z: q.z + Math.sin((k / 48) * Math.PI * 2) * 0.095 })).every(Boolean);
    }));
    expect(clear(at)).toBe(false);
    const nearAt = side.posts.map((p) => ({ c: p.at, d: Math.hypot(p.at.x - at.x, p.at.z - at.z) })).filter((q) => q.d < 0.5);
    expect(nearAt.length).toBe(1);
    expect(clear(nearAt[0].c)).toBe(true);
    // moved, by under 10 cm, along the wall's normal (the area's `ahead`) and not along the stubs
    expect(nearAt[0].d).toBeGreaterThan(0.005);
    expect(nearAt[0].d).toBeLessThan(0.1);
    expect(Math.abs((nearAt[0].c.x - at.x) * area.right.x + (nearAt[0].c.z - at.z) * area.right.z)).toBeLessThan(1e-9);
    expect((nearAt[0].c.x - at.x) * area.ahead.x + (nearAt[0].c.z - at.z) * area.ahead.z).toBeGreaterThan(0);
    // (the stubs' far ends are not held either way and are left out: two, counted)
    expect(side.left).toBe(2);
    // and not clear where it stood
    expect(postsFor(area, [run(f(3 - 0.05, 6), at), run(at, f(3 + 0.05, 6))]).left).toBe(3);
  }, T);
});
