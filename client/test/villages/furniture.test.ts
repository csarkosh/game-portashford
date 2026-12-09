/**
 * A village's signs, lamps and flat ground drawn (`game/town/villageGeometry.ts`, `villageLamps.ts`): the end signs and the lamps stand on their items' boxes and carry the knock tag on every vertex, the lamps enter the town's lamp list lit by
 * night, the junction sign says the name and the distance, the gravel and the paths lie at their lift over the village's plane.
 */
import { describe, expect, it } from "vitest";
import { KNOCK_ALPHA } from "../../src/game/town/paint.js";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import { textPixels, textRuns } from "../../src/game/town/signFont.js";
import {
  JUNCTION_MARGIN, JUNCTION_PIXEL_MOST, pixelFor, JUNCTION_WIDE, LAMP_HEIGHT, LAMP_SHADE_R, PATH_LIFT, SIGN_PIXEL_MOST, STRIP_LIFT, SIGN_WIDE, endSign, endSignSize, groundFlat, junctionDistance, junctionLines, junctionSign, lamp, letterRuns,
} from "../../src/game/town/villageGeometry.js";
import { nearestBridgeLamps } from "../../src/game/town/bridgeLamps.js";
import { villageLamps, villageLampsNear } from "../../src/game/town/villageLamps.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { GLYPH_H } from "../../src/game/town/signFont.js";
import { WARM_REACH, WARM_VERSION, forgetWarmed, warmSlices, warmedOf } from "../../src/game/town/villageWarm.js";
import { emptyLampList, fillLamps } from "../../src/game/town/lampLight.js";
import { groundSolid } from "../../src/game/town/villageGeometry.js";
import { VILLAGE_SUFFIXES, VILLAGE_WORDS } from "../../src/sim/villages/names.js";
import { B_HU, B_HV, B_KIND, B_NX, B_NZ, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE, KIND_HOUSE, ITEM_LAMP0, ITEM_SIGN_HIGH, ITEM_SIGN_LOW, ITEM_STRIDE, PARK_STRIDE, villagePlaneAt, type Village } from "../../src/sim/villages/record.js";
import { drawnVillages, elkhorn, SEED } from "./drawn.js";

/** The turned box of an item: the town's vertex stage turns what stands within 15 cm of the simulation's box (a round thing in a 0.5 m square). */
function inBox(v: Village, n: number, x: number, z: number): boolean {
  const o = n * ITEM_STRIDE;
  const code = v.items[o + 1] as number;
  const dx = x - (v.items[o + 2] as number);
  const dz = z - (v.items[o + 3] as number);
  if (code >= ITEM_LAMP0) return Math.abs(dx) < 0.25 + 1e-6 && Math.abs(dz) < 0.25 + 1e-6;
  const ux = v.items[o + 6] as number;
  const uz = v.items[o + 7] as number;
  return Math.abs(dx * ux + dz * uz) < (v.items[o + 8] as number) + 0.15 && Math.abs(dx * uz - dz * ux) < (v.items[o + 9] as number) + 0.15;
}

function ofItem(v: Village, n: number, make: (m: MeshBuilder) => void): { p: Float32Array; c: Float32Array } {
  void v;
  void n;
  const m = new MeshBuilder();
  make(m);
  const a = m.take();
  return { p: a.positions, c: a.colors };
}

