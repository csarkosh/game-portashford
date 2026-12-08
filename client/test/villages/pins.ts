/** Digests for the highway villages' pins: a stop table, a furniture slot, a valley village: folded into 64 bits by the bits of every number. Taken from the code before highway villages (`highwayPins.json`). */
import "../../src/terrain.js";
import type { SlotTable } from "../../src/sim/furniture/slots.js";
import { FURNITURE_SLOT_STATIONS } from "../../src/sim/town/furnitureTuning.js";
import type { StopTable } from "../../src/sim/roadside/stops.js";

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);

export class Fold {
  a = 0x811c9dc5 | 0;
  b = 0x01000193 | 0;
  add(n: number): void {
    f64[0] = n;
    this.a = Math.imul(this.a ^ (u32[0] as number), 0x01000193);
    this.a = Math.imul(this.a ^ (u32[1] as number), 0x01000193);
    this.b = (Math.imul(this.b ^ (u32[1] as number), 0x85ebca6b) + (u32[0] as number)) | 0;
    this.b = (this.b << 13) | (this.b >>> 19);
  }
  arr(a: ArrayLike<number>): void {
    this.add(a.length);
    for (let i = 0; i < a.length; i++) this.add(a[i] as number);
  }
  get hex(): string {
    return (this.a >>> 0).toString(16).padStart(8, "0") + (this.b >>> 0).toString(16).padStart(8, "0");
  }
}

/** A stop table's digest: every number and array it holds, in key order. */
export function digestTable(t: StopTable): string {
  const f = new Fold();
  for (const key of Object.keys(t).sort()) {
    const v = (t as unknown as Record<string, unknown>)[key];
    if (typeof v === "number") f.add(v);
    else if (ArrayBuffer.isView(v)) f.arr(v as unknown as ArrayLike<number>);
  }
  return f.hex;
}

/** One furniture slot as pins: the sea side's stations and its panels, and each land station (post, info, marker), and the land's panels. */
export type SlotPins = { sea: string; land: string[]; seaPanels: string; landPanels: string };

export function slotPins(t: SlotTable): SlotPins {
  const sea = new Fold();
  const land: string[] = [];
  for (let e = 0; e < FURNITURE_SLOT_STATIONS; e++) {
    sea.add(t.sea[e] as number);
    sea.add(t.seaInfo[e] as number);
    const l = new Fold();
    l.add(t.land[e] as number);
    l.add(t.landInfo[e] as number);
    l.add(t.marker[e] as number);
    land.push(l.hex);
  }
  const panels = (side: number): string => {
    const f = new Fold();
    f.arr(t.flags[side] as Uint8Array);
    f.arr(t.xa[side] as Float64Array);
    f.arr(t.za[side] as Float64Array);
    f.arr(t.xb[side] as Float64Array);
    f.arr(t.zb[side] as Float64Array);
    return f.hex;
  };
  return { sea: sea.hex, land, seaPanels: panels(0), landPanels: panels(1) };
}
