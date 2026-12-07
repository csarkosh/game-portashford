/**
 * The name of a village: a word of the settlers' and the land's names and a word for a settlement, from the village's own stream (`VG_SALT_NAME`), in the letters a sign's face has (A to Z and a space). English, never translated.
 * Nothing here reads as drink, tobacco, gambling, firearms or cannabis ("BAR" is not a suffix), held by `test/villages/names.test.ts` against the turnouts' banned list. A village's name differs from every turnout name of its valley
 * (`villageNameFor` draws again on a clash; the turnouts' names are a pure function of (seed, valley, cell), so no turnout is made to know them).
 *
 * Simulation code: `+ - * /`, `floor`, `imul` only.
 */
import { INLAND_FAR } from "../town/valleyRoad.js";
import { VS_CELL, VS_K_BIAS, VS_SALT_PLACE } from "../town/valleyStopTuning.js";
import { VG_K_BIAS, VG_SALT_NAME } from "../town/villageTuning.js";
import { turnoutName } from "../valleyStops/names.js";

export const VILLAGE_WORDS: readonly string[] = [
  "MARLOW", "HARLAN", "WEBSTER", "CARTER", "HOLLIS", "DEXTER", "MORLEY", "GARRETT", "KESSLER", "LINDEN", "MERCER", "PRESCOTT", "RANSOM", "SUTTON", "THORNE", "WALDEN",
  "WHITMAN", "ASHLEY", "BRANSON", "COLBY", "DALTON", "ELDON", "FLETCHER", "GRANGER", "HAYDEN", "IRVING", "JARVIS", "LOGAN", "MASON", "NELSON", "OAKLEY", "PARKER",
  "RIDLEY", "SELBY", "TALBOT", "UPTON", "VANCE", "WESLEY", "FAIRVIEW", "STONY", "SILVER", "GOLDEN", "ELKHORN", "SPRUCE", "RIVERTON", "MILLER", "COOPER", "TUCKER",
] as const;

export const VILLAGE_SUFFIXES: readonly string[] = ["FALLS", "MILLS", "FORD", "CROSSING", "GROVE", "HOLLOW", "PRAIRIE", "LANDING", "BRIDGE", "CREEK", "VALLEY", "MEADOWS", "SPRINGS"] as const;

/** The turnouts' own hash (`valleyStops/record.ts` `turnoutHash`, held equal by `test/villages/names.test.ts`), copied so that this file reads none of the turnouts' record. */
export function turnoutHashOf(seed: number, k: number, c: number, i: number): number {
  let h = Math.imul((seed | 0) ^ VS_SALT_PLACE, 0x85ebca6b);
  h ^= Math.imul(k + VS_K_BIAS, 0xcc9e2d51);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= Math.imul(c, 0x1b873593);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39);
  h ^= Math.imul(i + 1, 0x68e31da4);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

/** The name of draw `n` of valley `k`'s name stream. */
export function villageName(seed: number, k: number, n: number): string {
  let h = Math.imul((seed | 0) ^ VG_SALT_NAME, 0x85ebca6b);
  h ^= Math.imul(k + VG_K_BIAS, 0xcc9e2d51);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= Math.imul(n + 1, 0x68e31da4);
  h ^= h >>> 16;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 13;
  const word = Math.floor(((h >>> 0) / 4294967296) * VILLAGE_WORDS.length);
  h = Math.imul(h ^ 0x68e31da4, 0x2c1b3c6d);
  h ^= h >>> 16;
  const suffix = Math.floor(((h >>> 0) / 4294967296) * VILLAGE_SUFFIXES.length);
  return `${VILLAGE_WORDS[word] as string} ${VILLAGE_SUFFIXES[suffix] as string}`;
}

/** The village's name: the first draw that no turnout of the valley (any cell) has. */
export function villageNameFor(seed: number, k: number): string {
  const cells = Math.floor(INLAND_FAR / VS_CELL) + 2;
  for (let n = 0; n < 64; n++) {
    const name = villageName(seed, k, n);
    let clash = false;
    for (let c = 0; c < cells && !clash; c++) if (turnoutName(turnoutHashOf(seed, k, c, 7)) === name) clash = true;
    if (!clash) return name;
  }
  return villageName(seed, k, 64);
}
