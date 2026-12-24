import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { GROUND_Y } from "../../../client/src/game/redhunt/redWorld.ts";
import { EYE_CLEAR, gap, standsNear } from "../../../client/src/game/redhunt/clearance.ts";
import { SITE_PLAQUES, phoneSigns } from "../../../client/src/game/redhunt/phone.ts";
import { MARK_SET, markFootprints, markGeometry, markMeshes, markStats, markTags, markThings } from "../../../client/src/game/redhunt/marks.ts";

const SEEDS = [1, 7, 13, 17, 29, 48];
const T = 120000;
const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};
const meshes = new Map();
const meshOf = (seed, tier) => {
  const key = seed + tier;
  if (!meshes.has(key)) meshes.set(key, markMeshes(worldOf(seed), tier));
  return meshes.get(key);
};
const BUDGET = { high: 30000, low: 12000 };
/** What each seed's marks come to: drawn, moved out for the walk's clearance, left out for it, and the road's (bare). */
const PINNED = {
  1: { drawn: 45, moved: 0, left: 0, road: 3 },
  7: { drawn: 40, moved: 1, left: 0, road: 2 },
  13: { drawn: 46, moved: 0, left: 1, road: 2 },
  17: { drawn: 43, moved: 1, left: 3, road: 3 },
  29: { drawn: 40, moved: 0, left: 0, road: 3 },
  48: { drawn: 44, moved: 0, left: 2, road: 3 },
};
const MAX_TURN = 0.5;

/** The unit direction of a path's centre line at the point of it nearest to (x, z). */
function tangent(line, x, z) {
  let best = Infinity, t = null;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const ex = b.x - a.x, ez = b.z - a.z;
    const l2 = ex * ex + ez * ez;
    if (l2 === 0) continue;
    const s = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / l2));
    const d = Math.hypot(a.x + ex * s - x, a.z + ez * s - z);
    if (d < best) { best = d; t = { x: ex / Math.sqrt(l2), z: ez / Math.sqrt(l2) }; }
  }
  return t;
}
/** The angle from the path's direction at the mark to a thing's long axis, folded into a quarter turn either way. */
function turnOf(w, t) {
  const d = tangent(w.paths[t.mark.path].line, t.mark.at.x, t.mark.at.z);
  let r = Math.atan2(d.x * t.a.z - d.z * t.a.x, d.x * t.a.x + d.z * t.a.z);
  if (r > Math.PI / 2) r -= Math.PI;
  else if (r < -Math.PI / 2) r += Math.PI;
  return r;
}
const stretch = (t, from, to) => {
  let lo = Infinity, hi = -Infinity;
  for (const f of t.footprints) {
    const c = f.centre.x * from.x + f.centre.z * from.z;
    const h = f.halfAlong * Math.abs(from.x * to.x + from.z * to.z) + f.halfAcross * Math.abs(from.x * -to.z + from.z * to.x);
    lo = Math.min(lo, c - h);
    hi = Math.max(hi, c + h);
  }
  return hi - lo;
};

/** The distance from a point to a path's centre line, and which side of it the nearest segment has the point on (+1 left of the direction of travel as `side` counts it). */
function toLine(line, x, z) {
  let best = Infinity, side = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const ex = b.x - a.x, ez = b.z - a.z;
    const l2 = ex * ex + ez * ez;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / l2)) : 0;
    const qx = a.x + ex * t - x, qz = a.z + ez * t - z;
    const d = Math.hypot(qx, qz);
    if (d < best) {
      best = d;
      // the mark's side is the sign of (-t.z, t.x) . (point - line point)
      side = (-ez * -qx + ex * -qz) >= 0 ? 1 : -1;
    }
  }
  return { d: best, side };
}

