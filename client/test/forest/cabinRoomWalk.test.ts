/**
 * The room's solids walked (`sim/forest/cabinSteps.ts`, `constrainSteps` of `sim/town/steps/field.ts`) at 40 cabins of the six worlds, eight of each story and of all four variants among them: a circle of a hull's radius, taken in
 * straight 5 cm steps from 1 m outside the doorway along the clear way to the standing spot at the room's middle, is never pushed off it by more than 10 cm, and is not pushed at the spot; and each solid thing holds a hull
 * out (a hull put at its centre is taken out of it), at most 8 bars being added to a cabin.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import type { CabinPlan } from "../../src/sim/forest/cabin.js";
import { ROOM_KIND_SOLID } from "../../src/sim/forest/cabinRoom.js";
import { cabinSteps, forestStepsNear } from "../../src/sim/forest/cabinSteps.js";
import { constrainSteps } from "../../src/sim/town/steps/field.js";
import { roomCells, type RoomCell } from "./rooms.js";

const at = (p: CabinPlan, s: number, f: number): { x: number; z: number } => ({ x: p.x - p.fz * s + p.fx * f, z: p.z + p.fx * s + p.fz * f });

/** Eight cabins of each story, spread over the cells. */
function forty(): RoomCell[] {
  const out: RoomCell[] = [];
  for (let s = 0; s < 5; s++) {
    const of = roomCells().filter((c) => c.room.story === s);
    for (let k = 0; k < 8; k++) out.push(of[Math.floor((k * of.length) / 8)] as RoomCell);
  }
  return out;
}

describe("the room's solids, walked", () => {
  const sample = forty();

  it("samples all four variants and all five stories", () => {
    expect(sample.length).toBe(40);
    for (let v = 0; v < 4; v++) expect(sample.filter((c) => c.cabin.variant === v).length, `variant ${v}`).toBeGreaterThan(2);
  });

  it("lets a hull walk the clear way from 1 m outside the doorway to the standing spot, pushed off it by no more than 10 cm", () => {
    let worst = 0;
    for (const c of sample) {
      const p = c.cabin;
      const hd = p.depth / 2;
      for (let f = hd + 1; f >= -0.0001; f -= 0.05) {
        const q = at(p, 0, f);
        const pos = { x: q.x, y: p.floor + 0.8, z: q.z };
        const vel = { x: 0, y: 0, z: 0 };
        constrainSteps(c.seed, null, pos, vel);
        const moved = Math.hypot(pos.x - q.x, pos.z - q.z);
        worst = Math.max(worst, moved);
        expect(moved, `story ${c.room.story} variant ${p.variant} at ${c.i},${c.j}, f ${f.toFixed(2)}`).toBeLessThanOrEqual(0.1);
      }
      // The spot itself: not touched.
      const m = at(p, 0, 0);
      const pos = { x: m.x, y: p.floor + 0.8, z: m.z };
      constrainSteps(c.seed, null, pos, { x: 0, y: 0, z: 0 });
      expect(Math.hypot(pos.x - m.x, pos.z - m.z), "the standing spot").toBeLessThan(1e-9);
    }
    console.log(`room walk: the clear way pushed a hull by at most ${(worst * 100).toFixed(1)} cm at 40 cabins`);
  });

  it("holds a hull out of every solid thing, and adds at most 8 bars", () => {
    let solids = 0;
    for (const c of sample) {
      const p = c.cabin;
      const bare = cabinSteps(p);
      const full = forestStepsNear(c.seed, p.x, p.z);
      expect(full).not.toBeNull();
      const n = c.room.items.filter((it) => ROOM_KIND_SOLID[it.kind] === true).length;
      expect((full as NonNullable<typeof full>).bars.length - bare.bars.length, `bars of ${c.i},${c.j}`).toBe(n);
      expect(n).toBeLessThanOrEqual(8);
      for (const it of c.room.items) {
        if (ROOM_KIND_SOLID[it.kind] !== true) continue;
        solids++;
        const q = at(p, it.s, it.f);
        const pos = { x: q.x, y: p.floor + 0.8, z: q.z };
        constrainSteps(c.seed, null, pos, { x: 0, y: 0, z: 0 });
        expect(Math.hypot(pos.x - q.x, pos.z - q.z), `kind ${it.kind} holds a hull put at its centre`).toBeGreaterThan(0.05);
      }
    }
    expect(solids).toBeGreaterThan(40);
  });

  it("is not reached by the cabin's walls: a hull in the doorway of a shut door goes through", () => {
    for (const c of sample.filter((x) => x.cabin.door === 0).slice(0, 8)) {
      const p = c.cabin;
      const q = at(p, 0, p.depth / 2 - 0.05);
      const pos = { x: q.x, y: p.floor + 0.8, z: q.z };
      constrainSteps(c.seed, null, pos, { x: 0, y: 0, z: 0 });
      expect(Math.hypot(pos.x - q.x, pos.z - q.z)).toBeLessThan(1e-9);
    }
  });
});
