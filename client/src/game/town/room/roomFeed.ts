// What the room's people read each frame and cannot get from the hook they are called from: the local player and the hour of day. `peopleTemper.stepTemper`
// writes the player and `peopleReact.stepReact` the clock; `roomLife.ts` reads both. One mutable object, so a frame allocates nothing.
import type { ReactPlayer } from "../peopleReact.js";

export type FeedPlayer = { x: number; y: number; z: number; vx: number; vz: number; onFoot: boolean };

const HELD: FeedPlayer = { x: 0, y: 0, z: 0, vx: 0, vz: 0, onFoot: false };

/**
 * `fx`, `fz`: the way the player faces, as a unit vector in plan, or (0, 0) while it is not known. The people's hook is given the player's pose and no camera, so this is the last direction they moved in at a walking pace
 * (over `FACING_MIN` m/s); a player who stands keeps the way they last went. (The torch's aim, `peopleDazzle.ts`, is the camera's own and would be the true source.)
 */
export const ROOM_FEED: { hour: number; dt: number; player: FeedPlayer | null; fx: number; fz: number; /** How many times the clock has been set: 0 until the people have had a frame (the hour is not known before). */ clocks: number } = { hour: 0, dt: 0, player: null, fx: 0, fz: 0, clocks: 0 };
const FACING_MIN = 0.3;

/** Records the local player (or null when there is none) into the feed's one record. */
export function setFeedPlayer(p: ReactPlayer | null): void {
  if (p === null) {
    ROOM_FEED.player = null;
    return;
  }
  HELD.x = p.x;
  HELD.y = p.y;
  HELD.z = p.z;
  HELD.vx = p.vx;
  HELD.vz = p.vz;
  HELD.onFoot = p.onFoot;
  const v = Math.sqrt(p.vx * p.vx + p.vz * p.vz);
  if (v > FACING_MIN) {
    ROOM_FEED.fx = p.vx / v;
    ROOM_FEED.fz = p.vz / v;
  }
  ROOM_FEED.player = HELD;
}

/** Records the hour of day and the frame's clamped step. */
export function setFeedClock(hour: number, dt: number): void {
  ROOM_FEED.hour = hour;
  ROOM_FEED.dt = dt;
  ROOM_FEED.clocks++;
}