describe("what the twelve things are", () => {
  it("names four things for each of the three sites, a stake last", () => {
    expect(Object.keys(MARK_SET).sort()).toEqual(["lodge", "mill", "well"]);
    expect(MARK_SET.mill).toEqual(["logs", "planks", "sawhorse", "stake"]);
    expect(MARK_SET.well).toEqual(["pipe", "bucket", "trough", "stake"]);
    expect(MARK_SET.lodge).toEqual(["stone", "cross", "cairn", "stake"]);
  });
});

describe("the things of a world", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": one thing per mark of the mark's theme and kind (the road's marks have no site, and are left bare), the rest drawn or counted as left out", () => {
      const w = worldOf(seed);
      const things = markThings(w);
      expect(things.length).toBe(w.marks.length);
      const bad = [];
      things.forEach((t, i) => {
        const m = w.marks[i];
        if (t.index !== i || t.mark !== m) bad.push("order " + i);
        if (m.theme === "road") {
          if (t.why !== "road" || t.name !== null) bad.push("road mark " + i + " drawn");
        } else if (t.name !== MARK_SET[m.theme][m.kind]) bad.push("mark " + i + " is " + t.name + " not " + MARK_SET[m.theme][m.kind]);
        if (t.why === "drawn" && t.shift > 1.2 + 1e-9) bad.push("shift " + i);
      });
      expect(bad).toEqual([]);
      const s = markStats(w);
      expect(s.drawn + s.left + s.road).toBe(w.marks.length);
      expect(s.road).toBe(w.marks.filter((m) => m.theme === "road").length);
      expect(s).toEqual(PINNED[seed]);
      expect(markThings(w)).toBe(things);
    }, T);
  }

  it("is the same for the same seed, made twice", () => {
    const a = makeWorld(17), b = makeWorld(17);
    const x = markMeshes(a, "high").arrays, y = markMeshes(b, "high").arrays;
    expect(Array.from(x.positions)).toEqual(Array.from(y.positions));
    expect(markThings(a).map((t) => [t.shift, t.heading])).toEqual(markThings(b).map((t) => [t.shift, t.heading]));
  }, T);
});

