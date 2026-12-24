/**
 * When a memory speaks, and how her own thoughts go round it (pure: no sound, no screen).
 *
 * - **Her own thought comes first and is never held.** The thought a lantern brings starts when the lantern is lit, as it did before memories
 *   had lines.
 * - **The memory's line starts as her thought is about to end:** `OVERLAP` seconds before her last sound (a small overlap), or at once if no
 *   thought of hers is under way when the memory is ready to speak (it has begun to show and has reached its `at`). Never before.
 * - **A memory says its line once** (`MEMORY_LINES`), while it is still playing. A memory already over when it is first seen here (a retry
 *   after a death, a partner who joined later) says nothing.
 * - **She does not talk over it.** From the moment its line starts until `AFTER` seconds after it ends, none of her thoughts start (`holds`).
 */
import { MEMORIES, MEMORY_LINES, toWorldInto } from "./memories.js";

/** The quiet after a memory's line before another thought of hers may start, seconds. */
export const AFTER = 0.5;
/** A memory's line starts this long before her thought's last sound (s). */
export const OVERLAP = 0.6;
/** A line's caption stands this long past its last sound, as her thoughts' do (s). */
export const LINGER = 0.16;

export type MemoryScene = { readonly index: number; readonly x: number; readonly z: number; readonly yaw: number; readonly t: number };

export class MemoryVoice {
  private readonly said: boolean[] = [];
  private end = -Infinity;
  /** The lantern whose memory is speaking and its cue, or -1. */
  index = -1;
  cue = -1;
  /** Where the line under way is heard from, in the world. */
  readonly from = { x: 0, z: 0 };

  /**
   * One played frame. `clock` is the played seconds; `left` the seconds of sound her own thought has still to come (negative when none is under
   * way); `stop` cuts what is under way (the walk is frozen or over); `seconds` gives a cue's length. Answers true on the frame a line starts.
   */
  step(scenes: readonly MemoryScene[] | undefined, clock: number, left: number, stop: boolean, seconds: (cue: number) => number): boolean {
    if (this.index >= 0 && (stop || clock >= this.end)) this.index = this.cue = -1;
    if (stop || !scenes) return false;
    for (const s of scenes) {
      const line = MEMORY_LINES[s.index], memory = MEMORIES[s.index];
      if (!line || !memory || this.said[s.index]) continue;
      if (s.t >= memory.seconds) { this.said[s.index] = true; continue; }
      if (this.index >= 0 || s.t < Math.max(0, line.at) || left > OVERLAP) continue;
      this.said[s.index] = true;
      this.index = s.index;
      this.cue = line.cue;
      this.end = clock + seconds(line.cue) + LINGER;
      toWorldInto(s, line.x, line.z, this.from);
      return true;
    }
    return false;
  }

  /** Whether her own thoughts wait: a memory is speaking, or one ended under `AFTER` ago. */
  holds(clock: number): boolean {
    return this.index >= 0 || clock < this.end + AFTER;
  }
}