describe("the end signs and the lamps", () => {
  it("stand on their items: centred on the box, every vertex in the turned box and tagged to fall, the plate 1.4 m across and the post under it", () => {
    for (const { seed, v } of drawnVillages()) {
      for (let n = 0; n < v.itemCount; n++) {
        const code = v.items[n * ITEM_STRIDE + 1] as number;
        const x = v.items[n * ITEM_STRIDE + 2] as number;
        const z = v.items[n * ITEM_STRIDE + 3] as number;
        const { p, c } = ofItem(v, n, (m) => (code >= ITEM_LAMP0 ? lamp(m, seed, v, n, 0) : endSign(m, seed, v, n, 0)));
        expect(p.length, `${v.name} item ${n}`).toBeGreaterThan(0);
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let i = 0; i < p.length / 3; i++) {
          const px = p[3 * i] as number;
          const pz = p[3 * i + 2] as number;
          expect(inBox(v, n, px, pz), `${v.name} item ${n} vertex ${i}`).toBe(true);
          expect(c[4 * i + 3], "knock tag").toBeCloseTo(KNOCK_ALPHA, 5);
          x0 = Math.min(x0, px); x1 = Math.max(x1, px); z0 = Math.min(z0, pz); z1 = Math.max(z1, pz);
        }
        // Centred: the box of its vertices is centred on the item (a sign's plate is symmetric about the post; a lamp's cone about its pole).
        expect((x0 + x1) / 2, `${v.name} item ${n}`).toBeCloseTo(x, 1);
        expect((z0 + z1) / 2, `${v.name} item ${n}`).toBeCloseTo(z, 1);
        if (code === ITEM_SIGN_LOW || code === ITEM_SIGN_HIGH) {
          // Across the road the plate is SIGN_WIDE (+ the slab's thickness along it).
          const ux = v.items[n * ITEM_STRIDE + 6] as number;
          const uz = v.items[n * ITEM_STRIDE + 7] as number;
          let across = 0;
          for (let i = 0; i < p.length / 3; i++) across = Math.max(across, Math.abs(((p[3 * i] as number) - x) * uz - ((p[3 * i + 2] as number) - z) * ux));
          expect(across).toBeCloseTo(SIGN_WIDE / 2, 2);
        } else {
          let high = 0;
          for (let i = 0; i < p.length / 3; i++) high = Math.max(high, p[3 * i + 1] as number);
          expect(LAMP_SHADE_R).toBeLessThan(0.25);
          expect(high).toBeGreaterThan(LAMP_HEIGHT - 1);
        }
      }
    }
  });

  it("letters the name in white capitals, 16 cm and more, on both faces: one quad for each run of lit pixels of each line, twice", () => {
    for (const w of VILLAGE_WORDS) for (const s of VILLAGE_SUFFIXES) {
      const { letter, pixel } = endSignSize(`${w} ${s}`);
      expect(letter, `${w} ${s}`).toBeGreaterThanOrEqual(0.16);
      expect(pixel).toBeLessThanOrEqual(SIGN_PIXEL_MOST + 1e-9);
    }
    const v = elkhorn();
    const n = 0;
    const plain = new MeshBuilder();
    endSign(plain, SEED, v, n, 1);
    const full = new MeshBuilder();
    endSign(full, SEED, v, n, 0);
    const [a, b] = v.name.split(" ") as [string, string];
    const runs = textRuns(a).length + textRuns(b).length;
    // Each lit run is a quad (4 vertices) and the border four bars, on each of the two faces.
    expect((full.vertices - plain.vertices) / 4).toBeGreaterThanOrEqual(2 * (runs + 4));
  });

  it("hangs a lamp in the town's lamp list for each lamp item, lit through the night, from the warmed villages only, and the common eye gets none", () => {
    forgetWarmed();
    const v = elkhorn();
    const lampItems = Array.from({ length: v.itemCount }, (_, n) => n).filter((n) => (v.items[n * ITEM_STRIDE + 1] as number) >= ITEM_LAMP0);
    // Not warmed, and the eye on the highway at the coast: the list is empty at once, and nothing is taken in.
    const cz = v.cz[200] as number;
    expect(villageLampsNear(SEED, 0, cz).length).toBe(0);
    expect(warmedOf(SEED, 1)).toBeUndefined();
    const job = warmSlices(SEED, v.cx, cz);
    for (;;) if (job.next().done === true) break;
    expect(warmedOf(SEED, 1)).toBe(v);
    const near = villageLampsNear(SEED, v.cx, cz);
    expect(near.length).toBe(lampItems.length);
    for (const l of near) {
      expect(l.kind).toBe("street");
      expect(l.code).toBeGreaterThan(0);
    }
    expect(villageLamps(SEED, v).length).toBe(lampItems.length);
    // Far from it: none, at once.
    expect(villageLampsNear(SEED, v.cx + 5000, cz).length).toBe(0);
    // The town's lamp list takes them (the four nearest), as the bridges' and the gas stations' do.
    const item = lampItems[0] as number;
    const lx = v.items[item * ITEM_STRIDE + 2] as number;
    const lz = v.items[item * ITEM_STRIDE + 3] as number;
    const inList = nearestBridgeLamps(SEED, lx, near[0]?.y ?? 0, lz);
    expect(inList.length).toBeGreaterThan(0);
    expect(inList.length).toBeLessThanOrEqual(4);
    expect(inList.some((l) => Math.abs(l.x - lx) < 0.5 && Math.abs(l.z - lz) < 0.5)).toBe(true);
    expect(WARM_REACH).toBe(4000);
  });

  it("lights the road under the lamps for an eye put down in a village before the warm-up's first slice (a respawn, a resume, a still): the town fills its lamp list when the eye or the hour moves, so a list filled then must hold them", () => {
    forgetWarmed();
    const v = elkhorn();
    const cz = v.cz[200] as number;
    const version = WARM_VERSION.n;
    // The page's order: the first fill of the lamp list at the eye, at night, with no warm job run (the job begins in the same frame and makes its first record some frames on).
    const lamps = villageLamps(SEED, v);
    const l0 = lamps[0] as (typeof lamps)[number];
    const ex = l0.x - 6;
    const ez = l0.z + 8;
    const ey = l0.y - 3.5;
    const nearest = nearestBridgeLamps(SEED, ex, ey, ez);
    expect(nearest.length, "the village's lamps are in the nearest list at the first fill").toBeGreaterThan(0);
    expect(nearest.some((l) => l === l0)).toBe(true);
    expect(WARM_VERSION.n, "the village was taken into the warmed list").toBeGreaterThan(version);
    expect(warmedOf(SEED, 1)).toBe(v);
    // Into the material's list, lit at 22:00, with a strength.
    const out = emptyLampList();
    fillLamps([], ex, ey, ez, 22, out, 24, nearest);
    expect(out.count).toBeGreaterThan(0);
    for (let i = 0; i < out.count; i++) expect(out.col[i * 4 + 3] as number).toBeGreaterThan(0.3);
    // The nearest lamp is the first in the list, at its own lens.
    expect(out.pos[0]).toBeCloseTo(l0.x, 3);
    expect(out.pos[1]).toBeCloseTo(l0.y, 3);
    expect(out.pos[2]).toBeCloseTo(l0.z, 3);
    // Not by day: the call site hands none then, and a lamp's share is 0 at noon.
    const day = emptyLampList();
    fillLamps([], ex, ey, ez, 12, day, 24, nearest);
    expect(day.count).toBe(0);
    // The town's own lamps keep theirs: the eye in the town takes in no village's.
    expect(villageLampsNear(SEED, 100, 0).length).toBe(0);
    void cz;
  });

  it("hangs each lamp's lens where the list puts its light: a lit disc (a glow of 1.5 and the lamp's own night code on every corner) at the list's lens height, centred on the pole", () => {
    const v = elkhorn();
    const m = new MeshBuilder();
    groundSolid(SEED, v, m, 0);
    const a = m.take();
    for (const l of villageLamps(SEED, v)) {
      let n = 0;
      for (let q = 0; q < a.positions.length / 3; q++) {
        if ((a.surface[12 * q + 3] as number) < 1 || (a.surface[12 * q + 10] as number) !== l.code) continue;
        const dx = (a.positions[3 * q] as number) - l.x;
        const dz = (a.positions[3 * q + 2] as number) - l.z;
        if (Math.abs(dx) > 0.3 || Math.abs(dz) > 0.3) continue;
        // The lens hangs 1 cm under the shade's mouth: within 10 cm of the list's lens height.
        expect(Math.abs((a.positions[3 * q + 1] as number) - l.y)).toBeLessThan(0.1);
        expect(a.normals[3 * q + 1] as number).toBeLessThan(-0.9);
        n++;
      }
      expect(n, `a lens of ${l.code} at ${l.x.toFixed(0)}`).toBeGreaterThanOrEqual(8);
    }
  });
});

