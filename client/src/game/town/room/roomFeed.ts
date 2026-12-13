// What the room's people read each frame and cannot get from the hook they are called from: the local player and the hour of day. `peopleTemper.stepTemper`
// writes the player and `peopleReact.stepReact` the clock; `roomLife.ts` reads both. One mutable object, so a frame allocates nothing.
import type { ReactPlayer } from "../peopleReact.js";

export type FeedPlayer = { x: number; y: number; z: number; vx: number; vz: number; onFoot: boolean };

const HELD: FeedPlayer = { x: 0, y: 0, z: 0, vx: 0, vz: 0, onFoot: false };

export const ROOM_FEED: { hour: number; dt: number; player: FeedPlayer | null } = { hour: 0, dt: 0, player: null };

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
  ROOM_FEED.player = HELD;
}

/** Records the hour of day and the frame's clamped step. */
export function setFeedClock(hour: number, dt: number): void {
  ROOM_FEED.hour = hour;
  ROOM_FEED.dt = dt;
}
