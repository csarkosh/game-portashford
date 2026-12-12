/**
 * The names of areas on the map: the town, and any other place that is named as a whole (a village). Where the streets' names are gone because the view is too far away to read them, an area keeps its own,
 * in capitals, at the place. `drawAreaLabel` is the one call that draws one (a name, a place and how important it is), and `areasOf` lists what a map's data has.
 */
import type { MapCtx } from "./mapCtx.js";
import type { MapData } from "./mapData.js";
import type { Palette } from "./mapStyle.js";
import { worldToScreen, type MapView } from "./mapView.js";
import { planFor } from "../../sim/town/planFor.js";

/** Rows of the view the map's own text and pins keep clear of at the top and the bottom (the phone's search field and sheet), pixels. */
export type Inset = { readonly top: number; readonly bottom: number };

/** An area's name and place (world metres), and its importance: 1 for the town, 2 for the smaller places. */
export type AreaLabel = { readonly name: string; readonly x: number; readonly z: number; readonly importance: number };

/** The metres a pixel from which an area of each importance (1, 2) is named: the town as soon as its streets' names are gone, a village at every scale (where it is in view). */
export const AREA_FROM_MPP: readonly number[] = [3, 0];
/** The size of an area's lettering, pixels, by importance. */
export const AREA_SIZE: readonly number[] = [14, 11.5];

const AREAS = new WeakMap<MapData, AreaLabel[]>();

/** The areas a map's data names: the town, at its municipal building. */
export function areasOf(data: MapData): readonly AreaLabel[] {
  let list = AREAS.get(data);
  if (list === undefined) {
    // The town stands at the middle of its five places.
    const n = data.places.length;
    let x = 0;
    let z = 0;
    for (const p of data.places) {
      x += p.x / n;
      z += p.z / n;
    }
    list = n === 0 ? [] : [{ name: planFor(data.seed).name, x, z, importance: 1 }];
    AREAS.set(data, list);
  }
  return list;
}

/** Whether an area of this importance is named at this scale. */
export function areaShown(importance: number, mpp: number): boolean {
  return mpp >= (AREA_FROM_MPP[Math.min(AREA_FROM_MPP.length, Math.max(1, importance)) - 1] as number);
}

/** The box an area's name takes on the screen (left, top, right, bottom, pixels), or null where the scale does not name it or the word would not lie wholly inside the view. */
export function areaBox(ctx: MapCtx, v: MapView, name: string, x: number, z: number, importance: number, dy = -24, inset?: Inset): { x0: number; y0: number; x1: number; y1: number; x: number; y: number; size: number; text: string } | null {
  if (!areaShown(importance, v.mpp)) return null;
  const p = { x: 0, y: 0 };
  worldToScreen(v, x, z, p);
  const size = AREA_SIZE[Math.min(AREA_SIZE.length, Math.max(1, importance)) - 1] as number;
  const text = name.toUpperCase();
  const tw = ctx.measure(text, size, true);
  const y = p.y + dy;
  if (p.x - tw / 2 < 4 || p.x + tw / 2 > v.w - 4 || y < size || y > v.h - 4) return null;
  if (inset !== undefined && (y - size / 2 - 2 < inset.top || y + size / 2 + 2 > v.h - inset.bottom)) return null;
  return { x0: p.x - tw / 2, y0: y - size / 2 - 2, x1: p.x + tw / 2, y1: y + size / 2 + 2, x: p.x, y, size, text };
}

/**
 * Draws an area's name in capitals, centred above the place (clear of a pin standing on it), if the scale names it and the whole word is inside the view. Answers whether it was drawn (one drawing operation).
 * `x` and `z` are the place in world metres.
 */
export function drawAreaLabel(ctx: MapCtx, v: MapView, pal: Palette, name: string, x: number, z: number, importance: number, dy = -24): boolean {
  const b = areaBox(ctx, v, name, x, z, importance, dy);
  if (b === null) return false;
  ctx.text(b.text, b.x, b.y, { size: b.size, colour: pal.text, halo: pal.halo, bold: true, align: "center" });
  return true;
}