describe("the junction sign", () => {
  it("says the name over the distance, in kilometres or miles, is a plate of 3.2 m, is not tagged to fall and faces the traffic inland", () => {
    for (const { seed, v } of drawnVillages()) {
      expect(v.junction).toBe(true);
      const km = junctionLines(v, "km");
      expect(km[0]).toBe(v.name);
      expect(km[1]).toBe(`${v.junctionKm}.${v.junctionTenth} KM`);
      expect(junctionDistance(v, "mi")).toMatch(/^\d+\.\d MI$/);
      const tenthsMi = Math.round((v.junctionKm * 10 + v.junctionTenth) * 0.621371);
      expect(junctionDistance(v, "mi")).toBe(`${Math.floor(tenthsMi / 10)}.${tenthsMi % 10} MI`);
      const m = new MeshBuilder();
      junctionSign(m, seed, v, "km", 0);
      const a = m.take();
      const letters = km.reduce((n, l) => n + textRuns(l).length, 0);
      expect(a.positions.length / 3).toBeGreaterThan(4 * letters);
      let across = 0;
      for (let i = 0; i < a.positions.length / 3; i++) {
        expect(a.colors[4 * i + 3] as number, "not knockable").not.toBeCloseTo(KNOCK_ALPHA, 5);
        across = Math.max(across, Math.abs(((a.positions[3 * i] as number) - v.junctionX) * -v.junctionFz + ((a.positions[3 * i + 2] as number) - v.junctionZ) * v.junctionFx));
      }
      expect(across).toBeCloseTo(JUNCTION_WIDE / 2, 1);
    }
  });

  it("letters the distance with a small square dot on the baseline between the digits, in both units, and the text fits the plate with its margin", () => {
    for (const { v } of drawnVillages()) {
      for (const unit of ["km", "mi"] as const) {
        const text = junctionDistance(v, unit);
        const { runs, width } = letterRuns(text);
        const intPart = text.slice(0, text.indexOf("."));
        const left = textPixels(intPart);
        const dots = runs.filter((r) => r.r1 === GLYPH_H && Math.abs(r.r1 - r.r0 - GLYPH_H / 5) < 1e-9 && Math.abs(r.c1 - r.c0 - GLYPH_H / 5) < 1e-9);
        expect(dots, `${text} dot`).toHaveLength(1);
        const dot = dots[0] as (typeof runs)[number];
        expect(dot.c0).toBeGreaterThanOrEqual(left + 1);
        expect(dot.r1 - dot.r0).toBeCloseTo(GLYPH_H / 5, 5);
        // Digits on both sides of it.
        expect(runs.some((r) => r.c1 <= dot.c0 - 1 + 1e-9 && r.c0 < dot.c0 && r !== dot)).toBe(true);
        expect(runs.some((r) => r.c0 >= dot.c1 + 1 - 1e-9)).toBe(true);
        expect(Math.max(...runs.map((r) => r.c1))).toBeCloseTo(width, 5);
        const lines = junctionLines(v, unit);
        const pixel = pixelFor(lines, JUNCTION_WIDE, JUNCTION_MARGIN, JUNCTION_PIXEL_MOST);
        expect(width * pixel, `${text} width`).toBeLessThanOrEqual(JUNCTION_WIDE - 2 * JUNCTION_MARGIN + 1e-9);
      }
    }
  });

  it("stands on the ground (each post's foot 0.2 to 0.5 m under the engine's ground at the post, the plate 2 m or more over the higher), the letters 16 cm tall or more in kilometres and in miles", () => {
    for (const { seed, v } of drawnVillages()) {
      for (const unit of ["km", "mi"] as const) {
        const lines = junctionLines(v, unit);
        expect(pixelFor(lines, JUNCTION_WIDE, JUNCTION_MARGIN, JUNCTION_PIXEL_MOST) * GLYPH_H, `${v.name} ${unit} letters`).toBeGreaterThanOrEqual(0.16);
      }
      const m = new MeshBuilder();
      junctionSign(m, seed, v, "km", 0);
      const a = m.take();
      // The posts: the vertices of the steel (the thin cylinders) are those within 6 cm of a post's axis; the lowest at each post is its foot.
      const rx = -v.junctionFz;
      const rz = v.junctionFx;
      let high = -Infinity;
      for (const s of [-1, 1]) {
        const px = v.junctionX + rx * s * (JUNCTION_WIDE / 2 - 0.35);
        const pz = v.junctionZ + rz * s * (JUNCTION_WIDE / 2 - 0.35);
        const ground = elevationSampleAt(seed, px, pz).h;
        high = Math.max(high, ground);
        let foot = Infinity;
        for (let i = 0; i < a.positions.length / 3; i++) {
          if (Math.hypot((a.positions[3 * i] as number) - px, (a.positions[3 * i + 2] as number) - pz) < 0.06) foot = Math.min(foot, a.positions[3 * i + 1] as number);
        }
        expect(ground - foot, `${v.name} post foot under the ground`).toBeGreaterThanOrEqual(0.2);
        expect(ground - foot).toBeLessThanOrEqual(0.5);
      }
      let lowestPlate = Infinity;
      // The plate's face, between the posts (which stand 1.25 m either side of its middle).
      for (let i = 0; i < a.positions.length / 3; i++) {
        const across = Math.abs(((a.positions[3 * i] as number) - v.junctionX) * rx + ((a.positions[3 * i + 2] as number) - v.junctionZ) * rz);
        if (across < 0.9 && (a.normals[3 * i] as number) * v.junctionFx + (a.normals[3 * i + 2] as number) * v.junctionFz > 0.9) lowestPlate = Math.min(lowestPlate, a.positions[3 * i + 1] as number);
      }
      expect(lowestPlate - high, `${v.name} plate over the ground`).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("the gravel and the paths (no lawn)", () => {
  it("lay no front yard before a house (the ground round it is the place's grass: the gravel's lift is nowhere in a house's front strip)", () => {
    for (const { seed, v } of drawnVillages()) {
      const flat = new MeshBuilder();
      groundFlat(seed, v, flat, 1); // the far level: the gravel and the paths alone, without the worn band round a street's turnaround (`streetSign.test.ts` measures that)
      const a = flat.take();
      for (let b = 0; b < v.buildingCount; b++) {
        const o = b * BUILDING_STRIDE;
        if ((v.buildings[o + B_KIND] as number) !== KIND_HOUSE) continue;
        const f = (k: number): number => v.buildings[o + k] as number;
        for (let i = 0; i < a.positions.length / 3; i++) {
          const dx = (a.positions[3 * i] as number) - f(B_X);
          const dz = (a.positions[3 * i + 2] as number) - f(B_Z);
          const u = dx * f(B_UX) + dz * f(B_UZ);
          const w = dx * f(B_NX) + dz * f(B_NZ) - f(B_HV);
          if (Math.abs(u) > f(B_HU) || w < 0 || w > 3) continue;
          const lift = (a.positions[3 * i + 1] as number) - villagePlaneAt(v, a.positions[3 * i] as number);
          expect(Math.abs(lift - STRIP_LIFT), `${v.name} house ${b}: a gravel-lift vertex in the front strip`).toBeGreaterThan(0.004);
        }
      }
    }
  });

  it("lie at their lift over the plane: gravel at 3 cm, paths at 4.5 cm, every vertex, with the parking's rectangle covered and a path for each building", () => {
    for (const { seed, v } of drawnVillages()) {
      const flat = new MeshBuilder();
      groundFlat(seed, v, flat, 1);
      const a = flat.take();
      expect(a.positions.length).toBeGreaterThan(0);
      const lifts = new Set<string>();
      for (let i = 0; i < a.positions.length / 3; i++) {
        const lift = (a.positions[3 * i + 1] as number) - villagePlaneAt(v, a.positions[3 * i] as number);
        lifts.add(lift.toFixed(3));
        expect(lift, `${v.name} vertex ${i}`).toBeGreaterThan(STRIP_LIFT - 0.004);
        expect(lift).toBeLessThan(PATH_LIFT + 0.004);
      }
      // Both lifts are laid: the strips and the paths.
      expect([...lifts].some((l) => Math.abs(Number(l) - STRIP_LIFT) < 0.004)).toBe(true);
      expect([...lifts].some((l) => Math.abs(Number(l) - PATH_LIFT) < 0.004)).toBe(true);
      // Every parking strip's corners are on the surface (a vertex within 5 cm of each corner).
      for (let p = 0; p < v.parkingCount; p++) {
        for (let c = 0; c < 4; c++) {
          const cx = v.parking[p * PARK_STRIDE + 7 + 2 * c] as number;
          const cz = v.parking[p * PARK_STRIDE + 8 + 2 * c] as number;
          let best = Infinity;
          for (let i = 0; i < a.positions.length / 3; i++) best = Math.min(best, Math.hypot((a.positions[3 * i] as number) - cx, (a.positions[3 * i + 2] as number) - cz));
          expect(best, `${v.name} parking ${p} corner ${c}`).toBeLessThan(0.05);
        }
      }
    }
  });
});
