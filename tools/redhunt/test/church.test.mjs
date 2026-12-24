import { nightFor } from "../../../client/src/game/redhunt/night.ts";
import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { BODY_R } from "../../../client/src/wood/world/step.ts";
import { townLayer } from "../../../client/src/game/town/townLayers.ts";
import { churchFrame } from "../../../client/src/game/redhunt/churchFrame.ts";
import { BELFRY_POST, BELL_HANG, PILLAR, bellGeometry, bellPose, bellQuaternionInto, belfryGeometry, gatePillars, wallGeometry, wallPieces } from "../../../client/src/game/redhunt/church.ts";
import { woodLayers } from "../../../client/src/game/redhunt/layers.ts";
import { CHURCH_LAYERS } from "../../../client/src/game/redhunt/joinery.ts";
import { handsetGeometry, phoneGeometry } from "../../../client/src/game/redhunt/phone.ts";
import { lampGeometry } from "../../../client/src/game/redhunt/lamps.ts";
import { EYE_CLEAR, gap, standsNear } from "../../../client/src/game/redhunt/clearance.ts";
import { GROUND_Y } from "../../../client/src/game/redhunt/redWorld.ts";
import { churchFootprints } from "../../../client/src/game/redhunt/church.ts";
import { constrain, gateEndPoints } from "../../../client/src/wood/world/walk.ts";

const SEEDS = [1, 7, 13, 17, 29, 48];
const T = 120000;
const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};
/** Vertices of a geometry as church-frame points (x right, y up, z forward). */
function inFrame(world, g) {
  const f = churchFrame(world);
  const out = [];
  for (let i = 0; i < g.positions.length; i += 3) {
    const dx = g.positions[i] - f.origin.x, dz = g.positions[i + 2] - f.origin.z;
    out.push([dx * f.right.x + dz * f.right.z, g.positions[i + 1], dx * f.forward.x + dz * f.forward.z]);
  }
  return out;
}
const verts = (g) => g.positions.length / 3;
const plan = (world, g) => {
  const out = [];
  for (let i = 0; i < g.positions.length; i += 3) out.push({ x: g.positions[i], z: g.positions[i + 2], y: g.positions[i + 1] });
  return out;
};
const ringDist = (world, p) => Math.hypot(p.x - world.tower.x, p.z - world.tower.z);
const inOpening = (world, p, slack = 1e-6) => {
  const d = ringDist(world, p) || 1;
  const r = { x: world.tower.x + ((p.x - world.tower.x) / d) * world.wall, z: world.tower.z + ((p.z - world.tower.z) / d) * world.wall };
  return world.gates.some((g) => Math.hypot(r.x - g.at.x, r.z - g.at.z) < g.half - slack);
};

