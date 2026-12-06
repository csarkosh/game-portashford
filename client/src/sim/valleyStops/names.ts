/**
 * The name of a turnout: a word of the river and the forest and a word for a place by the water, from the turnout's own hash (`VS_SALT_NAME`), in the letters a sign's face has (A to Z and a space). English, and never translated.
 * "BAR" is deliberately not a suffix: here it would read as a drinking place, and nothing on a turnout is one. The same rule keeps every word below clear of drink, tobacco, gambling, firearms and cannabis (held by `test/valleyStops/names.test.ts`).
 *
 * Simulation code: `+ - * /`, `floor`, `imul` only.
 */
import { VS_SALT_NAME } from "../town/valleyStopTuning.js";

export const TURNOUT_WORDS: readonly string[] = [
  "ALDER", "ELK", "COHO", "CEDAR", "HEMLOCK", "OTTER", "HERON", "TROUT", "WILLOW", "SPRUCE", "MAPLE", "FERN", "DIPPER", "OSPREY", "CHINOOK", "STEELHEAD",
  "BEAVER", "MINK", "MARTEN", "OWL", "WREN", "RAVEN", "KINGFISHER", "SALAL", "SEDGE", "BRACKEN", "COTTONWOOD", "BIGLEAF", "SITKA", "YEW", "MOSS", "AGATE",
  "COBBLE", "BASALT", "LICHEN", "SALMONBERRY", "ELDERBERRY", "HUCKLEBERRY", "GRAYLING", "CRANE", "SNIPE", "MERGANSER", "ECHO", "FOG", "RAIN", "MIST", "LUPINE", "CAMAS",
] as const;

export const TURNOUT_SUFFIXES: readonly string[] = ["FLATS", "BEND", "RIFFLE", "LANDING", "GROVE", "EDDY", "CROSSING"] as const;

/** The name of the turnout whose hash is `hash`. */
export function turnoutName(hash: number): string {
  let h = Math.imul((hash | 0) ^ VS_SALT_NAME, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 13;
  const word = Math.floor(((h >>> 0) / 4294967296) * TURNOUT_WORDS.length);
  h = Math.imul(h ^ 0x68e31da4, 0x2c1b3c6d);
  h ^= h >>> 16;
  const suffix = Math.floor(((h >>> 0) / 4294967296) * TURNOUT_SUFFIXES.length);
  return `${TURNOUT_WORDS[word] as string} ${TURNOUT_SUFFIXES[suffix] as string}`;
}
