/**
 * The cabin room's richer drawing (stage 12): the shell's inside (`cabinRoomShell.ts`) and the details (`cabinRoomDress.ts`) leave the clear way from the doorway to the standing spot, the door's sweep (a quarter circle of 0.9 m inside the
 * door on the hinge side) and the doorway free below head height; every story draws its details in nearly every cabin; and the plan is the plan it was (nothing the drawing does reaches the simulation).
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { doorHinge } from "../../src/game/forest/cabinGeometry.js";
import { layoutKey, roomCells } from "./rooms.js";
import { stagePositions } from "./roomStages.js";

const cells = roomCells();
/** The least a story's details come to (the sample's own: 1,184, 736, 185, 128 and 1,048 at the least). */
const MIN = [1000, 600, 150, 100, 900];

describe("the cabin room's richer drawing", () => {
  it("keeps the clear way, the door's sweep and the doorway free below head height", () => {
    let checked = 0;
    for (const c of cells) {
      const p = c.cabin;
      const id = p.depth / 2 - 0.1;
      const h = doorHinge(p);
      // The numbers the drawing's keep-out uses are the door's own.
      expect(Math.abs(h.s)).toBeCloseTo(0.415, 6);
      expect(h.f).toBeCloseTo(p.depth / 2 - 0.04, 6);
      const a = Math.min(h.s, h.s - h.sgn * 0.9);
      const b = Math.max(h.s, h.s - h.sgn * 0.9);
      for (const stage of ["shell", "dress"] as const) {
        const pos = stagePositions(c, c.room, stage);
        for (let i = 0; i < pos.length; i += 3) {
          const dx = (pos[i] as number) - p.x;
          const dz = (pos[i + 2] as number) - p.z;
          const s = dx * -p.fz + dz * p.fx;
          const f = dx * p.fx + dz * p.fz;
          const y = (pos[i + 1] as number) - p.floor;
          if (y < 0.03 || y > 1.95 || f > id - 0.03) continue;
          checked++;
          const what = `${stage} story ${c.room.story} at ${c.seed}/${c.i},${c.j}: s ${s.toFixed(3)} f ${f.toFixed(3)} y ${y.toFixed(3)}`;
          expect(Math.abs(s) < 0.45 && f > -0.45, `clear way ${what}`).toBe(false);
          expect(Math.abs(s) < 1.05 && f > id - 0.6, `doorway ${what}`).toBe(false);
          expect(s > a && s < b && f > h.f - 0.9 && f < h.f, `sweep ${what}`).toBe(false);
        }
      }
    }
    expect(checked).toBeGreaterThan(100_000);
  }, 300_000);

  it("draws every story's details in nearly every cabin", () => {
    const n = [0, 0, 0, 0, 0];
    const ok = [0, 0, 0, 0, 0];
    const most = [0, 0, 0, 0, 0];
    for (const c of cells) {
      const v = stagePositions(c, c.room, "dress").length / 3;
      n[c.room.story] = (n[c.room.story] as number) + 1;
      if (v >= (MIN[c.room.story] as number)) ok[c.room.story] = (ok[c.room.story] as number) + 1;
      most[c.room.story] = Math.max(most[c.room.story] as number, v);
    }
    for (let s = 0; s < 5; s++) {
      expect(n[s] as number, `story ${s} occurs`).toBeGreaterThan(10);
      expect((ok[s] as number) / (n[s] as number), `story ${s} draws its details (${ok[s]} of ${n[s]}, at most ${most[s]})`).toBeGreaterThan(0.9);
    }
  }, 120_000);

  it("is deterministic and leaves the plan alone", () => {
    for (const c of cells.slice(0, 40)) {
      const key = layoutKey(c.room);
      const a = stagePositions(c, c.room, "dress");
      const b = stagePositions(c, c.room, "dress");
      expect(Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength))).toBe(true);
      expect(layoutKey(c.room)).toBe(key);
    }
  }, 120_000);
});
