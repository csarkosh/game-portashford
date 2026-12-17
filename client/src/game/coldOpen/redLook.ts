/**
 * The red windows her first look turns to, as a person looks: shared by the opening (`coldWorld.ts`'s `openingFor`, `wake.ts`) and the
 * town's red windows (`coldWorld.ts`'s `sceneRedFor`). Pure.
 */

/** A red window: where it is, and whether it is in sight from where she stops (absent: taken as in sight). */
export type RedWindow = { x: number; y: number; z: number; seen?: boolean };

/**
 * The red windows her first look turns to as a person looks, lifting and turning slowly: in sight, `LOOK_NEAR` to `LOOK_FAR` metres from
 * her (the circle the town keeps red, `coldWorld.ts`), and no more than `LOOK_LIFT` radians over or under the level from her eye.
 */
export const LOOK_NEAR = 12;
export const LOOK_FAR = 70;
export const LOOK_LIFT = 0.35;
/** The circle about her stop in which the town keeps every red window lit in play (`sceneRedFor`), metres. */
export const RED_REACH = 60;
/** From the dock she wakes on, the farthest a red window is looked at or lit for her, metres: the town stands far from the pier's end. */
export const DOCK_RED_FAR = 260;

/** Whether a red window is one a person at `stop`, her eye at `eyeY`, looks at: in sight, `LOOK_NEAR` to `LOOK_FAR` off, within `LOOK_LIFT` of the level (`far` in place of `LOOK_FAR` where given). */
export function lookedAsAPerson(stop: { x: number; z: number }, eyeY: number, r: RedWindow, far: number = LOOK_FAR): boolean {
  const d = Math.hypot(r.x - stop.x, r.z - stop.z);
  return r.seen !== false && d >= LOOK_NEAR && d <= far && Math.abs(Math.atan2(r.y - eyeY, d)) <= LOOK_LIFT;
}