describe("where they stand", () => {
  for (const seed of SEEDS) {
    for (const tier of ["high", "low"]) {
      it("seed " + seed + " " + tier + ": every vertex of a thing is on its mark's side, from half - 0.2 to half + 1.4 (plus its shift) from the path's centre line, no higher than 1.1 m, no lower than the ground", () => {
        const w = worldOf(seed);
        const { arrays, ranges } = meshOf(seed, tier);
        const things = markThings(w);
        const bad = [];
        let high = 0, low = Infinity;
        for (const r of ranges) {
          const t = things[r.index];
          const m = w.marks[r.index];
          const line = w.paths[m.path].line;
          for (let v = r.from; v < r.to; v++) {
            const x = arrays.positions[v * 3], y = arrays.positions[v * 3 + 1] - GROUND_Y, z = arrays.positions[v * 3 + 2];
            const { d, side } = toLine(line, x, z);
            if (d < w.half - 0.2 - 1e-6) { bad.push("mark " + r.index + " too near " + d); break; }
            if (d > w.half + 1.4 + t.shift + 1e-6) { bad.push("mark " + r.index + " too far " + d); break; }
            if (side !== m.side) { bad.push("mark " + r.index + " on the wrong side"); break; }
            high = Math.max(high, y);
            low = Math.min(low, y);
          }
        }
        // by thing: the cross stands 1.15 m out of the ground (leaning, a hair more), the logs 0.45, the rest 1.1 at most; the pipe's low end is sunk 5 cm
        const topOf = new Map();
        for (const r of ranges) {
          let h = 0;
          for (let v = r.from; v < r.to; v++) h = Math.max(h, arrays.positions[v * 3 + 1] - GROUND_Y);
          const name = things[r.index].name;
          topOf.set(name, Math.max(topOf.get(name) ?? 0, h));
        }
        for (const [name, h] of topOf) {
          const cap = name === "cross" ? 1.2 : name === "logs" ? 0.46 : 1.1;
          if (h > cap + 1e-6) bad.push(name + " is " + h + " high");
        }
        expect(bad).toEqual([]);
        expect(high).toBeLessThanOrEqual(1.2 + 1e-6);
        expect(low).toBeGreaterThanOrEqual(-0.06);
        expect(ranges.length).toBe(markStats(w).drawn);
        expect(arrays.positions.length).toBeGreaterThan(0);
      }, T);
    }
  }

  it("turns each thing by the seed: the turn from the path's direction is within the range, spread (60% of the turns more than 2 degrees from the median), and none with the draw replaced by zero", () => {
    const bad = [];
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      const drawn = markThings(w).filter((t) => t.why === "drawn");
      const turns = drawn.map((t) => turnOf(w, t));
      const sorted = [...turns].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      if (turns.some((r) => Math.abs(r) > MAX_TURN + 1e-9)) bad.push(seed + ": a turn beyond " + MAX_TURN);
      const apart = turns.filter((r) => Math.abs(r - median) > (2 * Math.PI) / 180).length;
      if (apart < 0.6 * turns.length) bad.push(seed + ": only " + apart + " of " + turns.length + " turns are 2 degrees from the median");
      const flat = markThings(w, { turn: () => 0 }).filter((t) => t.why === "drawn");
      if (flat.length === 0) bad.push(seed + ": nothing drawn with no turn");
      const off = flat.map((t) => Math.abs(turnOf(w, t))).filter((r) => r > (0.01 * Math.PI) / 180);
      if (off.length > 0) bad.push(seed + ": " + off.length + " of the unturned things are turned");
    }
    expect(bad).toEqual([]);
  }, T);

  it("has at least three headings among the first ten marks of a path", () => {
    const bad = [];
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      const byPath = new Map();
      markThings(w).forEach((t) => {
        if (t.why !== "drawn") return;
        const list = byPath.get(t.mark.path) ?? [];
        list.push(t);
        byPath.set(t.mark.path, list);
      });
      for (const [path, list] of byPath) {
        const first = list.slice(0, 10);
        const heads = new Set(first.map((t) => Math.round(t.heading * 100)));
        if (heads.size < Math.min(3, first.length)) bad.push(seed + "/" + path + ": " + heads.size + " of " + first.length);
      }
      const ten = markThings(w).filter((t) => t.why === "drawn").slice(0, 10);
      if (new Set(ten.map((t) => Math.round(t.heading * 100))).size < 3) bad.push(seed + " first ten");
    }
    expect(bad).toEqual([]);
  }, T);
});

describe("the eye's clearance", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": the footprints keep " + EYE_CLEAR + " m from every place the rules let a walker stand, round eight marks", () => {
      const w = worldOf(seed);
      const things = markThings(w).filter((t) => t.why === "drawn");
      expect(things.length).toBeGreaterThan(8);
      const step = Math.floor(things.length / 8);
      const bad = [];
      for (let k = 0; k < 8; k++) {
        const t = things[k * step];
        const stands = standsNear(w, t.mark.at, 3.4, 0.1);
        expect(stands.length).toBeGreaterThan(0);
        for (const s of stands) for (const f of t.footprints) if (gap(f, s) < EYE_CLEAR) { bad.push("mark " + t.index + " gap " + gap(f, s)); break; }
        if (bad.length > 5) break;
      }
      expect(bad).toEqual([]);
      expect(markFootprints(w).length).toBe(things.reduce((n, t) => n + t.footprints.length, 0));
    }, T);
  }
});

