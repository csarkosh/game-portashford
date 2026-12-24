/**
 * The eye's death as a score (`../scare/score.ts`): the lock's killer (`killer === "eyes"`, the Ascent only), shown as the other captures are, in the
 * measured grammar of `.agents/skills/scare-scene` section 2 scaled to this death: the player has just spent up to two seconds in the lock's
 * heartbeat frame, which is the hold. Frames are thirtieths of a second from the death (anchor `death`); a state's `clip` is a position in the eye's
 * own list (`eyeFrames.ts`: the clip's 79 frames, then the sheet's four stills).
 *
 * - **Warnings, over the live picture** (frames 0 to 19, 0.67 s): the floating eyes of the sheet's top-left still on one frame, the top-right on
 *   frame 6, the first again on frame 9 (two frames three apart), then a burst of four (12 to 15), each brighter and larger than the last, torn,
 *   with static over the picture and its edges darkened; a black single frame at 18. Screened over the game, which goes on between.
 * - **The silence** (frames 20 to 31, 0.4 s): the scene's own sound held down (`duck`), the game as it is but for two black single frames (24 and
 *   30), six frames (0.2 s) apart from the one before and from each other.
 * - **The finish** (frames 32 to 63, 1.07 s): full frame, the game not seen, never played straight. Frames 32 to 36 a run of five of the clip's dart
 *   (positions jumped between, scale and exposure jumping with them); 37 to 42 a gap, six frames of the patterned static; 43 to 48 a run of six of
 *   the crowded mass of eyes; 49 one mirrored frame of the blown pupil; 50 to 55 a run of six of the eye in the bark; 56 and 57 patterned static;
 *   58 to 63 a run of six of the lunge, ending on its last frame (the black pupil filling the frame, the glint); then black, held. The hit
 *   (`impact`, the capture's own: the roar, air and shriek, the hit and the crack) on frame 32, a crack on each later run's first frame.
 * - **Calm** (reduced flashing): one still of the eye, dimmed, held 0.6 s with the hit quieter (the sound takes the calm drop) and nothing moving,
 *   then black.
 *
 * Nothing eases. The scare is 2.13 s from the death to black; the walk holds its blackout 2.6 s (`walkHome.ts`'s `EYE_BLACKOUT`).
 */
import { SCARE_FPS, checkScore, makeScore, type ResolvedScore, type ScareScore, type ScareState } from "../scare/score.js";
import { EYE_CLIP_FRAMES, eyeIndex, stillAt } from "./eyeFrames.js";

/** The score's anchor, its one section, and the scene's sounds and gains. */
export const EYE_ANCHOR = "death";
export const EYE_SECTION = "death";
export const EYE_SOUNDS: readonly string[] = ["tear", "crackle", "crack", "impact"];

/** The score's lengths, frames. */
export const WARN_FRAMES = 20;
export const SILENCE_FRAMES = 12;
export const HIT_FRAME = WARN_FRAMES + SILENCE_FRAMES;
export const FINISH_FRAMES = 32;
export const TOTAL_FRAMES = HIT_FRAME + FINISH_FRAMES;
export const CALM_STILL_FRAMES = 18;
/** The calm still's position in the clip (the pupil half wide), and its dimming. */
export const CALM_CLIP = 52;
export const CALM_OPACITY = 0.7;
/** The calm eye's opacity at frame `k`: in over the first 5 frames and out over the last 9 before the held black (as the cold open's calm catch does), never a cut. */
export function calmOpacity(k: number): number {
  return CALM_OPACITY * Math.min(1, (k + 1) / 5) * Math.min(1, (CALM_STILL_FRAMES - k) / 9);
}
/** The seconds from the death to black. */
export const EYE_SECONDS = TOTAL_FRAMES / SCARE_FPS;

/** The patterned static's frames of the finish's gaps, as the cold open's inner gap takes its own (a position of 60). */
const GAP_OF = 60;
const gap = (k: number): ScareState => ({ pattern: k / (GAP_OF - 1), turn: k });

/** A frame of the finish: the eye (position `i` of the list) on black, at a scale and light, and what else it carries. */
const shown = (i: number, scale: number, bright: number, more: ScareState = {}): ScareState => ({ solid: true, clip: eyeIndex(i), scale, bright, ...more });
/** A warning frame: a still over the live picture. */
const still = (k: number, bright: number, scale: number, more: ScareState = {}): ScareState => ({ clip: stillAt(k), opacity: 1, bright, scale, ...more });

const WARN_AT = { first: 0, second: 6, third: 9, burst: 12, black: 18 } as const;
export const BLACKS = [WARN_AT.black, 24, 30] as const;

