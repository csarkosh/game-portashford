/** The outer coast. Each rocky ridge has two independently eroded edges. Where
 * the inner edge runs into the mainland it makes a point, where it pulls away
 * there is a channel, and where the edges cross there is open water. Both the
 * map and the height field use these sections, in the highway's frame. */
import { hash2, fbm2dInto, NOISE } from "@csarkosh/engine/sim/field";
import { roadGradeAt, valleyZAt } from "@csarkosh/engine/sim/olympic";
import { VALLEY_SPACING } from "@csarkosh/engine/sim/valleys";
import type { TerrainSample } from "@csarkosh/engine/sim/terrain";
import { regs, type R2, type R4 } from "./regs.js";

export const SOUND = {
  SOUND_GEN: 1, SOUND_SALT: 0x534e4421, SOUND_TOWN: 1450, SOUND_MOUTH: 350,
  SOUND_BAY: 790, SOUND_SWELL: 3350, SOUND_POINT: 880, SOUND_ROCK: 255,
  SOUND_SHELF: 5850, SOUND_BANK: 0.29, SOUND_INNER: 24, SOUND_FADE: 12,
  SOUND_RELIEF: 0.52, SOUND_RELIEF_WAVE: 290, SOUND_BEACH: 100, SOUND_LOW: 16,
};
const S = SOUND;
const N = regs<R2>(2);

/** Signed value noise with its exact first derivative. */
function wave(seed: number, z: number, length: number): void {
  const t = z / length;
  const i = Math.floor(t);
  const f = t - i;
  const a = hash2(i, 0, seed) * 2 - 1;
  const b = hash2(i + 1, 0, seed) * 2 - 1 - a;
  N[0] = a + b * f * f * (3 - 2 * f);
  N[1] = 6 * b * f * (1 - f) / length;
}

/** Distances seaward, inner and outer, then their derivatives along z.
 * Negative width means water. Read before asking for the next section. */
const EDGE = regs<R4>(4);
export function ridgeAt(seed: number, z: number, band: number): R4 {
  const salt = seed ^ S.SOUND_SALT ^ Math.imul(band, 0x45d9f3b);
  wave(salt, z, S.SOUND_SWELL);
  const drift = N[0], driftD = N[1];
  wave(salt + 1, z, S.SOUND_POINT);
  const tip = N[0], tipD = N[1];
  wave(salt + 2, z, S.SOUND_ROCK);
  const crag = N[0], cragD = N[1];
  wave(salt + 3, z, S.SOUND_SWELL * 0.61);
  const back = N[0], backD = N[1];
  wave(salt + 4, z, S.SOUND_POINT * 0.49);
  if (band === 0) {
    EDGE[0] = 110 + 720 * back + 155 * N[0];
    EDGE[2] = 720 * backD + 155 * N[1];
    EDGE[1] = 1460 + 1960 * drift + 720 * tip + 155 * crag;
    EDGE[3] = 1960 * driftD + 720 * tipD + 155 * cragD;
    // Keep low beaches and the descent from the railroad open. Points
    // join the mainland on the higher stretches, easing into tidal sounds
    // as the highway descends. Both shores still come from the same field.
    if (EDGE[0] < S.SOUND_BEACH) {
      const grade = roadGradeAt(seed, z);
      const v = Math.max(0, Math.min(1, (grade.h - S.SOUND_LOW) / 11));
      const w = v * v * (3 - 2 * v);
      EDGE[2] = EDGE[2] * w + (EDGE[0] - S.SOUND_BEACH) * 6 * v * (1 - v) * grade.dz / 11;
      EDGE[0] = S.SOUND_BEACH + (EDGE[0] - S.SOUND_BEACH) * w;
    }
  } else {
    // Long, broken backs of islands offshore, with smaller skerries beyond.
    const centre = band === 1 ? 2550 : 4090;
    const radius = band === 1 ? 760 : 395;
    const x = centre + 850 * drift;
    const dx = 850 * driftD;
    EDGE[0] = x + radius * (back + 0.4 * N[0]);
    EDGE[2] = dx + radius * (backD + 0.4 * N[1]);
    EDGE[1] = x + radius * (1.3 * tip + 0.36 * crag - 0.24);
    EDGE[3] = dx + radius * (1.3 * tipD + 0.36 * cragD);
  }
  // Leave a fairway out through the islands opposite each river. A wider
  // approach protects the port, its quay and the opening drive.
  const k = Math.round(z / VALLEY_SPACING);
  const d = z - (valleyZAt(seed, k) ?? k * VALLEY_SPACING);
  const width = S.SOUND_BAY * (0.65 + 0.85 * hash2(k, d < 0 ? 5 : 6, salt));
  const t = (Math.abs(d) - (k === 0 ? S.SOUND_TOWN : S.SOUND_MOUTH)) / width;
  if (t < 1) {
    const u = Math.max(0, t);
    const w = 1 - u * u * (3 - 2 * u);
    const cut = EDGE[1] - EDGE[0] + 400;
    // Narrow from both sides, leaving spits around the harbour mouth.
    const retreat = 0.12 + hash2(k, 8, salt) * 0.39;
    const slope = (EDGE[2] - EDGE[3]) * w + cut * 6 * u * (1 - u) * (d < 0 ? -1 : 1) / width;
    EDGE[0] += retreat * cut * w;
    EDGE[2] -= retreat * slope;
    EDGE[1] -= (1 - retreat) * cut * w;
    EDGE[3] += (1 - retreat) * slope;
  }
  return EDGE;
}