describe("the arrays", () => {
  for (const seed of SEEDS) {
    for (const tier of ["high", "low"]) {
      it("seed " + seed + " " + tier + ": consistent, finite, in budget (" + BUDGET[tier] + " vertices)", () => {
        const g = markGeometry(worldOf(seed), tier);
        const n = g.positions.length / 3;
        expect(g.normals.length).toBe(n * 3);
        expect(g.colors.length).toBe(n * 4);
        expect(g.uvs.length).toBe(n * 2);
        expect(g.surface.length).toBe(n * 12);
        expect(g.indices.length % 3).toBe(0);
        let top = 0;
        for (let i = 0; i < g.indices.length; i++) if (g.indices[i] > top) top = g.indices[i];
        expect(top).toBeLessThan(n);
        expect(g.positions.every(Number.isFinite)).toBe(true);
        expect(g.normals.every(Number.isFinite)).toBe(true);
        expect(g.uvs.every(Number.isFinite)).toBe(true);
        expect(n).toBeLessThanOrEqual(BUDGET[tier]);
      }, T);
    }
  }

  it("Low draws fewer vertices than High", () => {
    for (const seed of SEEDS) expect(markGeometry(worldOf(seed), "low").positions.length).toBeLessThan(markGeometry(worldOf(seed), "high").positions.length);
  }, T);
});

describe("the tags", () => {
  it("are the switchboard's three plaque words, one picture and one quad mesh a site", () => {
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      const tags = markTags(w);
      expect(tags.length).toBeLessThanOrEqual(3);
      const stakes = markThings(w).filter((t) => t.why === "drawn" && t.name === "stake");
      let quads = 0;
      for (const tag of tags) {
        expect(tag.layout.lines.map((l) => l.text)).toEqual([SITE_PLAQUES[tag.theme]]);
        const n = tag.geometry.positions.length / 12;
        quads += n;
        expect(n).toBe(stakes.filter((t) => t.mark.theme === tag.theme).length);
        expect(tag.geometry.normals.length).toBe(n * 12);
        expect(tag.geometry.uvs.length).toBe(n * 8);
        expect(tag.geometry.indices.length).toBe(n * 6);
        expect(tag.geometry.positions.every(Number.isFinite)).toBe(true);
      }
      expect(quads).toBe(stakes.length);
    }
  }, T);

  it("face the path they stand by", () => {
    const w = worldOf(17);
    const bad = [];
    for (const tag of markTags(w)) {
      const nx = tag.geometry.normals, p = tag.geometry.positions;
      for (let q = 0; q < p.length / 12; q++) {
        const cx = (p[q * 12] + p[q * 12 + 6]) / 2, cz = (p[q * 12 + 2] + p[q * 12 + 8]) / 2;
        const owner = markThings(w).filter((t) => t.why === "drawn" && t.name === "stake" && t.mark.theme === tag.theme)[q];
        const line = w.paths[owner.mark.path].line;
        // stepping along the normal brings the face nearer the centre line
        const near = toLine(line, cx + nx[q * 12] * 0.5, cz + nx[q * 12 + 2] * 0.5).d;
        const far = toLine(line, cx - nx[q * 12] * 0.5, cz - nx[q * 12 + 2] * 0.5).d;
        if (!(near < far)) bad.push(tag.theme + " " + q);
      }
    }
    expect(bad).toEqual([]);
  }, T);
});

