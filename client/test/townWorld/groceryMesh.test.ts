import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import type { Decor, Item, Spot } from "../../src/sim/inside/design.js";
import { DECOR_KINDS, ITEM_FOOT } from "../../src/sim/inside/kinds.js";
import { MATERIAL_NAMES } from "../../src/game/town/interiorMaterials.js";
import type { BakedLight } from "../../src/game/town/designLight.js";
import { DECOR, ITEMS } from "../../src/game/town/furniture/index.js";
import { reachOf } from "../../src/game/town/furniture/groceryWalls.js";
import { Geo } from "../../src/game/town/furniture/kit.js";
import { MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { insideRooms } from "../../src/sim/inside/rooms.js";
import { meshOf } from "./roomMeshes.js";

/** The seeds the rooms are drawn on: the game's four, and three more whose towns hold all three arrangements (seed 12) or an island and a straight one (2, 10). */
const SEEDS = [20261121, 1175766972, 1, 6, 12, 2, 10];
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

  it("draws each builder inside its own footprint (to 5 cm; a checkout's hung scale and specials board reach the ceiling) and over its floor, the same on a second call, and in named materials", () => {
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
            if (Math.abs(f) > foot.ha + 0.05 || Math.abs(r) > foot.hb + 0.05 || y < -0.001 || y > (k === "checkout_belt" ? 3.0 : foot.h + 0.05)) bad++;
          }
          expect(bad, label).toBe(0);
          for (const m of first.used) expect(MATERIAL_NAMES, `${label}: ${m}`).toContain(m);
        }
      }
    }
  });

  it("keeps each builder's vertices in the range of its neighbours (a bar's counter to a lodging's bed: a few hundred to under four thousand: a 3.6 m chiller wall of lit shelves of bottles is the most)", () => {
    const counts: string[] = [];
    for (const k of KINDS) {
      for (const p of PS[k]!) {
        const n = build(k, p, FACES[0]!).a.positions.length / 3;
        counts.push(`${k} ${JSON.stringify(p)}: ${n}`);
        expect(n, `${k} ${JSON.stringify(p)}`).toBeLessThan(3800);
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

  it("draws each of the walls' pieces inside its width and height, no further from the wall than `reachOf` says, in named materials, in a few hundred vertices (the high shelf and the frieze a thousand)", () => {
    // [kind, text, w, h, y]: the sizes `aisle.ts` gives each piece.
    const PIECES: readonly (readonly [string, string, number, number, number])[] = [
      ["wall_panelling", "0:1", 3, 1, 0.5], ["wall_panelling", "1:2", 4, 1, 0.5], ["wall_frieze", "1:GROCERIES|MEATS|ICE|COFFEE", 8, 0.45, 3.6], ["ghost_sign", "2:BREAKWATER|PROVISIONS|EST 1907", 2.6, 1.0, 3.4],
      ["bay_mural", "bay_mural", 2.4, 1.2, 2.9], ["tide_chart", "tide_chart", 2.0, 1.3, 2.9],
      ["wall_fitting", "mirror", 0.6, 0.6, 2.8], ["wall_fitting", "fan", 0.5, 0.5, 2.6], ["wall_fitting", "conduit", 0.16, 3.0, 2.7], ["wall_fitting", "extinguisher", 0.34, 1.0, 1.55], ["wall_fitting", "exit:g", 0.46, 0.2, 2.35],
      ["wall_fitting", "exit:r", 0.46, 0.2, 2.35], ["wall_fitting", "thermostat", 0.14, 0.14, 1.5], ["wall_fitting", "calendar", 0.34, 0.55, 1.6], ["wall_fitting", "dispenser", 0.3, 0.3, 1.4], ["wall_fitting", "clipboard", 0.24, 0.32, 1.5],
      ["wall_fitting", "phone", 0.22, 0.5, 1.5], ["wall_fitting", "hooks", 0.9, 1.0, 1.7], ["wall_fitting", "oars", 1.5, 1.0, 3.4], ["wall_fitting", "shelf", 4, 0.55, 2.825],
      ["wall_label", "RESTROOM>", 1.39, 0.22, 2.3], ["wall_label", "BAIT<", 0.91, 0.22, 2.3], ["wall_label", "CASH ONLY", 1.26, 0.22, 2.3],
      ["wall_wear", "sun", 0.7, 0.4, 2.6], ["wall_wear", "stain", 0.5, 0.5, 3.7], ["wall_wear", "scuff", 1.4, 0.35, 0.75],
    ];
    for (const [kind, text, w, h, y] of PIECES) {
      for (const id of [0, 3]) {
        const { g, out, used } = context();
        const dc: Decor = { kind, s: 4, d: 0.15, y, face: { s: 0, d: 1 }, w, h, id, text };
        expect(DECOR_KINDS, kind).toContain(kind);
        DECOR[kind]!(g, dc);
        const a = out.finish();
        const n = a.positions.length / 3;
        const label = `${kind} ${text}`;
        expect(n, label).toBeGreaterThan(8);
        expect(n, label).toBeLessThan(kind === "wall_fitting" && text === "shelf" || kind === "wall_frieze" || kind === "wall_panelling" ? 1400 : 700);
        const reach = reachOf(dc);
        let bad = 0;
        let first = "";
        for (let i = 0; i < n; i++) {
          const r = a.positions[i * 3]! - 4;
          const f = a.positions[i * 3 + 2]! - 0.15;
          const yy = a.positions[i * 3 + 1]!;
          if (Math.abs(r) > w / 2 + 0.002 || f < -0.002 || f > reach + 0.002 || yy < (kind === "wall_panelling" ? 0 : y - h / 2) - 0.003 || yy > y + h / 2 + 0.003) {
            bad++;
            if (first === "") first = `r ${r.toFixed(3)} f ${f.toFixed(3)} y ${(yy - y).toFixed(3)}`;
          }
        }
        expect(bad, `${label} (id ${id}): vertices outside its box or its reach, the first at ${first}`).toBe(0);
        for (const m of used) expect(MATERIAL_NAMES, `${label}: ${m}`).toContain(m);
      }
    }
    // The gumball machine inside its footprint.
    const { g, out } = context();
    ITEMS.gumball_machine!(g, item("gumball_machine", [], { s: 0, d: 1 }));
    const a = out.finish();
    const foot = ITEM_FOOT.gumball_machine!([])!;
    for (let i = 0; i < a.positions.length / 3; i++) {
      expect(Math.abs(a.positions[i * 3]! - 8)).toBeLessThanOrEqual(foot.hb + 0.05);
      expect(Math.abs(a.positions[i * 3 + 2]! - 9)).toBeLessThanOrEqual(foot.ha + 0.05);
      expect(a.positions[i * 3 + 1]!).toBeLessThanOrEqual(foot.h + 0.05);
    }
  });

describe("the grocery rooms drawn", () => {
  const verts = new Map<string, number>();
  it("draws every grocery room of the seeds under 46,000 vertices, inside its box, and not far over the cafe on the same seed", () => {
    const lines: string[] = [];
    let most = 0;
    let cafeMost = 0;
    for (const seed of SEEDS) {
      const rooms = insideRooms(seed);
      const cafe = meshOf(seed, 1).positions.length / 3;
      cafeMost = Math.max(cafeMost, cafe);
      for (const [index, room] of rooms.entries()) {
        if (room.name !== "grocery") continue;
        const a = meshOf(seed, index);
        const n = a.positions.length / 3;
        verts.set(`${seed}:${room.id}`, n);
        most = Math.max(most, n);
        lines.push(`seed ${seed} room ${room.id} (${room.design.items.length} items): ${n} vertices, ${a.indices.length / 3} triangles; the cafe ${cafe}`);
        expect(n, `${seed} room ${room.id}`).toBeLessThan(46_000);
        let bad = 0;
        for (let i = 0; i < n; i++) {
          const dx = a.positions[i * 3]! - room.ox;
          const dz = a.positions[i * 3 + 2]! - room.oz;
          const s = dx * room.tx + dz * room.tz;
          const d = -(dx * room.nx + dz * room.nz);
          const y = a.positions[i * 3 + 1]! - room.floorY;
          if (s < room.s0 - 0.1 || s > room.s1 + 0.1 || d < -0.1 || d > room.depth + 1.7 || y < -0.3 || y > room.ceiling + 0.1) bad++;
        }
        expect(bad, `${seed} room ${room.id}: vertices outside its box`).toBe(0);
      }
    }
    console.log(`[grocery] ${lines.join("\n[grocery] ")}\n[grocery] largest grocery ${most}, largest cafe ${cafeMost}`);
    expect(verts.size).toBeGreaterThan(8);
    expect(most).toBeLessThan(1.7 * cafeMost);
  }, 300_000);

  it("lays the mercantile's counter so that the keeper is in clear view (nothing above the counter within 0.45 m of the keeper's place along it), hangs the scale 0.5 m beyond the specials board's span over the clerk's side, and the ceiling as dark boards", () => {
    let merc = 0;
    for (const seed of SEEDS) {
      for (const room of insideRooms(seed).filter((r) => r.name === "grocery")) {
        if (room.design.dressing!.character !== "mercantile") continue;
        merc++;
        const label = `${seed} room ${room.id}`;
        const it = room.design.items.find((i) => i.kind === "checkout_belt")!;
        const keeper = room.design.people[0]!;
        const rOf = (s: number, d: number): number => -(s - it.s) * it.face.d + (d - it.d) * it.face.s;
        const rk = rOf(keeper.s, keeper.d);
        expect(Math.abs(rk), `${label}: the keeper stands at the counter's middle`).toBeLessThan(0.1);
        const { g, out } = context();
        ITEMS.checkout_belt!(g, it);
        const a = out.finish();
        const n = a.positions.length / 3;
        let nearest = Infinity;
        const rod: number[] = [];
        for (let i = 0; i < n; i++) {
          const dx = a.positions[i * 3]! - it.s;
          const dz = a.positions[i * 3 + 2]! - it.d;
          const y = a.positions[i * 3 + 1]!;
          const f = dx * it.face.s + dz * it.face.d;
          const r = -dx * it.face.d + dz * it.face.s;
          // Anything taller than 0.25 m above the counter's 0.95 m top, on the counter's width.
          if (y > 0.95 + 0.25 + 1e-6 && Math.abs(f) < 0.45) nearest = Math.min(nearest, Math.abs(r - rk));
          if (y > 2.99 && Math.abs(f + 0.2) < 0.0085) rod.push(r);
        }
        expect(nearest, `${label}: the nearest tall counter-top piece to the keeper`).toBeGreaterThanOrEqual(0.45 - 1e-6);
        expect(rod.length, `${label}: the scale's rod`).toBeGreaterThan(0);
        const rs = (Math.min(...rod) + Math.max(...rod)) / 2;
        expect(Math.abs(rs - (it.p[3] === 1 ? 1 : -1) * (it.p[4] ?? 0)), `${label}: the rod hangs where the item says`).toBeLessThan(0.02);
        const board = room.design.decor.find((d) => d.kind === "chalkboard");
        if (board !== undefined) expect(Math.abs(rs - rOf(board.s, board.d)), `${label}: the scale is beyond the specials board's span`).toBeGreaterThanOrEqual(board.w / 2 + 0.5 - 1e-6);
        expect(room.design.slabs.find((sl) => sl.kind === "ceiling")!.mat, `${label}: the ceiling is a calm dark paint`).toBe("ceiling_dark");
        const boards = room.design.items.find((i) => i.kind === "ceiling_tiles");
        expect(boards?.p[4], `${label}: joints between boards`).toBe(1);
      }
    }
    expect(merc).toBeGreaterThan(2);
  }, 300_000);

  it("uses the new kinds: every grocery has a checkout belt, a gondola and a notice board; some have a chiller wall, produce bins and baskets", () => {
    const seen: Record<string, number> = {};
    for (const seed of SEEDS) {
      for (const room of insideRooms(seed).filter((r) => r.name === "grocery")) {
        const kinds = room.design.items.map((i) => i.kind);
        expect(kinds, `${seed} room ${room.id}`).toContain("checkout_belt");
        expect(kinds, `${seed} room ${room.id}`).toContain("grocery_shelf");
        expect(room.design.decor.some((d) => d.kind === "notice_board"), `${seed} room ${room.id}: a notice board`).toBe(true);
        for (const k of new Set(kinds)) seen[k] = (seen[k] ?? 0) + 1;
        const free = room.design.items.filter((i) => i.kind === "grocery_shelf" && i.p[1] !== 1).length;
        expect(free, `${seed} room ${room.id}: free gondolas`).toBeLessThanOrEqual(8);
        expect(kinds.filter((k) => k === "produce_bin").length).toBeLessThanOrEqual(2);
        expect(kinds.filter((k) => k === "chiller_wall").length).toBeLessThanOrEqual(1);
        expect(kinds.filter((k) => k === "basket_stack").length).toBeLessThanOrEqual(2);
      }
    }
    expect(seen.chiller_wall).toBeGreaterThan(0);
    expect(seen.produce_bin).toBeGreaterThan(0);
    expect(seen.basket_stack).toBeGreaterThan(0);
  });
});
});
