import { describe, expect, it } from "vitest";
import type { Decor, Item, Spot } from "../../src/sim/inside/design.js";
import { DECOR_KINDS, ITEM_FOOT } from "../../src/sim/inside/kinds.js";
import { MATERIAL_NAMES } from "../../src/game/town/interiorMaterials.js";
import type { BakedLight } from "../../src/game/town/designLight.js";
import { DECOR, ITEMS } from "../../src/game/town/furniture/index.js";
import { Geo } from "../../src/game/town/furniture/kit.js";
import { MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";

const KINDS = ["grocery_shelf", "produce_bin", "chiller_wall", "checkout_belt", "basket_stack"];

/** A context that lays a room's frame as the world's own (`s` is x, `d` is z, the floor at y 0), lit evenly, and the materials each polygon was laid in. */
function context(): { g: Geo; out: MeshBuilder; used: Set<string> } {
  const out = new MeshBuilder(true);
  const light = { lit: () => [1, 1, 1], night: () => [1, 1, 1] } as unknown as BakedLight;
  const g = new Geo(out, { ox: 0, oz: 0, nx: 0, nz: -1, tx: 1, tz: 0, width: 20, depth: 20 }, 0, light, 5, 3);
  const used = new Set<string>();
  const poly = g.poly.bind(g);
  g.poly = (pts, hint, mat, look) => {
    used.add(mat);
    poly(pts, hint, mat, look);
  };
  return { g, out, used };
}

const FACES: readonly Spot[] = [{ s: 1, d: 0 }, { s: 0, d: 1 }, { s: -1, d: 0 }];
const item = (kind: string, p: readonly number[], face: Spot): Item => ({ kind, s: 8, d: 9, face, p, id: 3 });
const PS: Readonly<Record<string, readonly (readonly number[])[]>> = {
  grocery_shelf: [[2.4], [2.0, 1], [2.4, 0, 0], [2.4, 0, 1], [1.2, 1, 2]],
  produce_bin: [[1.6], [1.0]],
  chiller_wall: [[2.4], [3.6]],
  checkout_belt: [[2.2], [2.8]],
  basket_stack: [[]],
};

function build(kind: string, p: readonly number[], face: Spot): { a: MeshArrays; used: Set<string> } {
  const { g, out, used } = context();
  ITEMS[kind]!(g, item(kind, p, face));
  return { a: out.finish(), used };
}

describe("the grocery's furniture", () => {
  it("has a footprint and a builder for each new kind, and the decor kind both", () => {
    for (const k of KINDS) {
      expect(ITEM_FOOT[k], k).toBeDefined();
      expect(ITEMS[k], k).toBeDefined();
    }
    expect(DECOR_KINDS).toContain("notice_board");
    expect(DECOR.notice_board).toBeDefined();
  });

  it("has real sizes for its footprints", () => {
    expect(ITEM_FOOT.grocery_shelf!([2.4])).toEqual({ ha: 0.3, hb: 1.2, h: 1.7 });
    expect(ITEM_FOOT.grocery_shelf!([2.0, 1])).toEqual({ ha: 0.22, hb: 1.0, h: 1.7 });
    expect(ITEM_FOOT.produce_bin!([1.6])).toEqual({ ha: 0.4, hb: 0.8, h: 0.85 });
    expect(ITEM_FOOT.chiller_wall!([2.4])).toEqual({ ha: 0.4, hb: 1.2, h: 2.1 });
    expect(ITEM_FOOT.checkout_belt!([2.2])).toEqual({ ha: 0.4, hb: 1.1, h: 0.95 });
    expect(ITEM_FOOT.basket_stack!([])).toEqual({ ha: 0.2, hb: 0.2, h: 0.9 });
  });

  it("draws each builder inside its own footprint (to 5 cm; a till's screen and the bag rack stand up to 0.4 m over the desk) and over its floor, the same on a second call, and in named materials", () => {
    for (const k of KINDS) {
      for (const p of PS[k]!) {
        for (const face of FACES) {
          const first = build(k, p, face);
          const again = build(k, p, face);
          const label = `${k} ${JSON.stringify(p)} facing ${face.s},${face.d}`;
          expect(Array.from(first.a.positions), label).toEqual(Array.from(again.a.positions));
          const foot = ITEM_FOOT[k]!(p)!;
          const n = first.a.positions.length / 3;
          expect(n, label).toBeGreaterThan(40);
          let bad = 0;
          for (let i = 0; i < n; i++) {
            const dx = first.a.positions[i * 3]! - 8;
            const dz = first.a.positions[i * 3 + 2]! - 9;
            const y = first.a.positions[i * 3 + 1]!;
            const f = dx * face.s + dz * face.d;
            const r = -dx * face.d + dz * face.s;
            if (Math.abs(f) > foot.ha + 0.05 || Math.abs(r) > foot.hb + 0.05 || y < -0.001 || y > foot.h + (k === "checkout_belt" ? 0.4 : 0.05)) bad++;
          }
          expect(bad, label).toBe(0);
          for (const m of first.used) expect(MATERIAL_NAMES, `${label}: ${m}`).toContain(m);
        }
      }
    }
  });

  it("keeps each builder's vertices in the range of its neighbours (a bar's counter to a lodging's bed: a few hundred to about two thousand)", () => {
    const counts: string[] = [];
    for (const k of KINDS) {
      for (const p of PS[k]!) {
        const n = build(k, p, FACES[0]!).a.positions.length / 3;
        counts.push(`${k} ${JSON.stringify(p)}: ${n}`);
        expect(n, `${k} ${JSON.stringify(p)}`).toBeLessThan(2400);
      }
    }
    expect(counts.length).toBeGreaterThan(5);
  });

  it("draws the notice board: a frame, a cork face and 5 to 9 papers, inside its width and height, from the wall's face", () => {
    for (const id of [0, 1, 2, 3, 4, 5]) {
      const { g, out } = context();
      const dc: Decor = { kind: "notice_board", s: 4, d: 0.15, y: 1.5, face: { s: 0, d: 1 }, w: 0.9, h: 0.7, id };
      DECOR.notice_board!(g, dc);
      const a = out.finish();
      const n = a.positions.length / 3;
      expect(n).toBeGreaterThan(60);
      expect(n).toBeLessThan(600);
      for (let i = 0; i < n; i++) {
        const x = a.positions[i * 3]! - 4;
        const y = a.positions[i * 3 + 1]!;
        const z = a.positions[i * 3 + 2]! - 0.15;
        expect(Math.abs(x), `vertex ${i}`).toBeLessThanOrEqual(0.45 + 1e-6);
        expect(y).toBeGreaterThanOrEqual(1.5 - 0.35 - 1e-6);
        expect(y).toBeLessThanOrEqual(1.5 + 0.35 + 1e-6);
        expect(z).toBeGreaterThanOrEqual(-1e-6);
        expect(z).toBeLessThan(0.1);
      }
    }
  });
});
