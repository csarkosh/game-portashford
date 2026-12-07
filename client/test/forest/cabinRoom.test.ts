/**
 * A cabin's room (`sim/forest/cabinRoom.ts`) over every cabin of the first six worlds of `ALL_SEEDS` (cells i 0..15, j -16..15): the rules every room keeps (inside the walls with 2 cm to spare, nothing solid overlapping,
 * the lane from the doorway to the standing spot, the doorway's inside clear, the window's view clear above 1.0 m, positions in whole centimetres), the stories' own items, lit cabins and only they tell story 0, all five
 * stories occur at about their weights with three or more layouts each, determinism and the cache.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { cabinPlan } from "../../src/sim/forest/cabin.js";
import {
  ROOM_KIND_H, ROOM_KIND_ONTOP, ROOM_KIND_SOLID, ROOM_KIND_WALL, ROOM_TALLY_MOST, ROOM_BOOTS, ROOM_BUCKET, ROOM_BUNK, ROOM_CHAIR, ROOM_CHAIR_BROKEN, ROOM_CHAIR_SIDE, ROOM_COT, ROOM_CRATE, ROOM_CUP, ROOM_LEAVES, ROOM_LANTERN,
  ROOM_MUG, ROOM_PEG, ROOM_PLATE, ROOM_RADIO, ROOM_SACK, ROOM_SHELVES, ROOM_STOVE, ROOM_TABLE, ROOM_TALLY, cabinLit, itemFootprint, roomPlan, type RoomItem,
} from "../../src/sim/forest/cabinRoom.js";
import { layoutKey, roomCells } from "./rooms.js";

const cells = roomCells();
const cm = (m: number): number => Math.round(m * 100);

describe("the rooms of six worlds", () => {
  it("has cabins of every variant to test", () => {
    expect(cells.length).toBeGreaterThan(150);
    for (let v = 0; v < 4; v++) expect(cells.filter((c) => c.cabin.variant === v).length, `variant ${v}`).toBeGreaterThan(10);
  });

  it("holds every footprint inside the walls with 2 cm to spare, in whole centimetres", () => {
    for (const c of cells) {
      const hw = cm(c.cabin.width / 2) - 10;
      const hd = cm(c.cabin.depth / 2) - 10;
      for (const it of c.room.items) {
        expect(Math.abs(it.s * 100 - cm(it.s)), "s in whole cm").toBeLessThan(1e-6);
        expect(Math.abs(it.f * 100 - cm(it.f)), "f in whole cm").toBeLessThan(1e-6);
        const fp = itemFootprint(it);
        expect(cm(fp.s0), `kind ${it.kind} at ${c.i},${c.j}`).toBeGreaterThanOrEqual(-hw + 2);
        expect(cm(fp.s1)).toBeLessThanOrEqual(hw - 2);
        expect(cm(fp.f0)).toBeGreaterThanOrEqual(-hd + 2);
        expect(cm(fp.f1)).toBeLessThanOrEqual(hd - 2);
      }
    }
  });

  it("lays no two things on the floor over one another, and every solid or floor thing is clear of the others", () => {
    for (const c of cells) {
      const floor = c.room.items.filter((it) => ROOM_KIND_ONTOP[it.kind] !== true && ROOM_KIND_WALL[it.kind] !== true);
      for (let a = 0; a < floor.length; a++) {
        for (let b = a + 1; b < floor.length; b++) {
          const p = itemFootprint(floor[a] as RoomItem);
          const q = itemFootprint(floor[b] as RoomItem);
          const over = cm(p.s0) < cm(q.s1) && cm(p.s1) > cm(q.s0) && cm(p.f0) < cm(q.f1) && cm(p.f1) > cm(q.f0);
          expect(over, `kinds ${(floor[a] as RoomItem).kind} and ${(floor[b] as RoomItem).kind} at ${c.i},${c.j}`).toBe(false);
        }
      }
      // What stands on something is within a support's top, and no two of them touch.
      const tops = c.room.items.filter((it) => ROOM_KIND_ONTOP[it.kind] === true);
      for (const t of tops) {
        const q = itemFootprint(t);
        const held = floor.some((f) => {
          const p = itemFootprint(f);
          return cm(q.s0) >= cm(p.s0) && cm(q.s1) <= cm(p.s1) && cm(q.f0) >= cm(p.f0) && cm(q.f1) <= cm(p.f1);
        });
        expect(held, `kind ${t.kind} at ${c.i},${c.j} stands on a support`).toBe(true);
      }
      for (let a = 0; a < tops.length; a++) {
        for (let b = a + 1; b < tops.length; b++) {
          const p = itemFootprint(tops[a] as RoomItem);
          const q = itemFootprint(tops[b] as RoomItem);
          expect(cm(p.s0) < cm(q.s1) && cm(p.s1) > cm(q.s0) && cm(p.f0) < cm(q.f1) && cm(p.f1) > cm(q.f0), `tops at ${c.i},${c.j}`).toBe(false);
        }
      }
    }
  });

  it("keeps a lane 0.9 m wide from the doorway to a standing spot of 0.9 by 0.9 m at the middle, and the doorway's inside clear", () => {
    for (const c of cells) {
      const hd = cm(c.cabin.depth / 2) - 10;
      for (const it of c.room.items) {
        if (ROOM_KIND_WALL[it.kind] === true && it.kind === ROOM_TALLY) continue;
        const fp = itemFootprint(it);
        const lane = cm(fp.s0) < 45 && cm(fp.s1) > -45 && cm(fp.f1) > -45;
        expect(lane, `kind ${it.kind} in the lane at ${c.i},${c.j}`).toBe(false);
        const door = cm(fp.s0) < 105 && cm(fp.s1) > -105 && cm(fp.f1) > hd - 60;
        expect(door, `kind ${it.kind} within 0.6 m of the doorway at ${c.i},${c.j}`).toBe(false);
      }
    }
  });

  it("keeps the window's view clear above 1.0 m", () => {
    for (const c of cells) {
      const hw = cm(c.cabin.width / 2) - 10;
      for (const it of c.room.items) {
        const top = (ROOM_KIND_H[it.kind] as number) + (ROOM_KIND_ONTOP[it.kind] === true ? it.state : 0);
        if (top <= 100) continue;
        const fp = itemFootprint(it);
        const toward = c.cabin.windowSide;
        // The distance from the window's wall of the footprint's nearest face.
        const near = toward > 0 ? hw - cm(fp.s1) : cm(fp.s0) + hw;
        const blocks = near < 90 && cm(fp.f0) < 55 && cm(fp.f1) > -55;
        expect(blocks, `kind ${it.kind} (${top} cm) at the window of ${c.i},${c.j}`).toBe(false);
      }
    }
  });

  it("is story 0 for every lit cabin and for no other, and stories 1 to 4 occur by their weights", () => {
    const count = [0, 0, 0, 0, 0];
    for (const c of cells) {
      count[c.room.story] = (count[c.room.story] as number) + 1;
      expect(c.room.story === 0, `lit ${cabinLit(c.cabin)} at ${c.i},${c.j}`).toBe(cabinLit(c.cabin));
    }
    for (let s = 0; s < 5; s++) expect(count[s], `story ${s} occurs`).toBeGreaterThan(0);
    const dark = cells.length - (count[0] as number);
    console.log(`room stories over ${cells.length} cabins: ${count.join(", ")} (of ${dark} unlit, shares ${count.slice(1).map((n) => ((n / dark) * 100).toFixed(0)).join(" : ")} percent; weights 33 : 33 : 11 : 22)`);
    // 3 : 3 : 1 : 2 of the unlit, loosely.
    expect(count[1] as number).toBeGreaterThan(dark * 0.15);
    expect(count[2] as number).toBeGreaterThan(dark * 0.15);
    expect(count[4] as number).toBeGreaterThan(dark * 0.08);
  });

  it("tells each story with its own things", () => {
    const has = (c: (typeof cells)[number], k: number): boolean => c.room.items.some((it) => it.kind === k);
    for (const c of cells) {
      const solids = c.room.items.filter((it) => ROOM_KIND_SOLID[it.kind] === true).length;
      expect(solids, "at most 8 bars").toBeLessThanOrEqual(8);
      if (c.room.story === 0) {
        expect(has(c, ROOM_TABLE) && has(c, ROOM_RADIO) && has(c, ROOM_COT) && has(c, ROOM_STOVE) && has(c, ROOM_CHAIR) && has(c, ROOM_PEG), `story 0 at ${c.i},${c.j}`).toBe(true);
        const table = c.room.items.find((it) => it.kind === ROOM_TABLE) as RoomItem;
        expect(Math.sign(table.s), "the table is against the wall opposite the window").toBe(-c.cabin.windowSide);
      } else if (c.room.story === 1) {
        expect(has(c, ROOM_TABLE) && has(c, ROOM_PLATE) && has(c, ROOM_CHAIR_SIDE) && has(c, ROOM_COT) && has(c, ROOM_PEG), `story 1 at ${c.i},${c.j}`).toBe(true);
        expect(c.room.items.find((it) => it.kind === ROOM_PEG)?.state, "the peg is empty").toBe(1);
        expect(has(c, ROOM_BOOTS)).toBe(true);
      } else if (c.room.story === 2) {
        expect(has(c, ROOM_BUNK) && has(c, ROOM_STOVE) && has(c, ROOM_CHAIR_BROKEN), `story 2 at ${c.i},${c.j}`).toBe(true);
        expect(c.room.items.filter((it) => it.kind === ROOM_LEAVES).length, "leaves in two corners").toBe(2);
      } else if (c.room.story === 3) {
        expect(has(c, ROOM_COT) && has(c, ROOM_CHAIR) && has(c, ROOM_TALLY), `story 3 at ${c.i},${c.j}`).toBe(true);
        const chair = c.room.items.find((it) => it.kind === ROOM_CHAIR) as RoomItem;
        const tally = c.room.items.find((it) => it.kind === ROOM_TALLY) as RoomItem;
        expect(Math.sign(tally.s)).toBe(-c.cabin.windowSide);
        // The chair faces the tally wall: toward -s where the window is at +s.
        expect(chair.turn, "faces the wall opposite the window").toBe(c.cabin.windowSide > 0 ? 3 : 1);
        expect(tally.state).toBeGreaterThanOrEqual(150);
        expect(tally.state).toBeLessThanOrEqual(ROOM_TALLY_MOST);
        expect(c.room.items.length, "nearly bare").toBeLessThanOrEqual(5);
      } else {
        expect(has(c, ROOM_SHELVES) && has(c, ROOM_CRATE) && has(c, ROOM_SACK), `story 4 at ${c.i},${c.j}`).toBe(true);
        expect(c.room.items.filter((it) => it.kind === ROOM_CRATE).length).toBe(2);
        expect(c.room.items.filter((it) => it.kind === ROOM_SACK).length).toBe(3);
      }
    }
    void ROOM_BUCKET; void ROOM_CUP; void ROOM_MUG; void ROOM_LANTERN;
  });

  it("holds three or more distinct layouts of each story, and no two neighbours of one story usually match", () => {
    for (let s = 0; s < 5; s++) {
      const of = cells.filter((c) => c.room.story === s);
      const keys = new Set(of.map((c) => layoutKey(c.room)));
      console.log(`story ${s}: ${of.length} cabins, ${keys.size} distinct layouts`);
      expect(keys.size, `story ${s}`).toBeGreaterThanOrEqual(3);
    }
    let same = 0;
    let pairs = 0;
    for (let k = 1; k < cells.length; k++) {
      const a = cells[k - 1]!;
      const b = cells[k]!;
      if (a.seed !== b.seed || a.room.story !== b.room.story) continue;
      pairs++;
      if (layoutKey(a.room) === layoutKey(b.room)) same++;
    }
    expect(same, `${same} of ${pairs} neighbouring same-story pairs match`).toBeLessThan(pairs * 0.25 + 1);
  });

  it("is a pure function of the seed and the cell, and is kept: the same object comes back", () => {
    for (const c of cells.slice(0, 40)) {
      const made = roomPlan(c.seed, c.i, c.j, c.cabin);
      expect(roomPlan(c.seed, c.i, c.j, c.cabin)).toBe(made);
      expect(layoutKey(made)).toBe(layoutKey(c.room));
      expect(cabinPlan(c.seed, c.i, c.j)).not.toBeNull();
    }
    // After the cache has been used for more cells than it holds, a room is made again and is the same.
    const first = cells[0]!;
    const before = layoutKey(first.room);
    for (const c of cells) roomPlan(c.seed, c.i, c.j, c.cabin);
    const after = roomPlan(first.seed, first.i, first.j, first.cabin);
    expect(layoutKey(after)).toBe(before);
    expect(after.story).toBe(first.room.story);
  });

  it("mirrors by the window's side: a turn toward +s is a turn toward -s on the other", () => {
    const a = cells.find((c) => c.room.story === 3 && c.cabin.windowSide === 1);
    const b = cells.find((c) => c.room.story === 3 && c.cabin.windowSide === -1);
    expect(a).toBeDefined();
    expect(b).toBeDefined();
    const chairA = (a as (typeof cells)[number]).room.items.find((it) => it.kind === ROOM_CHAIR) as RoomItem;
    const chairB = (b as (typeof cells)[number]).room.items.find((it) => it.kind === ROOM_CHAIR) as RoomItem;
    expect(chairA.s).toBeLessThan(0);
    expect(chairB.s).toBeGreaterThan(0);
  });
});
