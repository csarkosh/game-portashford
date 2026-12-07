/** A turnout's record folded into 32 bits by the bits of every number it holds (items, tables, path, corners, tables of the road): the same turnout gives the same digest, any change to one bit does not. */
import "../../src/terrain.js";
import type { Turnout } from "../../src/sim/valleyStops/record.js";

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);

export function digestTurnout(t: Turnout): string {
  let a = 0x811c9dc5 | 0;
  let b = 0x01000193 | 0;
  const add = (n: number): void => {
    f64[0] = n;
    a = Math.imul(a ^ (u32[0] as number), 0x01000193);
    a = Math.imul(a ^ (u32[1] as number), 0x01000193);
    b = (Math.imul(b ^ (u32[1] as number), 0x85ebca6b) + (u32[0] as number)) | 0;
    b = (b << 13) | (b >>> 19);
  };
  for (const n of [t.k, t.c, t.side, t.x0, t.kind, t.xLo, t.xHi, t.zLo, t.zHi, t.nx0, t.itemCount, t.tableCount, t.pathN, t.pathLen, t.markerX, t.markerZ, t.cut, t.fill]) add(n);
  for (let i = 0; i < t.name.length; i++) add(t.name.charCodeAt(i));
  for (const arr of [t.cz, t.lean, t.q, t.g, t.corners, t.items, t.tables, t.apron, t.px, t.pz]) for (let i = 0; i < arr.length; i++) add(arr[i] as number);
  return ((a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0"));
}

import type { Village } from "../../src/sim/villages/record.js";

/** A village's record folded into 64 bits by the bits of every number it holds. */
export function digestVillage(v: Village): string {
  let a = 0x811c9dc5 | 0;
  let b = 0x01000193 | 0;
  const add = (n: number): void => {
    f64[0] = n;
    a = Math.imul(a ^ (u32[0] as number), 0x01000193);
    a = Math.imul(a ^ (u32[1] as number), 0x01000193);
    b = (Math.imul(b ^ (u32[1] as number), 0x85ebca6b) + (u32[0] as number)) | 0;
    b = (b << 13) | (b >>> 19);
  };
  for (const n of [v.k, v.cx, v.nx0, v.xLo, v.xHi, v.zLo, v.zHi, v.cellLo, v.cellHi, v.buildingCount, v.lotCount, v.parkingCount, v.pathCount, v.rectCount, v.itemCount, v.junctionX, v.junctionZ, v.junctionFx, v.junctionFz, v.junctionId, v.junctionKm, v.junctionTenth, v.worst, v.cut, v.fill, ...v.kinds]) add(n);
  for (let i = 0; i < v.name.length; i++) add(v.name.charCodeAt(i));
  for (const arr of [v.cz, v.lean, v.q, v.g, v.buildings, v.lots, v.parking, v.paths, v.rects, v.items]) for (let i = 0; i < arr.length; i++) add(arr[i] as number);
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}
