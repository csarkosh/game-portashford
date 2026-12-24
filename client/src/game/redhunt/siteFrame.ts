/**
 * The frame for laying things out at a site (an area of the world): its origin is the entrance edge's midpoint, `ahead` is away from the church and `right`
 * is +u, both the area's own unit vectors. `sitePoint` puts a point in metres from the origin (`u` along `right`, `v` along `ahead`); `edgeLine` gives a cell's
 * side as the rules make it solid (`wood/world/walk.ts`, `build`: the cell's side, 6 m long, from `centre + d * half - t * half` to `+ t * half`, where `d` is the
 * side's direction and `t` the one square to it) and the unit normal out of the cell. Pure: nothing here draws or moves anything.
 */
import type { Point } from "../../wood/region.js";
import { cellCentre } from "../../wood/world/geom.js";
import type { Area } from "../../wood/world/types.js";

export type SiteFrame = { origin: Point; right: Point; ahead: Point };

export function siteFrame(area: Area): SiteFrame {
  return { origin: { x: area.origin.x, z: area.origin.z }, right: { x: area.right.x, z: area.right.z }, ahead: { x: area.ahead.x, z: area.ahead.z } };
}

/** `origin + right * u + ahead * v`, metres. */
export function sitePoint(frame: SiteFrame, u: number, v: number): Point {
  return { x: frame.origin.x + frame.right.x * u + frame.ahead.x * v, z: frame.origin.z + frame.right.z * u + frame.ahead.z * v };
}

/** A cell's side (0 away from the church, 1 +u, 2 toward the church, 3 -u): its two ends and the unit normal pointing out of the cell. */
export function edgeLine(area: Area, cell: number, side: 0 | 1 | 2 | 3): { a: Point; b: Point; out: Point } {
  const centre = cellCentre(area, cell);
  const half = area.cell / 2;
  const d = side === 0 ? area.ahead : side === 1 ? area.right : side === 2 ? { x: -area.ahead.x, z: -area.ahead.z } : { x: -area.right.x, z: -area.right.z };
  const t = (side & 1) === 0 ? area.right : area.ahead;
  const mx = centre.x + d.x * half;
  const mz = centre.z + d.z * half;
  return { a: { x: mx - t.x * half, z: mz - t.z * half }, b: { x: mx + t.x * half, z: mz + t.z * half }, out: { x: d.x, z: d.z } };
}