describe("the belfry", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": stands within the live bounds, on four posts, its front gable on forward", () => {
      const w = worldOf(seed);
      const g = belfryGeometry(w, "high");
      const pts = inFrame(w, g);
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), zs = pts.map((p) => p[2]);
      expect(Math.max(...xs.map(Math.abs))).toBeLessThan(3.2); // the brief says 3.1; its own table (the fascia boards at x 1.52, 4.09 long, rolled 0.716) reaches 3.14
      expect(Math.max(...zs.map(Math.abs))).toBeLessThan(2.7);
      expect(Math.min(...ys)).toBeGreaterThan(-0.07);
      expect(Math.min(...ys)).toBeLessThan(0.05);
      expect(Math.max(...ys)).toBeGreaterThan(11.7);
      expect(Math.max(...ys)).toBeLessThan(11.8);
      // The posts' tops (y 6.95) are four clusters of timber vertices centred on (±2.24, ±1.86).
      const tops = pts.filter((p) => Math.abs(p[1] - 6.95) < 1e-3);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const mine = tops.filter((p) => Math.sign(p[0]) === sx && Math.sign(p[2]) === sz);
        expect(mine.length, "post " + sx + "," + sz).toBeGreaterThan(0);
        const cx = (Math.min(...mine.map((p) => p[0])) + Math.max(...mine.map((p) => p[0]))) / 2;
        const cz = (Math.min(...mine.map((p) => p[2])) + Math.max(...mine.map((p) => p[2]))) / 2;
        expect(Math.abs(cx - sx * 2.24)).toBeLessThan(0.01);
        expect(Math.abs(cz - sz * 1.86)).toBeLessThan(0.01);
      }
      // The vent's set-back boards (centred at z 1.80) are on forward's side only.
      const back = (sign) => pts.filter((p) => p[1] > 6.7 && p[1] < 8.9 && Math.abs(p[0]) < 0.4 && Math.sign(p[2]) === sign && Math.abs(Math.abs(p[2]) - 1.80) < 0.06).length;
      expect(back(1)).toBeGreaterThan(0);
      expect(back(-1)).toBe(0);
    }, T);
  }

  it("is the same on two builds of a seed, and seeds 1 and 7 differ only in the frame and the roof slabs' lengths", () => {
    const a = belfryGeometry(worldOf(17), "high"), b = belfryGeometry(worldOf(17), "high");
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    const w1 = worldOf(1), w7 = worldOf(7);
    const p1 = inFrame(w1, belfryGeometry(w1, "high")), g7 = belfryGeometry(w7, "high"), p7 = inFrame(w7, g7);
    expect(p1.length).toBe(p7.length);
    const roof = townLayer("roof_shingle").index;
    let differing = 0;
    for (let i = 0; i < p1.length; i++) {
      if (Math.hypot(p1[i][0] - p7[i][0], p1[i][1] - p7[i][1], p1[i][2] - p7[i][2]) > 1e-3) {
        differing++;
        expect(g7.surface[i * 12]).toBe(roof);
      }
    }
    expect(differing).toBeGreaterThan(0);
  }, T);
});

describe("the churchyard wall", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": blocks and bars hug the circle and leave every gateway open; pillars stand beside the gate end points; the top is 1.9 to 2.3 m", () => {
      const w = worldOf(seed);
      for (const tier of ["high", "low"]) {
        const wall = wallPieces(w, tier);
        let top = 0;
        for (const part of [wall.base, wall.railing]) {
          for (const p of plan(w, part)) {
            expect(Math.abs(ringDist(w, p) - w.wall)).toBeLessThanOrEqual(BODY_R);
            expect(inOpening(w, p)).toBe(false);
            top = Math.max(top, p.y);
          }
        }
        expect(top).toBeGreaterThan(1.9);
        expect(top).toBeLessThan(2.3);
        // Each pillar stands on the wall's side of a walk end point, its gateway face at the point: of its four plan corners two are 0.19 m from the point (the gateway face's, the pillar being 0.38 across the wall) and two 0.60 m,
        // and no part of the shaft is in the opening (but a hair, the face being square to the ring at the pillar's centre).
        const ends = w.gates.flatMap((g) => gateEndPoints(w, g));
        for (const e of ends) {
          const shaft = plan(w, wall.pillars).filter((p) => p.y < 2.6 && Math.hypot(p.x - e.x, p.z - e.z) < 0.8);
          const corners = [];
          for (const p of shaft) if (!corners.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 1e-6)) corners.push(p);
          expect(corners.length).toBe(4);
          const d = corners.map((c) => Math.hypot(c.x - e.x, c.z - e.z)).sort((a, b) => a - b);
          expect(d[0]).toBeGreaterThan(PILLAR.depth / 2 - 0.01);
          expect(d[1]).toBeLessThan(PILLAR.depth / 2 + 0.01);
          expect(d[2]).toBeGreaterThan(Math.hypot(PILLAR.across, PILLAR.depth / 2) - 0.01);
          for (const p of shaft) expect(inOpening(w, p, 0.01)).toBe(false);
        }
        const pil = gatePillars(w);
        expect(pil.length).toBe(2 * w.gates.length);
        // A lantern stands at each pillar's centre, 0.285 m from its end point along the wall.
        for (const q of pil) expect(ends.some((e) => Math.abs(Math.hypot(e.x - q.at.x, e.z - q.at.z) - PILLAR.across / 2) < 0.01)).toBe(true);
        expect(wall.bars).toBeGreaterThan(100);
      }
    }, T);
  }

  it("has at most 55% as many bars on Low as on High", () => {
    for (const seed of SEEDS) expect(wallPieces(worldOf(seed), "low").bars).toBeLessThanOrEqual(0.55 * wallPieces(worldOf(seed), "high").bars);
  }, T);
});

