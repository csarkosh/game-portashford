import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import type { Design } from "../../src/sim/inside/design.js";
import { ARRANGEMENT_MIN, aisleDesign, arrangementOf, dressingOf, type AisleSite, type Arrangement } from "../../src/sim/inside/designs/aisle.js";
import { fitsDesign } from "../../src/sim/inside/designWalk.js";
import { ITEM_FOOT } from "../../src/sim/inside/kinds.js";
import { insideRooms } from "../../src/sim/inside/rooms.js";
import { CELL, FIT, R, centre, floodOf, type Flood } from "./designHelpers.js";
import { ALL_SEEDS } from "./seeds.js";

/** A grocery site of a width and depth, its door in the middle. */
const site = (id: number, w: number, d: number): AisleSite => ({ id, width: w, maxDepth: d, height: 3.0, doorS: w / 2, doorWidth: 1.8, name: "TEST GROCERY" });
/** The same, its door anywhere along the wall and of any width the plan makes, by the id. */
const odd = (id: number, w: number, d: number): AisleSite => ({ ...site(id, w, d), doorS: 1.6 + (((id * 37) % 100) / 100) * (w - 3.2), doorWidth: 1.2 + (id % 4) * 0.4 });

/** Whether the flood reached within a cell of a place. */
const reaches = (f: Flood, s: number, d: number): boolean => f.states.some((st) => Math.abs(centre(st.i, st.j).s - s) < CELL && Math.abs(centre(st.i, st.j).d - d) < CELL);

function counterReachable(design: Design): boolean {
  const mark = design.marks?.find((m) => m.name === "counter");
  return mark !== undefined && reaches(floodOf(design), mark.s, mark.d);
}

/** The distance from a point to the rectangle of an item's footprint. */
function edgeDistance(it: Design["items"][number], s: number, d: number): number {
  const f = ITEM_FOOT[it.kind]!(it.p)!;
  const dx = s - it.s;
  const dd = d - it.d;
  const a = Math.max(0, Math.abs(dx * it.face.s + dd * it.face.d) - f.ha);
  const r = Math.max(0, Math.abs(-dx * it.face.d + dd * it.face.s) - f.hb);
  return Math.hypot(a, r);
}

/** The items with a footprint on the floor that no reached place is within 1.2 m of (a hull, a grid cell and a hand): the clerk's aisle behind a counter is shut on purpose, and what stands in it is not one. */
function unreachedItems(design: Design, f: Flood): string[] {
  const counters = design.items.filter((i) => i.kind === "cafe_counter" || i.kind === "checkout_belt");
  const out: string[] = [];
  for (const it of design.items) {
    if (ITEM_FOOT[it.kind]!(it.p) === null || (it.y ?? 0) > 0) continue;
    const behind = counters.some((c) => {
      const rel = (it.s - c.s) * c.face.s + (it.d - c.d) * c.face.d;
      return it !== c && rel < 0 && rel > -1.4;
    });
    if (behind) continue;
    if (!f.states.some((st) => edgeDistance(it, centre(st.i, st.j).s, centre(st.i, st.j).d) <= 1.2)) out.push(`${it.kind} at ${it.s}, ${it.d}`);
  }
  return out;
}

