import { makeScore, type ScareState, type ResolvedScore } from "../../scare/score.js";

export const EVENTS = ["witness", "surge", "water", "behind", "rush", "cage"];
/** The hits of a player who was found and lives (`HIT_FIRST` to `RUSH`), all one picture: see-through, torn and split, where a death's is solid (`caught.ts`). */
const HIT_FIRST = 1;
export const RUSH = 4;
const isHit = (i: number): boolean => i >= HIT_FIRST && i <= RUSH;
let score: ResolvedScore | null = null;
export function workingScore(): ResolvedScore {
  if (score) return score;
  // Each interruption starts on a visible figure. In the cage sequence
  // one sustained collapse takes the picture into the transition to black.
  const hit: ScareState[] = Array.from({ length: 16 }, (_, i) => ({ clip: 0.32 + i * 0.035, scale: 1.1 + 0.024 * i, bright: 1.36, tear: i % 3 === 0, split: 0.011, edge: 0.42 }));
  const runs: ScareState[][] = [
    [{ edge: 0.23, split: 0.002 }, { edge: 0.25, snow: 0.04 }, { edge: 0.1 }],
    hit, hit, hit, hit,
    [
      ...Array.from({ length: 27 }, (_, i) => ({
        clip: Math.min(.996, .19 + i * .034), static: .048, scale: 1.04 + .014 * i,
        bright: 1.24, tear: i < 3 || i === 13, edge: .61,
      })),
      ...Array.from({ length: 18 }, (_, i) => ({ pattern: i / 17, turn: i })),
      { black: true },
    ],
  ];
  const sections = EVENTS.map((name, i) => ({ name, anchor: name, ...(isHit(i) ? {} : { gate: "visible" }), cues: [{ at: 0, held: i === 5, states: runs[i]! }] }));
  const calm = EVENTS.map((name, i) => ({
    name,
    anchor: name,
    ...(isHit(i) ? {} : { gate: "visible" }),
    cues: [{ at: 0, held: i === 5, states: Array.from({ length: i === 5 ? 46 : 12 }, (_, f) =>
      isHit(i) ? { clip: 0.65, opacity: 0.6 * Math.min(1, (f + 1) / 4, (12 - f) / 5) } : i !== 5 ? {} : f === 45 ? { black: true } :
        { solid: true, clip: 0.65, opacity: .84 * Math.min(1, (f+1)/10, (45-f)/12) }) }],
  }));
  score = makeScore({ sections, calm }, { anchors: EVENTS, gates: ["visible"] });
  return score;
}
