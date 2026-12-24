import type { Point } from "./hunt.js";

/** Metres from where the lock began at which a walker is out of the eye's reach (a walk is 5.25 m/s, a sprint 7: the time to cover it is the time it takes to lose it). */
export const ESCAPE = 10;
/** Seconds of unbroken sight that kill. */
export const LOCK_SECONDS = 2;
/** Seconds without sight after which the eye lets go. */
export const LOSE = 0.6;
/** Seconds "It lost you" is shown after the eye lets go. */
export const LOST_SHOW = 2;
const SUB = 0.1;

export type LockInput = {
  /** Where the player stands. */
  at: Point;
  /** The player is in a trial's red light, and may be hurt by it. */
  red: boolean;
  /** Where the live trial's eye looks from. */
  eye: Point;
  /** Something solid stands between the eye and the player. */
  covered: boolean;
  /** A lantern, the last stretch, or the eye put to rest: everything ends. */
  clear: boolean;
};

/**
 * The Ascent's red light as a lock: stepping into a trial's red makes its eye track the player. While the eye sees them the count rises by the
 * time; hidden it falls at half pace. At LOCK_SECONDS the player is dead. Pure: no clock, no random.
 */
export class EyeLock {
  locked = false;
  seeing = false;
  dead = false;
  /** Seconds seen, 0 to LOCK_SECONDS. */
  count = 0;
  /** Seconds left of "It lost you" after the lock ended. */
  lost = 0;
  readonly from: Point = { x: 0, z: 0 };
  readonly eye: Point = { x: 0, z: 0 };
  private unseen = 0;

  get stress(): number { return this.count / LOCK_SECONDS; }

  reset(): void {
    this.locked = this.seeing = this.dead = false;
    this.count = this.lost = this.unseen = 0;
  }

  step(dt: number, i: LockInput): void {
    if (!(dt > 0)) return;
    if (i.clear) { this.reset(); return; }
    if (this.dead) return;
    // A long step is taken in short ones, so no end of a lock and no death is jumped over.
    const n = Math.ceil(dt / SUB), h = dt / n;
    for (let k = 0; k < n && !this.dead; k++) this.sub(h, i);
  }

  private sub(dt: number, i: LockInput): void {
    if (i.red && !this.locked) {
      this.locked = true;
      this.lost = 0;
      this.unseen = 0;
      this.from.x = i.at.x; this.from.z = i.at.z;
    }
    if (this.locked) {
      this.eye.x = i.eye.x; this.eye.z = i.eye.z;
      const dx = i.at.x - this.from.x, dz = i.at.z - this.from.z;
      this.seeing = dx * dx + dz * dz < ESCAPE * ESCAPE && !i.covered;
      if (this.seeing) {
        this.unseen = 0;
        this.count += dt;
      } else {
        this.unseen += dt;
        this.count = Math.max(0, this.count - dt / 2);
        if (this.unseen >= LOSE - 1e-9) { this.locked = this.seeing = false; this.lost = LOST_SHOW; }
      }
    } else {
      this.seeing = false;
      this.count = Math.max(0, this.count - dt / 2);
      this.lost = Math.max(0, this.lost - dt);
    }
    if (this.count >= LOCK_SECONDS - 1e-9) { this.count = LOCK_SECONDS; this.dead = true; }
  }
}
