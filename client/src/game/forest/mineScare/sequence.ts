/**
 * The mine's scare as a machine stepped by elapsed seconds (never by frames, so a slow frame rate still passes through every phase). The creature comes and goes only by the lamps failing: they flicker and go to a dim dark, and when they come back it stands under a lit lamp far off (FAR),
 * where it waits until the player comes near; the lamps fail again and it stands under the next lamp nearer (NEAR); a last failing ends in full silence and the lamps slam back with it in front of the player (HIT, 16 frames at 30 a second, with the jump scare); one more failing and it is gone.
 * What the machine says is the lamps' master level now, which figure stands, whether the sound is in full silence, and the cues of the sound. The figure only ever changes while the level is at `DIM`.
 *
 * Nothing here allocates after the machine is made: the curves are written into one array made once. The random is an integer hash of the seed and the number of the run, so each run differs and the same seed gives the same run.
 */
import { DIM, FAIL_HZ, calmFailing, drawFailing, drawReturn } from "./failing.js";

export const IDLE = 0;
export const FAIL1 = 1;
export const FAR = 2;
export const FAIL2 = 3;
export const NEAR = 4;
export const FAIL3 = 5;
export const HIT = 6;
export const FAIL4 = 7;
export const GONE = 8;

/** The figures: none, the far place, the nearer place, the hit's. */
export const FIGURE_NONE = 0;
export const FIGURE_FAR = 1;
export const FIGURE_NEAR = 2;
export const FIGURE_HIT = 3;

/** The cues: the creature's creak (on entering FAR and NEAR), the zip (the rise cut off before the silence), the sting (the hit). */
export const CUE_NONE = 0;
export const CUE_CREAK = 1;
export const CUE_ZIP = 2;
export const CUE_STING = 3;

/** Metres from the figure at which the player's coming near ends FAR, and NEAR. */
export const TRIGGER_FAR = 8;
export const TRIGGER_NEAR = 5;
/** Seconds FAR and NEAR wait at the longest. */
export const FAR_WAIT = 25;
export const NEAR_WAIT = 1.2;
/** Seconds the dark is held between a failing and the lamps' return. */
export const HOLD = 0.5;
/** Seconds the full silence lasts at the end of FAIL3, and before it the zip. */
export const SILENCE = 0.45;
export const ZIP_LEAD = 0.32;
/** The hit's length: 16 frames at 30 a second. */
export const HIT_SECONDS = 16 / 30;
/** Seconds GONE lasts before the machine is idle again. */
export const GONE_SECONDS = 0.25;

/** Frames the failings are drawn with, most, for FAIL1, FAIL2, FAIL3 and FAIL4. */
const MOST = [0, 45, 0, 58, 0, 60, 0, 29, 0];

const HOLD_FRAMES = Math.round(HOLD * FAIL_HZ);
const SILENCE_FRAMES = Math.round(SILENCE * FAIL_HZ);
const CALM_RISE = 24;

export class Sequence {
  /** Which phase the machine is in. */
  phase = IDLE;
  /** The numbers `advance` reads: the seconds to move on by, the player's distance from the figure in metres. */
  readonly io = new Float64Array(2);
  private readonly seed: number;
  private readonly calm: boolean;
  private runCount = 0;
  private t = 0;
  private fig = FIGURE_NONE;
  private cueMask = 0;
  private cueLast = CUE_NONE;
  /** The level curve of the failing phase under way: the failing, the hold at DIM, the return; `total` frames in all, the dark from `holdFrom`. */
  private readonly lv = new Float32Array(256);
  private total = 0;
  private holdFrom = 0;
  private figDone = false;
  private zipDone = false;
  private silenceAt = 0;

  constructor(seed: number, calm: boolean) {
    this.seed = seed | 0;
    this.calm = calm;
  }

  /** Begins a run, if the machine is idle. */
  start(): void {
    if (this.phase !== IDLE) return;
    this.runCount++;
    this.enter(FAIL1);
  }

  /** Back to idle from any phase: the lamps whole, no figure. */
  reset(): void {
    this.phase = IDLE;
    this.t = 0;
    this.fig = FIGURE_NONE;
    this.cueMask = 0;
    this.cueLast = CUE_NONE;
  }

  /** The lamps' master level now, 0 to 1: `DIM` in the darks. */
  level(): number {
    return this.levelMilli() / 1000;
  }

  /** The same level in thousandths, a whole number: what a frame's loop calls, since a fraction returned from a function that is not inlined is boxed on the heap and a whole number this small is not. */
  levelMilli(): number {
    const p = this.phase;
    if (p === FAIL1 || p === FAIL2 || p === FAIL3 || p === FAIL4) {
      const i = Math.floor(this.t * FAIL_HZ);
      return i < this.total ? Math.round((this.lv[i] as number) * 1000) : 1000;
    }
    return 1000;
  }

  /** How many runs have been started on this machine. */
  runs(): number {
    return this.runCount;
  }

  /** Which figure stands: 0 none, 1 far, 2 nearer, 3 the hit's. */
  figure(): number {
    return this.fig;
  }

  /** Whether the sound is in full silence: the last 0.45 s of FAIL3 and the first frames of HIT. */
  silent(): boolean {
    if (this.phase === FAIL3) return this.t >= this.silenceAt;
    return this.phase === HIT && this.t < 1 / 30;
  }

