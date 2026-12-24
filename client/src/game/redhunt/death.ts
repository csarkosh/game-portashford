/**
 * The death rule: no screen. A catch is followed by the capture scare (`capture.ts`) and then the player is awake again where the rules put
 * them: the run's own `restart()` (a player caught in the hunt a repair began wakes at that repair with its last switch to pull again;
 * otherwise at the last checkpoint). It makes a NEW run: the holder (`run.ts`) is given it and every reader goes through the holder.
 */
import type { Point } from "../../wood/region.js";
import type { Run } from "../../wood/world/run.js";

/** The run the player wakes in, and where its body stands. */
export function respawn(run: Run): { run: Run; pos: Point } {
  const next = run.restart();
  return { run: next, pos: next.player };
}
