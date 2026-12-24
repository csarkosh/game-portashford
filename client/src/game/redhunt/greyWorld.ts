/**
 * The Red Hunt's generated world as plain grey geometry: pure functions from a `World` to packed arrays (positions, normals, indices,
 * vertex colours, zero UVs), so that what is drawn is made from the same data the walk is held by. Nothing here touches the GPU or the
 * DOM; the scene turns the arrays into one mesh each (structures). Colour is vertex colour only. The ground is `floor.ts`'s.
 *
 * Where things stand comes from the world's data and the helpers `svg.ts` uses: paths and junctions, the glade and the church, each
 * area's cells and their edges (as the walk reads them: the lower-numbered cell of a shared edge decides it), its record, tool, work
 * parts and splice (where `actionsFor` puts them), its poles. How a shortcut is generated does not matter: a shortcut is whatever
 * edge of kind `shortcut` a layout has and whatever path of kind `shortcut` the world has.
 */
import { MeshBuilder, type Rgb } from "../town/meshBuilder.js";
import type { Point } from "../../wood/region.js";
import { cellCentre, GATE_HALF } from "../../wood/world/geom.js";
import { dist } from "../../wood/world/rand.js";
import { actionsFor, end, newProgress, type Action, type Progress } from "../../wood/world/progress.js";
import { cellAt } from "../../wood/world/walk.js";
import type { Area, World } from "../../wood/world/types.js";
import { GROUND_Y } from "./redWorld.js";

/** Packed mesh arrays, as Down Below's `createPackedMesh` takes them. Colours are four floats a vertex, UVs two (all zero). */
export type Geo = { positions: number[]; normals: number[]; indices: number[]; colors: number[]; uvs: number[] };

/**
 * The grey (0 to 1) of each kind of thing, as the engine's linear albedo (the same space as the town's palette). All differ, so a test or an eye
 * can tell them apart. They are low: the torch is 2400 candela (`LAMP_INTENSITY` 400 times `TORCH_GAIN` 6) with physical 1/d^2 falloff, so a wall
 * 3 m off at albedo 0.5 to 0.62 clipped to white over most of its face, and one at 0.08 still clipped its core. The walls are the brightest
 * surface that still gives a clear pool at 9 m (where the same torch is 9 times fainter) and are as low as that allows.
 */
export const GREYS: Record<"wall" | "mechanism", number> = {
  wall: 0.18,
  mechanism: 0.22,
};
const WALL_H = 2.4,
  WALL_T = 0.15;
const grey = (g: number): Rgb => [g, g, g];

function pack(mb: MeshBuilder): Geo {
  const a = mb.finish();
  return {
    positions: Array.from(a.positions),
    normals: Array.from(a.normals),
    indices: Array.from(a.indices),
    colors: Array.from(a.colors),
    uvs: new Array<number>((a.positions.length / 3) * 2).fill(0),
  };
}

// ---- structures ----

const DIRS = (a: Area): Point[] => [a.ahead, a.right, { x: -a.ahead.x, z: -a.ahead.z }, { x: -a.right.x, z: -a.right.z }];
const DU = [0, 1, 0, -1];
const DV = [1, 0, -1, 0];

/** A box with its base at `y0`, centred at (x, z), its long axis along (ux, uz); five faces. */
export type Box = { x: number; z: number; y0: number; ux: number; uz: number; hu: number; hv: number; h: number; g: number; wall: boolean };
function put(list: Box[], x: number, z: number, y0: number, ux: number, uz: number, hu: number, hv: number, h: number, g: number): void {
  list.push({ x, z, y0, ux, uz, hu, hv, h, g, wall: g === GREYS.wall });
}

