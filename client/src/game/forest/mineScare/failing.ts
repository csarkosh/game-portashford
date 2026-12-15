/**
 * The mine's lamps failing, as a curve of levels (the master level the lamps' light is multiplied by), one level a sixtieth of a second. A failing is mostly long steady stretches at a level near 1 that wanders a little (0.8 to 1), broken by single and double blinks, now and then a burst
 * of three to six flickering frames and, rarely, a longer sag; the drops come more often and go deeper toward the end (their chance rises like the share through the curve to the power 2.2), and after a drop the lamps blink again at once one time in three. It ends in the dark: at
 * least 12 frames at `DIM`, which is not black. Each seed draws a different curve, and none is uniform.
 *
 * It is whole-picture flicker, so at most three deep drops (a run of frames below half, entered from a frame at half or more) start in any 60 frames: a fourth is made shallow by construction.
 * Nothing here allocates: the curve is written into the array the caller hands in, and the random is an integer hash of the seed.
 */

/** Levels a second. */
export const FAIL_HZ = 60;
/** The dark's level: the lamps never go to black. */
export const DIM = 0.03;
/** Frames the dark is held at the end of a failing, at the least. */
export const DARK_FRAMES = 12;

/** Deep drops allowed to start in any window of this many frames, and how many. */
const WINDOW = 60;
const DEEPEST = 3;

/** An integer hash of two integers, 0 to 2^30 - 1: small enough that the engine keeps it as a small integer and never boxes it. */
function hash2(a: number, b: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) & 0x3fffffff;
}

/** The steady level at a frame: knots every 8 frames at 0.8 to 1, joined by straight lines, so it wanders slowly. */
function steadyAt(seed: number, i: number): number {
  const k = i >> 3;
  const a = 0.8 + 0.2 * ((hash2(seed + 77, k) & 1023) / 1023);
  const b = 0.8 + 0.2 * ((hash2(seed + 77, k + 1) & 1023) / 1023);
  return a + (b - a) * ((i & 7) / 8);
}

/** A dipped level from a hash and the share through the curve: shallow early (about 0.6 to 0.7), reaching toward 0.08 late. */
function dipFrom(h: number, u: number): number {
  const v = 0.72 - (0.1 + 0.62 * Math.pow(u, 1.5)) * (((h >>> 4) & 255) / 255);
  return v < 0.08 ? 0.08 : v;
}

/**
 * Writes a failing of 55 % to 100 % of `mostFrames` levels (at least 16) into `out` from index 0 and returns how many. It ends with at least `DARK_FRAMES` frames at `DIM`, after a fall of two frames. Different seeds draw different curves.
 */
export function drawFailing(seed: number, mostFrames: number, out: Float32Array): number {
  const most = mostFrames < 16 ? 16 : mostFrames | 0;
  let n = Math.floor(most * (0.55 + 0.45 * ((hash2(seed, 1) & 1023) / 1023)));
  if (n < 16) n = 16;
  // The body ends at the frame the fall begins; the fall and the dark take the last 14 frames.
  const fall = n - DARK_FRAMES - 2;
  let s0 = -1000;
  let s1 = -1000;
  let s2 = -1000;
  // The event under way: its kind (1 single, 2 double, 3 burst, 4 sag), its length and frames done; a gap before a quick re-blink (-1 when none).
  let kind = 0;
  let len = 0;
  let done = 0;
  let gap = -1;
  let prev = 1;
  for (let i = 0; i < fall; i++) {
    const u = i / fall;
    const h = hash2(seed * 31 + 5, i);
    let v = steadyAt(seed, i);
    if (kind === 0) {
      const again = gap === 0;
      if (gap > 0) gap--;
      const chance = 0.008 + 0.16 * Math.pow(u, 2.2);
      if (again || (gap < 0 && (h & 0xffff) < chance * 65536)) {
        const r = (h >>> 16) % 100;
        if (again) {
          kind = r < 60 ? 1 : 2;
        } else {
          kind = r < 40 ? 1 : r < 70 ? 2 : r < 93 ? 3 : 4;
        }
        len = kind === 1 ? 1 : kind === 2 ? 2 : kind === 3 ? 3 + ((h >>> 8) & 3) : 8 + ((h >>> 8) % 13);
        done = 0;
        gap = -1;
      }
    }
    if (kind !== 0) {
      const g = hash2(seed * 17 + 3, i);
      if (kind === 4) {
        // A sag: a smooth shallow bump down to 0.55 to 0.78.
        const t = (done + 0.5) / len;
        const bump = Math.sin(Math.PI * t);
        const low = 0.78 - 0.23 * ((g & 255) / 255);
        v = v - (v - low) * bump;
      } else if (kind === 3) {
        // A burst: most frames dip, the first and last always, the rest flicker back up.
        v = done === 0 || done === len - 1 || (g & 7) < 5 ? dipFrom(g, u) : 0.75 + 0.2 * (((g >>> 4) & 255) / 255);
      } else {
        v = dipFrom(g, u);
      }
      done++;
      if (done >= len) {
        kind = 0;
        gap = (hash2(seed * 13 + 9, i) % 100) < 35 ? 1 + ((g >>> 12) & 1) : -1;
      }
    }
    // A deep drop that would be a fourth in 60 frames (a third in the last 60 before the final fall, which is one itself) is made shallow.
    if (v < 0.5 && prev >= 0.5) {
      const limit = i >= fall - WINDOW + 1 ? DEEPEST - 1 : DEEPEST;
      const recent = (s0 > i - WINDOW ? 1 : 0) + (s1 > i - WINDOW ? 1 : 0) + (s2 > i - WINDOW ? 1 : 0);
      if (recent >= limit) {
        v = 0.55 + 0.1 * ((hash2(seed, i + 9000) & 255) / 255);
      } else {
        s0 = s1;
        s1 = s2;
        s2 = i;
      }
    }
    out[i] = v;
    prev = v;
  }
  out[fall] = 0.3;
  out[fall + 1] = 0.12;
  for (let i = fall + 2; i < n; i++) out[i] = DIM;
  return n;
}

/**
 * Writes the lamps striking back into `out` from `offset`: two to four frames of stutter (a bright frame and a dark one in turn, brighter as it goes) and then 1. Returns how many frames it wrote.
 */
export function drawReturn(seed: number, out: Float32Array, offset: number): number {
  const h = hash2(seed, 4242);
  const stutter = 2 + (h % 3);
  for (let j = 0; j < stutter; j++) {
    out[offset + j] = (j & 1) === 0 ? 0.3 + 0.2 * j + 0.1 * (((h >>> (4 + 2 * j)) & 3) / 3) : DIM;
  }
  out[offset + stutter] = 1;
  return stutter + 1;
}

/**
 * The reduced-motion failing: one smooth fall from 1 to `DIM` over 0.4 s (24 frames, smoothstep), then the dark held, for as many frames as `mostFrames` allows (at least 12). It never rises and has no flicker. Returns how many frames it wrote.
 */
export function calmFailing(mostFrames: number, out: Float32Array): number {
  const FALL = 24;
  for (let i = 0; i < FALL; i++) {
    const t = (i + 1) / FALL;
    const s = t * t * (3 - 2 * t);
    out[i] = 1 + (DIM - 1) * s;
  }
  let hold = (mostFrames | 0) - FALL;
  if (hold < DARK_FRAMES) hold = DARK_FRAMES;
  for (let i = 0; i < hold; i++) out[FALL + i] = DIM;
  return FALL + hold;
}
