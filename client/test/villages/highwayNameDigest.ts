/** A highway village's record folded into 64 bits by every number it holds but its name (the digests of `highwayNamePins.json` were taken before names were unique, re-taken at VILLAGE_GEN 4). */
import type { Village } from "../../src/sim/villages/record.js";

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);

export function digestNoName(v: Village): string {
  let a = 0x811c9dc5 | 0;
  let b = 0x01000193 | 0;
  const add = (n: number): void => {
    f64[0] = n;
    a = Math.imul(a ^ (u32[0] as number), 0x01000193);
    a = Math.imul(a ^ (u32[1] as number), 0x01000193);
    b = (Math.imul(b ^ (u32[1] as number), 0x85ebca6b) + (u32[0] as number)) | 0;
    b = (b << 13) | (b >>> 19);
  };
  for (const n of [v.k, v.window, v.site, v.zA, v.zB, v.weA, v.weB, v.hn0, v.hnCount, v.wMax, v.cutMean, v.fill, v.polesAlong, v.xLo, v.xHi, v.zLo, v.zHi, v.buildingCount, v.lotCount, v.parkingCount, v.pathCount, v.rectCount, v.itemCount, v.worst, ...v.kinds]) add(n);
  for (const arr of [v.hx, v.hg, v.hw, v.buildings, v.lots, v.parking, v.paths, v.rects, v.items]) {
    add(arr.length);
    for (let i = 0; i < arr.length; i++) add(arr[i] as number);
  }
  return (a >>> 0).toString(16) + (b >>> 0).toString(16);
}
