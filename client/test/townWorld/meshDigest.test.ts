/**
 * The mesh builder's arrays, pinned: every room of two seeds (seed 1175766972 holds a grocery of each character, and so does seed 6) and a few cells of the highway, each as a 32-bit FNV over the bytes of
 * its positions, normals, colours, uvs, surface and indices, with the counts. A change to how the builder lays faces (the decals' stand-off in `stacked`) that is meant to leave every mesh as it was must leave these as they are.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { HIGHWAY_CELL, highwayCell, highwayWorld } from "../../src/game/town/highwayCells.js";
import type { MeshArrays } from "../../src/game/town/meshBuilder.js";
import { insideRooms } from "../../src/sim/inside/rooms.js";
import { meshOf, groundOf } from "./roomMeshes.js";
import { insideGeometry } from "../../src/game/town/insideGeometry.js";

function fnv(h: number, a: ArrayBufferView): number {
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ (b[i] as number), 16777619) >>> 0;
  return h;
}

/** The counts and the digest of one set of arrays. */
function digest(a: MeshArrays | null | undefined): string {
  if (a === null || a === undefined) return "none";
  let h = 2166136261;
  for (const arr of [a.positions, a.normals, a.colors, a.uvs, a.surface, a.indices]) h = fnv(h, arr);
  return `${a.positions.length / 3}v ${a.indices.length / 3}t ${h.toString(16)}`;
}

const SEEDS = [1175766972, 6];
const PINNED: Record<string, string> = {
  "1175766972:1:bar:": "29090v 16476t f7ae7cef | through 16v 8t 6f006fdd | outside 608v 304t e7b149e1",
  "1175766972:2:cafe:": "24484v 16054t 5db151a8 | through 12v 6t 3f3b72bf | outside 536v 268t e4cf6e11",
  "1175766972:3:lodging:": "33002v 30534t 68bab70a | through 32v 16t a49bb5f5 | outside 952v 476t 17b693b9",
  "1175766972:4:office:": "53954v 43910t cf45ed3e | through 60v 30t c3858f5f | outside 964v 482t 2c445803",
  "1175766972:5:restaurant:": "29643v 19756t 16ee2f2b | through 12v 6t 6023d3fb | outside 540v 270t 102fee3",
  "1175766972:6:grocery:mercantile": "35266v 24459t ad082c98 | through 12v 6t df01c993 | outside 584v 292t e77028b1",
  "1175766972:7:grocery:market": "36247v 22935t 444b0b91 | through 8v 4t d67bbe59 | outside 540v 270t d1f0c783",
  "1175766972:8:grocery:mercantile": "39202v 26207t d9829f0d | through 12v 6t af0ad083 | outside 600v 300t 9c080229",
  "6:1:bar:": "28760v 16312t 79e16598 | through 16v 8t 51170549 | outside 564v 282t 4e538df7",
  "6:2:cafe:": "24232v 15922t d78f7dcc | through 8v 4t b95e95f1 | outside 572v 286t c2198883",
  "6:3:lodging:": "52926v 48984t 990b746 | through 32v 16t 3cfb4411 | outside 944v 472t 1c154889",
  "6:4:office:": "57728v 47458t 6b47ab3d | through 84v 42t a03cfa23 | outside 988v 494t 3da5cb4b",
  "6:5:restaurant:": "20228v 13880t 278bd1e7 | through 12v 6t bfe082f3 | outside 592v 296t 83a751a1",
  "6:6:grocery:market": "37499v 23556t 72ced79c | through 8v 4t c49e1775 | outside 560v 280t c2e0f09d",
  "6:7:grocery:market": "30060v 19494t 94c18801 | through 8v 4t 9334fca1 | outside 556v 278t 7f32325f",
  "6:8:grocery:mercantile": "39045v 25065t 6ad6f784 | through 12v 6t 87a63543 | outside 552v 276t 40245c11",
  "highway:4": "2446v 1258t 642eeb5f",
  "highway:9": "2735v 1461t bccd4f5c",
  "highway:16": "2774v 1452t 82c90a7e",
};
const ACTUAL: Record<string, string> = {};

describe("the builder's meshes, pinned", () => {
  it("every room of two seeds, with its panes and its outside", () => {
    for (const seed of SEEDS) {
      const rooms = insideRooms(seed);
      for (let i = 0; i < rooms.length; i++) {
        const r = rooms[i]!;
        const m = i < 4 ? meshOf(seed, i, true) : insideGeometry(groundOf(seed), r, "full", undefined, true);
        ACTUAL[`${seed}:${r.id}:${r.name}:${r.design.dressing?.character ?? ""}`] = `${digest(m)} | through ${digest(m.through)} | outside ${digest(m.outside)}`;
      }
    }
    // (every difference at once, so a change that moves several rooms shows them all.)
    expect(Object.keys(ACTUAL).filter((k) => ACTUAL[k] !== PINNED[k]).map((k) => `${k}: ${ACTUAL[k]}`)).toEqual([]);
    expect(Object.keys(ACTUAL).length).toBe(16);
  }, timeLimit(240_000));

  it("a few cells of the highway", () => {
    const w = highwayWorld(20261121);
    let real = 0;
    for (const k of [4, 9, 16]) {
      const a = highwayCell(w, k, 0);
      if (a !== null) real++;
      ACTUAL[`highway:${k}`] = digest(a);
    }
    expect(HIGHWAY_CELL).toBeGreaterThan(0);
    expect(real).toBeGreaterThan(0);
    const changed = [4, 9, 16].map(k => `highway:${k}`).filter(k => ACTUAL[k] !== PINNED[k]);
    expect(changed.map(k => `${k}: ${ACTUAL[k]}`)).toEqual([]);
  }, timeLimit(120_000));
});
