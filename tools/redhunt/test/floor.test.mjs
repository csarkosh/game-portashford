import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { cellDist } from "../../../client/src/wood/world/geom.ts";
import { onGround } from "../../../client/src/wood/world/walk.ts";
import { layerIndex } from "../../../client/src/game/town/townLayers.ts";
import { FLOOR_CELL, FLOOR_STEP, TRAIL_EDGE, WOBBLE_REACH, floorGeometry, trailBlend, floorReach } from "../../../client/src/game/redhunt/floor.ts";
import { nightFor } from "../../../client/src/game/redhunt/night.ts";
import { CHURCH_WORN, gladeTracks, trailDistance } from "../../../client/src/game/redhunt/trails.ts";

const T = 120000;
const GRAVEL = layerIndex("gravel");
const MUD = layerIndex("mud");
// The tier's moss wear (`night.ts`): the amount at full blend.
const mossOf = (low) => nightFor(low ? "low" : "high").mossWear;
// A vertex is pale earth ("trail") where its moss wear amount, `mossWear * blend`, is under half of full: that is blend < 0.5, the amount the surface record carries (the tint also carries it, but is multiplied by the moon's shade).
const pale = (g, v, low) => g.surface[v * 12 + 1] < mossOf(low) * 0.5;
// Counts what is wrong and keeps the first few, so a loop over every vertex makes one assertion, not millions.
const tally = () => {
  const t = { count: 0, first: [] };
  t.add = (message) => {
    t.count++;
    if (t.first.length < 4) t.first.push(message);
  };
  t.message = () => `${t.count} wrong, first: ${t.first.join("; ")}`;
  return t;
};
const RING = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, 0.7071], [-0.7071, -0.7071]];
const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};
// The test's own seeded stream (mulberry32), so the points are the same on every run.
const stream = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

