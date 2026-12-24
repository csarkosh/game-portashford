/**
 * The lanterns' cones of light in the air as pure code: a truncated cone (open at both ends) under each lantern's hood, which lanterns draw one, and the numbers a frame writes for them. The owner's rule: light
 * in the air is a shaft shaped by its source (here the hood), never a soft glow, its edges a little softened; `conesParts.ts` draws it. Nothing here touches the GPU or the DOM.
 */
import { EMBER_RISE } from "./lantern.js";
import { lensColourInto, type Lamp } from "./lamps.js";
import { GROUND_Y } from "./redWorld.js";
import type { ConeLook } from "./night.js";

export type ConeArrays = { positions: Float32Array; indices: Uint32Array };

/** The height of a lantern's hood: the bottom of its cage, where the cone's top ring stands. */
export const hoodY = (lamp: { y: number }): number => lamp.y - EMBER_RISE;

/**
 * The ring pair of a cone's side: `sides` facets between a top ring of radius `cone.top` at height `yTop` and a bottom ring of radius `cone.bottom` at `yBottom`, both centred on (`x`, `z`), the ends open. The first and last facet share no vertices (the seam is a duplicated column). Winding is not relied on: the shader keeps the faces that face the eye.
 */
function rings(cone: ConeLook, x: number, z: number, yTop: number, yBottom: number): ConeArrays {
  const n = cone.sides, columns = n + 1;
  const positions = new Float32Array(columns * 2 * 3), indices = new Uint32Array(n * 6);
  for (let c = 0; c < columns; c++) {
    const a = (c % n) / n * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a);
    for (let r = 0; r < 2; r++) {
      const v = c * 2 + r, radius = r === 0 ? cone.top : cone.bottom;
      positions[v * 3] = x + cos * radius; positions[v * 3 + 1] = r === 0 ? yTop : yBottom; positions[v * 3 + 2] = z + sin * radius;
    }
  }
  for (let c = 0; c < n; c++) {
    const a = c * 2, b = a + 1, d = a + 2, e = a + 3;
    indices.set([a, b, d, d, b, e], c * 6);
  }
  return { positions, indices };
}

/** A lantern's cone, in the world: the top ring centred under the lens at the hood's height, the bottom ring on the floor. */
export function coneGeometry(lamp: Lamp, cone: ConeLook): ConeArrays {
  return rings(cone, lamp.x, lamp.z, hoodY(lamp), GROUND_Y);
}

/** The one mesh every cone is an instance of: the same cone standing on the origin, its top ring at height 0 and its bottom ring at -1; an instance's centre and height place and stretch it (`conesParts.ts`). */
export function coneUnit(cone: ConeLook): ConeArrays {
  return rings(cone, 0, 0, 0, -1);
}

/** The plan distance from a lantern to the eye. */
const plan = (l: Lamp, eye: { x: number; z: number }): number => Math.sqrt((l.x - eye.x) * (l.x - eye.x) + (l.z - eye.z) * (l.z - eye.z));

/**
 * Writes into `out` the indices (into `lamps`) of the `out.length` lanterns nearest the eye by plan distance, nearest first, ties to the lower index, the rest -1; the ranking `lamps.ts`' `nearestInto` gives the ground
 * pools, but every lantern is eligible, those inside a site too (they carry no ground light, but a cone). The phone's lens hangs in the tower and has no hood: it has no cone. Allocates nothing.
 */
export function nearestCones(lamps: readonly Lamp[], eye: { x: number; z: number }, count: number, out: Int32Array): Int32Array {
  const n = Math.min(count, out.length);
  out.fill(-1);
  for (let i = 0; i < lamps.length; i++) {
    const l = lamps[i] as Lamp;
    if (l.kind === "phone") continue;
    const d = plan(l, eye);
    let at = n;
    // Walk up from the back while the new one is strictly nearer (a tie stays behind the lower index, which came first).
    while (at > 0) {
      const j = out[at - 1] as number;
      if (j >= 0 && plan(lamps[j] as Lamp, eye) <= d) break;
      at--;
    }
    if (at >= n) continue;
    for (let k = n - 1; k > at; k--) out[k] = out[k - 1] as number;
    out[at] = i;
  }
  return out;
}

/** What the last written frame was made from: the lanterns, the eye, the hunt's strength and the night left. */
export type ConeSeen = { lamps: readonly Lamp[] | null; x: number; z: number; hell: number; left: number };
export const newConeSeen = (): ConeSeen => ({ lamps: null, x: 0, z: 0, hell: 0, left: 0 });

