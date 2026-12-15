// The only place a room actor's clip is chosen. The people's API plays the `walk` clip while a body moves, at the rate its ground speed asks (`Nudge.pace`, `peopleParts.ts`), and a standing clip chosen by name each frame while it
// stands (`Nudge.stand`, faded as clips are): so what a body does with its hands is a function of what it is doing and how long it has been at it, not one clip for the whole visit. Nothing else in `room/` names a clip.
//
// What stands do (a clip is held 3 to 8 s, from a per-person phase so no two are in step):
// - at a shelf, browse and look in turn; in the line, wait, idle, arms and phone; at the till being served, till then cup or call; a regular at the counter, lean and talk; at the coffee table, drink and cup; at the board, look;
// - a person spoken to, or speaking, talks and listens (`speaking`);
// - the rounds-staff wipes and folds where it works, and serves at the till.
import type { Activity } from "../people.js";
import { WAITER_PACE } from "../peopleReact.js";
import { hashN } from "../groundNoise.js";

export type Job = "browse" | "queue" | "serve" | "chat" | "read" | "coffee" | "round" | "wait";

export type ActorLook = {
  moving: boolean; role: "shopper" | "staff"; speed: number; job: Job;
  /** What the body is doing (`ActorState`), the seconds it has been at it, and a number of the person's own (s) that puts them out of step with the next; all left out: the first clip of the job's list, held. */
  state?: string; since?: number; phase?: number;
  /** Talking to the detective, or listening to their answer. */
  speaking?: "talk" | "listen";
};

export type Clip = { name: string; rate: number; walkTo: boolean };

const SLOWEST = 1.0;
const FASTEST = 1.5;

/** The longest and shortest a standing clip is held (s): a block of `BLOCK_S` is cut in two between these. */
export const HOLD_LEAST = 3;
export const HOLD_MOST = 8;
const BLOCK_S = HOLD_MOST;

/** The clips each thing a standing body does goes through. */
export const SHELF_CLIPS: readonly string[] = ["browse", "look"];
export const LINE_CLIPS: readonly string[] = ["wait", "idle", "arms", "phone"];
export const COFFEE_CLIPS: readonly string[] = ["drink", "cup"];
export const COUNTER_CLIPS: readonly string[] = ["lean", "talk"];
export const STAFF_CLIPS: readonly string[] = ["wipe", "fold"];
/** What a body does after the till has taken its payment: with a cup in the hand, or a phone to the ear. */
export const PAID_CLIPS: readonly string[] = ["cup", "call"];

/**
 * The clip of `list` a body is at `t` seconds in, a block of `BLOCK_S` cut (HOLD_LEAST to HOLD_MOST - HOLD_LEAST in) into two stretches, each of the next clip: each is held `HOLD_LEAST` to `HOLD_MOST - HOLD_LEAST` s. `who` is the person's own number.
 */
export function held(list: readonly string[], t: number, who: number): string {
  const u = Math.max(0, t);
  const block = Math.floor(u / BLOCK_S);
  const at = u - block * BLOCK_S;
  const cut = HOLD_LEAST + (HOLD_MOST - 2 * HOLD_LEAST) * hashN(who, block, 1, 211);
  const part = at < cut ? 0 : 1;
  // The stretches go through the list by a step of the person's own, so no clip follows itself (a step is never a multiple of the list's length).
  const n = list.length;
  const steps: number[] = [];
  for (let k = 1; k < n; k++) if (gcd(k, n) === 1) steps.push(k);
  const step = steps.length === 0 ? 0 : (steps[Math.floor(hashN(who, 0, 9, 211) * steps.length) % steps.length] as number);
  const base = Math.floor(hashN(who, 0, 8, 211) * n);
  return list[(base + (2 * block + part) * step) % n] as string;
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** The standing clip of a body doing `look.job` in `look.state`, or null where it is to be the slot's own. */
function standingOf(look: ActorLook): string | null {
  const who = Math.floor((look.phase ?? 0) * 1000);
  const t = (look.since ?? 0) + (look.phase ?? 0);
  if (look.role === "staff") return look.job === "serve" ? "till" : held(STAFF_CLIPS, t, who);
  switch (look.job) {
    case "browse": return held(SHELF_CLIPS, t, who);
    case "read": return "look";
    case "coffee": return held(COFFEE_CLIPS, t, who);
    case "chat": return held(COUNTER_CLIPS, t, who);
    case "queue":
      // (Served at the till: its payment's pose, then, when the money has changed hands, what it does while it waits to be done.)
      if (look.state === "served") return (look.since ?? 0) < HOLD_LEAST ? "till" : held(PAID_CLIPS, t, who);
      return held(LINE_CLIPS, t, who);
    default: return null;
  }
}

/**
 * The clip an actor plays: `walkTo` true means the walk clip, at the pace the body goes (the people's side sets the rate; `rate` is the old advisory number, speed held to 1.0 to 1.5 over the pace); otherwise `name` is the
 * standing clip for what it is doing, `slotActivity` (the slot's own clip) where nothing says.
 */
export function clipOf(look: ActorLook, slotActivity: Activity): Clip {
  if (look.moving) return { name: "walk", rate: Math.min(FASTEST, Math.max(SLOWEST, look.speed)) / WAITER_PACE, walkTo: true };
  if (look.speaking !== undefined) return { name: look.speaking, rate: 1, walkTo: false };
  return { name: standingOf(look) ?? slotActivity, rate: 1, walkTo: false };
}
