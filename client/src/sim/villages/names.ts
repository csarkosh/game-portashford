/**
 * The name of a village: a word of the settlers' and the land's names and a word for a settlement, from the village's own stream (`VG_SALT_NAME`), in the letters a sign's face has (A to Z and a space). English, never translated.
 * Nothing here reads as drink, tobacco, gambling, firearms or the like ("BAR" is not a suffix), held by `test/villages/names.test.ts` against the turnouts' banned list. A village's name differs from every turnout name of its valley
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

/** The highway villages' names (`highwayVillageName`): a window's draws are its own stream; the windows within `HN_NEAR` of each other never share a name, those within `HN_WORDS` never a word. */
const HN_NEAR = 4;
const HN_WORDS = 2;
/** Valleys 11 either side of a window's centre's nearest valley (a village's own nearest valley is at most one off the window's, and it must clear the ten either side of that). */
const HN_VALLEYS = 11;
/** The anchors of the order: windows are ranked by their distance to the nearest multiple of `HN_ANCHOR` (so the chain a name waits on is at most `HN_ANCHOR / 2` windows deep, whatever the window). */
const HN_ANCHOR = 32;
const HN_TRIES = 512;
const HN_NAMES = new Map<string, string>();

function rankOf(w: number): number {
  return Math.abs(w - HN_ANCHOR * Math.round(w / HN_ANCHOR));
}

/** Whether window `q` is resolved before window `w`: nearer the anchor, and of two equally near the greater (the positive one, about 0). */
function resolvesFirst(q: number, w: number): boolean {
  const a = rankOf(q);
  const b = rankOf(w);
  return a < b || (a === b && q > w);
}

function wordsOf(name: string): string[] {
  const i = name.indexOf(" ");
  return [name.slice(0, i), name.slice(i + 1)];
}

/**
 * The name of the highway village of window `w` (a pure function of (seed, window): none of the village's site, the stops' tables or the order in which windows are asked): the first draw of the window's stream (`villageName`, key `VH_K0 + w`) that
 * (a) is no village's name of the valleys within 11 of the window's centre's nearest valley, (b) is no name of a window within 4 that is resolved before it, and (c) shares neither word with such a window within 2 (two villages within 16 km lie
 * at most two windows apart: the windows are 8,192 m and each holds its row 600 m in from its edges). The window nearer an anchor (a multiple of 32; about 0 within 16 windows: the larger |w| draws again) is resolved first, so no name waits on a name
 * further from its anchor than 16 windows, and the answers are the same whatever the order they are asked in.
 * (A gas station's name is one word and a village's two, so the two can never be equal: that rule of the first generation is empty.)
 */
export function highwayVillageName(seed: number, w: number, k0: number, depth: number = 0): string {
  const key = `${seed}:${w}`;
  const held = HN_NAMES.get(key);
  if (held !== undefined) return held;
  const avoid: string[] = [];
  const words: string[] = [];
  const kc = Math.round(((w + 0.5) * 8192) / 9000);
  for (let k = kc - HN_VALLEYS; k <= kc + HN_VALLEYS; k++) avoid.push(villageNameFor(seed, k));
  if (depth < 64) {
    for (let q = w - HN_NEAR; q <= w + HN_NEAR; q++) {
      if (q === w || !resolvesFirst(q, w)) continue;
      const n = highwayVillageName(seed, q, k0, depth + 1);
      avoid.push(n);
      if (Math.abs(q - w) <= HN_WORDS) words.push(...wordsOf(n));
    }
  }
  let name = villageName(seed, k0 + w, 0);
  for (let n = 0; n < HN_TRIES; n++) {
    name = villageName(seed, k0 + w, n);
    if (avoid.includes(name)) continue;
    const ws = wordsOf(name);
    if (words.includes(ws[0] as string) || words.includes(ws[1] as string)) continue;
    break;
  }
  HN_NAMES.set(key, name);
  return name;
}