describe("the eye's clearance, by the vertices", () => {
  // Where a walker's centre can stand round each mark, asked of the rules by a grid of its own (not the planner's footprints), kept for both tiers.
  const standsOf = new Map();
  const standsFor = (seed) => {
    if (standsOf.has(seed)) return standsOf.get(seed);
    const w = worldOf(seed);
    const lists = new Map();
    const reachOf = new Map();
    for (const tier of ["high", "low"]) {
      const { arrays, ranges } = meshOf(seed, tier);
      for (const r of ranges) {
        const m = w.marks[r.index].at;
        let far = reachOf.get(r.index) ?? 0;
        for (let v = r.from; v < r.to; v++) far = Math.max(far, Math.hypot(arrays.positions[v * 3] - m.x, arrays.positions[v * 3 + 2] - m.z));
        reachOf.set(r.index, far);
      }
    }
    for (const t of markTags(w)) {
      const stakes = markThings(w).filter((x) => x.why === "drawn" && x.name === "stake" && x.mark.theme === t.theme);
      stakes.forEach((x, q) => {
        let far = reachOf.get(x.index) ?? 0;
        for (let c = 0; c < 4; c++) far = Math.max(far, Math.hypot(t.geometry.positions[q * 12 + c * 3] - x.mark.at.x, t.geometry.positions[q * 12 + c * 3 + 2] - x.mark.at.z));
        reachOf.set(x.index, far);
      });
    }
    for (const [index, far] of reachOf) {
      const seen = new Set();
      lists.set(index, standsNear(w, w.marks[index].at, far + 0.5, 0.1).filter((p) => {
        const key = Math.round(p.x * 1e4) + "/" + Math.round(p.z * 1e4);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }));
    }
    standsOf.set(seed, lists);
    return lists;
  };
  const nearest = (stands, x, z) => {
    let m = Infinity;
    for (const s of stands) m = Math.min(m, Math.hypot(s.x - x, s.z - z));
    return m;
  };
  for (const tier of ["high", "low"]) {
    for (const seed of SEEDS) {
      it("seed " + seed + " " + tier + ": every vertex of every drawn thing and tag between 0.2 and 1.9 m up is " + EYE_CLEAR + " m or more from every place a walker can stand", () => {
        const w = worldOf(seed);
        const stands = standsFor(seed);
        const { arrays, ranges } = meshOf(seed, tier);
        const bad = [];
        let eye = 0;
        for (const r of ranges) {
          const list = stands.get(r.index);
          for (let v = r.from; v < r.to; v++) {
            const y = arrays.positions[v * 3 + 1] - GROUND_Y;
            if (y < 0.2 || y > 1.9) continue;
            eye++;
            const d = nearest(list, arrays.positions[v * 3], arrays.positions[v * 3 + 2]);
            if (d < EYE_CLEAR) { bad.push("mark " + r.index + " vertex " + d); break; }
          }
        }
        for (const t of markTags(w)) {
          const owners = markThings(w).filter((x) => x.why === "drawn" && x.name === "stake" && x.mark.theme === t.theme);
          owners.forEach((x, q) => {
            for (let c = 0; c < 4; c++) {
              const d = nearest(stands.get(x.index), t.geometry.positions[q * 12 + c * 3], t.geometry.positions[q * 12 + c * 3 + 2]);
              if (d < EYE_CLEAR) bad.push("tag of mark " + x.index + " " + d);
            }
          });
        }
        expect(eye).toBeGreaterThan(0);
        expect(bad).toEqual([]);
      }, 600000);
    }
  }
});

describe("the sizes", () => {
  it("the sawhorse is 1.2 m across at most (and a rail's length at least), the logs 1.7 by 0.9 at most, nothing over 1.7", () => {
    const bad = [];
    const seen = new Set();
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      for (const t of markThings(w)) {
        if (t.why !== "drawn") continue;
        seen.add(t.name);
        const along = stretch(t, t.a, t.a), across = stretch(t, t.b, t.a);
        if (t.name === "sawhorse" && (along > 1.2 + 1e-9 || along < 1.1)) bad.push("sawhorse " + along);
        if (t.name === "logs" && (along > 1.7 || along < 1.4 || across > 0.9)) bad.push("logs " + along + " x " + across);
        if (Math.max(along, across) > 1.7) bad.push(t.name + " " + along + " x " + across);
      }
    }
    expect(bad).toEqual([]);
    for (const name of ["sawhorse", "logs", "pipe", "bucket", "cross"]) expect(seen.has(name), name).toBe(true);
  }, T);
});

