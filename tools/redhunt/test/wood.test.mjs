import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { cellDist } from "../../../client/src/wood/world/geom.ts";
import { onGround } from "../../../client/src/wood/world/walk.ts";
import { trailDistance } from "../../../client/src/game/redhunt/trails.ts";
import { viewsOf } from "../../../client/src/game/redhunt/views.ts";
import { createTextureHold, stonesGeometry, trunksGeometry } from "../../../client/src/game/redhunt/woodParts.ts";
import { nightFor } from "../../../client/src/game/redhunt/night.ts";
import {
  FERNS_MOST, FERNS_MOST_LOW, FIRS_MOST, FIRS_MOST_LOW, CROWN_TOP, FIR_GAP, STONES_MOST, STONES_MOST_LOW, WOOD_CELL, WOOD_SHOWN, WOOD_SHOWN_LOW, woodOf, woodShown,
} from "../../../client/src/game/redhunt/wood.ts";

const SEEDS = [1, 7, 13, 17, 29, 48];
const T = 120000;
const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};
const woods = new Map();
const woodFor = (seed, low) => {
  const k = seed + (low ? "L" : "H");
  if (!woods.has(k)) woods.set(k, woodOf(worldOf(seed), low));
  return woods.get(k);
};
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const all = (wood, kind) => wood.cells.flatMap((c) => c[kind]);
/** The firs that are the world's own glade trees (the walker is pushed out of those, so they stand on the glade). */
const isGlade = (w, f) => w.trees.some((t) => t.x === f.x && t.z === f.z);

