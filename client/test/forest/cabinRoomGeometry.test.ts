/**
 * The cabin's room drawn (`game/forest/cabinRoomGeometry.ts` the plan's things, `cabinRoomShell.ts` the inside of the shell, `cabinRoomDress.ts` the details; all built into the near form of `cabinGeometry.ts`) over every cabin of the first six
 * worlds of `ALL_SEEDS`: arrays well formed, the most a room adds over a cabin with none (6,000 vertices; the worst of the sample is printed), every vertex inside the cabin's inner box, every kind of thing drawn at least once, the same bytes
 * twice, the far form and a cabin with no room as they were, and the tally's strokes at most 260.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { cabinArrays, type MeshArrays } from "../../src/game/forest/cabinGeometry.js";
import { ROOM_VERTEX_MOST } from "../../src/game/forest/cabinRoomGeometry.js";
import { ROOM_KINDS, ROOM_TALLY, ROOM_TALLY_MOST, type RoomItem, type RoomPlan } from "../../src/sim/forest/cabinRoom.js";
import { roomCells, type RoomCell } from "./rooms.js";
import { stagePositions } from "./roomStages.js";

const cells = roomCells();

/** What a room adds to a cabin's near form: its own vertices (the shell's come first and are the same), as positions. */
function added(c: RoomCell, room: RoomPlan): { positions: Float32Array; arrays: MeshArrays; shell: MeshArrays } {
  const shell = cabinArrays(c.cabin, 0).solid as MeshArrays;
  const arrays = cabinArrays(c.cabin, 0, room).solid as MeshArrays;
  const n0 = shell.positions.length;
  for (let i = 0; i < n0; i++) if (arrays.positions[i] !== shell.positions[i]) throw new Error(`the shell moved at ${i}`);
  return { positions: arrays.positions.slice(n0) as Float32Array, arrays, shell };
}

const hashOf = (a: MeshArrays): number => {
  let h = 2166136261;
  for (const arr of [a.positions, a.indices]) for (let i = 0; i < arr.length; i++) h = Math.imul(h ^ Math.round((arr[i] as number) * 1000), 16777619);
  return h >>> 0;
};

/** One cabin of each story, spread over the sample. */
function sample(): RoomCell[] {
  const out: RoomCell[] = [];
  for (let s = 0; s < 5; s++) {
    const of = cells.filter((c) => c.room.story === s);
    for (let k = 0; k < 14; k++) out.push(of[Math.floor((k * of.length) / 14)] as RoomCell);
  }
  return out;
}

