import { makeScore, type ScareState, type ResolvedScore } from "../../scare/score.js";

export const EVENTS = ["witness", "surge", "water", "behind", "rush", "cage"];
let score: ResolvedScore | null = null;
export function workingScore(): ResolvedScore {
  if (score) return score;
  // Each interruption starts on a visible figure. In the cage sequence
  // one sustained collapse takes the picture into the transition to black.
  const runs: ScareState[][] = [
    [{ edge: 0.23, split: 0.002 }, { edge: 0.25, snow: 0.04 }, { edge: 0.1 }],
    Array.from({ length: 8 }, (_, i) => ({ clip: 0.08 + i * 0.018, opacity: 0.55, bright: 1.25, tear: i < 3, split: 0.008 - i * 0.001, edge: 0.35 })),
    Array.from({ length: 7 }, (_, i) => ({ clip: 0.24 - i * 0.021, opacity: 0.33, mirror: true, dy: 0.13 - i * 0.018, split: 0.005, edge: 0.31 })),
    Array.from({ length: 11 }, (_, i) => ({ clip: 0.37 + i * 0.022, dx: -0.2 + i * 0.018, scale: 1.48, tear: i === 2 || i === 6, snow: 0.09, opacity: 0.72 })),
    Array.from({ length: 16 }, (_, i) => ({ clip: 0.32 + i * 0.035, scale: 1.1 + 0.024 * i, bright: 1.36, tear: i % 3 === 0, split: 0.011, edge: 0.42 })),
    [
      ...Array.from({ length: 27 }, (_, i) => ({
        clip: Math.min(.996, .19 + i * .034), static: .048, scale: 1.04 + .014 * i,
        bright: 1.24, tear: i < 3 || i === 13, edge: .61,
      })),
      ...Array.from({ length: 18 }, (_, i) => ({ pattern: i / 17, turn: i })),
      { black: true },
    ],
  ];
  const sections = EVENTS.map((name, i) => ({ name, anchor: name, gate: "visible", cues: [{ at: 0, held: i === 5, states: runs[i]! }] }));
  const calm = EVENTS.map((name, i) => ({
    name,
    anchor: name,
    gate: "visible",
    cues: [{ at: 0, held: i === 5, states: Array.from({ length: i === 5 ? 46 : 12 }, (_, f) =>
      i !== 5 ? {} : f === 45 ? { black: true } :
        { solid: true, clip: 0.65, opacity: .84 * Math.min(1, (f+1)/10, (45-f)/12) }) }],
  }));
  score = makeScore({ sections, calm }, { anchors: EVENTS, gates: ["visible"] });
  return score;
}