describe("the floor's trail band", () => {
  it("is the live game's smoothstep from 1.12 m to 2.63 m", () => {
    expect(trailBlend(0)).toBe(0);
    expect(trailBlend(1.12)).toBe(0);
    expect(trailBlend(2.63)).toBe(1);
    expect(trailBlend(40)).toBe(1);
    let last = 0;
    for (let d = 1.12; d <= 2.63; d += 0.01) {
      const b = trailBlend(d);
      expect(b).toBeGreaterThanOrEqual(last);
      last = b;
    }
    expect(trailBlend(1.875)).toBeCloseTo(0.5, 6);
  });

  it("is drawn from the same ground as the walking rule: no pale earth where the rule refuses, no wood where it accepts, no pale plain in the glade", () => {
    // Tolerance for (a): a pale vertex has blend under a half, so it is under the band's midpoint (1.875 m) plus the wobble from a trail surface;
    // the band's far edge, 2.63 m, plus the wobble's reach and one grid step is the loose bound used (the vertex may lie a step from the one that decided it).
    // The search for a walkable point is in 0.5 m rings, finer than the narrowest walkable thing (a path is 5 m wide).
    const hits = { pale: 0, walkable: 0, glade: 0 };
    for (const seed of [1, 7, 13, 17, 29, 48]) {
      const w = worldOf(seed);
      const road = (p) => Math.min(trailDistance(w, p), ...w.junctions.filter((j) => j.r > w.half).map((j) => Math.max(0, Math.hypot(p.x - j.at.x, p.z - j.at.z) - j.r)));
      for (const low of [false, true]) {
        const step = FLOOR_STEP(low);
        const reach = TRAIL_EDGE.far + WOBBLE_REACH + step;
        // The ring for (b): 2 m inside (a path is 5 m wide, so 2 m inside leaves under half a metre from its centre line, well inside the pale band), or two grid steps if larger.
        const inside = Math.max(2, 2 * step);
        const near = (p) => {
          if (onGround(w, p, 0)) return true;
          for (let r = 0.5; r <= reach; r += 0.5) {
            const n = Math.max(8, Math.ceil(r * 8));
            for (let k = 0; k < n; k++) {
              const a = (k / n) * Math.PI * 2;
              if (onGround(w, { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }, 0)) return true;
            }
          }
          return false;
        };
        for (const c of floorGeometry(w, low)) {
          const g = c.geo;
          for (let v = 0; v < g.positions.length / 3; v++) {
            const p = { x: g.positions[v * 3], z: g.positions[v * 3 + 2] };
            const fromTower = Math.hypot(p.x - w.tower.x, p.z - w.tower.z);
            const isPale = pale(g, v, low);
            if (isPale) {
              hits.pale++;
              // (a) pale earth only within reach of ground the rules accept.
              if (!near(p)) throw new Error(`seed ${seed} low ${low}: pale earth at ${p.x},${p.z} is farther than ${reach} m from any walkable point`);
            }
            // (b) ground the rules accept, 2 m inside, outside the glade, is pale earth.
            if (fromTower > w.glade && onGround(w, p, 0) && RING.every(([dx, dz]) => onGround(w, { x: p.x + dx * inside, z: p.z + dz * inside }, 0))) {
              hits.walkable++;
              if (!isPale) throw new Error(`seed ${seed} low ${low}: walkable ground at ${p.x},${p.z} is drawn as wood (moss ${g.surface[v * 12 + 1]})`);
            }
            // (c) inside the glade, outside the church ground and the soft edges of every trail surface: the wood's floor at full blend.
            const edge = TRAIL_EDGE.far + WOBBLE_REACH;
            // Inside the church ground too, past the belfry's trodden plate and its soft edge; and the plate itself (within 4 m of the tower) is pale earth.
            if (fromTower < 4 && !pale(g, v, low)) throw new Error(`seed ${seed} low ${low}: the belfry's plate at ${p.x},${p.z} is not pale earth`);
            const plateEdge = CHURCH_WORN + 1.5 + WOBBLE_REACH;
            if (fromTower < w.glade && fromTower > (fromTower <= w.wall ? plateEdge : w.wall + edge) && road(p) > edge && !w.areas.some((a) => cellDist(a, p) < edge)) {
              hits.glade++;
              if (g.surface[v * 12 + 1] !== Math.fround(mossOf(low))) throw new Error(`seed ${seed} low ${low}: glade floor at ${p.x},${p.z} is not the wood's (moss ${g.surface[v * 12 + 1]})`);
            }
          }
        }
      }
    }
    expect(hits.pale).toBeGreaterThan(10000);
    expect(hits.walkable).toBeGreaterThan(5000);
    expect(hits.glade).toBeGreaterThan(2000);
  }, T);

  it("has a trail within the plate's reach of the tower on every seed: the glade's tracks reach it", () => {
    for (const seed of [1, 7, 13, 17, 29, 48]) {
      const w = worldOf(seed);
      let nearest = Infinity;
      for (const line of [...w.paths.map((p) => p.line), ...gladeTracks(w)]) for (const q of line) nearest = Math.min(nearest, Math.hypot(q.x - w.tower.x, q.z - w.tower.z));
      expect(nearest).toBeLessThan(CHURCH_WORN + 0.5);
    }
  }, T);

  it("draws the glade's tracks only where the rules let a body walk, through a gate, to the plate", () => {
    for (const seed of [1, 7, 13, 17, 29, 48]) {
      const w = worldOf(seed);
      const tracks = gladeTracks(w);
      expect(tracks.length).toBeGreaterThanOrEqual(3);
      for (const line of tracks) {
        let crossed = false;
        for (let k = 0; k < line.length; k++) {
          const q = line[k];
          const r = Math.hypot(q.x - w.tower.x, q.z - w.tower.z);
          if (k > 0) expect(Math.hypot(q.x - line[k - 1].x, q.z - line[k - 1].z)).toBeLessThanOrEqual(3.0001);
          // (1) the rules accept it, (2) it is outside the wall until it is at a gate, within 0.2 m of the ring after.
          if (!onGround(w, q, 0)) throw new Error(`seed ${seed}: a track point at ${q.x},${q.z} is not walkable ground`);
          if (r < w.wall - 0.2) crossed = true;
          if (!crossed) expect(r).toBeGreaterThanOrEqual(w.wall - 0.2);
          else {
            // Inside the ring: on the ray through one of the gates.
            const through = w.gates.some((g) => {
              const gx = g.at.x - w.tower.x, gz = g.at.z - w.tower.z, gl = Math.hypot(gx, gz);
              return Math.abs((q.x - w.tower.x) * gz - (q.z - w.tower.z) * gx) / gl < 0.2;
            });
            expect(through).toBe(true);
          }
        }
        const last = line[line.length - 1];
        expect(Math.hypot(last.x - w.tower.x, last.z - w.tower.z)).toBeLessThanOrEqual(CHURCH_WORN + 0.5);
        expect(crossed).toBe(true);
      }
      expect(gladeTracks(makeWorld(seed))).toEqual(tracks);
    }
  }, T);

  it("keeps every track sample clear of every solid glade tree by its radius and a metre", () => {
    for (const seed of [1, 7, 13, 17, 29, 48]) {
      const w = worldOf(seed);
      const wrong = tally();
      expect(w.trees.length, `seed ${seed} has glade trees`).toBeGreaterThan(0);
      for (const line of gladeTracks(w)) {
        for (const q of line) {
          for (const t of w.trees) {
            const gap = Math.hypot(q.x - t.x, q.z - t.z) - t.r;
            if (!(gap > 1)) wrong.add(`seed ${seed}: the track at ${q.x.toFixed(2)},${q.z.toFixed(2)} is ${gap.toFixed(2)} m from the trunk of the tree at ${t.x.toFixed(2)},${t.z.toFixed(2)} (r ${t.r.toFixed(2)})`);
          }
        }
      }
      expect(wrong.count, wrong.message()).toBe(0);
    }
  }, T);

  it("wears the gravel layer on no trail: only a site's cells keep it", () => {
    for (const seed of [1, 7, 17]) {
      const w = worldOf(seed);
      let gravel = 0;
      const wrong = tally();
      for (const c of floorGeometry(w, false)) {
        const g = c.geo;
        for (let v = 0; v < g.positions.length / 3; v++) {
          if (g.surface[v * 12] !== GRAVEL) continue;
          gravel++;
          const p = { x: g.positions[v * 3], z: g.positions[v * 3 + 2] };
          if (!w.areas.some((a) => cellDist(a, p) <= 1)) wrong.add(`seed ${seed}: gravel at ${p.x},${p.z} is not in a site's cells`);
        }
      }
      expect(wrong.count, wrong.message()).toBe(0);
      expect(gravel).toBeGreaterThan(100);
    }
  }, T);
});

