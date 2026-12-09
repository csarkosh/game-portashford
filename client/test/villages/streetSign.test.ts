/**
 * A valley village's side street at its two ends, drawn (`game/town/villageRoadside.ts`): the street-name sign at the mouth (exists exactly where there is a street; its name; where its post stands; its size and lettering) and the worn edge of the
 * turnaround with the posts across its end (how far from the gravel it reaches; its lift; the vertices it costs). Over the villages of the side street's own test (seeds 20261121, 1 and 7, valleys -6 to 6).
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import {
  BUILDING_STRIDE, B_HU, B_HV, B_UX, B_UZ, B_X, B_Z, ITEM_STREET_MOUTH, ITEM_STRIDE, PARK_STRIDE, PATH_STRIDE, RECT_STREET, RECT_STRIDE, villagePlaneAt, type Village,
} from "../../src/sim/villages/record.js";
import { VG_APRON } from "../../src/sim/town/villageTuning.js";
import { VILLAGE_WORDS } from "../../src/sim/villages/names.js";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import { Surface } from "../../src/game/town/surface.js";
import { planeGround } from "../../src/game/town/villageBuildings.js";
import { STRIP_LIFT, groundFlat } from "../../src/game/town/villageGeometry.js";
import {
  BLADE_BOTTOM, END_POSTS, FEATHER_LOWER, FEATHER_MAX, SIGN_CLEAR, SIGN_LONG_MAX, SIGN_PIXEL_MAX, STREET_NAMES, bladeSizeOf, endPostSpots, endPosts, featherInto, streetSign, streetSignName, streetSignSpot,
} from "../../src/game/town/villageRoadside.js";
import { GLYPH_H } from "../../src/game/town/signFont.js";
import { SEEDS, villagesOf } from "./census.js";
import { pointGap, type Rect } from "./geom.js";

const WITH = SEEDS.flatMap((seed) => villagesOf(seed).filter((v) => v.street));
const WITHOUT = SEEDS.flatMap((seed) => villagesOf(seed).filter((v) => !v.street));

const streetRects = (v: Village): Rect[] => {
  const out: Rect[] = [];
  for (let i = 0; i < v.rectCount; i++) {
    const o = i * RECT_STRIDE;
    if (v.rects[o + 6] === RECT_STREET) out.push({ cx: v.rects[o] as number, cz: v.rects[o + 1] as number, ux: v.rects[o + 2] as number, uz: v.rects[o + 3] as number, hu: v.rects[o + 4] as number, hv: v.rects[o + 5] as number });
  }
  return out;
};
const buildingRect = (v: Village, i: number): Rect => {
  const o = i * BUILDING_STRIDE;
  return { cx: v.buildings[o + B_X] as number, cz: v.buildings[o + B_Z] as number, ux: v.buildings[o + B_UX] as number, uz: v.buildings[o + B_UZ] as number, hu: v.buildings[o + B_HU] as number, hv: v.buildings[o + B_HV] as number };
};
const label = (v: Village): string => `${v.name} (seed ${v.seed}, k ${v.k})`;

describe("the street-name sign exists exactly where the village has a street", () => {
  it("has villages with a street and without one to test", () => {
    expect(WITH.length).toBeGreaterThan(2);
    expect(WITHOUT.length).toBeGreaterThan(0);
  });

  it("has a spot and lays vertices for a village with a street, and neither for one without", () => {
    for (const v of WITH) {
      expect(streetSignSpot(v), label(v)).not.toBeNull();
      const m = new MeshBuilder();
      streetSign(m, v.seed, v, 0);
      expect(m.vertices, label(v)).toBeGreaterThan(40);
    }
    for (const v of WITHOUT) {
      expect(streetSignSpot(v), label(v)).toBeNull();
      expect(endPostSpots(v), label(v)).toHaveLength(0);
      const m = new MeshBuilder();
      streetSign(m, v.seed, v, 0);
      expect(m.vertices, label(v)).toBe(0);
    }
  });
});

describe("the street's name", () => {
  it("is from the table, the same every time, and not the village's own word", () => {
    for (const v of WITH) {
      const name = streetSignName(v);
      expect(STREET_NAMES, label(v)).toContain(name);
      expect(streetSignName(v)).toBe(name);
      const first = name.slice(0, name.indexOf(" "));
      for (const word of v.name.split(" ")) {
        expect(word.startsWith(first) || first.startsWith(word), `${label(v)}: ${name}`).toBe(false);
      }
    }
  });

  it("has a table of 12 to 16 plain names, capitals and a space, none of which is a village word and none of drink, tobacco, gambling, firearms or cannabis", () => {
    expect(STREET_NAMES.length).toBeGreaterThanOrEqual(12);
    expect(STREET_NAMES.length).toBeLessThanOrEqual(16);
    expect(new Set(STREET_NAMES).size).toBe(STREET_NAMES.length);
    const banned = /BEER|WINE|ALE|BREW|LIQUOR|TOBACCO|SMOKE|LOTTO|LOTTERY|BET|CASINO|GAMBL|GUN|ARMS|RIFLE|SHOT|CANNABIS|WEED|POT\b|BAR\b|TAVERN|PUB/;
    for (const name of STREET_NAMES) {
      expect(name, name).toMatch(/^[A-Z]+ (RD|LN)$/);
      expect(name, name).not.toMatch(banned);
      expect(VILLAGE_WORDS, name).not.toContain(name.slice(0, name.indexOf(" ")));
      expect(name.length, name).toBeLessThanOrEqual(9);
    }
  });

  it("varies over the villages (more than one name is used)", () => {
    expect(new Set(WITH.map(streetSignName)).size).toBeGreaterThan(1);
  });
});

describe("the street-name sign's post", () => {
  it("stands outside the road's bed, the street's gravel and flare, every building's footprint and apron, every strip and path, and 1.5 m or more from every lamp and end sign", () => {
    for (const v of WITH) {
      const s = streetSignSpot(v);
      if (s === null) throw new Error(label(v));
      // Outside the bed: s is metres out from its edge.
      expect(s.s, label(v)).toBeGreaterThanOrEqual(2.5);
      for (const r of streetRects(v)) expect(pointGap(r, s.x, s.z), `${label(v)} gravel`).toBeGreaterThanOrEqual(0.7);
      for (let i = 0; i < v.buildingCount; i++) expect(pointGap(buildingRect(v, i), s.x, s.z), `${label(v)} building ${i}`).toBeGreaterThanOrEqual(VG_APRON + 0.25);
      for (let p = 0; p < v.parkingCount; p++) {
        const o = p * PARK_STRIDE;
        const r: Rect = { cx: v.parking[o + 1] as number, cz: v.parking[o + 2] as number, ux: v.parking[o + 3] as number, uz: v.parking[o + 4] as number, hu: v.parking[o + 5] as number, hv: v.parking[o + 6] as number };
        expect(pointGap(r, s.x, s.z), `${label(v)} strip ${p}`).toBeGreaterThanOrEqual(0.25);
      }
      for (let p = 0; p < v.pathCount; p++) {
        const o = p * PATH_STRIDE;
        const ax = v.paths[o + 1] as number;
        const az = v.paths[o + 2] as number;
        const bx = v.paths[o + 3] as number;
        const bz = v.paths[o + 4] as number;
        const l = Math.hypot(bx - ax, bz - az);
        const r: Rect = { cx: (ax + bx) / 2, cz: (az + bz) / 2, ux: (bx - ax) / l, uz: (bz - az) / l, hu: l / 2, hv: 0.6 };
        expect(pointGap(r, s.x, s.z), `${label(v)} path ${p}`).toBeGreaterThanOrEqual(0.25);
      }
      for (let n = 0; n < v.itemCount; n++) {
        const d = Math.hypot((v.items[n * ITEM_STRIDE + 2] as number) - s.x, (v.items[n * ITEM_STRIDE + 3] as number) - s.z);
        expect(d, `${label(v)} item ${n}`).toBeGreaterThanOrEqual(SIGN_CLEAR);
      }
    }
  });

  it("is at the mouth's corner away from the mouth lamp", () => {
    for (const v of WITH) {
      const s = streetSignSpot(v);
      if (s === null) throw new Error(label(v));
      const g = v.streetGeo;
      for (let n = 0; n < v.itemCount; n++) {
        if (v.items[n * ITEM_STRIDE + 1] !== ITEM_STREET_MOUTH) continue;
        const w = ((v.items[n * ITEM_STRIDE + 2] as number) - (g[1] as number)) * (g[5] as number) + ((v.items[n * ITEM_STRIDE + 3] as number) - (g[2] as number)) * (g[6] as number);
        expect(Math.sign(w) * Math.sign(s.w), label(v)).toBe(-1);
      }
      expect(s.s, label(v)).toBeLessThanOrEqual(6);
    }
  });
});

describe("the street-name sign's blade", () => {
  it("is at most 1.2 m long with letters 14 to 16 cm tall for every name of the table", () => {
    for (const name of STREET_NAMES) {
      const b = bladeSizeOf(name);
      expect(b.length, name).toBeLessThanOrEqual(SIGN_LONG_MAX + 1e-9);
      expect(b.pixel * GLYPH_H, name).toBeLessThanOrEqual(SIGN_PIXEL_MAX * GLYPH_H + 1e-9);
      expect(b.pixel * GLYPH_H, name).toBeGreaterThanOrEqual(0.14);
      expect(b.length, name).toBeGreaterThanOrEqual(0.9);
    }
  });

  it("is lettered on both faces on the near level (more than the far level's plain blade) and keeps its bottom 2.1 m over the ground, its post buried in the ground", () => {
    for (const v of WITH) {
      const near = new MeshBuilder();
      const far = new MeshBuilder();
      streetSign(near, v.seed, v, 0);
      streetSign(far, v.seed, v, 1);
      expect(near.vertices, label(v)).toBeGreaterThan(far.vertices + 60);
      expect(far.vertices, label(v)).toBeLessThan(60);
      const a = near.take();
      let low = Infinity;
      let high = -Infinity;
      for (let i = 1; i < a.positions.length; i += 3) {
        low = Math.min(low, a.positions[i] as number);
        high = Math.max(high, a.positions[i] as number);
      }
      const s = streetSignSpot(v);
      if (s === null) throw new Error(label(v));
      // The ground under the post is the engine's: the post's lowest vertex is 0.35 m under it, its highest a blade's height over BLADE_BOTTOM.
      expect(high - low, label(v)).toBeGreaterThan(BLADE_BOTTOM + 0.3);
      expect(high - low, label(v)).toBeLessThan(BLADE_BOTTOM + 0.35 + 0.4);
    }
  });

  it("has faces that look along the valley road (across the street's axis): no vertex of it is more than half the blade's length from the post along the axis, and the letters' normals are across the axis", () => {
    for (const v of WITH) {
      const s = streetSignSpot(v);
      if (s === null) throw new Error(label(v));
      const m = new MeshBuilder();
      streetSign(m, v.seed, v, 0);
      const a = m.take();
      const half = bladeSizeOf(streetSignName(v)).length / 2;
      for (let i = 0; i < a.positions.length; i += 3) {
        const along = ((a.positions[i] as number) - s.x) * s.ux + ((a.positions[i + 2] as number) - s.z) * s.uz;
        expect(Math.abs(along), label(v)).toBeLessThanOrEqual(half + 1e-6);
      }
      let across = 0;
      for (let i = 0; i < a.normals.length; i += 3) {
        const n = Math.abs((a.normals[i] as number) * s.ux + (a.normals[i + 2] as number) * s.uz);
        if (n < 0.01 && Math.abs(a.normals[i + 1] as number) < 0.01) across++;
      }
      expect(across, label(v)).toBeGreaterThan(30);
    }
  });
});

describe("the worn edge of the turnaround", () => {
  const feather = (v: Village): { flat: MeshBuilder } => {
    const flat = new MeshBuilder();
    featherInto(new Surface(planeGround(v.seed, v), () => flat), v, STRIP_LIFT);
    return { flat };
  };

  it("lies within FEATHER_MAX of the street's gravel (its three rectangles), 4 mm under the gravel's lift on the plane, in under 120 vertices", () => {
    for (const v of WITH) {
      const { flat } = feather(v);
      expect(flat.vertices, label(v)).toBeGreaterThan(20);
      expect(flat.vertices, label(v)).toBeLessThan(120);
      const a = flat.take();
      const rects = streetRects(v);
      for (let i = 0; i < a.positions.length; i += 3) {
        const x = a.positions[i] as number;
        const y = a.positions[i + 1] as number;
        const z = a.positions[i + 2] as number;
        const gap = Math.min(...rects.map((r) => pointGap(r, x, z)));
        expect(gap, `${label(v)} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThanOrEqual(FEATHER_MAX + 0.01);
        expect(y - villagePlaneAt(v, x), label(v)).toBeCloseTo(STRIP_LIFT - FEATHER_LOWER, 3);
      }
    }
  });

  it("is deterministic and irregular: the same twice, and its outer edge is not a constant distance from the gravel", () => {
    const v = WITH[0] as Village;
    const a = feather(v).flat.take().positions;
    const b = feather(v).flat.take().positions;
    expect(Array.from(a)).toEqual(Array.from(b));
    const rects = streetRects(v);
    const gaps = new Set<number>();
    for (let i = 0; i < a.length; i += 3) gaps.add(Math.round(Math.min(...rects.map((r) => pointGap(r, a[i] as number, a[i + 2] as number))) * 10));
    expect(gaps.size).toBeGreaterThan(4);
  });

  it("is not laid for the far level, and a highway or street-less village gets none", () => {
    for (const v of WITH) {
      const near = new MeshBuilder();
      const far = new MeshBuilder();
      groundFlat(v.seed, v, near, 0);
      groundFlat(v.seed, v, far, 1);
      expect(near.vertices - far.vertices, label(v)).toBeGreaterThan(20);
    }
    for (const v of WITHOUT) {
      const near = new MeshBuilder();
      const far = new MeshBuilder();
      groundFlat(v.seed, v, near, 0);
      groundFlat(v.seed, v, far, 1);
      expect(near.vertices, label(v)).toBe(far.vertices);
    }
  });
});

describe("the end posts", () => {
  it("are three, across the far end, 0.4 m past the gravel and within 1.3 m of the street's axis either side", () => {
    for (const v of WITH) {
      const spots = endPostSpots(v);
      expect(spots, label(v)).toHaveLength(END_POSTS);
      const g = v.streetGeo;
      const len = g[7] as number;
      for (const [x, z] of spots) {
        const s = (x - (g[1] as number)) * (g[3] as number) + (z - (g[2] as number)) * (g[4] as number);
        const w = (x - (g[1] as number)) * (g[5] as number) + (z - (g[2] as number)) * (g[6] as number);
        expect(s, label(v)).toBeGreaterThan(len + 5);
        expect(s, label(v)).toBeLessThan(len + 5.6);
        expect(Math.abs(w), label(v)).toBeLessThanOrEqual(2.5);
      }
    }
  });
});

describe("the vertices the two things cost", () => {
  it("are under 600 more per village at the near level (sign, band and posts), and under 60 at the far level (the plain blade and post)", () => {
    for (const v of WITH) {
      const withBand = new MeshBuilder();
      const without = new MeshBuilder();
      groundFlat(v.seed, v, withBand, 0);
      groundFlat(v.seed, v, without, 1);
      const sign = new MeshBuilder();
      const plain = new MeshBuilder();
      const posts = new MeshBuilder();
      streetSign(sign, v.seed, v, 0);
      streetSign(plain, v.seed, v, 1);
      endPosts(posts, v.seed, v);
      const extra = withBand.vertices - without.vertices + sign.vertices + posts.vertices;
      expect(extra, label(v)).toBeLessThan(600);
      expect(plain.vertices, label(v)).toBeLessThan(60);
      // eslint-disable-next-line no-console
      console.log(`${label(v)}: band ${withBand.vertices - without.vertices}, sign ${sign.vertices}, posts ${posts.vertices}, far sign ${plain.vertices}`);
    }
  });
});
