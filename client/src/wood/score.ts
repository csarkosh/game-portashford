import { makeScore, SCARE_FPS, type ScareState } from "../game/scare/score.js";

// Thirteen frames for the turn, then a clear look before the dropout.
export const strike = 24;
export const black = strike + 45;
export const retryAfter = (black + 23) / SCARE_FPS;
const blank = { black: true } as const;
const full: ScareState[] = Array.from({ length: black }, () => ({ edge: 0.48 }));
const sound = (name: string, level = 1) => ({ name, level });
full[strike - 7] = { edge: 0.58, sound: sound("silence") };
full[strike - 1] = blank;
for (let i = 0; i < 25; i++) {
  let state: ScareState;
  if (i < 5) state = { clip: 0, scale: 1.75, static: 0.76, dark: true, tear: i === 0 || i === 3, dy: 0.12 };
  else if (i < 10) state = { clip: 0, scale: 1.42, bright: 1.32, tear: i === 6, solid: true, dx: 0.035 };
  else if (i < 12) state = blank;
  else if (i < 17) state = { clip: 0, scale: 2.22, dy: 0.31, mirror: true, static: 0.13, bright: 1.7, tear: true };
  else state = { clip: 0, scale: 1.63, dy: -0.2, solid: true, bright: 1.25, tear: i === 17 };
  full[strike + i] = { ...state, ...(i === 0 ? { sound: sound("strike") } : {}) };
}
for (let i = strike + 25; i < black; i++) full[i] = { pattern: (i - strike - 25) / 19, turn: i - strike - 25 };
const calm: ScareState[] = Array.from({ length: strike + 15 }, (_, i) =>
  i < strike ? {} : { solid: true, clip: 0, opacity: 0.84 },
);
calm[strike - 7] = { sound: sound("silence") };
calm[strike] = { ...calm[strike], sound: sound("strike", 0.45) };
function section(states: ScareState[]) {
  return [
    {
      name: "caught",
      anchor: "catch",
      cues: [
        { at: 0, states },
        { at: states.length, states: [{ ...blank, sound: sound("cut") }, blank], held: true },
      ],
    },
  ];
}
export const score = makeScore(
  { sections: section(full), calm: section(calm) },
  { anchors: ["catch"], sounds: ["silence", "strike", "cut"] },
);