describe("the gate pillars and where a walker can stand", () => {
  const OPEN = { gates: 7, done: 7 };
  /** The plan corners of one pillar's shaft: the vertices of `pillars` under the cap, within 0.8 m of its end point `e` (its corners are up to 0.64 m off the point). */
  const shaftOf = (world, wall, e) => plan(world, wall.pillars).filter((p) => p.y < 2.6 && Math.hypot(p.x - e.x, p.z - e.z) < 0.8);
  /** Distance from `p` to the convex hull of `pts` (negative inside, by how far in), by edges of the hull's four corners ordered about their centre. */
  const distTo = (pts, p) => {
    const cx = pts.reduce((a, q) => a + q.x, 0) / pts.length, cz = pts.reduce((a, q) => a + q.z, 0) / pts.length;
    const corners = [];
    for (const q of pts) if (!corners.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 1e-6)) corners.push(q);
    corners.sort((a, b) => Math.atan2(a.z - cz, a.x - cx) - Math.atan2(b.z - cz, b.x - cx));
    let inside = true, best = Infinity;
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % corners.length];
      const ex = b.x - a.x, ez = b.z - a.z, len2 = ex * ex + ez * ez;
      if (ex * (p.z - a.z) - ez * (p.x - a.x) < 0) inside = false;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / len2));
      best = Math.min(best, Math.hypot(p.x - a.x - t * ex, p.z - a.z - t * ez));
    });
    return inside ? -best : best;
  };
  for (const seed of SEEDS) {
    it("seed " + seed + ": no body the walk lets stand round a gate end point is inside a pillar, and on the gateway's side the eye is as far from the stone as it is from the pillar's face", () => {
      const w = worldOf(seed);
      const wall = wallPieces(w, "high");
      let samples = 0, inside = 0, nearest = Infinity, short = 0;
      for (const g of w.gates) {
        for (const e of gateEndPoints(w, g)) {
          const shaft = shaftOf(w, wall, e);
          expect(shaft.length, "a pillar stands at the end point").toBeGreaterThan(0);
          const cx = shaft.reduce((a, q) => a + q.x, 0) / shaft.length, cz = shaft.reduce((a, q) => a + q.z, 0) / shaft.length;
          // The unit vector along the wall, away from the opening, and how far a point is along it from the end point (negative: on the gateway's side).
          const away = { x: (cx - e.x) / Math.hypot(cx - e.x, cz - e.z), z: (cz - e.z) / Math.hypot(cx - e.x, cz - e.z) };
          for (let k = 0; k < 72; k++) {
            for (const r of [0.05, 0.15, 0.29, 0.4, 0.6]) {
              const want = { x: e.x + Math.cos((k / 72) * Math.PI * 2) * r, z: e.z + Math.sin((k / 72) * Math.PI * 2) * r };
              const at = constrain(w, OPEN, want, want, BODY_R);
              samples++;
              const d = distTo(shaft, at);
              if (d < 0) inside++;
              nearest = Math.min(nearest, d);
              const along = (at.x - e.x) * away.x + (at.z - e.z) * away.z;
              // (a centimetre of slack: the face is square to the ring at the pillar's centre, 0.285 m round the ring from the point, not to the line from the point)
              if (along < 0 && d < -along - 0.01) short++;
            }
          }
        }
      }
      expect(samples).toBeGreaterThan(1000);
      expect(inside, "samples inside a pillar").toBe(0);
      expect(short, "gateway-side samples nearer a pillar than their distance from its face's plane").toBe(0);
      // The body's reach (0.29 m) is 5 mm more than a pillar's half width (0.285 m), so the least gap, beside a pillar on the wall's line or at its gateway corner, was a few millimetres before the wall and the pillars were thinned (now at least EYE_CLEAR, below): outside, never in.
      expect(nearest, "the walker's body centre is never nearer the stone than the eye's clearance (the least gap, m)").toBeGreaterThanOrEqual(EYE_CLEAR);
    }, T);
  }
});

