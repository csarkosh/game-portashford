/**
 * When a forest cabin's shut door opens by itself, and how far it has turned: the door's own state, kept apart from the lights' (`lightTrip.ts`, whose ring of 512 keys it shares nothing with, so a cabin's door and its light, which are
 * named by neighbouring keys, never meet). Pure of the renderer: the picture's leaf (`doorLeaves.ts`) and the creak (`placeSound.ts`) both read the one state asked here (`doorParts.ts`), so they cannot disagree.
 *
 * - **Trips.** A door that is shut opens once the eye is within `DOOR_TRIP` (4.5 m, in plan, of the middle of the doorway). It then stays open while the eye is near, and is shut again, unseen, once the eye is beyond `DOOR_BACK` (200 m,
 *   the distance at which the light comes back). A door first met with the eye already inside the trip opens then.
 * - **A door not asked about is shut.** A key not asked for `DOOR_STALE_S` is shut when next asked (a teleport, or a page that was hidden, must not leave a door standing open that nobody saw open).
 * - **The turn.** From the moment it trips, the leaf turns over `DOOR_SWING_S` (2.2 s) from shut to the whole way, eased (slow start, slow end: smoothstep), a share from 0 to 1 of `DOOR_OPEN` (80 degrees). The clock is monotonic and the caller's, in seconds.
 * - **The creak** is owed once, when the door trips, and is taken by whoever plays it (`doorCreaked`); a creak not taken within `CREAK_WINDOW_S` of the trip is let go (the audio was not unlocked, or the sound is not there).
 *
 * The state is a few numbers a key in typed arrays, held to `DOORS_HELD` keys, the oldest dropped (a dropped key is met afresh: shut unless the eye is inside the trip). Asking about a key already held allocates nothing; a key's first
 * meeting does (a map entry), out of line (`meet`). The ask is a record, `DoorAsk`, written in place and read in place: a fraction passed to a function that is not inlined is boxed anew.
 */

/** The distance, metres in plan from the eye to the middle of the doorway, inside which a shut door opens, and beyond which an open one is shut again. */
export const DOOR_TRIP = 4.5;
export const DOOR_BACK = 200;
/** Seconds from shut to the whole way, and the angle the leaf opens to at the most (80 degrees, in radians). */
export const DOOR_SWING_S = 2.2;
export const DOOR_OPEN = (80 * Math.PI) / 180;
/** At most this many doors stand open at once: a further one is held shut (the nearest cabins of a forest are 15 m or more apart, so it is a bound and not a rule a player meets). */
export const DOORS_MOST = 3;
/** The most keys held. */
export const DOORS_HELD = 512;
/** Seconds a key may go unasked before an open door is taken to have been left (shut), and how long a trip's creak is owed. */
export const DOOR_STALE_S = 4;
export const CREAK_WINDOW_S = 0.6;

/** One ask of a door, and its answer: set `key`, `d` (the eye's distance in plan to the middle of the doorway), `now` (seconds, monotonic) and `allow` (whether this door may open now), call `doorStep`, read the rest. */
export type DoorAsk = {
  key: number;
  d: number;
  now: number;
  allow: boolean;
  /** The answer: whether the door is open, the eased share of its turn (0 to 1), whether its creak is owed, and when (`now`'s clock) it tripped. */
  open: boolean;
  share: number;
  owed: boolean;
  at: number;
};

/** A new ask. */
export function newDoorAsk(): DoorAsk {
  return { key: 0, d: 0, now: 0, allow: true, open: false, share: 0, owed: false, at: 0 };
}

const SLOT = new Map<number, number>();
const KEYS = new Float64Array(DOORS_HELD);
const OPEN = new Uint8Array(DOORS_HELD);
const OWED = new Uint8Array(DOORS_HELD);
const AT = new Float64Array(DOORS_HELD);
const SEEN = new Float64Array(DOORS_HELD);
/** How many slots are in use, and the slot to give up next once all are. */
const FILL = new Int32Array(2);

/** Out of line: the slot of a key met for the first time (the oldest key's, once all are used). Allocates (a map entry). */
function meet(key: number, now: number): number {
  let slot = FILL[0] as number;
  if (slot < DOORS_HELD) FILL[0] = slot + 1;
  else {
    slot = FILL[1] as number;
    SLOT.delete(KEYS[slot] as number);
    FILL[1] = (slot + 1) % DOORS_HELD;
  }
  KEYS[slot] = key;
  OPEN[slot] = 0;
  OWED[slot] = 0;
  AT[slot] = now;
  SEEN[slot] = now;
  SLOT.set(key, slot);
  return slot;
}

/**
 * Asks about a door: moves its state by the distance given (shut inside nothing, open once `d < DOOR_TRIP` where `allow`, shut again once `d > DOOR_BACK`) and answers in `a`. Asking a second time in a frame, from the picture and the sound
 * or in any order, is safe: the state moves only by the distance and the clock, so the same eye reaches the same state. Allocates nothing for a key held.
 */
export function doorStep(a: DoorAsk): boolean {
  const key = a.key;
  const now = a.now;
  let slot = SLOT.get(key);
  if (slot === undefined) slot = meet(key, now);
  else if (OPEN[slot] === 1 && now - (SEEN[slot] as number) > DOOR_STALE_S) {
    OPEN[slot] = 0;
    OWED[slot] = 0;
  }
  SEEN[slot] = now;
  if (OPEN[slot] === 1) {
    if (a.d > DOOR_BACK) {
      OPEN[slot] = 0;
      OWED[slot] = 0;
    }
  } else if (a.allow && a.d < DOOR_TRIP) {
    OPEN[slot] = 1;
    OWED[slot] = 1;
    AT[slot] = now;
  }
  if (OPEN[slot] === 0) {
    a.open = false;
    a.share = 0;
    a.owed = false;
    a.at = 0;
    return false;
  }
  const since = now - (AT[slot] as number);
  let t = since / DOOR_SWING_S;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  a.open = true;
  a.share = t * t * (3 - 2 * t);
  a.at = AT[slot] as number;
  if (OWED[slot] === 1 && since > CREAK_WINDOW_S) OWED[slot] = 0;
  a.owed = OWED[slot] === 1;
  return true;
}

/** Takes the creak that is owed for a door (so that it is played once). */
export function doorCreaked(key: number): void {
  const slot = SLOT.get(key);
  if (slot !== undefined) OWED[slot] = 0;
}

/** The eased share of a door's turn at `now`, 0 to 1, from the state as it stands (0 for a key never met or a door shut): for a test or a tool; a frame asks with `doorStep`. */
export function doorTurn(key: number, now: number): number {
  const slot = SLOT.get(key);
  if (slot === undefined || OPEN[slot] === 0) return 0;
  let t = (now - (AT[slot] as number)) / DOOR_SWING_S;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return t * t * (3 - 2 * t);
}

/** Whether a door stands open, from the state as it stands. */
export function doorIsOpen(key: number): boolean {
  const slot = SLOT.get(key);
  return slot !== undefined && OPEN[slot] === 1;
}

/** Forgets every key (a test's, and a new session's). */
export function resetDoors(): void {
  SLOT.clear();
  OPEN.fill(0);
  OWED.fill(0);
  FILL[0] = 0;
  FILL[1] = 0;
}

/** How many keys are held, for a test. */
export function doorsHeld(): number {
  return SLOT.size;
}