  /** The cue fired in the last step (the last one, if a long step fired several): 0 none, 1 creak, 2 zip, 3 sting. */
  cue(): number {
    return this.cueLast;
  }

  /** Every cue fired in the last step, as a mask: bit `n` for cue `n`. */
  cues(): number {
    return this.cueMask;
  }

  /** Moves the machine on by `dt` seconds. `playerToFigure` is the distance in metres from the player to where the figure stands (or will). A frame's loop writes the two into `io` and calls `advance`, which boxes nothing. */
  step(dt: number, playerToFigure: number): void {
    this.io[0] = dt;
    this.io[1] = playerToFigure;
    this.advance();
  }

  /** `step` with its two numbers read from `io`: the seconds, then the metres. */
  advance(): void {
    const dt = this.io[0] as number;
    const playerToFigure = this.io[1] as number;
    this.cueMask = 0;
    this.cueLast = CUE_NONE;
    if (this.phase === IDLE) return;
    this.t += dt;
    for (let guard = 0; guard < 12; guard++) {
      this.events();
      const p = this.phase;
      if (p === FAR) {
        if (playerToFigure < TRIGGER_FAR || this.t >= FAR_WAIT) this.enter(FAIL2);
        else break;
      } else if (p === NEAR) {
        if (playerToFigure < TRIGGER_NEAR || this.t >= NEAR_WAIT) this.enter(FAIL3);
        else break;
      } else if (p === HIT) {
        if (this.t >= HIT_SECONDS) this.enter(FAIL4, this.t - HIT_SECONDS);
        else break;
      } else if (p === GONE) {
        if (this.t >= GONE_SECONDS) {
          this.phase = IDLE;
          this.t = 0;
        }
        break;
      } else {
        // A failing: over when its last frame has been played.
        const end = this.total / FAIL_HZ;
        if (this.t < end) break;
        const carry = this.t - end;
        if (p === FAIL1) this.enter(FAR);
        else if (p === FAIL2) this.enter(NEAR);
        else if (p === FAIL3) this.enter(HIT);
        else this.enter(GONE, carry);
        // The waits count from the moment they are entered, the rest carry the step's remainder.
        if (this.phase === GONE) continue;
        if (this.phase === HIT) this.t = carry;
      }
    }
  }

  /** What happens at a time inside a phase: the figure's change in the dark, the zip. */
  private events(): void {
    const p = this.phase;
    if (p !== FAIL1 && p !== FAIL2 && p !== FAIL3 && p !== FAIL4) return;
    const i = Math.floor(this.t * FAIL_HZ);
    if (p === FAIL3 && !this.zipDone && this.t >= this.silenceAt - ZIP_LEAD) {
      this.zipDone = true;
      this.fire(CUE_ZIP);
    }
    if (!this.figDone && i >= (p === FAIL3 ? this.total - SILENCE_FRAMES : this.holdFrom)) {
      this.figDone = true;
      this.fig = p === FAIL1 ? FIGURE_FAR : p === FAIL2 ? FIGURE_NEAR : p === FAIL3 ? FIGURE_HIT : FIGURE_NONE;
    }
  }

  private fire(cue: number): void {
    this.cueMask |= 1 << cue;
    this.cueLast = cue;
  }

  /** Enters a phase with `carry` seconds already gone in it. */
  private enter(phase: number, carry = 0): void {
    this.phase = phase;
    this.t = carry;
    this.figDone = false;
    this.zipDone = false;
    if (phase === FAR || phase === NEAR) this.fire(CUE_CREAK);
    else if (phase === HIT) this.fire(CUE_STING);
    else if (phase === FAIL1 || phase === FAIL2 || phase === FAIL3 || phase === FAIL4) this.draw(phase);
    else if (phase === GONE) this.fig = FIGURE_NONE;
  }

  /** Draws a failing phase's curve into `lv`. */
  private draw(phase: number): void {
    const seed = Math.imul(this.seed, 8) + this.runCount * 1000003 + phase;
    const most = MOST[phase] as number;
    const lv = this.lv;
    let n = this.calm ? calmFailing(most, lv) : drawFailing(seed, most, lv);
    this.holdFrom = n;
    if (phase === FAIL3) {
      // The silence: the last 0.45 s at the dark, the lamps slam back at once after it.
      const pad = SILENCE_FRAMES - 12;
      for (let k = 0; k < pad; k++) lv[n + k] = DIM;
      n += pad;
      this.silenceAt = (n - SILENCE_FRAMES) / FAIL_HZ;
    } else {
      for (let k = 0; k < HOLD_FRAMES; k++) lv[n + k] = DIM;
      n += HOLD_FRAMES;
      if (this.calm) {
        for (let k = 0; k < CALM_RISE; k++) {
          const x = (k + 1) / CALM_RISE;
          lv[n + k] = DIM + (1 - DIM) * (x * x * (3 - 2 * x));
        }
        n += CALM_RISE;
      } else {
        n += drawReturn(seed, lv, n);
      }
    }
    this.total = n;
  }
}

/** A machine for one visit to a mine: `seed` makes its runs different from another's; `calm` is the reduced-motion version (one smooth fall and rise, no flicker). */
export function createSequence(seed: number, calm: boolean): Sequence {
  return new Sequence(seed, calm);
}
