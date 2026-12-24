/**
 * How the descent's lamps go out. The watch, the chase and the scare each say one master level for every lamp (1000 lit, 30 dark, in thousandths). Laid straight on the lamps that is the whole picture cut to black and
 * back, several times a minute where the figure moves: hard on the eyes, and it reads as the screen blinking, not as the lights failing.
 *
 * Here the master is followed, never copied, and the lamps answer it by how far they hang from the eye:
 * - **The mine beyond** (lamps from `FAR_M` out) falls at once, to `FAR_EMBER` of its light, and is slow to come back. That is where the figure stands and moves, so the dark still covers it.
 * - **The pool about the player** (lamps within `NEAR_M`) sags after it, more slowly, to `EMBER` of its light, so the frame keeps a floor underfoot while everything past it is gone.
 * - A lamp between the two is a blend by its distance.
 * - **The air's own light** (the mist, which is most of the picture) falls with the mine beyond, to `AIR_EMBER` of itself: the hall goes all but black and its shapes stay.
 *
 * A burst of single-frame flicker in the master comes out as a soft dip: the followers are one-pole, with a time of fall and a time of rise each. Nothing here allocates, and every number handed in or back is whole
 * (thousandths, milliseconds) or in an array, since a fraction passed to a function that is not inlined is boxed on the heap (`lampLight.ts`).
 */
import { LAMP_FLOATS } from "./lampLight.js";

/**
 * What is kept at the darkest, as shares of the light. The picture is dim to begin with (a lit hall's rock is about a fifth of the way from black to white on the screen), so these are far from nothing: at a tenth of
 * its light the hall is plain black. They were set by eye on a frozen frame of a hall at the trough: the lamps are gone, the floor underfoot and the nearest shapes are still there.
 */
/** The pool about the player. */
export const EMBER = 0.35;
/** What the air keeps of its own light at the darkest: the rock's shapes stay as a ghost in the dark, since most of the picture is the air's light and not a lamp's. */
export const AIR_EMBER = 0.38;
/** What a lamp of the mine beyond keeps: enough for the air about it to hold a trace of its glow. */
export const FAR_EMBER = 0.1;
/** Within this of the eye a lamp is the player's own pool; from `FAR_M` out it is the mine beyond (metres). */
export const NEAR_M = 4.5;
export const FAR_M = 11;
/** Seconds for a follower to close 63 % of the way: the mine beyond falls fast and returns slowly, the pool the other way about. */
const FAR_FALL = 0.045;
const FAR_RISE = 0.17;
const NEAR_FALL = 0.13;
const NEAR_RISE = 0.1;

/** The two followers: the mine beyond, the pool. */
const followers = new Float64Array([1, 1]);

/** Lit again at once: a new visit, a checkpoint, a scene that was not being drawn. */
export function resetSoftLight(): void {
  followers[0] = followers[1] = 1;
}

/**
 * Follows the master (`milli`, thousandths) through `stepMs` milliseconds and lays the result on `count` lamps in `lamps` (x, y, z, level each), by each lamp's distance from the eye (x, y, z). Returns what the mine
 * beyond is at, in thousandths, for the air's own light. A paused frame (`stepMs` 0) moves nothing.
 */
export function softenLamps(lamps: Float32Array, count: number, eye: Float64Array, milli: number, stepMs: number): number {
  const target = milli / 1000;
  const dt = stepMs / 1000;
  let far = followers[0] as number;
  let near = followers[1] as number;
  if (dt > 0) {
    far += (target - far) * (1 - Math.exp(-dt / (target < far ? FAR_FALL : FAR_RISE)));
    near += (target - near) * (1 - Math.exp(-dt / (target < near ? NEAR_FALL : NEAR_RISE)));
    followers[0] = far;
    followers[1] = near;
  }
  if (far > 0.999 && near > 0.999) return 1000;
  // The mine beyond goes a little deeper than the master says, the sooner to read as dark.
  const deep = far * (0.4 + 0.6 * far);
  const beyond = FAR_EMBER + (1 - FAR_EMBER) * deep;
  const air = AIR_EMBER + (1 - AIR_EMBER) * deep;
  const pool = EMBER + (1 - EMBER) * near;
  const ex = eye[0] as number;
  const ey = eye[1] as number;
  const ez = eye[2] as number;
  for (let i = 0; i < count; i++) {
    const at = i * LAMP_FLOATS;
    const dx = (lamps[at] as number) - ex;
    const dy = (lamps[at + 1] as number) - ey;
    const dz = (lamps[at + 2] as number) - ez;
    const t = Math.min(1, Math.max(0, (Math.sqrt(dx * dx + dy * dy + dz * dz) - NEAR_M) / (FAR_M - NEAR_M)));
    const w = t * t * (3 - 2 * t);
    lamps[at + 3] = (lamps[at + 3] as number) * (pool + (beyond - pool) * w);
  }
  return Math.round(air * 1000) | 0;
}
