/**
 * When a forest light is put out: it goes out once the eye comes within its trip distance, and is lit again only once the eye is beyond its back distance (a gap between the two, so that it does not flicker at the boundary). A light never
 * met before is lit unless the eye is already inside the trip distance, so that a game begun near a lit place never shows it lit. Pure of the renderer (the stream asks it: `placeParts.ts`).
 *
 * The state is one number a key (1 out, 0 lit) in a map held to `LIGHTS_MOST` keys, the oldest dropped (a dropped key is met afresh: lit unless the eye is inside the trip). Asking about a key already held allocates nothing; a key's
 * first meeting does (a map entry).
 */

/** The most keys held. */
export const LIGHTS_MOST = 512;

const STATE = new Map<number, number>();
/** The keys held, oldest first from `head`. */
const RING: number[] = [];
let head = 0;

/**
 * Whether light `key` is out, given the eye's distance to it in plan, `d`. Out once the eye is within `trip` (strictly inside); lit again only once it is beyond `back` (strictly). A key never met is lit unless `d` is inside `trip`.
 */
export function lightOut(key: number, d: number, trip: number, back: number): boolean {
  const held = STATE.get(key);
  if (held === undefined) {
    const out = d < trip ? 1 : 0;
    if (RING.length < LIGHTS_MOST) RING.push(key);
    else {
      STATE.delete(RING[head] as number);
      RING[head] = key;
      head = (head + 1) % LIGHTS_MOST;
    }
    STATE.set(key, out);
    return out === 1;
  }
  if (held === 1) {
    if (d > back) {
      STATE.set(key, 0);
      return false;
    }
    return true;
  }
  if (d < trip) {
    STATE.set(key, 1);
    return true;
  }
  return false;
}

/** Forgets every key (a test's, and a new session's). */
export function resetLights(): void {
  STATE.clear();
  RING.length = 0;
  head = 0;
}

/** How many keys are held, for a test. */
export function lightsHeld(): number {
  return STATE.size;
}
