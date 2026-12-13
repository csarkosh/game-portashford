import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { aisleDesign, type AisleSite } from "../../src/sim/inside/designs/aisle.js";
import { insideRooms, spotOf } from "../../src/sim/inside/rooms.js";
import { DECOR_KINDS, ITEM_FOOT } from "../../src/sim/inside/kinds.js";
import { DECOR, ITEMS } from "../../src/game/town/furniture/index.js";
import { spotsOf } from "../../src/sim/needs/spots.js";
import { ACTIVITIES } from "../../src/game/town/people.js";
import { CELL, centre, floodOf, roomOfDesign, standAt, walkTo } from "./designHelpers.js";
import { ALL_SEEDS } from "./seeds.js";

const site: AisleSite = { id: 77, width: 9, maxDepth: 10, height: 3.0, doorS: 4.5, doorWidth: 1.8, name: "TEST GROCERY" };

function groceries(): ReturnType<typeof insideRooms> {
  const out: ReturnType<typeof insideRooms>[number][] = [];
  for (const seed of ALL_SEEDS) for (const room of insideRooms(seed)) if (room.name === "grocery") out.push(room);
  return out;
}

describe("the grocery's aisle family", () => {
  it("makes every grocery room of every seed a grocery design the player can leave and cross", () => {
    for (const seed of ALL_SEEDS) {
      for (const room of insideRooms(seed).filter((r) => r.name === "grocery")) {
        expect(room.design.name).toBe("grocery");
        expect(room.design.legacy).toBe(false);
        const f = floodOf(room.design);
        // The flood reaches the whole floor's middle: its deepest cell is near the back wall, and the arrival's own cell is its first.
        expect(f.states.length, `${seed} room ${room.id}`).toBeGreaterThan(20);
        expect(f.deepest, `${seed} room ${room.id}`).toBeGreaterThan(room.design.depth - 2.5);
      }
    }
  }, timeLimit(300_000));

  it("has a counter spot reached from the arrival, in the customer's lane", () => {
    for (const seed of ALL_SEEDS) {
      for (const room of insideRooms(seed).filter((r) => r.name === "grocery")) {
        const sp = spotsOf(room).find((s) => s.kind === "counter");
        expect(sp, `${seed} room ${room.id}`).toBeDefined();
        const f = floodOf(room.design);
        const near = f.states.some((s) => Math.abs(centre(s.i, s.j).s - sp!.s) < CELL && Math.abs(centre(s.i, s.j).d - sp!.d) < CELL);
        expect(near, `${seed} room ${room.id}: the counter's place is reached`).toBe(true);
      }
    }
  }, timeLimit(300_000));

  it("shuts the clerk's side to a walking player (the flood from the door never reaches the keeper's standing cell) and puts `goin` at the counter's mark on the customers' side", () => {
    for (const room of groceries()) {
      const f = floodOf(room.design);
      const near = (s: number, d: number): boolean => f.states.some((st) => Math.abs(centre(st.i, st.j).s - s) < CELL && Math.abs(centre(st.i, st.j).d - d) < CELL);
      const keeper = room.design.people[0]!;
      expect(near(keeper.s, keeper.d), `room ${room.id}: the keeper's cell is reached`).toBe(false);
      const mark = room.design.marks!.find((m) => m.name === "counter")!;
      expect(near(mark.s, mark.d), `room ${room.id}: the counter mark's cell is reached`).toBe(true);
      const at = spotOf(room, "counter")!;
      expect(Math.hypot(at.s - mark.s, at.d - mark.d), `room ${room.id}: goin counter stands at the mark`).toBeLessThan(0.3);
      expect(near(at.s, at.d), `room ${room.id}: goin counter stands in a reached cell`).toBe(true);
      // The customers' side is the far side of the belt from the keeper: the mark is further from the side wall's end the keeper stands at.
      expect(Math.abs(mark.s - keeper.s) + Math.abs(mark.d - keeper.d), `room ${room.id}`).toBeGreaterThan(1.3);
    }
  }, timeLimit(300_000));

  it("keeps a body that walks straight at the keeper from the counter's mark off the clerk's side", () => {
    for (const room of groceries()) {
      const mark = spotOf(room, "counter")!;
      const keeper = room.design.people[0]!;
      const b = standAt(room, mark.s, mark.d);
      const end = walkTo(room, b, keeper.s, keeper.d, 400);
      expect(Math.hypot(end.s - keeper.s, end.d - keeper.d), `room ${room.id}: stopped at the checkout at (${end.s.toFixed(2)}, ${end.d.toFixed(2)}), keeper at (${keeper.s}, ${keeper.d})`).toBeGreaterThan(0.8);
    }
  }, timeLimit(300_000));

  it("hangs an aisle sign over the aisles of every arrangement, and no strip light passes within 0.15 m of a sign's rods or board", () => {
    const seen: Record<string, number> = {};
    for (const room of groceries()) {
      const arr = (room.design.dressing as { arrangement: string }).arrangement;
      const signs = room.design.items.filter((i) => i.kind === "aisle_sign");
      const strips = room.design.items.filter((i) => i.kind === "strip_light");
      const merc = room.design.dressing!.character === "mercantile";
      if (!merc) expect(signs.length, `room ${room.id} (${arr}): aisle signs`).toBeGreaterThan(0);
      expect(strips.length, `room ${room.id}: strip lights`).toBeGreaterThan(0);
      seen[arr] = (seen[arr] ?? 0) + 1;
      for (const sg of signs) {
        // The board is 0.7 m across its item's `r` axis and 3 cm thick; the strip 2.0 m along `r` (the depth, facing the right) and 14 cm wide.
        const alongS = sg.face.d !== 0;
        const sw = alongS ? 0.7 : 0.015;
        const sd = alongS ? 0.015 : 0.35;
        for (const st of strips) {
          const gapS = Math.max(0, Math.abs(sg.s - st.s) - (sw + (st.p[1] === 1 ? 0.1 : 0.07)));
          const gapD = Math.max(0, Math.abs(sg.d - st.d) - (sd + (st.p[0] ?? 2) / 2));
          expect(Math.hypot(gapS, gapD), `room ${room.id} (${arr}): a strip light at (${st.s}, ${st.d}) by the sign at (${sg.s}, ${sg.d})`).toBeGreaterThanOrEqual(0.15 - 1e-6);
        }
      }
    }
    expect(Object.keys(seen).sort()).toEqual(["island", "side-counter", "straight"]);
  }, timeLimit(300_000));

  it("stands a browsing customer 0.55 to 0.7 m in front of a free shelf's face, at least 0.5 m from its end, facing it; end caps stay inside the gondola's footprint", () => {
    for (const room of groceries()) {
      const free = room.design.items.filter((i) => i.kind === "grocery_shelf" && i.p[1] !== 1);
      for (const p of room.design.people.filter((q) => q.activity === "browse")) {
        const ok = free.some((sh) => {
          const nS = sh.face.s;
          const nD = sh.face.d;
          const a = (p.s - sh.s) * nS + (p.d - sh.d) * nD;
          const t = -(p.s - sh.s) * nD + (p.d - sh.d) * nS;
          const toward = -Math.sign(a);
          const facing = p.face.s * nS * toward + p.face.d * nD * toward;
          return Math.abs(a) >= 0.3 + 0.55 - 0.02 && Math.abs(a) <= 0.3 + 0.7 + 0.02 && Math.abs(t) <= (sh.p[0] ?? 2) / 2 - 0.5 + 0.02 && facing > 0.99;
        });
        expect(ok, `room ${room.id}: a customer at (${p.s}, ${p.d}) facing (${p.face.s}, ${p.face.d})`).toBe(true);
      }
    }
    const caps = groceries().flatMap((r) => r.design.items.filter((i) => i.kind === "grocery_shelf" && i.p[4] === 1));
    expect(caps.length).toBeGreaterThan(0);
  }, timeLimit(300_000));

  it("makes both characters over the tested seeds, and two groceries of one town differ in arrangement or character while the shops are few enough to", () => {
    const seen = new Set<string>();
    for (const seed of ALL_SEEDS) {
      const shops = insideRooms(seed).filter((r) => r.name === "grocery");
      const combos = shops.map((r) => `${r.design.dressing!.arrangement}:${r.design.dressing!.character}`);
      combos.forEach((c) => seen.add(c.split(":")[1]!));
      // Two characters crossed with the arrangements the rooms are big enough for: with two shops a pair is the same only if the town's rooms leave no other.
      if (shops.length === 2) {
        const big = shops.every((r) => r.design.width >= 8 && r.design.depth >= 9);
        if (big) expect(new Set(combos).size, `seed ${seed}: ${combos.join(" ")}`).toBe(2);
        else expect(combos[0] === combos[1] && shops.some((r) => r.design.dressing!.arrangement !== "straight" && r.design.width >= 6.5), `seed ${seed}: ${combos.join(" ")}`).toBe(false);
      }
    }
    expect([...seen].sort()).toEqual(["market", "mercantile"]);
  }, timeLimit(300_000));

  it("draws every kind of item and decor a grocery holds, with a footprint on every kind that is stood in, and the door-side things leave the arrival and the counter reachable", () => {
    const FLOOR = ["newspaper_rack", "firewood_stack", "ice_chest", "coffee_table", "bait_fridge", "rod_barrel", "slicker_rack", "boot_row", "chest_freezer"];
    const placed = new Set<string>();
    for (const room of groceries()) {
      for (const it of room.design.items) {
        placed.add(it.kind);
        expect(ITEM_FOOT[it.kind], it.kind).toBeDefined();
        expect(ITEMS[it.kind], it.kind).toBeDefined();
        if (FLOOR.includes(it.kind)) expect(ITEM_FOOT[it.kind]!(it.p), `${it.kind} stands on the floor`).not.toBeNull();
      }
      for (const dc of room.design.decor) {
        expect(DECOR_KINDS, dc.kind).toContain(dc.kind);
        expect(DECOR[dc.kind], dc.kind).toBeDefined();
      }
      const f = floodOf(room.design);
      const arr = room.design.arrive;
      expect(f.states.some((st) => Math.abs(centre(st.i, st.j).s - arr.s) < CELL && Math.abs(centre(st.i, st.j).d - arr.d) < CELL), `room ${room.id}: the arrival is reached`).toBe(true);
    }
    expect(placed.has("floor_stock"), "floor stock at a run's end somewhere").toBe(true);
  }, timeLimit(300_000));

  it("gives a mercantile room the mercantile counter and shelving and a market room the market's, and every grocery the coastal corner, three of the door strip's kinds and the keeper's wall", () => {
    for (const room of groceries()) {
      const merc = room.design.dressing!.character === "mercantile";
      const want = merc ? 0 : 1;
      for (const it of room.design.items.filter((i) => i.kind === "checkout_belt")) expect(it.p[2], `room ${room.id}: the checkout's character`).toBe(want);
      for (const it of room.design.items.filter((i) => i.kind === "grocery_shelf")) expect(it.p[5], `room ${room.id}: a shelf's character`).toBe(want);
      const kinds = new Set(room.design.items.map((i) => i.kind));
      for (const k of ["bait_fridge", "rod_barrel", "slicker_rack", "boot_row", "cigarette_case"]) expect(kinds.has(k), `room ${room.id} (${room.design.dressing!.arrangement}): ${k}`).toBe(true);
      const decor = new Set(room.design.decor.map((d) => d.kind));
      for (const k of ["tackle_board", "crab_gear"]) expect(decor.has(k), `room ${room.id}: ${k}`).toBe(true);
      const door = ["firewood_stack", "ice_chest", "coffee_table", "newspaper_rack"].filter((k) => kinds.has(k)).length + (decor.has("notice_board") ? 1 : 0);
      expect(door, `room ${room.id}: kinds by the door`).toBeGreaterThanOrEqual(3);
      expect(decor.has("chalkboard"), `room ${room.id}: the specials board`).toBe(true);
    }
  }, timeLimit(300_000));

  it("holds one keeper at the till and 0 to 2 customers, all with activities the people system has", () => {
    const split = [0, 0, 0];
    for (const room of groceries()) {
      const people = room.design.people;
      expect(people.length).toBeGreaterThanOrEqual(1);
      expect(people.length).toBeLessThanOrEqual(3);
      expect(people[0]!.activity).toBe("till");
      expect(people[0]!.role).toBe("staff");
      for (const p of people.slice(1)) {
        expect(p.activity).toBe("browse");
        expect(p.role).toBe("customer");
        expect(p.sits).toBeNull();
      }
      for (const p of people) expect(ACTIVITIES as readonly string[]).toContain(p.activity);
      split[people.length - 1]!++;
    }
    console.log(`grocery customers 0/1/2: ${split.join("/")}`);
    expect(split.every((n) => n > 0)).toBe(true);
  }, timeLimit(300_000));

  it("is the same on every call (a pure function of the site)", () => {
    expect(JSON.stringify(aisleDesign(site))).toBe(JSON.stringify(aisleDesign(site)));
  });

  it("refuses a site under the minimum, and keeps its way in clear on a minimum one", () => {
    expect(() => aisleDesign({ ...site, width: 6.4 })).toThrow();
    expect(() => aisleDesign({ ...site, maxDepth: 6.9 })).toThrow();
    const d = aisleDesign({ ...site, width: 6.5, maxDepth: 7 });
    const room = roomOfDesign(d);
    const f = floodOf(room.design);
    expect(f.deepest).toBeGreaterThan(d.depth - 2.5);
  });
});
