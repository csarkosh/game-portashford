import type { Point } from "../region.js";

// One step of walking: what the body is asked to do for a tick.
export type StepInput = { forward: number; strafe: number; yaw: number; sprint: boolean };

// The live hunt's walking and sprinting speeds (metres a second).
export const WALK_SPEED = 2.85;
export const SPRINT_SPEED = 5.6;
// The body's radius against walls, trunks and poles.
export const BODY_R = 0.29;
// The longest step of time one tick takes; a longer one counts as this.
export const MAX_DT = 0.25;

// Where one tick of walking would take the body, before walls and trunks have their say; `from` when there is no input.
export function stepTo(from: Point, input: StepInput, dt: number): Point {
  const { forward, strafe, yaw } = input;
  if (forward === 0 && strafe === 0) return { x: from.x, z: from.z };
  const norm = Math.max(1, Math.sqrt(forward * forward + strafe * strafe));
  const scale = (dt * (input.sprint ? SPRINT_SPEED : WALK_SPEED)) / norm;
  return {
    x: from.x + (strafe * Math.cos(yaw) + forward * Math.sin(yaw)) * scale,
    z: from.z + (forward * Math.cos(yaw) - strafe * Math.sin(yaw)) * scale,
  };
}

// The way the body faces after a step: along it when there is input, else as it was.
export function headingOf(input: StepInput, previous: number): number {
  if (input.forward === 0 && input.strafe === 0) return previous;
  return input.yaw + Math.atan2(input.strafe, input.forward);
}