/** The progresses that bring every thing a player can do to light, once each. */
export function actionsOf(world: World): Action[] {
  const states: Progress[] = [newProgress()];
  const mk = (stage: (i: number) => number): Progress => ({ read: true, stages: [stage(0), stage(1), stage(2)], gates: 0, tools: 0, records: 7, last: -1 });
  states.push(mk(() => 0), mk(() => 1), mk((i) => end(world, i) - 1));
  const seen = new Set<string>();
  const out: Action[] = [];
  for (const pr of states)
    for (const a of actionsFor(world, pr)) {
      if (a.kind === "gate") continue;
      const key = a.kind === "phone" ? "phone" : `${a.area}:${a.kind}:${a.part}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(a);
    }
  return out;
}

function boxesOf(world: World): Box[] {
  const mb: Box[] = [];
  // The church (belfry, wall, gate pillars) is `church.ts`'s; nothing of it is a grey box.

  // each site's walls and gates, from the cells' edges as the walk reads them
  for (const area of world.areas) {
    const cells = area.layout.cells,
      dirs = DIRS(area),
      half = area.cell / 2;
    cells.forEach((c, ci) => {
      const centre = cellCentre(area, ci);
      for (let s = 0; s < 4; s++) {
        const nb = cells.findIndex((o) => o.u === c.u + (DU[s] as number) && o.v === c.v + (DV[s] as number));
        if (nb >= 0 && nb < ci) continue;
        const kind = c.edges[s as 0 | 1 | 2 | 3];
        const d = dirs[s] as Point,
          t = (s & 1) === 0 ? area.right : area.ahead;
        const mx = centre.x + d.x * half,
          mz = centre.z + d.z * half;
        if (kind === "open" && nb >= 0) continue;
        if (kind === "wall" || kind === "open") {
          put(mb, mx, mz, GROUND_Y, t.x, t.z, half + WALL_T, WALL_T, WALL_H, GREYS.wall);
          continue;
        }
        // a wall either side of the gateway, which is GATE_HALF either side of the edge's middle
        const piece = (sign: number): void => {
          const len = half - GATE_HALF;
          const mid = (half + GATE_HALF) / 2 + WALL_T / 2;
          put(mb, mx + t.x * mid * sign, mz + t.z * mid * sign, GROUND_Y, t.x, t.z, len / 2 + WALL_T / 2, WALL_T, WALL_H, GREYS.wall);
        };
        piece(-1);
        piece(1);
        // The gateway's frame, its lintel and its leaf are `gates.ts`'s.
      }
    });
  }

  // The poles are `line.ts`'s.

  // what a player does: each area's record board, tool, work parts and splice, at (a step beyond) where they are done from
  for (const a of actionsOf(world)) {
    let x = a.at.x,
      z = a.at.z,
      dx = 0,
      dz = 1;
    // The phone is the church's (`church.ts`); until it is drawn there it is not drawn at all.
    if (a.kind === "phone") continue;
    const into = (() => {
      const hit = cellAt(world, a.at);
      return hit === null ? null : cellCentre(world.areas[hit.area] as Area, hit.cell);
    })();
    if (into !== null) {
      const d = dist(a.at, into);
      if (d > 1e-6) {
        dx = (into.x - a.at.x) / d;
        dz = (into.z - a.at.z) / d;
        const step = Math.min(0.7, d);
        x += dx * step;
        z += dz * step;
      }
    }
    // the box's long axis runs across the way it is faced from
    const ux = -dz,
      uz = dx;
    if (a.kind === "record") put(mb, x, z, GROUND_Y + 0.6, ux, uz, 0.5, 0.04, 1.2, GREYS.mechanism);
    else if (a.kind === "tool") {
      put(mb, x, z, GROUND_Y, ux, uz, 0.25, 0.25, 0.4, GREYS.mechanism);
      put(mb, x, z, GROUND_Y + 0.4, ux, uz, 0.15, 0.08, 0.1, GREYS.mechanism);
    } else put(mb, x, z, GROUND_Y, ux, uz, 0.45, 0.45, 0.9, GREYS.mechanism);
  }
  return mb;
}

/** Every box of the structures, with whether it is a wall (a site's, not a lintel or a leaf). */
export const structureBoxes = boxesOf;

/** The walls alone. */
export function wallBoxes(world: World): Box[] {
  return boxesOf(world).filter((b) => b.wall);
}

/** Each site's mechanisms, record boards, tools and work parts as boxes (the walls are `fence.ts`'s, the gateways `gates.ts`'s, the poles `line.ts`'s). The church and its phone are `church.ts`'s. */
export function structuresGeometry(world: World): Geo {
  const mb = new MeshBuilder();
  for (const b of boxesOf(world)) if (!b.wall) mb.box(b.x, b.z, b.y0, b.ux, b.uz, b.hu, b.hv, b.h, grey(b.g), grey(b.g), true, null);
  return pack(mb);
}
