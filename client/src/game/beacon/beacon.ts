/**
 * The beam: a column of white light from the sky down onto a place, a waypoint seen from anywhere in town. Its own module, outside the
 * cold open, so that play may one day stand one anywhere; for now the cold open alone stands one, over home (`creatureParts.ts`).
 *
 * - **Its shape** (`BEACON`): a cone frustum along +y from its foot (0) to its top (600 m up, where the sky's air closes it out), 7 m across
 *   at the foot and 5 m at the top, so it reads as a cylinder and keeps the slight spread of light coming down from the sky. Its core, a
 *   brighter column inside it, is `core` of its radius at every height.
 * - **Its mesh** (`beaconGeometry`): the frustum's skin, `sides` around and `rings` rings from foot to top, and a cap at each end, all
 *   facing inward (the engine's rule: the turn from a triangle's first edge to its second runs against its front, the inside), so a ray
 *   through the column meets exactly one face, where it leaves, from outside it or from within. Its uv's y is the height's share; nothing
 *   reads its normals, which point in all the same. The look is its shader's (`beaconPlugin.ts`, `shaders/beacon.wgsl`): the path the
 *   eye's ray takes through the column, worked out exactly there, not the faces it meets.
 * - **Where it stands** (`beaconFootFor`): the middle of a home's building, its foot at the walls' top (the eaves) and `BEACON_SINK`
 *   under it, inside the roof: the column comes down onto the house, and the frame's depth hides its end in the roof (on a flat roof its
 *   foot lies just under the roof's surface, never at its depth).
 * - **Cost**: one draw of `beaconGeometry`'s triangles (2 208 on the skin, 96 in the caps), made once; a few uniforms written a frame.
 */
import type { Home } from "../coldOpen/home.js";
import { buildingLevels, roofHeights, type StepGround } from "../../sim/town/steps/levels.js";

/** The beam's shape, metres: its height, its radius at its top and at its foot, its core as a share of the radius, and its mesh's sides and rings. */
export type BeaconShape = { readonly top: number; readonly topRadius: number; readonly footRadius: number; readonly core: number; readonly sides: number; readonly rings: number };
export const BEACON: BeaconShape = Object.freeze({ top: 600, topRadius: 2.5, footRadius: 3.5, core: 0.3, sides: 48, rings: 24 });

/** How far under the walls' top the beam's foot stands, metres: under a flat roof's surface, so the foot's cap and the roof never share a depth. */
export const BEACON_SINK = 0.25;

/** The beam's mesh, as the renderer is handed it. */
export type BeaconArrays = { positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint32Array };

const MADE = new Map<BeaconShape, BeaconArrays>();

/**
 * The beam's mesh for `shape`, made once a shape: the frustum's skin, `rings` rings of `sides` + 1 vertices (the seam's twice, for its
 * uv) from the foot up, then each cap: a middle and a ring about it, the foot's facing up and the top's down. Every face is turned inward.
 */
export function beaconGeometry(shape: BeaconShape = BEACON): BeaconArrays {
  const had = MADE.get(shape);
  if (had !== undefined) return had;
  const { top, topRadius, footRadius, sides, rings } = shape;
  const around = sides + 1;
  const count = rings * around + 2 * (1 + around);
  const positions = new Float32Array(3 * count);
  const normals = new Float32Array(3 * count);
  const uvs = new Float32Array(2 * count);
  const indices: number[] = [];
  // The radius's change with height, and the skin's inward normal's parts across (`n`) and up (`ny`).
  const slope = (topRadius - footRadius) / top;
  const len = Math.sqrt(1 + slope * slope);
  const n = 1 / len;
  const ny = slope / len;
  const put = (i: number, x: number, y: number, z: number, nx: number, nyy: number, nz: number, u: number, v: number): void => {
    positions[3 * i] = x;
    positions[3 * i + 1] = y;
    positions[3 * i + 2] = z;
    normals[3 * i] = nx;
    normals[3 * i + 1] = nyy;
    normals[3 * i + 2] = nz;
    uvs[2 * i] = u;
    uvs[2 * i + 1] = v;
  };
  for (let r = 0; r < rings; r++) {
    const share = r / (rings - 1);
    const y = top * share;
    const radius = footRadius + slope * y;
    for (let s = 0; s < around; s++) {
      const a = (2 * Math.PI * (s % sides)) / sides;
      const c = Math.cos(a);
      const k = Math.sin(a);
      put(r * around + s, radius * c, y, radius * k, -c * n, ny, -k * n, s / sides, share);
    }
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < sides; s++) {
      // This ring's two (a, b, round the way) and the next ring's over them (c, d): wound so the inside is the front.
      const a = r * around + s;
      const b = a + 1;
      const c = a + around;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  // The caps: the foot's (facing up, into the column) and the top's (facing down).
  for (let e = 0; e < 2; e++) {
    const y = e === 0 ? 0 : top;
    const radius = e === 0 ? footRadius : topRadius;
    const up = e === 0 ? 1 : -1;
    const mid = rings * around + e * (1 + around);
    put(mid, 0, y, 0, 0, up, 0, 0.5, e);
    for (let s = 0; s < around; s++) {
      const a = (2 * Math.PI * (s % sides)) / sides;
      put(mid + 1 + s, radius * Math.cos(a), y, radius * Math.sin(a), 0, up, 0, s / sides, e);
    }
    for (let s = 0; s < sides; s++) {
      const p = mid + 1 + s;
      if (e === 0) indices.push(mid, p, p + 1);
      else indices.push(mid, p + 1, p);
    }
  }
  const made = { positions, normals, uvs, indices: new Uint32Array(indices) };
  MADE.set(shape, made);
  return made;
}

/**
 * Where a beam over `home` stands: the middle of its building's footprint, at its walls' top (`roofHeights`' `wallTop`: the ridge less
 * the roof's rise) and `BEACON_SINK` under it, on the town's `ground` (`stepGround`). A home whose building the plan does not hold (none does)
 * has its beam over the point the opening looks at.
 */
export function beaconFootFor(home: Home, ground: StepGround): { x: number; y: number; z: number } {
  const b = ground.plan.buildings[home.building];
  if (b === undefined) return { x: home.aim.x, y: home.aim.y, z: home.aim.z };
  const lv = buildingLevels(ground, b);
  return { x: lv.f.cx, y: roofHeights(b, lv).wallTop - BEACON_SINK, z: lv.f.cz };
}
