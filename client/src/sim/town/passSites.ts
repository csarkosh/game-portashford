/** The passes between adjacent river valleys. Reserve their junctions before
 * choosing village lots. This file deliberately never reads a village or the
 * finished terrain, so world workers can survey in any order. */
import { hash2 } from "@csarkosh/engine/sim/field";
import { LAKE_HARM_TABLE, measureLake, type LakeShape } from "@csarkosh/engine/sim/lakeShape";
import { denseSample } from "@csarkosh/engine/sim/montane";
import { inlandRoadAt, valleyZAt, valleyGroundAt } from "@csarkosh/engine/sim/olympic";
import type { LakeSource } from "@csarkosh/engine/sim/terrain";
import { VS_CELL, VS_MARGIN } from "./valleyStopTuning.js";

export const PASS = {
  PASS_GEN: 1, PASS_SALT: 0x50415353, PASS_SHARE: 0.61, PASS_STEP: 208,
  PASS_HALF: 4.6, PASS_BANK: 110, PASS_GRADE: 0.105, PASS_TREE: 15,
  PASS_LOWER: 2500, PASS_UPPER: 13600, PASS_JUNCTION_CLEAR: 310,
  // The engine builds every lake's water, plants and skyline at startup,
  // even out of sight. Keep one small tarn on each side of the port.
  PASS_LAKE_REACH: 1, PASS_LAKE_MIN: 38, PASS_LAKE_SPAN: 34,
  PASS_LAKE_SALT: 0x4c414b45, PASS_LAKE_CLEAR: 42,
  PASS_STOP_SALT: 0x53544f50, PASS_STOP_GAP: 2100, PASS_LOT: 11,
  PASS_SITE_CLEAR: 55, PASS_VIEW: 84, PASS_LOT_HALF: 20, PASS_TAPER: 12, PASS_RAG: 0x4e57,
};
const P = PASS;

/** At least one circuit leaves the port, going on through two valleys.
 * Elsewhere a high divide can leave a pair linked only by the coast. */
export function hasPass(seed: number, k: number): boolean {
  const home = hash2(0, 1, seed ^ P.PASS_SALT) < 0.5 ? -2 : 0;
  return k === home || k === home + 1 || hash2(k, 2, seed ^ P.PASS_SALT) < P.PASS_SHARE;
}

export function served(seed: number, k: number): boolean {
  return hasPass(seed, k - 1) || hasPass(seed, k);
}

/** Head for the gentlest of several crossings. The margins between the
 * existing turnout cells leave room on either side for the approach. */
const GATES = new Map<number, number>();
export function passJunction(seed: number, k: number): number {
  const key = seed * 65536 + k;
  const kept = GATES.get(key);
  if (kept !== undefined) return kept;
  const salt = seed ^ P.PASS_SALT;
  let best = Infinity, chosen = 0;
  for (let i = 0; i < 6; i++) {
    const cell = 2 + Math.floor(hash2(k, 10 + i, salt) * 4);
    const x = cell * VS_CELL + (hash2(k, 20 + i, salt) - 0.5) * VS_MARGIN;
    const r = inlandRoadAt(seed, k, x);
    if (r === null) continue;
    // The valley wall, especially on the first climb, is often the
    // steepest part of the drive. Favour a natural notch at the outset.
    let climb = 0;
    for (let side = -1; side <= 1; side += 2) {
      if (!hasPass(seed, side < 0 ? k - 1 : k)) continue;
      const wall = valleyGroundAt(seed, x, r.centreZ + side * 610);
      climb += Math.max(0, wall.h - r.grade - 35);
    }
    const cost = 0.004 * climb + Math.abs(r.centreDz) + 100 * Math.abs(r.centreDDz) + 0.08 * hash2(k, 30 + i, salt);
    if (cost < best) { best = cost; chosen = x; }
  }
  if (chosen !== 0) GATES.set(key, chosen);
  return chosen;
}

const LAKES = new Map<number, LakeSource | null>();