/** Whether a frame made from these differs from the last (`seen`, which is updated to them): the cones' colour and places depend on nothing else, so an unchanged frame is not written or sent again. Allocates nothing. */
export function coneChanged(seen: ConeSeen, lamps: readonly Lamp[], eye: { x: number; z: number }, hell: number, left: number): boolean {
  if (seen.lamps === lamps && seen.x === eye.x && seen.z === eye.z && seen.hell === hell && seen.left === left) return false;
  seen.lamps = lamps; seen.x = eye.x; seen.z = eye.z; seen.hell = hell; seen.left = left;
  return true;
}

/** Floats an instance takes: four columns of four (`conesParts.ts` reads them as the raw columns of a matrix). */
export const CONE_STRIDE = 16;

const colour = { r: 0, g: 0, b: 0 };

/**
 * Writes the frame's instances into `data` (`CONE_STRIDE` floats each, `near.length` of them): column 0 the cone's top centre and its height (x, y, z, h), column 1 its colour (the frame's lens colour, white at night
 * and red in the hunt, times the look's gain) and its opacity (`left`, how much of the night is left), column 3 its bottom radius, column 2 the side's `edge`, `fadeNear`, `fog` and the top radius. An unused instance is collapsed (height 0, opacity 0).
 * Returns how many cones are shown. Allocates nothing.
 */
export function writeCones(data: Float32Array, near: Int32Array, lamps: readonly Lamp[], eye: { x: number; z: number }, tier: "high" | "low", hell: number, left: number, cone: ConeLook): number {
  nearestCones(lamps, eye, cone.count, near);
  lensColourInto(tier, hell, colour);
  let shown = 0;
  for (let k = 0; k < near.length; k++) {
    const o = k * CONE_STRIDE, i = near[k] as number;
    data.fill(0, o, o + CONE_STRIDE);
    if (i < 0 || left <= 0) continue;
    const l = lamps[i] as Lamp;
    data[o] = l.x; data[o + 1] = hoodY(l); data[o + 2] = l.z; data[o + 3] = hoodY(l) - GROUND_Y;
    data[o + 4] = colour.r * cone.gain; data[o + 5] = colour.g * cone.gain; data[o + 6] = colour.b * cone.gain; data[o + 7] = left;
    data[o + 8] = cone.edge; data[o + 9] = cone.fadeNear; data[o + 10] = cone.fog; data[o + 11] = cone.top; data[o + 12] = cone.bottom;
    shown++;
  }
  return shown;
}

const smooth01 = (a: number, b: number, x: number): number => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * What the shader gives a fragment as the cone's share of its colour (0 to 1), as plain arithmetic, so a test can check it: `across` is where the eye's ray meets the side (0 at the middle of the shaft, 1 at its
 * silhouette), `v` how far down the cone (0 at the hood, 1 at the floor), `dist` the view distance. The share is the side's edge (full to within `edge` of the silhouette, eased to none at it), times the chord of the ray
 * through the shaft (the light's path length, kept above the look's `chordFloor`), times the fall `(1 - v)^fall`, times the eye's near fade and the scene's mist (`exp(-(dist fog)^2)^2.2`).
 */
export function coneBrightness(cone: ConeLook, across: number, v: number, dist: number): number {
  const side = smooth01(0, Math.max(cone.edge, 0.0001), 1 - across);
  const chord = cone.chordFloor + (1 - cone.chordFloor) * Math.sqrt(Math.max(1 - across * across, 0));
  const along = Math.pow(1 - Math.min(Math.max(v, 0), 1), cone.fall);
  const mist = Math.pow(Math.exp(-(dist * cone.fog) * (dist * cone.fog)), cone.mistPow);
  return side * chord * along * smooth01(0, cone.fadeNear, dist) * mist;
}

/** Whether the eye is inside a cone: not above its hood nor below its floor, and nearer its axis in the plan than the cone's radius at the eye's height. `top`/`bottom` are the radii at the hood and the floor, `topY` the hood's height, `height` its height over the floor. */
export function eyeInCone(top: number, bottom: number, axisX: number, axisZ: number, topY: number, height: number, eye: { x: number; y: number; z: number }): boolean {
  const v = (topY - eye.y) / height;
  if (!(v >= 0 && v <= 1)) return false;
  return Math.hypot(eye.x - axisX, eye.z - axisZ) < top + (bottom - top) * v;
}

/** Which wall the shader keeps (`cone.wgsl`): from outside the cone the wall that faces the eye (its outward direction against the eye's ray, `radialDotRay`, is negative), from inside the one beyond it (positive), so lit mist stays around a player standing under a lantern. */
export const keepsWall = (inside: boolean, radialDotRay: number): boolean => (inside ? radialDotRay > 0 : radialDotRay <= 0);
