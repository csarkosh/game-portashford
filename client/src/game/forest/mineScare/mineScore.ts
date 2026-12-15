/**
 * The mine's hit as the scare system plays it (`game/scare/`): the creature's footage laid over the game's picture for 16 frames from the sting, the moment
 * the lamps come back with the creature in front of the player. The picture is split red from blue and torn on every second frame while the clip runs
 * on from its first look at the creature and closes in. Nothing before the sting: the build is the lamps' failing (`sequence.ts`), which is the game's own.
 *
 * The calm score (reduced motion, or the title page's choice): one still of the clip over the picture for half a second, no split, no tear.
 */
import { makeScore, type ResolvedScore, type ScareScore, type ScareState } from "../../scare/score.js";

/** The one section, and the anchor it waits on. */
export const MINE_HIT = "hit";
export const MINE_STING = "sting";
/** Frames of the hit (thirtieths of a second). */
export const MINE_HIT_FRAMES = 16;

const hit: ScareState[] = Array.from({ length: MINE_HIT_FRAMES }, (_, j) => ({ clip: 0.3 + 0.03 * j, opacity: 1, scale: 1 + 0.012 * j, split: 0.008, tear: j % 2 === 1, bright: 1.5 }));
const still: ScareState[] = Array.from({ length: 15 }, () => ({ clip: 0.3, opacity: 1 }));

export const MINE_SCORE: ScareScore = {
  sections: [{ name: MINE_HIT, anchor: MINE_STING, cues: [{ at: 0, states: hit }] }],
  calm: [{ name: MINE_HIT, anchor: MINE_STING, cues: [{ at: 0, states: still }] }],
};

let resolved: ResolvedScore | null = null;

/** The score, checked once (it throws, naming every fault, if it is unsound). */
export function mineScore(): ResolvedScore {
  resolved ??= makeScore(MINE_SCORE, { anchors: [MINE_STING], sounds: [], gains: [] });
  return resolved;
}
