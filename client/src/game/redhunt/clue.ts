/**
 * What the run says of the thing the player has just done: the words of a record, or the result of a mechanism worked (`Run.line`). It is the
 * puzzle's own text, so it is shown whenever the run sets it, a repeat included (`Run.lines` counts the settings: the same words can come
 * twice, and a cue is not always there, as when the phone is listened to). As in the live hunt (`wood/hunt.ts`, `perform`): 4.9 s, 3.3 s
 * for a wrong move; a newer line takes the place of an older one.
 */
import type { Run } from "../../wood/world/run.js";

export type Clue = { text: string; seconds: number };

export const CLUE_SECONDS = 4.9;
export const WRONG_SECONDS = 3.3;

export function createClues(): { feed(cues: readonly string[], run: Run): Clue | null; reset(): void } {
  let current: Run | null = null;
  let seen = 0;
  return {
    feed(cues, run) {
      if (run !== current) {
        // A run not seen before (a new game, or the one a death makes) starts with nothing said.
        current = run;
        seen = 0;
      }
      if (run.lines === seen) return null;
      seen = run.lines;
      return run.line === "" ? null : { text: run.line, seconds: cues.includes("wrong") ? WRONG_SECONDS : cues.includes("read") && run.progress.records !== 0 ? 9 : CLUE_SECONDS };
    },
    reset() {
      current = null;
      seen = 0;
    },
  };
}