/** A limited number of mountain lakes in the inhabited region. Pick a
 * hollow with a low, reasonably level rim. Run a curved, tapering spine
 * along the contour. Use a single coarse march to size the water mesh,
 * reserving the fine shoreline noise for the player's actual ground. */
export function passLake(seed: number, k: number): LakeSource | null {
  if (k < -P.PASS_LAKE_REACH || k >= P.PASS_LAKE_REACH) return null;
  const salt = seed ^ P.PASS_LAKE_SALT;
  const key = seed * 16 + k;
  const held = LAKES.get(key);
  if (held !== undefined) return held;
  const a = valleyZAt(seed, k), b = valleyZAt(seed, k + 1);
  if (a === null || b === null) return null;
  const left = passJunction(seed, k), right = passJunction(seed, k + 1);
  const size = P.PASS_LAKE_MIN + P.PASS_LAKE_SPAN * hash2(k, 1, salt);
  const ground = (x: number, z: number): number => denseSample(seed, x, z).h;
  let best = Infinity, cx = 0, cz = 0, level = 0;
  for (let i = 0; i < 18; i++) {
    const t = 0.38 + 0.24 * hash2(k, i + 2, salt);
    const x = left + (right - left) * t + 1500 * (hash2(k, i + 25, salt) - 0.5);
    const z = a + (b - a) * t;
    const h = ground(x, z);
    const rim = [ground(x - size, z), ground(x + size, z), ground(x, z - size), ground(x, z + size)];
    const low = Math.min(...rim), high = Math.max(...rim);
    const cost = high - low + 2 * Math.max(0, h - low) + 0.22 * h;
    if (cost < best) {
      best = cost; cx = x; cz = z;
      level = Math.max(4, low - 1);
    }
  }
  const gx = ground(cx + size, cz) - ground(cx - size, cz);
  const gz = ground(cx, cz + size) - ground(cx, cz - size);
  const g = Math.sqrt(gx * gx + gz * gz);
  const hx = g > 0 ? gx / g : 1, hz = g > 0 ? gz / g : 0;
  const length = size * (0.65 + 0.65 * hash2(k, 50, salt));
  const bend = size * (hash2(k, 51, salt) - 0.5) * 0.7;
  const radius = size * size / (size + 0.69 * length);
  const outline: LakeShape = {
    family: "valley", cx, cz, size, headX: hx, headZ: hz,
    px: [cx + length * hz + bend * hx, cx, cx - length * hz + bend * hx],
    pz: [cz - length * hx + bend * hz, cz, cz + length * hx + bend * hz],
    width: [radius * 0.76, radius * (0.7 + hash2(k, 52, salt) * 0.5), radius],
    harmA: LAKE_HARM_TABLE.map((v, i) => 0.16 * v * (hash2(k, 60 + i, salt) - 0.5)),
    harmB: LAKE_HARM_TABLE.map((v, i) => 0.16 * v * (hash2(k, 80 + i, salt) - 0.5)),
    noiseAmp: 0.022, noiseSeed: salt ^ k, apron: [75, 0, 0, 0, 0, 0, 0],
    level, murk: 0.2 + 0.5 * hash2(k, 56, salt), bumps: [], spout: null,
    bound: Infinity, sMax: radius, meanRadius: size, shoreMax: length + radius,
  };
  const radii = measureLake(outline, size / 14, size * 2.6);
  const shape = { ...outline, ...radii, bound: radii.shoreMax + 120 };
  const lake: LakeSource = { kind: "lake", level, x: shape.cx, z: shape.cz, murk: shape.murk, bound: shape.bound, shape, lobe: null };
  LAKES.set(key, lake);
  return lake;
}

const WATERS = new Map<number, LakeSource[]>();
export function passLakes(seed: number): readonly LakeSource[] {
  let lakes = WATERS.get(seed);
  if (lakes === undefined) {
    lakes = [];
    for (let k = -P.PASS_LAKE_REACH; k < P.PASS_LAKE_REACH; k++) {
      const lake = passLake(seed, k);
      if (lake !== null) lakes.push(lake);
    }
    WATERS.set(seed, lakes);
  }
  return lakes;
}