describe("the floor's cells", () => {
  it("cover every point the walk accepts", () => {
    for (const seed of [1, 7, 17]) {
      const w = worldOf(seed);
      const cells = new Set(floorGeometry(w, false).map((c) => c.i + ":" + c.j));
      const rnd = stream(seed * 31 + 5);
      let n = 0;
      for (let i = 0; i < 2000; i++) {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * w.radius;
        const p = { x: w.tower.x + Math.cos(a) * r, z: w.tower.z + Math.sin(a) * r };
        if (!onGround(w, p, 0)) continue;
        n++;
        expect(cells.has(Math.floor(p.x / FLOOR_CELL) + ":" + Math.floor(p.z / FLOOR_CELL))).toBe(true);
      }
      expect(n).toBeGreaterThan(100);
      for (const c of floorGeometry(w, false)) {
        const reach = floorReach(w);
        expect(Math.hypot(c.x - w.tower.x, c.z - w.tower.z)).toBeLessThan(reach + FLOOR_CELL);
      }
    }
  }, T);

  it("stay under the vertex and cell budgets on both tiers", () => {
    for (const seed of [1, 7, 13, 29, 48]) {
      const w = worldOf(seed);
      for (const [low, most] of [[false, 4500], [true, 1200]]) {
        const cells = floorGeometry(w, low);
        expect(cells.length).toBeLessThan(400);
        for (const c of cells) expect(c.geo.positions.length / 3).toBeLessThan(most);
      }
    }
  }, T);

  it("are plain flat arrays: height 0, up normals, a surface record and a UV a vertex", () => {
    const w = worldOf(17);
    for (const low of [false, true]) {
      const step = FLOOR_STEP(low);
      expect(step).toBe(low ? 2 : 1);
      for (const c of floorGeometry(w, low)) {
        const g = c.geo, n = g.positions.length / 3;
        expect(n).toBe((FLOOR_CELL / step + 1) ** 2);
        expect(g.normals.length).toBe(n * 3);
        expect(g.colors.length).toBe(n * 4);
        expect(g.uvs.length).toBe(n * 2);
        expect(g.surface.length).toBe(n * 12);
        expect(g.indices.length).toBe((FLOOR_CELL / step) ** 2 * 6);
        const wrong = tally();
        for (let v = 0; v < n; v++) {
          if (g.positions[v * 3 + 1] !== 0) wrong.add(`low ${low}: vertex ${v} of cell ${c.i},${c.j} is not at height 0`);
          if (g.normals[v * 3 + 1] !== 1) wrong.add(`low ${low}: vertex ${v} of cell ${c.i},${c.j} has no up normal`);
        }
        for (const i of g.indices) if (i >= n) wrong.add(`low ${low}: an index ${i} is past the ${n} vertices`);
        // Wound as the town's polygons are: the right-handed turn of a face's corners points down, so its front looks up.
        for (let t = 0; t < g.indices.length; t += 3) {
          const P = (k) => [g.positions[g.indices[t + k] * 3], g.positions[g.indices[t + k] * 3 + 2]];
          const [a, b, d] = [P(0), P(1), P(2)];
          // The y of (b - a) x (d - a): e1z * e2x - e1x * e2z.
          const normalY = (b[1] - a[1]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[1] - a[1]);
          if (!(normalY < 0)) wrong.add(`low ${low}: triangle ${t / 3} of cell ${c.i},${c.j} faces down`);
        }
        for (const arr of [g.positions, g.colors, g.uvs, g.surface]) {
          let bad = 0;
          for (const x of arr) if (!Number.isFinite(x)) bad++;
          if (bad > 0) wrong.add(`low ${low}: ${bad} numbers are not finite in cell ${c.i},${c.j}`);
        }
        expect(wrong.count, wrong.message()).toBe(0);
      }
    }
  }, T);

  it("lay pale earth on the trail and the wood's mud under moss round it, the same composition on Low, with no layer switch between them", () => {
    const w = worldOf(17);
    for (const low of [false, true]) {
      let trail = 0, wood = 0;
      const wrong = tally();
      for (const c of floorGeometry(w, low)) {
        const g = c.geo;
        for (let v = 0; v < g.positions.length / 3; v++) {
          const layer = g.surface[v * 12], wear = g.surface[v * 12 + 1], kind = g.surface[v * 12 + 2];
          const p = { x: g.positions[v * 3], z: g.positions[v * 3 + 2] };
          if (layer !== GRAVEL && layer !== MUD) wrong.add(`low ${low}: layer ${layer} at ${p.x},${p.z} is neither gravel nor mud`);
          if (layer === GRAVEL) continue;
          if (trailDistance(w, p) < 1.12 - WOBBLE_REACH && Math.hypot(p.x - w.tower.x, p.z - w.tower.z) > w.glade) {
            trail++;
            if (!(wear < mossOf(low) * 0.5)) wrong.add(`low ${low}: trail at ${p.x},${p.z} wears ${wear} moss`);
          }
          const surfaceD = Math.min(trailDistance(w, p), Math.max(0, Math.hypot(p.x - w.tower.x, p.z - w.tower.z) - w.wall),
            ...w.junctions.filter((j) => j.r > w.half).map((j) => Math.max(0, Math.hypot(p.x - j.at.x, p.z - j.at.z) - j.r)), ...w.areas.map((a) => cellDist(a, p)));
          if (surfaceD > 2.63 + WOBBLE_REACH) {
            wood++;
            if (kind !== 0) wrong.add(`low ${low}: wood at ${p.x},${p.z} has wear kind ${kind}`);
            if (Math.abs(wear - mossOf(low)) > 1e-5) wrong.add(`low ${low}: wood at ${p.x},${p.z} wears ${wear}, not the tier's ${mossOf(low)}`);
          }
        }
      }
      expect(wrong.count, wrong.message()).toBe(0);
      expect(trail).toBeGreaterThan(200);
      expect(wood).toBeGreaterThan(2000);
    }
  }, T);

  it("are the same for the same seed and different for another", () => {
    const a = floorGeometry(worldOf(7), false);
    const b = floorGeometry(makeWorld(7), false);
    const c = floorGeometry(worldOf(17), false);
    expect(b.map((x) => [x.i, x.j])).toEqual(a.map((x) => [x.i, x.j]));
    for (let k = 0; k < a.length; k++) {
      expect(Array.from(b[k].geo.surface)).toEqual(Array.from(a[k].geo.surface));
      expect(Array.from(b[k].geo.colors)).toEqual(Array.from(a[k].geo.colors));
    }
    expect(c.map((x) => x.i + ":" + x.j)).not.toEqual(a.map((x) => x.i + ":" + x.j));
  }, T);

  it("darkens the yard inside the church's wall by the tier's gain, blends back to 1 over the last metre, and leaves the ground outside it as it was", () => {
    const w = makeWorld(17);
    for (const low of [false, true]) {
      const gain = nightFor(low ? "low" : "high").floorYard;
      expect(gain).toBeLessThan(1);
      const dark = floorGeometry(w, low);
      const plain = floorGeometry(w, low, undefined, 1);
      const seen = { 3: 0, 9: 0, 13: 0, seam: 0 };
      for (let c = 0; c < dark.length; c++) {
        const a = dark[c].geo, b = plain[c].geo;
        for (let v = 0; v < a.positions.length / 3; v++) {
          const d = Math.hypot(a.positions[v * 3] - w.tower.x, a.positions[v * 3 + 2] - w.tower.z);
          const ratio = b.colors[v * 4] > 0 ? a.colors[v * 4] / b.colors[v * 4] : 1;
          for (const at of [3, 9]) if (Math.abs(d - at) < 0.3) { seen[at]++; expect(ratio).toBeCloseTo(gain, 5); expect(a.surface[v * 12 + 4]).toBeCloseTo(b.surface[v * 12 + 4] * gain, 5); }
          if (d >= w.wall + 0.01) { seen[13]++; expect(Array.from(a.colors.slice(v * 4, v * 4 + 4))).toEqual(Array.from(b.colors.slice(v * 4, v * 4 + 4))); }
          if (d > w.wall - 1 && d < w.wall) { seen.seam++; expect(ratio).toBeGreaterThanOrEqual(gain - 1e-6); expect(ratio).toBeLessThanOrEqual(1 + 1e-6); }
        }
      }
      expect(seen[3]).toBeGreaterThan(0); expect(seen[9]).toBeGreaterThan(0); expect(seen[13]).toBeGreaterThan(0); expect(seen.seam).toBeGreaterThan(0);
    }
  }, T);
});
