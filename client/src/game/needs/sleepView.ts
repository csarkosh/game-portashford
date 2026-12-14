/**
 * The sleeper's eye, on the screen only: the camera's way from the player's own eye down to sitting on the bed and back onto it, looking up. The needs' half writes
 * `SLEEP_VIEW` each frame (`needsSide.ts`, from `sleepScene.ts`'s weight and the bed's spot) and the town's `shot` puts the eye there (`townParts.ts`), last of all.
 */

/** `k` is how far along the way (0 the player's own eye, 0.5 sitting, 1 on the back); the rest is the bed: its middle on the floor, and the way its foot points. */
export const SLEEP_VIEW = { k: 0, x: 0, y: 0, z: 0, fx: 0, fz: 1 };

/** The eye's height over the floor, sitting on the bed and lying on it (m), and how far toward the head the lying eye is from the bed's middle. */
const SIT_EYE = 1.32, LIE_EYE = 0.84, HEAD = 0.75;
/** The pitch sitting (a little down) and lying (up at the ceiling; negative is up). */
const SIT_PITCH = 0.1;
export const LIE_PITCH = -1.35;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
/** From one heading toward another, the short way round. */
const turn = (a: number, b: number, k: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export type Pose = { x: number; y: number; z: number; yaw: number; pitch: number; roll: number };

/** Puts `pose` (the player's own eye) `SLEEP_VIEW.k` of the way to the bed, in place. */
export function sleepPose(pose: Pose): void {
  const v = SLEEP_VIEW;
  if (v.k <= 0) return;
  const foot = Math.atan2(v.fx, v.fz);
  // The first half: down to sitting on the bed's middle, turning to face its foot.
  const sit = Math.min(1, v.k * 2);
  pose.x = lerp(pose.x, v.x, sit);
  pose.y = lerp(pose.y, v.y + SIT_EYE, sit);
  pose.z = lerp(pose.z, v.z, sit);
  pose.yaw = turn(pose.yaw, foot, sit);
  pose.pitch = lerp(pose.pitch, SIT_PITCH, sit);
  pose.roll = lerp(pose.roll, 0, sit);
  // The second: the head goes back to the pillow and the eyes to the ceiling.
  const lie = Math.max(0, v.k * 2 - 1);
  if (lie === 0) return;
  pose.x -= v.fx * HEAD * lie;
  pose.z -= v.fz * HEAD * lie;
  pose.y = lerp(pose.y, v.y + LIE_EYE, lie);
  pose.pitch = lerp(pose.pitch, LIE_PITCH, lie);
}