describe("the eye's clearance at the church", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": every vertex of the drawn stone base and pillar shafts under 2 m lies inside a footprint of churchFootprints", () => {
      const w = worldOf(seed);
      const feet = churchFootprints(w);
      const wall = wallPieces(w, "high");
      const out = [];
      for (const part of [wall.base, wall.pillars]) for (const p of plan(w, part)) if (p.y - GROUND_Y < 2 && !feet.some((f) => gap(f, p) <= 1e-6)) out.push(p);
      expect(out.slice(0, 3), "vertices outside every footprint (" + out.length + ")").toEqual([]);
    }, T);
  }

  for (const seed of SEEDS) {
    it("seed " + seed + ": every place the walk lets a body stand round a gate end point or the wall is at least 0.09 m from every footprint of the church", () => {
      const w = worldOf(seed);
      const feet = churchFootprints(w);
      expect(feet.length).toBeGreaterThan(20);
      const centres = [];
      for (const g of w.gates) for (const e of gateEndPoints(w, g)) centres.push(e);
      for (let k = 0; k < 24; k++) centres.push({ x: w.tower.x + Math.cos((k / 24) * Math.PI * 2) * w.wall, z: w.tower.z + Math.sin((k / 24) * Math.PI * 2) * w.wall });
      let stands = 0, least = Infinity, where = null;
      for (const c of centres) {
        for (const s of standsNear(w, c, 1.2, 0.1)) {
          stands++;
          for (const f of feet) {
            const d = gap(f, s);
            if (d < least) { least = d; where = { stand: s, near: c }; }
          }
        }
      }
      expect(stands).toBeGreaterThan(5000);
      expect(least, "the least gap (m) at " + JSON.stringify(where)).toBeGreaterThanOrEqual(EYE_CLEAR);
    }, T);
  }
});