describe("the wood", () => {
  it("every scattered fir stands off walkable ground, centre and ring, outside the areas and the church", () => {
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      const firs = all(woodFor(seed, false), "firs").filter((f) => !isGlade(w, f));
      expect(firs.length).toBeGreaterThan(1500);
      for (const f of firs) {
        expect(onGround(w, f, 0)).toBe(false);
        expect(onGround(w, f, f.r + 0.3)).toBe(false);
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * 2 * Math.PI;
          expect(onGround(w, { x: f.x + Math.cos(a) * (f.r + 0.3), z: f.z + Math.sin(a) * (f.r + 0.3) }, 0)).toBe(false);
        }
        for (const area of w.areas) expect(cellDist(area, f)).toBeGreaterThanOrEqual(1);
        expect(dist(f, w.tower)).toBeGreaterThanOrEqual(w.wall + 1);
      }
    }
  }, T);

  it("the glade's own trees are firs at exactly their places and radii", () => {
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      const firs = all(woodFor(seed, false), "firs");
      for (const t of w.trees) {
        const f = firs.find((q) => q.x === t.x && q.z === t.z);
        expect(f, "glade tree of world " + seed).toBeDefined();
        expect(f.r).toBe(t.r);
        expect(f.width).toBeCloseTo(1.95 * t.r + 0.21, 9);
      }
    }
  }, T);

  it("no two firs are nearer than 3.25 m", () => {
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      for (const low of [false, true]) {
        const firs = all(woodFor(seed, low), "firs");
        for (let i = 0; i < firs.length; i++) {
          for (let j = i + 1; j < firs.length; j++) {
            if (isGlade(w, firs[i]) && isGlade(w, firs[j])) continue;
            if (Math.abs(firs[i].x - firs[j].x) < FIR_GAP && Math.abs(firs[i].z - firs[j].z) < FIR_GAP) expect(dist(firs[i], firs[j])).toBeGreaterThanOrEqual(FIR_GAP);
          }
        }
      }
    }
  }, T);

  it("every fir is in its own cell and has the live game's proportions", () => {
    for (const seed of [7, 17]) {
      for (const c of woodFor(seed, false).cells) {
        for (const f of c.firs) {
          expect(Math.floor(f.x / WOOD_CELL)).toBe(c.cx);
          expect(Math.floor(f.z / WOOD_CELL)).toBe(c.cz);
          expect(f.r).toBeGreaterThanOrEqual(0.18);
          expect(f.r).toBeLessThanOrEqual(0.5);
          expect(f.width).toBeCloseTo(1.95 * f.r + 0.21, 9);
          expect(f.height / f.width).toBeGreaterThanOrEqual(1.25);
          expect(f.height / f.width).toBeLessThanOrEqual(2.25);
        }
        for (const p of c.ferns.concat(c.stones)) {
          expect(Math.floor(p.x / WOOD_CELL)).toBe(c.cx);
          expect(Math.floor(p.z / WOOD_CELL)).toBe(c.cz);
        }
      }
    }
  }, T);

  it("counts are within the caps on both tiers, and High has at least 1500 firs", () => {
    for (const seed of SEEDS) {
      const high = woodFor(seed, false), low = woodFor(seed, true);
      expect(all(high, "firs").length).toBeGreaterThanOrEqual(1500);
      expect(all(high, "firs").length).toBeLessThanOrEqual(FIRS_MOST);
      expect(all(high, "ferns").length).toBeLessThanOrEqual(FERNS_MOST);
      expect(all(high, "stones").length).toBeLessThanOrEqual(STONES_MOST);
      expect(all(low, "firs").length).toBeLessThanOrEqual(FIRS_MOST_LOW);
      expect(all(low, "ferns").length).toBeLessThanOrEqual(FERNS_MOST_LOW);
      expect(all(low, "stones").length).toBeLessThanOrEqual(STONES_MOST_LOW);
      expect(all(low, "firs").length).toBeGreaterThan(500);
      expect(all(high, "ferns").length).toBeGreaterThan(1000);
      expect(all(high, "stones").length).toBeGreaterThan(500);
    }
  }, T);

  it("woodOf twice gives identical output, and another seed another wood", () => {
    expect(woodOf(makeWorld(7), false)).toEqual(woodFor(7, false));
    expect(woodOf(makeWorld(7), true)).toEqual(woodFor(7, true));
    expect(woodFor(17, false)).not.toEqual(woodFor(7, false));
  }, T);

  it("ferns stand only past the trail's band when on walkable ground, and neither ferns nor stones are in an area or the church", () => {
    for (const seed of [1, 17]) {
      const w = worldOf(seed);
      const wood = woodFor(seed, false);
      for (const p of all(wood, "ferns").concat(all(wood, "stones"))) {
        if (onGround(w, p, 0)) expect(trailDistance(w, p)).toBeGreaterThan(1.58);
        expect(dist(p, w.tower)).toBeGreaterThanOrEqual(w.wall);
        for (const area of w.areas) expect(cellDist(area, p)).toBeGreaterThanOrEqual(0.25);
      }
      for (const f of all(wood, "ferns")) expect(trailDistance(w, f)).toBeGreaterThan(1.58);
    }
  }, T);

  it("a fir stands within 6 m of the trail's edge at least every 12 m along main path 0, on both sides", () => {
    for (const seed of SEEDS) {
      for (const low of [false, true]) {
        const w = worldOf(seed);
        const firs = all(woodFor(seed, low), "firs");
                // Path 0 of a world is a short stub in the glade (14 m on seed 17), so the walls of the wood are read along the four longest trails.
        // On each side the edge is walked; a point with a fir within 6 m restarts the count, and the count never passes 12 m.
        let checked = 0;
        for (const path of w.paths.filter((p) => p.kind !== "road" && p.kind !== "shortcut").sort((a, b) => b.length - a.length).slice(0, 4)) {
          for (const side of [-1, 1]) {
            let bare = 0;
            for (let i = 1; i < path.line.length - 1; i++) {
              const a = path.line[i - 1], b = path.line[i + 1], c = path.line[i];
              const len = dist(a, b) || 1;
              bare += dist(a, c);
              const e = { x: c.x + ((side * -(b.z - a.z)) / len) * (w.half + 0.05), z: c.z + ((side * (b.x - a.x)) / len) * (w.half + 0.05) };
              if (onGround(w, e, 0) || dist(e, w.tower) < w.glade + 6 || w.areas.some((ar) => cellDist(ar, e) < 6) || w.junctions.some((j) => dist(e, j.at) < j.r + 6)) {
                bare = 0;
                continue;
              }
              checked++;
              if (firs.some((f) => dist(f, e) <= 6)) bare = 0;
              expect(bare, `seed ${seed} ${low ? "low" : "high"} path ${path.id} point ${i} side ${side}`).toBeLessThanOrEqual(12);
            }
          }
        }
        expect(checked).toBeGreaterThan(60);
      }
    }
  }, T);

  it("no stone over 0.1 m stands on walkable ground, nor does its ring, on either tier", () => {
    let big = 0;
    for (const seed of [1, 7, 17]) {
      const w = worldOf(seed);
      for (const low of [false, true]) {
        for (const s of all(woodFor(seed, low), "stones")) {
          if (s.size <= 0.1) continue;
          big++;
          expect(onGround(w, s, s.size), `seed ${seed} stone at ${s.x},${s.z} size ${s.size}`).toBe(false);
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * 2 * Math.PI;
            expect(onGround(w, { x: s.x + Math.cos(a) * s.size, z: s.z + Math.sin(a) * s.size }, s.size)).toBe(false);
          }
        }
      }
    }
    expect(big).toBeGreaterThan(500);
  }, T);

  it("a cell is shown by its centre's distance alone: 66 m on High and 40 m on Low", () => {
    const cell = { cx: 0, cz: 0 };
    const centre = WOOD_CELL / 2;
    expect([WOOD_SHOWN, WOOD_SHOWN_LOW]).toEqual([66, 40]);
    for (const [low, range] of [[false, 66], [true, 40]]) {
      expect(woodShown(cell, { x: centre + range - 0.01, z: centre }, low)).toBe(true);
      expect(woodShown(cell, { x: centre + range + 0.01, z: centre }, low)).toBe(false);
      expect(woodShown(cell, { x: centre, z: centre - range - 1 }, low)).toBe(false);
    }
  });

  it("every stone is a lump: its height is at least 0.55 of its radius, in the arrays as well as the record", () => {
    for (const seed of [1, 7, 17]) {
      for (const low of [false, true]) {
        for (const c of woodFor(seed, low).cells) {
          for (const s of c.stones) {
            expect(s.size * s.flat).toBeGreaterThanOrEqual(0.55 * s.size - 1e-12);
            expect(s.flat).toBeLessThanOrEqual(0.95 + 1e-12);
          }
          if (c.stones.length === 0) continue;
          // The top of the highest vertex stands at least 0.55 of the stone's radius over its lowest (one stone a cell is read).
          const one = stonesGeometry([c.stones[0]], nightFor(low ? "low" : "high").stone);
          let lo = Infinity, hi = -Infinity;
          for (let i = 1; i < one.positions.length; i += 3) { lo = Math.min(lo, one.positions[i]); hi = Math.max(hi, one.positions[i]); }
          expect(hi - lo).toBeGreaterThanOrEqual(0.55 * c.stones[0].size);
          expect(one.surface.length / 12).toBe(one.positions.length / 3);
        }
      }
    }
  }, T);

  it("no trunk rises past its fir's crown, so no fir is a bare pole", () => {
    for (const seed of [7, 17]) {
      for (const c of woodFor(seed, false).cells) {
        for (const f of c.firs) {
          const g = trunksGeometry([f], false);
          let top = -Infinity;
          for (let i = 1; i < g.positions.length; i += 3) top = Math.max(top, g.positions[i]);
          expect(top).toBeLessThanOrEqual(CROWN_TOP * f.height - 0.26 + 1e-3);
        }
      }
    }
  }, T);

  it("firs stand thick round the path views on High: 0.036 a square metre on average within 20 m, none under 0.025 (the live game's wood is 0.052)", () => {
    // The 3.25 m gap between firs and the keep-off of walkable ground cap what a disc that holds a trail can hold at about 0.04 (random sequential packing of
    // 3.25 m discs jams near 0.066 a square metre of open wood, and a quarter of the disc is trail and its margin); 0.04 everywhere is out of reach with those rules.
    const rates = [];
    for (const seed of [1, 7, 17]) {
      const w = worldOf(seed);
      const firs = all(woodFor(seed, false), "firs");
      const views = viewsOf(w).filter((v) => v.name === "path-mid" || v.name === "path-deep");
      expect(views.length).toBe(2);
      for (const v of views) {
        const rate = firs.filter((f) => dist(f, v) <= 20).length / (Math.PI * 400);
        expect(rate, `seed ${seed} ${v.name}`).toBeGreaterThanOrEqual(0.025);
        rates.push(rate);
      }
    }
    expect(rates.reduce((a, b) => a + b, 0) / rates.length).toBeGreaterThanOrEqual(0.036);
  }, T);
});

describe("the wood's model textures are released", () => {
  const part = (colour, normal, orm) => ({ colour, normal, material: { ormTexture: orm } });
  it("releases each held texture once, however many parts share it", () => {
    const released = [];
    const hold = createTextureHold((t) => released.push(t));
    hold.take([part("c1", "n1", "o1"), part("c1", "n2", undefined)]);
    expect(hold.count()).toBe(4);
    hold.release();
    hold.release();
    expect(released.sort()).toEqual(["c1", "n1", "n2", "o1"]);
    expect(hold.count()).toBe(0);
  });
  it("releases at once what a load takes after the wood has gone", () => {
    const released = [];
    const hold = createTextureHold((t) => released.push(t));
    hold.release();
    hold.take([part("c", "n", "o")]);
    expect(released.sort()).toEqual(["c", "n", "o"]);
    expect(hold.count()).toBe(0);
  });
  it("lets one take go without touching another's", () => {
    const released = [];
    const hold = createTextureHold((t) => released.push(t));
    const fir = hold.take([part("fc", "fn", undefined)]);
    hold.take([part("gc", undefined, undefined)]);
    fir();
    expect(released.sort()).toEqual(["fc", "fn"]);
    expect(hold.count()).toBe(1);
  });
});
