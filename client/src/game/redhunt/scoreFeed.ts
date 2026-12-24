/**
 * What the live game's score (`wood/music.ts`) reads of a hunt, made each frame from the run: the score is played as it stands, so it is handed a record with the fields it reads and no other. Pure.
 */
import { smooth } from "../../wood/region.js";
import type { Hunt } from "../../wood/hunt.js";
import { mended } from "../../wood/world/progress.js";
import { GRIP_DEATH } from "../../wood/world/pursuit.js";
import type { Run } from "../../wood/world/run.js";

/** The live hunt's `gripDelay` (`wood/hunt.ts`): the grip a shadow has before it counts. */
const GRIP_DELAY = 0.48;
/** From how far a Sexton is heard in the score, and where it is at its fullest (m), as the live mix has it. */
const FAR = 21, CLOSE = 2;

/** The run's cues the score makes room for, by the live hunt's names. */
const ROOM: Readonly<Record<string, string>> = { phone: "phone", connect: "connect", read: "receiver", rise: "rise" };

type Heard = Pick<Hunt, "phase" | "active" | "cycle" | "warned" | "sinceRing"> & { cues: string[]; objectiveThought: string; grip: number; count: number };

export type ScoreFeed = {
  /** The record for this frame; `line` is what is being said, if anything. The one record, written in place. */
  read(run: Run, line: string | null, rang?: boolean): Hunt;
  /** How near the nearest Sexton is, 0 to 1; 0 with no hunt on. */
  near(run: Run): number;
};

export function createScoreFeed(): ScoreFeed {
  const heard: Heard = { phase: "walk", active: false, cycle: 0, warned: false, sinceRing: 99, cues: [], objectiveThought: "", grip: 0, count: 0 };
  return {
    read(run, line, rang = false) {
      const { bell } = run;
      heard.phase = run.phase;
      heard.active = bell.active;
      heard.cycle = bell.cycle;
      heard.warned = bell.warned;
      heard.sinceRing = bell.sinceRing;
      heard.objectiveThought = line ?? "";
      heard.grip = smooth(GRIP_DELAY, GRIP_DEATH, run.exposure);
      const bits = mended(run.world, run.progress);
      heard.count = (bits & 1) + ((bits >> 1) & 1) + ((bits >> 2) & 1);
      heard.cues.length = 0;
      for (const cue of run.cues) {
        const name = ROOM[cue];
        if (name !== undefined) heard.cues.push(name);
      }
      // The phone's own ring (`speech.ts`'s clock) ducks the score as a splice's ring does.
      if (rang && !heard.cues.includes("phone")) heard.cues.push("phone");
      return heard as unknown as Hunt;
    },
    near(run) {
      if (!run.bell.active) return 0;
      let best = Infinity;
      for (const m of run.monsters) best = Math.min(best, Math.hypot(m.x - run.player.x, m.z - run.player.z));
      return 1 - smooth(CLOSE, FAR, best);
    },
  };
}