describe("the church's cost, layers and place", () => {
  it("is under 60,000 vertices on High and 30,000 on Low (belfry + wall + bell)", () => {
    for (const [tier, cap] of [["high", 60000], ["low", 30000]]) {
      let worst = 0;
      for (const seed of SEEDS) {
        const w = worldOf(seed);
        const n = verts(belfryGeometry(w, tier)) + verts(wallGeometry(w, tier)) + verts(bellGeometry(tier));
        worst = Math.max(worst, n);
      }
      expect(worst).toBeLessThan(cap);
    }
  }, T);

  it("every layer the church's meshes use is loaded for the episode, and the list is the joinery's own layers", () => {
    const loaded = new Set(woodLayers.map((l) => l.index));
    expect([...CHURCH_LAYERS].sort()).toEqual(["metal_aged", "planks_weathered", "roof_shingle", "stone"]);
    for (const seed of [1, 17]) {
      const w = worldOf(seed);
      for (const g of [belfryGeometry(w, "high"), wallGeometry(w, "high"), bellGeometry("high"), phoneGeometry(w, "high"), handsetGeometry(w, "high"), lampGeometry(w, "high").cages]) {
        const used = new Set();
        for (let v = 0; v < verts(g); v++) used.add(g.surface[v * 12]);
        for (const l of used) expect(loaded.has(l), "layer " + l).toBe(true);
      }
    }
  }, T);

  it("every array is consistent and finite", () => {
    const w = worldOf(17);
    // One verdict an array, one `expect` an array: a few hundred thousand `expect` calls took longer than the default limit under load.
    const bad = [];
    for (const [name, g] of [["belfry", belfryGeometry(w, "high")], ["wall", wallGeometry(w, "low")], ["bell", bellGeometry("low")]]) {
      const n = verts(g);
      const sizes = [[g.normals, n * 3], [g.colors, n * 4], [g.uvs, n * 2], [g.surface, n * 12]];
      for (const [arr, len] of sizes) if (arr.length !== len) bad.push(name + " length " + arr.length + " != " + len);
      let indexed = true;
      for (const i of g.indices) if (!(i < n)) indexed = false;
      if (!indexed) bad.push(name + " index out of range");
      for (const [label, arr] of [["positions", g.positions], ["normals", g.normals], ["colors", g.colors], ["uvs", g.uvs], ["surface", g.surface]]) {
        let finite = true;
        for (const v of arr) if (!Number.isFinite(v)) { finite = false; break; }
        if (!finite) bad.push(name + " " + label + " not finite");
      }
    }
    expect(bad).toEqual([]);
  }, T);

  it("the bell hangs from its own origin with the live size, and swings toward right for a positive angle", () => {
    const g = bellGeometry("high");
    const ys = []; let rim = 0;
    for (let i = 0; i < g.positions.length; i += 3) { ys.push(g.positions[i + 1]); if (g.positions[i + 1] < -2.2 && g.positions[i + 1] > -2.4) rim = Math.max(rim, Math.hypot(g.positions[i], g.positions[i + 2])); }
    expect(Math.max(...ys)).toBeLessThan(0.2); // the crown loop
    expect(Math.max(...ys)).toBeGreaterThan(-0.4);
    expect(rim).toBeCloseTo(1.57, 1);
    const w = worldOf(17), f = churchFrame(w);
    const rot = (q, v) => {
      // v' = q v q*
      const [x, y, z, s] = q;
      const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
      return [v[0] + s * t[0] + (y * t[2] - z * t[1]), v[1] + s * t[1] + (z * t[0] - x * t[2]), v[2] + s * t[2] + (x * t[1] - y * t[0])];
    };
    const still = bellPose(f, 0);
    expect(still.position[1]).toBeCloseTo(BELL_HANG.y, 9);
    expect(still.position[0]).toBeCloseTo(f.origin.x, 9);
    const swung = rot(bellPose(f, 0.3).quaternion, [0, -2, 0]);
    // The lip moves toward right by about 2 sin(0.3), and the hang's own axis (along forward) does not move.
    expect(swung[0] * f.right.x + swung[2] * f.right.z).toBeCloseTo(2 * Math.sin(0.3), 6);
    expect(swung[0] * f.forward.x + swung[2] * f.forward.z).toBeCloseTo(0, 9);
    expect(swung[1]).toBeCloseTo(-2 * Math.cos(0.3), 6);
  }, T);

  it("writes the bell's quaternion into the array it is given, the same numbers as the pose's", () => {
    const f = churchFrame(worldOf(17));
    const out = [9, 9, 9, 9];
    for (const angle of [0, 0.3, -0.48]) {
      expect(bellQuaternionInto(out, f, angle)).toBe(out);
      expect(out).toEqual(bellPose(f, angle).quaternion);
    }
  });

  it("lays the bell's colour as its tier's iron gain times the bell gain times the geometry's own sum", () => {
    // The colours are rgba: the alpha of every vertex is 1 and is left out. A casting's sum is its gains times a number that depends on the lathe's rings only (High 24 sides, Low 14),
    // so the pins hold through any retune of a tier's `iron` or `bell`.
    const sum = (g) => g.colors.reduce((a, v, i) => a + (i % 4 === 3 ? 0 : v), 0);
    const GEOMETRY = { high: 4837.787119, low: 2089.670214 };
    for (const tier of ["high", "low"]) {
      const c = nightFor(tier).church;
      expect(sum(bellGeometry(tier)) / (c.iron * c.bell), tier).toBeCloseTo(GEOMETRY[tier], 3);
    }
  }, T);
});

describe("the belfry's posts and digest", () => {
  it("the four posts' boxes stand from BELFRY_POST.top down by its height (top 6.95, centre 3.45), and the belfry's positions sum as pinned on seed 17", () => {
    const w = worldOf(17);
    const bad = [];
    for (const tier of ["high", "low"]) {
      const g = belfryGeometry(w, tier);
      let sum = 0;
      for (const v of g.positions) sum += Math.abs(v);
      expect(sum).toBeCloseTo(tier === "high" ? 59907.078 : 56388.51, 3);
    }
    const pts = inFrame(w, belfryGeometry(w, "high"));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const near = pts.filter((p) => Math.abs(p[0] - sx * 2.24) <= 0.181 && Math.abs(p[2] - sz * 1.86) <= 0.181);
      const tops = near.filter((p) => Math.abs(p[1] - BELFRY_POST.top) < 1e-5).length;
      const feet = near.filter((p) => Math.abs(p[1] - (BELFRY_POST.top - BELFRY_POST.height)) < 1e-5).length;
      if (tops < 4) bad.push("post " + sx + "," + sz + " top vertices " + tops);
      if (feet < 8) bad.push("post " + sx + "," + sz + " foot vertices " + feet);
    }
    expect(bad).toEqual([]);
    expect(BELFRY_POST.top - BELFRY_POST.height / 2).toBeCloseTo(3.45, 6);
  }, T);
});