/** The banks rise sharply out of deep water, softening into a wooded spine.
 * The relief multiplies height, leaving both zero contours fixed. */
export function soundGround(seed: number, x: number, z: number, u: number, uDz: number, base: TerrainSample): TerrainSample {
  const d = -u;
  if (d < S.SOUND_INNER || d > S.SOUND_SHELF || Math.abs(z) <= S.SOUND_TOWN) return base;
  let dist = -Infinity, dx = 0, dz = 0;
  for (let b = 0; b < 3; b++) {
    const e = ridgeAt(seed, z, b);
    const near = d - e[0], far = e[1] - d;
    if (Math.min(near, far) <= dist) continue;
    dist = Math.min(near, far);
    dx = near < far ? -1 : 1;
    dz = near < far ? -uDz - e[2] : uDz + e[3];
  }
  // A point joined to the mainland rises gradually from the rail bench.
  const ramp = (d - S.SOUND_INNER) * 0.5;
  if (dist > ramp) { dist = ramp; dx = -0.5; dz = -uDz * 0.5; }
  if (dist <= -150) return base;
  const scale = S.SOUND_RELIEF_WAVE;
  fbm2dInto(x / scale, z / scale, seed ^ S.SOUND_SALT, 3);
  const relief = 1 + S.SOUND_RELIEF * NOISE.v;
  const slope = S.SOUND_BANK / (1 + Math.max(0, dist) / 460);
  const h = dist * slope * relief;
  if (h <= base.h) return base;
  const g = slope * slope / S.SOUND_BANK * relief;
  const r = dist * slope * S.SOUND_RELIEF / scale;
  const t = Math.min(1, (d - S.SOUND_INNER) / S.SOUND_FADE);
  const w = t * t * (3 - 2 * t);
  const dw = 6 * t * (1 - t) / S.SOUND_FADE * (h - base.h);
  // Fade the submerged talus back into the ocean floor.
  const f = Math.min(1, (dist + 150) / 120);
  const bank = f * f * (3 - 2 * f);
  const db = 6 * f * (1 - f) / 120 * (h - base.h);
  return {
    h: base.h + bank * w * (h - base.h),
    dx: base.dx + bank * (w * (dx * g + r * NOISE.dx - base.dx) - dw) + w * db * dx,
    dz: base.dz + bank * (w * (dz * g + r * NOISE.dz - base.dz) - dw * uDz) + w * db * dz,
  };
}