describe("the tags' faces", () => {
  /** The corners of quad `q`: bottom left, bottom right, top right, top left, as arrays [x, y, z]; and its uvs. */
  const quad = (g, q) => ({
    p: [0, 1, 2, 3].map((c) => [g.positions[q * 12 + c * 3], g.positions[q * 12 + c * 3 + 1], g.positions[q * 12 + c * 3 + 2]]),
    uv: [0, 1, 2, 3].map((c) => [g.uvs[q * 8 + c * 2], g.uvs[q * 8 + c * 2 + 1]]),
    n: [g.normals[q * 12], g.normals[q * 12 + 1], g.normals[q * 12 + 2]],
  });
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
  /** How a quad is laid: the way its first triangle turns against its stored normal, and which way its texture's u and its up cross. */
  const handed = (f) => {
    const winding = unit(crs(sub(f.p[1], f.p[0]), sub(f.p[2], f.p[1])));
    // u grows along the first edge (uv 0 -> 1); the picture's top is where v is smallest.
    const u = unit(sub(f.p[1], f.p[0]));
    const dv = (f.uv[3][1] - f.uv[0][1]);
    const up = unit(sub(f.p[3], f.p[0]).map((x) => x * Math.sign(-dv)));
    return { winding: dot(winding, f.n), letters: dot(crs(u, up), f.n) };
  };

  it("lay the lettering the way the switchboard's plaques are laid (the engine's winding and a picture that reads left to right), facing the path, on both sides of a path", () => {
    const phone = phoneSigns(worldOf(17)).find((s) => s.id === "site0");
    const ref = handed({ p: [0, 1, 2, 3].map((c) => [...phone.geometry.positions.slice(c * 3, c * 3 + 3)]), uv: [0, 1, 2, 3].map((c) => [...phone.geometry.uvs.slice(c * 2, c * 2 + 2)]), n: [...phone.geometry.normals.slice(0, 3)] });
    expect(Math.abs(ref.winding)).toBeCloseTo(1, 5);
    expect(Math.abs(ref.letters)).toBeCloseTo(1, 5);
    const bad = [];
    const sides = new Set();
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      for (const tag of markTags(w)) {
        const owners = markThings(w).filter((x) => x.why === "drawn" && x.name === "stake" && x.mark.theme === tag.theme);
        owners.forEach((x, q) => {
          sides.add(x.mark.side);
          const f = quad(tag.geometry, q);
          const h = handed(f);
          if (Math.abs(h.winding - ref.winding) > 1e-4) bad.push(seed + "/" + x.index + " winding " + h.winding);
          if (Math.abs(h.letters - ref.letters) > 1e-4) bad.push(seed + "/" + x.index + " letters " + h.letters);
          // the stored normal is the winding's (the engine turns a triangle against its normal) and the same on all four corners
          const geometric = unit(crs(sub(f.p[1], f.p[0]), sub(f.p[2], f.p[1])).map((c) => -c * Math.sign(-ref.winding)));
          if (Math.hypot(geometric[0] - f.n[0], geometric[1] - f.n[1], geometric[2] - f.n[2]) > 1e-4) bad.push(seed + "/" + x.index + " normal");
          // and it faces the path: toward the nearest point of the centre line from the plate
          const c = [0, 1, 2].map((k) => (f.p[0][k] + f.p[2][k]) / 2);
          const line = w.paths[x.mark.path].line;
          let best = Infinity, to = null;
          for (let i = 1; i < line.length; i++) {
            const a = line[i - 1], b = line[i];
            const ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez;
            const s = l2 > 0 ? Math.min(1, Math.max(0, ((c[0] - a.x) * ex + (c[2] - a.z) * ez) / l2)) : 0;
            const d = Math.hypot(a.x + ex * s - c[0], a.z + ez * s - c[2]);
            if (d < best) { best = d; to = [a.x + ex * s - c[0], 0, a.z + ez * s - c[2]]; }
          }
          if (!(dot(f.n, unit(to)) > 0)) bad.push(seed + "/" + x.index + " faces away from the path");
        });
      }
    }
    expect(bad).toEqual([]);
    expect([...sides].sort()).toEqual([-1, 1]);
  }, T);
});
