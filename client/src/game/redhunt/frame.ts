/**
 * What the hunt's rules read of a frame and what they say of it, as pure functions: the walker's command as the `Run`'s input, the
 * nearest thing that can be used as the HUD prompt's line, and the goal line and the point the objective pointer shows.
 */
import { goalLine } from "./words.js";
import { INTERACT_BIT } from "../../sim/car/tuning.js";
import type { Point } from "../../wood/region.js";
import { actionAt } from "../../wood/world/progress.js";
import type { Run, RunInput } from "../../wood/world/run.js";

/** Smooth falloff from the interaction distance to a distant landmark. */
export const pinScale = (metres:number) => 0.64 + 0.78 / (1 + metres / 24);

/** The shell's command (its stick and keys as one step each way) as the run's input; the interact bit is the one use. */
export function runInput(cmd: { moveX: number; moveZ: number; buttons: number }, yaw: number, sprinting: boolean): RunInput {
  return { forward: cmd.moveZ, strafe: cmd.moveX, yaw, sprint: sprinting, use: (cmd.buttons & INTERACT_BIT) !== 0 };
}

/** The label of the thing within reach, in English (the HUD translates it, and reads its caption look from the English); null where there is none. */
export function promptFor(run: Run): string | null {
  const action = actionAt(run.world, run.progress, run.player);
  return action === null ? null : action.label;
}

/**
 * The goal line and where it points: nothing while the player is caught or has won. While a prompt is offered (`prompted`) the pin is
 * hidden, so its metres never sit over the prompt's text; the goal line stays.
 */
export function pointerFeed(run: Run, prompted = false): { title: string; detail: string; target: Point | null } {
  if (run.phase !== "walk") return { title: "", detail: "", target: null };
  return { title: goalLine(run.goal), detail: "", target: prompted ? null : run.destination };
}
