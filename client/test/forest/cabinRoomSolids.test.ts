/**
 * The room's solids are held as they were before stage 12 (richer rooms): `FOREST_GEN` stays 6 and saves stand. The solid items of every cabin's plan over the first six worlds, cells i 0..15, j -16..15, hash to a digest
 * pinned before anything was changed; `cabinSteps.ts` and `cabinRoom.ts` are untouched by that stage.
 */
import { describe, expect, it } from "vitest";
import { ROOM_KIND_SOLID } from "../../src/sim/forest/cabinRoom.js";
import { roomCells } from "./rooms.js";

// History: 357 cabins, 799 solids, digest 2340007868 until the mixed coast (`ROADSIDE_GEN` 5), whose foothill ground takes two cabins' sites away; every other cabin's solids are as they were.
// FOREST_GEN 11 removes the six cabins in the pass corridors and their twelve solid items.
const PINNED = { cabins: 349, solids: 785, digest: 2672024994 };

describe("the room's solids", () => {
  it("are the ones the plan always had", () => {
    let h = 2166136261;
    let cabins = 0;
    let solids = 0;
    for (const c of roomCells()) {
      cabins++;
      for (const it of c.room.items) {
        if (ROOM_KIND_SOLID[it.kind] !== true) continue;
        solids++;
        for (const v of [it.kind, Math.round(it.s * 100), Math.round(it.f * 100), it.turn, it.state, c.i, c.j, c.seed]) h = Math.imul(h ^ (v | 0), 16777619);
      }
    }
    console.log(`solids digest ${JSON.stringify({ cabins, solids, digest: h >>> 0 })}`);
    expect({ cabins, solids, digest: h >>> 0 }).toEqual(PINNED);
  }, 120_000);
});
