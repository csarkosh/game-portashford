/**
 * The hunt's `Run` (its world and progress), the one holder of it: the glue sets it where a play begins (`redhunt/session.ts`) and clears it where the
 * play is left, and the scene's side ticks and reads it. Null before a play and after one.
 */
import type { Run } from "../../wood/world/run.js";

export const redRun: { current: Run | null } = { current: null };
