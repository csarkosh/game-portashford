/**
 * What is seen out of the mine's mouth through its pane of glass (`dress.ts`, `roomGlass.ts`): a place and not only sky. It is laid in the room's frame, `t` metres out from the door plane (the room's `d` below 0) and `s` along the front, in a mesh of its own that the scene lights
 * (glow 0, no baked light, as `town/roomOutside.ts` lays a street): a gravel apron 8 m deep and 10 m wide at the door's floor level, plain forest floor beyond it out to 90 m and 60 m to each side, and fourteen to twenty simple conifers (a box trunk and three stacked
 * four-sided tiers, 8 to 16 m tall) 10 to 60 m out by the mine's id, none within 3 m of the door's centre line for the first 15 m. It is seen only blurred, so it is coarse (under 1,500 vertices) and its colours are muted. Nothing of it is solid.
 */
import type { InsideRoom } from "../../../sim/inside/rooms.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb, type Vec3 } from "../../town/meshBuilder.js";
import { MOUTH_BEHIND, MOUTH_S } from "./dress.js";

const APRON_DEEP = 8;
const APRON_HALF = 5;
const REACH = 90;
const SIDE = 60;
const GROUND_Y = -0.02;
const APRON: Rgb = [0.5, 0.48, 0.44];
const FOREST_FLOOR: Rgb = [0.3, 0.33, 0.24];
const TRUNK: Rgb = [0.3, 0.22, 0.16];
const TIERS: readonly Rgb[] = [[0.1, 0.22, 0.13], [0.12, 0.25, 0.15], [0.09, 0.2, 0.12]];

export function mineOutside(room: InsideRoom): MeshArrays {
  const out = new MeshBuilder();
  // A point `t` metres out from the pane's plane's front (the pane stands MOUTH_BEHIND beyond the door), `s` along the front from the door's centre, `y` over the floor.
  const at = (s: number, t: number, y: number): Vec3 => {
    const along = MOUTH_S + s;
    const d = -(MOUTH_BEHIND + t);
    return [room.ox + room.tx * along - room.nx * d, room.floorY + y, room.oz + room.tz * along - room.nz * d];
  };
  const dir = (s: number, t: number): Vec3 => [room.tx * s + room.nx * t, 0, room.tz * s + room.nz * t];
  const up: Vec3 = [0, 1, 0];
  const quad = (pts: readonly Vec3[], hint: Vec3, c: Rgb): void => out.poly(pts, hint, c, "concrete", { glow: 0 });
  // The ground: the apron, the floor beyond it and to each side.
  quad([at(-APRON_HALF, 0, GROUND_Y), at(APRON_HALF, 0, GROUND_Y), at(APRON_HALF, APRON_DEEP, GROUND_Y), at(-APRON_HALF, APRON_DEEP, GROUND_Y)], up, APRON);
  quad([at(-APRON_HALF, APRON_DEEP, GROUND_Y), at(APRON_HALF, APRON_DEEP, GROUND_Y), at(APRON_HALF, REACH, GROUND_Y), at(-APRON_HALF, REACH, GROUND_Y)], up, FOREST_FLOOR);
  quad([at(-SIDE, 0, GROUND_Y), at(-APRON_HALF, 0, GROUND_Y), at(-APRON_HALF, REACH, GROUND_Y), at(-SIDE, REACH, GROUND_Y)], up, FOREST_FLOOR);
  quad([at(APRON_HALF, 0, GROUND_Y), at(SIDE, 0, GROUND_Y), at(SIDE, REACH, GROUND_Y), at(APRON_HALF, REACH, GROUND_Y)], up, FOREST_FLOOR);

  const trees = 14 + Math.floor(hash01(room.id, 4401) * 7);
  for (let k = 0; k < trees; k++) {
    const t = 10 + 50 * hash01(room.id, 4410 + k * 3);
    let s = (hash01(room.id, 4411 + k * 3) * 2 - 1) * 40;
    // Clear of the door's centre line for the first 15 m.
    if (t < 15 && Math.abs(s) < 3) s = s < 0 ? s - 3 : s + 3;
    const h = 8 + 8 * hash01(room.id, 4412 + k * 3);
    const w = 0.25 + 0.012 * h;
    const trunkTop = h * 0.2;
    const corners = (cs: number, ct: number, r: number, y: number): Vec3[] => [at(cs - r, ct - r, y), at(cs + r, ct - r, y), at(cs + r, ct + r, y), at(cs - r, ct + r, y)];
    const dirs: readonly [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const lo = corners(s, t, w, 0);
    const hi = corners(s, t, w, trunkTop);
    for (let i = 0; i < 4; i++) {
      const d = dirs[i] as [number, number];
      out.poly([lo[i] as Vec3, lo[(i + 1) % 4] as Vec3, hi[(i + 1) % 4] as Vec3, hi[i] as Vec3], dir(d[0], d[1]), TRUNK, "concrete", { glow: 0 });
    }
    // Three stacked tiers, each a four-sided pyramid (the lower wider), over the trunk.
    for (let n = 0; n < 3; n++) {
      const y0 = h * (0.18 + 0.27 * n);
      const y1 = y0 + h * 0.4;
      const r = h * (0.2 - 0.045 * n);
      const base = corners(s, t, r, y0);
      const apex = at(s, t, y1);
      const c = TIERS[n] as Rgb;
      for (let i = 0; i < 4; i++) {
        const d = dirs[i] as [number, number];
        const o = dir(d[0], d[1]);
        out.poly([base[i] as Vec3, base[(i + 1) % 4] as Vec3, apex], [o[0], 0.5, o[2]], c, "concrete", { glow: 0 });
      }
    }
  }
  return out.take();
}