describe("the grocery's three arrangements", () => {
  it("falls back: 9x10 can be an island, 8x9 at most a side counter, 6.5x7 only straight", () => {
    const seen = new Set<string>();
    for (let id = 0; id < 200; id++) {
      expect(["island", "side-counter", "straight"]).toContain(arrangementOf(site(id, 9, 10)));
      expect(["side-counter", "straight"]).toContain(arrangementOf(site(id, 8, 9)));
      expect(arrangementOf(site(id, 6.5, 7))).toBe("straight");
      expect(arrangementOf(site(id, 12, 8.9))).toBe("straight");
      expect(arrangementOf(site(id, 8.9, 12))).not.toBe("island");
      seen.add(arrangementOf(site(id, 9, 10)));
    }
    expect([...seen].sort()).toEqual(["island", "side-counter", "straight"]);
    expect(ARRANGEMENT_MIN.island).toEqual([9, 10]);
  });

  it("is walkable end to end with a reachable counter and every item reachable, in every arrangement at its minimum and at a roomy size, doors anywhere", () => {
    const made = { straight: 0, "side-counter": 0, island: 0 };
    for (const [w, d] of [[6.5, 7], [7.4, 8.5], [8, 9], [9, 10], [10.5, 11.5], [12, 13.5], [20, 13.5], [30, 13.5]] as const) {
      for (let id = 0; id < 40; id++) {
        const s = odd(id, w, d);
        const design = aisleDesign(s);
        made[dressingOf(s).arrangement]++;
        const f = floodOf(design);
        expect(f.deepest, `${w}x${d} id ${id}: the back is reached`).toBeGreaterThan(design.depth - 2.5);
        expect(counterReachable(design), `${w}x${d} id ${id} (${dressingOf(s).arrangement}): the counter's place`).toBe(true);
        expect(unreachedItems(design, f), `${w}x${d} id ${id} (${dressingOf(s).arrangement})`).toEqual([]);
        expect(design.items.some((i) => i.kind === "cafe_counter" || i.kind === "checkout_belt"), `${w}x${d} id ${id}: a counter`).toBe(true);
      }
    }
    expect(made.straight).toBeGreaterThan(0);
    expect(made["side-counter"]).toBeGreaterThan(0);
    expect(made.island).toBeGreaterThan(0);
  }, timeLimit(300_000));

  it("two groceries of one town are never the same room", () => {
    for (const seed of ALL_SEEDS) {
      const shops = insideRooms(seed).filter((r) => r.name === "grocery");
      for (let i = 0; i < shops.length; i++) {
        for (let j = i + 1; j < shops.length; j++) {
          expect(JSON.stringify([shops[i]!.design.items, shops[i]!.design.decor]), `seed ${seed}: rooms ${shops[i]!.id} and ${shops[j]!.id}`).not.toBe(JSON.stringify([shops[j]!.design.items, shops[j]!.design.decor]));
        }
      }
    }
  }, timeLimit(300_000));

  it("prints the arrangement, palette and goods split over every seed's groceries, and uses all three arrangements somewhere", () => {
    const arr: Record<Arrangement, number> = { straight: 0, "side-counter": 0, island: 0 };
    const pal = [0, 0, 0, 0];
    const goods = [0, 0, 0];
    let total = 0;
    const lines: string[] = [];
    for (const seed of ALL_SEEDS) {
      const rooms = insideRooms(seed).filter((r) => r.name === "grocery");
      const names: string[] = [];
      for (const r of rooms) {
        const dr = dressingOf({ id: r.building * 31 + r.unit, width: r.s1 - r.s0, maxDepth: r.depth + (r.depth < 13.5 ? 0 : 5), height: r.ceiling, doorS: r.doorS - r.s0, doorWidth: r.doorWidth, name: "X" });
        arr[dr.arrangement]++;
        pal[dr.palette]!++;
        goods[dr.goods]!++;
        total++;
        names.push(`${r.id}:${dr.arrangement.slice(0, 4)}`);
      }
      lines.push(`seed ${seed}: ${names.join(" ")}`);
    }
    console.log(`grocery arrangements over ${total} rooms: ${JSON.stringify(arr)} palettes ${pal.join("/")} goods ${goods.join("/")}\n${lines.join("\n")}`);
    expect(arr.straight).toBeGreaterThan(0);
    expect(arr["side-counter"]).toBeGreaterThan(0);
    expect(arr.island).toBeGreaterThan(0);
    expect(pal.every((n) => n > 0)).toBe(true);
    expect(goods.every((n) => n > 0)).toBe(true);
  }, timeLimit(300_000));

  it("gives the same unit the same dressing, and a different unit id a different one somewhere in 40", () => {
    const seen = new Set<string>();
    for (let id = 0; id < 40; id++) {
      const a = dressingOf(site(id, 12, 11));
      expect(dressingOf(site(id, 12, 11))).toEqual(a);
      expect(a.palette).toBeGreaterThanOrEqual(0);
      expect(a.palette).toBeLessThan(4);
      expect(a.goods).toBeLessThan(3);
      seen.add(JSON.stringify(a));
    }
    expect(seen.size).toBeGreaterThan(8);
    expect(new Set(Array.from({ length: 40 }, (_, id) => dressingOf(site(id, 12, 11)).arrangement)).size).toBe(3);
  });

  it("looks different from the door: the arrangements put their checkout, their aisles and their first stock in different places", () => {
    // For one roomy site of each arrangement (found by id), the door's view differs: where the checkout stands, which way the runs of stock face.
    const byArr = new Map<Arrangement, Design>();
    for (let id = 0; byArr.size < 3 && id < 200; id++) {
      const s = site(id, 12, 12);
      const a = dressingOf(s).arrangement;
      if (!byArr.has(a)) byArr.set(a, aisleDesign(s));
    }
    expect(byArr.size).toBe(3);
    const sig = (d: Design): string => {
      const till = d.items.find((i) => i.kind === "cafe_counter" || i.kind === "checkout_belt")!;
      const freeRuns = d.items.filter((i) => (i.kind === "planter" || i.kind === "crate_stack" || i.kind === "grocery_shelf") && i.s > 2.5 && i.s < d.width - 2.5 && i.d > 2.5);
      const along = freeRuns.filter((i) => i.face.s !== 0).length > freeRuns.length / 2 ? "front-to-back" : "across";
      return `${till.face.s !== 0 ? "wall" : "front"} ${along}`;
    };
    const sigs = [...byArr.values()].map(sig);
    expect(new Set(sigs).size).toBe(3);
  });

  it("keeps 1.4 m clear between any two stocked runs, and the way from the door to the counter's place clear for a hull", () => {
    const STOCKED = ["grocery_shelf", "chiller_wall", "produce_bin", "cafe_counter", "checkout_belt"];
    for (const [w, d] of [[6.5, 7], [8, 9], [9, 10], [12, 13.5], [20, 13.5]] as const) {
      for (let id = 0; id < 30; id++) {
        const s = odd(id, w, d);
        const design = aisleDesign(s);
        const label = `${w}x${d} id ${id} (${dressingOf(s).arrangement})`;
        const stocked = design.items.filter((i) => STOCKED.includes(i.kind) && (i.y ?? 0) === 0);
        for (let i = 0; i < stocked.length; i++) {
          for (let j = i + 1; j < stocked.length; j++) {
            const a = stocked[i]!;
            const b = stocked[j]!;
            const fa = ITEM_FOOT[a.kind]!(a.p)!;
            const fb = ITEM_FOOT[b.kind]!(b.p)!;
            const ext = (it: typeof a, f: typeof fa): [number, number] => [Math.abs(it.face.s) * f.ha + Math.abs(it.face.d) * f.hb, Math.abs(it.face.d) * f.ha + Math.abs(it.face.s) * f.hb];
            const [as, ad] = ext(a, fa);
            const [bs, bd] = ext(b, fb);
            const gap = Math.hypot(Math.max(0, Math.abs(a.s - b.s) - as - bs), Math.max(0, Math.abs(a.d - b.d) - ad - bd));
            // Pieces of one run and the two faces of one gondola touch (to a hand's breadth); anything else is an aisle. Two pieces against walls (that meet at a corner, or one wall's gap past its end) are corners, not aisles: a slot under 0.82 m is shut to a hull and a wider one is the open corner, and the flood walks both.
            const walled = (it: typeof a, e: [number, number]): boolean => {
              // A counter or a belt has its clerk's aisle (1.0 m) between it and its wall, or the front wall.
              const m = it.kind === "cafe_counter" || it.kind === "checkout_belt" ? 1.1 : 0.1;
              return it.s - e[0] < m || it.s + e[0] > design.width - m || it.d - e[1] < m + 0.2 || it.d + e[1] > design.depth - 0.1;
            };
            if (gap > 0.13 && !(walled(a, [as, ad]) && walled(b, [bs, bd]))) expect(gap, `${label}: ${a.kind} at ${a.s}, ${a.d} and ${b.kind} at ${b.s}, ${b.d}`).toBeGreaterThanOrEqual(1.38);
          }
        }
        // The way: in from the door's place to the hall, along the hall to the counter's place, and to it, with a hull's radius clear of everything the whole way.
        const mark = design.marks!.find((m) => m.name === "counter")!;
        const hall = mark.d <= 2.5 ? mark.d : 2.0;
        const way: [number, number][] = [[design.arrive.s, design.arrive.d], [design.arrive.s, hall], [mark.s, hall], [mark.s, mark.d]];
        for (let k = 0; k + 1 < way.length; k++) {
          const [s0, d0] = way[k]!;
          const [s1, d1] = way[k + 1]!;
          const n = Math.max(1, Math.ceil(Math.hypot(s1 - s0, d1 - d0) / 0.1));
          for (let t = 0; t <= n; t++) {
            const ps = s0 + ((s1 - s0) * t) / n;
            const pd = d0 + ((d1 - d0) * t) / n;
            expect(fitsDesign(design, ps, pd, 0, R, FIT), `${label}: the way at ${ps.toFixed(2)}, ${pd.toFixed(2)}`).toBe(true);
          }
        }
      }
    }
  }, timeLimit(300_000));
});