/** Frames 0 to 19: the warnings (each its own cue: the game goes on between). */
const warnings = (): { at: number; states: ScareState[] }[] => [
  { at: WARN_AT.first, states: [still(0, 1.0, 1.0, { snow: 0.06, edge: 0.3, sound: { name: "tear", level: 0.3 } })] },
  { at: WARN_AT.second, states: [still(1, 1.2, 1.1, { dx: 0.03, snow: 0.1, edge: 0.4, sound: { name: "tear", level: 0.4 } })] },
  { at: WARN_AT.third, states: [still(0, 1.35, 1.22, { dx: -0.04, dy: 0.02, tear: true, snow: 0.14, edge: 0.45, sound: [{ name: "tear", level: 0.5 }, { name: "crackle", level: 0.5 }] })] },
  {
    at: WARN_AT.burst,
    states: [
      still(1, 1.5, 1.3, { tear: true, snow: 0.2, edge: 0.5, sound: [{ name: "tear", level: 0.6 }, { name: "crackle", level: 0.6 }] }),
      still(0, 1.7, 1.45, { dx: 0.05, snow: 0.26, edge: 0.55, sound: [{ name: "tear", level: 0.7 }, { name: "crackle", level: 0.7 }] }),
      still(1, 1.9, 1.6, { dx: -0.03, dy: -0.02, tear: true, snow: 0.32, edge: 0.6, sound: [{ name: "tear", level: 0.85 }, { name: "crackle", level: 0.85 }] }),
      still(0, 2.3, 1.8, { dy: 0.03, tear: true, snow: 0.4, edge: 0.7, sound: [{ name: "tear", level: 1 }, { name: "crackle", level: 1 }] }),
    ],
  },
  { at: WARN_AT.black, states: [{ black: true }] },
];

/** Frames 20 to 31: the silence, the scene's sound held down; two black single frames in it. */
const silence = (): { at: number; states: ScareState[] }[] => {
  const hold: ScareState = { duck: 0 };
  const black: ScareState = { black: true, duck: 0 };
  return [
    { at: WARN_FRAMES, states: [hold, hold, hold, hold] },
    { at: BLACKS[1], states: [black] },
    { at: BLACKS[1] + 1, states: [hold, hold, hold, hold, hold] },
    { at: BLACKS[2], states: [black] },
    { at: BLACKS[2] + 1, states: [hold] },
  ];
};

/** The finish's runs, as positions in the list: the dart (frames of the clip), the crowd (the third still), the bark (the fourth), the lunge. */
export const DART = [4, 7, 20, 13, 9] as const;
export const LUNGE = [63, 67, 71, 74, 76, 78] as const;
export const MIRRORED = 57;
const R1 = HIT_FRAME, G1 = R1 + 5, R2 = G1 + 6, MIR = R2 + 6, R3 = MIR + 1, G3 = R3 + 6, R4 = G3 + 2;
/** Where each part of the finish begins (frames), for the test and the capture tool. */
export const FINISH_AT = { dart: R1, gap1: G1, crowd: R2, mirror: MIR, bark: R3, gap2: G3, lunge: R4 } as const;

function finish(): { at: number; states: ScareState[] }[] {
  const dart = DART.map((p, k): ScareState => shown(p, [1.15, 1.0, 1.3, 1.1, 1.25][k]!, [1.0, 0.75, 1.2, 0.9, 1.1][k]!, k === 0 ? { sound: { name: "impact", level: 1 } } : {}));
  const crowd = [1.0, 1.22, 1.05, 1.3, 1.1, 1.35].map((s, k): ScareState => shown(EYE_CLIP_FRAMES + 2, s, [0.8, 1.4, 0.9, 1.5, 1.0, 1.5][k]!, { ...(k === 0 ? { sound: { name: "crack", level: 0.5 } } : {}), ...(k === 3 ? { tear: true } : {}) }));
  const bark = [1.1, 1.14, 1.18, 1.22, 1.26, 1.3].map((s, k): ScareState => shown(EYE_CLIP_FRAMES + 3, s, 1.15, { ...(k === 0 ? { sound: { name: "crack", level: 0.5 } } : {}), ...(k === 2 || k === 3 ? { tear: true, dx: k === 2 ? 0.03 : -0.03 } : {}) }));
  const lunge = LUNGE.map((p, k): ScareState => shown(p, 1.0 + 0.03 * k, 1.0 + 0.04 * k, k === 0 ? { sound: { name: "crack", level: 0.6 } } : {}));
  return [
    { at: R1, states: dart },
    { at: G1, states: Array.from({ length: 6 }, (_, k) => gap(25 + k)) },
    { at: R2, states: crowd },
    { at: MIR, states: [shown(MIRRORED, 1.25, 1.1, { mirror: true })] },
    { at: R3, states: bark },
    { at: G3, states: [gap(40), gap(41)] },
    { at: R4, states: lunge },
  ];
}

export const EYE_SCORE: ScareScore = {
  sections: [
    {
      name: EYE_SECTION,
      anchor: EYE_ANCHOR,
      cues: [...warnings(), ...silence(), ...finish(), { at: TOTAL_FRAMES, states: [{ black: true }], held: true }],
    },
  ],
  calm: [
    {
      name: EYE_SECTION,
      anchor: EYE_ANCHOR,
      cues: [
        { at: 0, states: Array.from({ length: CALM_STILL_FRAMES }, (_, k): ScareState => ({ solid: true, clip: eyeIndex(CALM_CLIP), opacity: calmOpacity(k), ...(k === 0 ? { sound: { name: "impact", level: 1 } } : {}) })) },
        { at: CALM_STILL_FRAMES, states: [{ black: true }], held: true },
      ],
    },
  ],
};

const KNOWN = { anchors: [EYE_ANCHOR], sounds: EYE_SOUNDS, gains: [] as string[] };

/** What is wrong with a score for this scene (the scare's checks with its anchor and sounds). */
export function checkEyeScore(score: unknown): string[] {
  return checkScore(score, KNOWN);
}

let resolved: ResolvedScore | null = null;
/** The score, resolved once (it throws, naming every fault, if it is unsound). */
export function eyeScore(): ResolvedScore {
  resolved ??= makeScore(EYE_SCORE, KNOWN);
  return resolved;
}
