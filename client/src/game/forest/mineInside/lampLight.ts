/**
 * Which of a mine's lamps light the rock about the player, and how brightly. The cave's material takes six (`CAVE_LAMPS_MOST`, `caveMaterial.ts`) as x, y, z and a level each; this file picks the nearest six to the player and gives each its level for the moment.
 *
 * Every second lamp is dead, so the lit ones hang two lamps apart and the rock between them is nearly dark. Of the lit ones one in five is failing: its level is 1 most of the time, with irregular sags and blinks, a few a second at the most. The others are steady.
 * Nothing here allocates: the running best is kept in the array the caller hands in.
 */

/** Floats a lamp takes in the array the cave's material is written from: x, y, z, level. */
export const LAMP_FLOATS = 4;

/** An integer hash of two integers, 0 to 2^30 - 1: small enough that the engine keeps it as a small integer and never boxes it. */
function hash2(a: number, b: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) & 0x3fffffff;
}

/**
 * A lamp's level at a time: 0 for a dead lamp (every second one), exactly 1 for a steady one. A failing one (`index % 10 === 4`) mostly burns at 1. Each second holds 15 ticks and two slots for a blink, one in ticks 0 to 7 and one in ticks 8 to 14, each used or not by a hash of the lamp and the second; a used slot's tick
 * drops the lamp to between 0 and 0.4. So any one second of time, which can reach into two of the seconds, holds three blinks at the most (one slot can fall twice in it only if the other falls once at most). On a slower hash (2.3 a second) a lamp sags to between 0.8 and 1, never below half.
 */
export function failingLevel(index: number, seconds: number): number {
  return failingCent(index, Math.floor(seconds) | 0, Math.floor(seconds * 15) | 0, Math.floor(seconds * 2.3) | 0) / 100;
}

/**
 * The same level in hundredths, from whole numbers alone (the second, the tick of fifteen a second, the slow tick of 2.3 a second): what the frame's loop calls, since a fraction handed to or from a function that is not inlined is boxed on
 * the heap, and whole numbers this small are not.
 */
export function failingCent(index: number, whole: number, tick: number, slowTick: number): number {
  if (index % 2 === 1) return 0;
  if (index % 10 !== 4) return 100;
  const inSecond = tick - whole * 15;
  const h = hash2(index * 7919 + 13, whole);
  const first = (h & 1) !== 0 && inSecond === (h >>> 1) % 8;
  const second = (h & 0x100) !== 0 && inSecond === 8 + ((h >>> 9) % 7);
  if (first || second) {
    const r = hash2(index + 31, tick);
    return (r & 3) === 0 ? 0 : 10 + ((r >>> 4) % 31);
  }
  const slow = hash2(index * 104729 + 7, slowTick);
  return slow % 4 === 0 ? 80 + ((slow >>> 8) % 21) : 100;
}

/** The distances of the best lamps so far. */
const BEST = new Float64Array(6);

/** Floats of the eye handed to `nearestLamps`: x, y, z and the time in seconds. */
export const EYE_FLOATS = 4;

/**
 * Writes the `most` (at most 6) lit lamps nearest the eye (and the dead lamp `extra`, burning, where it is given) into `out` as x, y, z, level (the level at the eye's time, by the lamp's place in `lamps`), nearest first, and returns how many were written. The eye is an array (x, y, z, seconds) and
 * not four numbers, for the reason `failingCent` gives.
 */
export function nearestLamps(lamps: readonly { readonly x: number; readonly y: number; readonly z: number; readonly intermediate?: boolean }[], eye: Float64Array, out: Float32Array, most: number, extra = -1, tasks = 0): number {
  const x = eye[0] as number;
  const y = eye[1] as number;
  const z = eye[2] as number;
  const seconds = eye[3] as number;
  // Whole numbers, kept as such (`| 0`), so that handing them on boxes nothing.
  const whole = Math.floor(seconds) | 0;
  const tick = Math.floor(seconds * 15) | 0;
  const slowTick = Math.floor(seconds * 2.3) | 0;
  const limit = most < 6 ? most : 6;
  let n = 0;
  // The lit lamps alone, and the one dead lamp that has come on (`extra`, the one the scare's creature stands under, or -1): any other dead lamp lights nothing and takes no place among the six.
  const track = lamps.length-tasks;
  let tookExtra = extra < 0 || extra >= lamps.length || extra >= track || extra % 2 === 0;
  for (let j = 0; ; j += j+1<track?2:1) {
    let i = j;
    if (j >= lamps.length) {
      if (tookExtra) break;
      tookExtra = true;
      i = extra;
    }
    if (i===extra)tookExtra=true;
    const l = lamps[i]!;
    if (i !== extra && l.intermediate) continue;
    const dx = l.x - x;
    const dy = l.y - y;
    const dz = l.z - z;
    const d = tasks && i===extra ? -1 : dx * dx + dy * dy + dz * dz;
    // Where it goes: after every lamp that is nearer or as near.
    let at = n < limit ? n : limit;
    while (at > 0 && (BEST[at - 1] as number) > d) at--;
    if (at >= limit) continue;
    // Shift the farther ones down one place, dropping the last if full.
    let k = n < limit ? n : limit - 1;
    while (k > at) {
      BEST[k] = BEST[k - 1] as number;
      for (let f = 0; f < LAMP_FLOATS; f++) out[k * LAMP_FLOATS + f] = out[(k - 1) * LAMP_FLOATS + f] as number;
      k--;
    }
    BEST[at] = d;
    out[at * LAMP_FLOATS] = l.x;
    out[at * LAMP_FLOATS + 1] = l.y;
    out[at * LAMP_FLOATS + 2] = l.z;
    out[at * LAMP_FLOATS + 3] = i === extra ? (tasks>0?1.65:1) : i>=track ? 0.96 : failingCent(i, whole, tick, slowTick) / 100;
    if (n < limit) n++;
  }
  return n;
}