describe("the cabin's room drawn", () => {
  const some = sample();

  it("adds at most 6,000 vertices to any cabin of the six worlds, well formed", () => {
    let worst = 0;
    let worstCell = "";
    const by = [0, 0, 0, 0, 0];
    for (const c of cells) {
      const n = added(c, c.room).positions.length / 3;
      if (n > worst) {
        worst = n;
        worstCell = `story ${c.room.story} variant ${c.cabin.variant}`;
      }
      by[c.room.story] = Math.max(by[c.room.story] as number, n);
      expect(n, `vertices at ${c.seed}/${c.i},${c.j}`).toBeLessThanOrEqual(ROOM_VERTEX_MOST);
      expect(n).toBeGreaterThan(40);
    }
    expect(ROOM_VERTEX_MOST).toBe(6000);
    console.log(`room vertices added: worst ${worst} (${worstCell}); worst by story ${by.join(", ")}`);
    for (const c of some) {
      const a = cabinArrays(c.cabin, 0, c.room).solid as MeshArrays;
      const n = a.positions.length / 3;
      expect(a.normals.length).toBe(n * 3);
      expect(a.colors.length).toBe(n * 4);
      expect(a.uvs.length).toBe(n * 2);
      expect(a.surface.length).toBe(n * 12);
      expect(a.indices.length % 3).toBe(0);
      for (let i = 0; i < a.indices.length; i++) expect(a.indices[i] as number).toBeLessThan(n);
      for (const arr of [a.positions, a.normals, a.colors, a.uvs, a.surface]) for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i] as number)) throw new Error("not finite");
      for (let i = 0; i < n; i++) if (Math.abs(Math.hypot(a.normals[i * 3] as number, a.normals[i * 3 + 1] as number, a.normals[i * 3 + 2] as number) - 1) > 1e-3) throw new Error("normal");
    }
  }, 300_000);

  it("keeps every vertex inside the cabin's inner box: the things under the eave, the shell's inside under the roof", () => {
    for (const c of cells) {
      const p = c.cabin;
      const iw = p.width / 2 - 0.1;
      const id = p.depth / 2 - 0.1;
      for (const stage of ["items", "shell", "dress"] as const) {
        const positions = stagePositions(c, c.room, stage);
        for (let i = 0; i < positions.length; i += 3) {
          const dx = (positions[i] as number) - p.x;
          const dz = (positions[i + 2] as number) - p.z;
          const s = dx * -p.fz + dz * p.fx;
          const f = dx * p.fx + dz * p.fz;
          const y = (positions[i + 1] as number) - p.floor;
          const what = `${stage} story ${c.room.story} variant ${p.variant} at ${c.seed}/${c.i},${c.j} vertex ${i / 3}: s ${s.toFixed(3)} f ${f.toFixed(3)} y ${y.toFixed(3)}`;
          expect(Math.abs(s), what).toBeLessThanOrEqual(iw + 1e-3);
          expect(Math.abs(f), what).toBeLessThanOrEqual(id + 1e-3);
          expect(y, what).toBeGreaterThanOrEqual(-1e-3);
          // Under the roof's sheathing: nothing past the ridge; the things, the curtain and the cobwebs under the eave.
          expect(y, what).toBeLessThanOrEqual(stage === "items" ? p.eave + 1e-3 : p.ridge + 1e-3);
        }
      }
    }
  }, 300_000);

  it("draws every kind of thing at least once, each alone in a room of its own", () => {
    const seen = new Map<number, RoomCell>();
    const item = new Map<number, RoomItem>();
    for (const c of cells) for (const it of c.room.items) if (!seen.has(it.kind)) {
      seen.set(it.kind, c);
      item.set(it.kind, it);
    }
    expect(seen.size, "every kind occurs in the sample's plans").toBe(ROOM_KINDS);
    for (let k = 0; k < ROOM_KINDS; k++) {
      const c = seen.get(k) as RoomCell;
      const alone: RoomPlan = { story: c.room.story, items: [item.get(k) as RoomItem] };
      const n = stagePositions(c, alone, "items").length / 3;
      expect(n, `kind ${k} draws`).toBeGreaterThan(3);
      expect(n, `kind ${k} is small`).toBeLessThan(1100);
    }
  }, 120_000);

  it("draws the tally as at most 260 strokes of a quad each (five to a group, the fifth a slash)", () => {
    const tallies = cells.filter((c) => c.room.story === 3);
    expect(tallies.length).toBeGreaterThan(10);
    let most = 0;
    for (const c of tallies) {
      const tally = c.room.items.find((it) => it.kind === ROOM_TALLY) as RoomItem;
      const alone: RoomPlan = { story: 3, items: [tally] };
      const n = stagePositions(c, alone, "items").length / 3;
      const strokes = n / 4;
      expect(Number.isInteger(strokes)).toBe(true);
      expect(strokes).toBe(tally.state);
      expect(strokes).toBeLessThanOrEqual(ROOM_TALLY_MOST);
      expect(strokes, "a few hundred").toBeGreaterThan(130);
      most = Math.max(most, strokes);
    }
    console.log(`tally strokes: at most ${most}`);
  }, 120_000);

  it("is the same bytes twice, leaves the far form alone and a cabin with no room as it was", () => {
    for (const c of some) {
      expect(hashOf(cabinArrays(c.cabin, 0, c.room).solid as MeshArrays)).toBe(hashOf(cabinArrays(c.cabin, 0, c.room).solid as MeshArrays));
      expect(hashOf(cabinArrays(c.cabin, 1, c.room).solid as MeshArrays)).toBe(hashOf(cabinArrays(c.cabin, 1).solid as MeshArrays));
      expect(hashOf(cabinArrays(c.cabin, 0, null).solid as MeshArrays)).toBe(hashOf(cabinArrays(c.cabin, 0).solid as MeshArrays));
      expect(hashOf(cabinArrays(c.cabin, 0, c.room).solid as MeshArrays)).not.toBe(hashOf(cabinArrays(c.cabin, 0).solid as MeshArrays));
    }
  }, 120_000);
});
