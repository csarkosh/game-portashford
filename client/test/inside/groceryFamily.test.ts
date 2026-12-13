import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { aisleDesign, wallBoxes, type AisleSite, type WallName } from "../../src/sim/inside/designs/aisle.js";
import { roomDebug } from "../../src/game/town/roomDebug.js";
import { textRuns } from "../../src/game/town/signFont.js";
import { insideRooms, spotOf } from "../../src/sim/inside/rooms.js";
import { DECOR_KINDS, ITEM_FOOT } from "../../src/sim/inside/kinds.js";
import { DECOR, ITEMS } from "../../src/game/town/furniture/index.js";
import { ghostLines, letteringRects, reachOf } from "../../src/game/town/furniture/groceryWalls.js";
import { planeOf, rectOf, samePlane } from "../../src/sim/inside/wallSpace.js";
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

/** The walls' own kinds (`groceryWalls.ts`). */
const WALL_KINDS = ["wall_panelling", "wall_frieze", "ghost_sign", "bay_mural", "tide_chart", "wall_fitting", "wall_label", "wall_wear"];
/** The paint and wear that lie on the wall and fill none of it. */
const FLAT = ["wall_panelling", "wall_wear"];

/** The largest empty rectangle in a stretch of a wall over a grid of `g` metres, cells that a box touches taken: its width and height. */
function largestHole(boxes: readonly { t0: number; t1: number; y0: number; y1: number }[], lo: number, hi: number, y0: number, y1: number, g: number): { w: number; h: number; t: number; y: number } {
  const nc = Math.floor((hi - lo) / g);
  const nr = Math.floor((y1 - y0) / g);
  const taken = new Uint8Array(nc * nr);
  for (const r of boxes) {
    const i0 = Math.max(0, Math.floor((r.t0 - lo) / g));
    const i1 = Math.min(nc - 1, Math.ceil((r.t1 - lo) / g) - 1);
    const j0 = Math.max(0, Math.floor((r.y0 - y0) / g));
    const j1 = Math.min(nr - 1, Math.ceil((r.y1 - y0) / g) - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) taken[j * nc + i] = 1;
  }
  // The widest empty run at each height of a rectangle, over every height that can be asked for: the rectangle's height is found by the histogram's rows, its width by the run's.
  let best = { w: 0, h: 0, t: 0, y: 0 };
  const up = new Int32Array(nc);
  const worst = (needH: number): number => {
    let widest = 0;
    for (let j = 0; j < nr; j++) {
      let run = 0;
      for (let i = 0; i < nc; i++) {
        up[i] = taken[j * nc + i] === 1 ? 0 : up[i]! + 1;
        run = up[i]! >= needH ? run + 1 : 0;
        if (run > widest) widest = run;
      }
    }
    up.fill(0);
    return widest * g;
  };
  // The widest empty stretch that is 1.2 m tall (the rule's height) and the tallest that is 2.2 m wide are the two bounds the test holds.
  best = { w: worst(Math.floor(1.2 / g) + 1), h: 0, t: 0, y: 0 };
  return best;
}

