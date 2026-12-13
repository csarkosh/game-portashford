// The only place a room actor's clip is chosen. Today the people's API takes two things for a body moved through its mind: the `walk` clip while it
// moves (played at the fixed `WAITER_PACE`, so `rate` is advisory until the clip API takes one) and the slot's own clip while it stands. Another workstream
// swaps better clips in under `clipOf`; nothing else in `room/` names a clip.
import type { Activity } from "../people.js";
import { WAITER_PACE } from "../peopleReact.js";

export type Job = "browse" | "queue" | "serve" | "chat" | "read" | "coffee" | "round" | "wait";

export type ActorLook = { moving: boolean; role: "shopper" | "staff"; speed: number; job: Job };

export type Clip = { name: string; rate: number; walkTo: boolean };

const SLOWEST = 1.0;
const FASTEST = 1.5;

/** The clip an actor plays: `walkTo` true means the walk clip through the mind; otherwise `name` is the slot's own clip. */
export function clipOf(look: ActorLook, slotActivity: Activity): Clip {
  if (look.moving) return { name: "walk", rate: Math.min(FASTEST, Math.max(SLOWEST, look.speed)) / WAITER_PACE, walkTo: true };
  return { name: slotActivity, rate: 1, walkTo: false };
}