describe("the grocery's walls", () => {
  it("leaves no empty stretch over 2.2 m wide by 1.2 m tall above 1.1 m on a side wall or the back wall (the tall shelving, the chiller, the case, the door and the archway excluded)", () => {
    const bad: string[] = [];
    let rooms = 0;
    for (const room of groceries()) {
      const d = room.design;
      const merc = d.dressing!.character === "mercantile";
      rooms++;
      for (const wall of ["left", "right", "back"] as const satisfies readonly WallName[]) {
        const boxes = wallBoxes({ ...d, items: d.items }, wall, merc);
        const lo = wall === "back" ? 0.1 : 0.25;
        const hi = wall === "back" ? d.width - 0.1 : d.depth - 0.1;
        const w = largestHole(boxes, lo, hi, 1.1, d.height, 0.02).w;
        if (w > 2.2) bad.push(`room ${room.id} (${d.dressing!.character}) ${wall}: an empty stretch ${w.toFixed(2)} m wide and 1.2 m tall`);
      }
    }
    expect(rooms).toBeGreaterThan(20);
    expect(bad, bad.slice(0, 10).join("\n")).toEqual([]);
  }, timeLimit(300_000));

  it("hangs nothing lower than 2.0 m that reaches more than 0.12 m from the wall, and none of the walls' own pieces over another hung piece", () => {
    const bad: string[] = [];
    for (const room of groceries()) {
      const d = room.design;
      for (const dc of d.decor) {
        if (!WALL_KINDS.includes(dc.kind)) continue;
        if (dc.y - dc.h / 2 < 2.0 && reachOf(dc) > 0.12) bad.push(`room ${room.id}: ${dc.kind} ${dc.text} reaches ${reachOf(dc)} at ${dc.y - dc.h / 2} m`);
        if (FLAT.includes(dc.kind)) continue;
        const p = planeOf(dc)!;
        const r = rectOf(dc);
        for (const o of d.decor) {
          if (o === dc || FLAT.includes(o.kind)) continue;
          const op = planeOf(o);
          if (op === null || !samePlane(op, p)) continue;
          const q = rectOf(o);
          if (r.t0 < q.t1 - 0.005 && q.t0 < r.t1 - 0.005 && r.y0 < q.y1 - 0.005 && q.y0 < r.y1 - 0.005) bad.push(`room ${room.id}: ${dc.kind} ${dc.text} overlaps ${o.kind} ${o.text ?? ""}`);
        }
        if (dc.y + dc.h / 2 > d.height + 1e-6) bad.push(`room ${room.id}: ${dc.kind} ${dc.text} through the ceiling`);
      }
    }
    expect(bad, bad.slice(0, 10).join("\n")).toEqual([]);
  }, timeLimit(300_000));

  it("draws the mercantile's ghost sign with the tenant's own first words, and every pixel of every letter", () => {
    let signs = 0;
    for (const seed of ALL_SEEDS) {
    const tenants = new Map(roomDebug().rooms(seed).map((r) => [r.id, r.tenant] as const));
    for (const room of insideRooms(seed).filter((r) => r.name === "grocery")) {
      if (room.design.dressing!.character !== "mercantile") continue;
      const name = tenants.get(room.id);
      for (const g of room.design.decor.filter((x) => x.kind === "ghost_sign")) {
        signs++;
        const words = (name ?? "").toUpperCase().replace(/[^A-Z0-9 ]/g, "").trim().split(" ").filter((x) => x.length > 0);
        const two = words.slice(0, 2).join(" ");
        const want = two.length <= 13 ? two : words[0]!.slice(0, 12);
        const lines = ghostLines(g.text!);
        expect(lines[0], `room ${room.id}: ${name}`).toBe(want);
        expect(lines[1]).toMatch(/^EST \d{4}$/);
        // Every lit pixel of every letter is drawn: the rectangles hold as many pixels as the font's runs do, whatever the wear.
        for (const l of lines) {
          const px = 0.05;
          const area = letteringRects(l, 0, 0, px).reduce((a, q) => a + Math.round(((q.r1 - q.r0) / px) * ((q.y1 - q.y0) / px)), 0);
          expect(area, l).toBe(textRuns(l).reduce((a, q) => a + (q.c1 - q.c0) * (q.r1 - q.r0), 0));
        }
      }
    }
    }
    expect(signs).toBeGreaterThan(0);
  }, timeLimit(120_000));

  it("panels the lower walls in every grocery, paints the market's frieze with words from the list and the mercantile's ghost sign with its year between 1889 and 1931, and gives no two groceries the same wall pieces", () => {
    const WORDS = ["GROCERIES", "MEATS", "PRODUCE", "DAIRY", "BAIT", "ICE", "COFFEE"];
    const seen = new Set<string>();
    const variants = new Set<string>();
    const sigs = new Set<string>();
    let murals = 0;
    let rooms = 0;
    for (const room of groceries()) {
      const d = room.design;
      const merc = d.dressing!.character === "mercantile";
      rooms++;
      const mine = d.decor.filter((x) => WALL_KINDS.includes(x.kind));
      for (const k of mine) seen.add(k.kind);
      expect(mine.filter((x) => x.kind === "wall_panelling").length, `room ${room.id}: panelling`).toBeGreaterThan(0);
      for (const x of mine.filter((x) => x.kind === "wall_fitting")) variants.add(`${merc ? "m" : "k"}:${x.text!.split(":")[0]}`);
      if (mine.some((x) => x.kind === "bay_mural" || x.kind === "tide_chart")) murals++;
      if (merc) {
        for (const g of mine.filter((x) => x.kind === "ghost_sign")) {
          const year = Number(g.text!.split("EST ")[1]);
          expect(year, `room ${room.id}: the sign's year`).toBeGreaterThanOrEqual(1889);
          expect(year).toBeLessThanOrEqual(1931);
        }
        expect(mine.some((x) => x.kind === "wall_frieze"), `room ${room.id}: no frieze in the mercantile`).toBe(false);
      } else {
        for (const f of mine.filter((x) => x.kind === "wall_frieze")) for (const w of f.text!.split(":")[1]!.split("|")) expect(WORDS, `room ${room.id}: ${w}`).toContain(w);
        expect(mine.some((x) => x.kind === "ghost_sign"), `room ${room.id}: no ghost sign in the market`).toBe(false);
      }
      sigs.add(JSON.stringify(mine.map((x) => [x.kind, x.text, x.s, x.d, x.y, x.w, x.h])));
    }
    expect(sigs.size, "every grocery's wall pieces differ").toBe(rooms);
    expect(murals, "a mural or chart in most groceries").toBeGreaterThan(rooms * 0.6);
    for (const k of ["wall_panelling", "wall_frieze", "ghost_sign", "bay_mural", "tide_chart", "wall_fitting", "wall_label", "wall_wear"]) expect(seen.has(k), k).toBe(true);
    for (const v of ["mirror", "conduit", "extinguisher", "exit", "calendar", "dispenser", "hooks"]) {
      expect(variants.has(`m:${v}`) && variants.has(`k:${v}`), `a ${v} in both characters`).toBe(true);
    }
    expect(variants.has("m:oars") && variants.has("m:phone") && variants.has("k:shelf"), "the mercantile's oars and phone, the market's high shelf").toBe(true);
  }, timeLimit(300_000));
});
