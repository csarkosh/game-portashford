/* The Ascent's red light as a heartbeat: the pure rule of the beat the red picture and the thump share (see `lockLook.ts` for the drawing).
   The phase counts beats and is integrated from the rate every frame, so a change of rate never makes it jump. No clock, no randomness. */

/** Beats a minute at the lock's start and at death. */
export const BEAT_SLOW = 60;
export const BEAT_FAST = 170;
/** Where the second beat (the dub) falls in a period, and how strong it is against the first. */
export const DUB_AT = .28;
export const DUB_STRENGTH = .6;
/** How long the look takes to go once the lock has drained to nothing (s), and to come up. */
export const FADE_OUT = .4;
export const FADE_IN = .12;

/** Beats a minute for a stress 0..1. */
export function beatRate(stress: number): number {
  const s = Math.max(0, Math.min(1, stress));
  return BEAT_SLOW + (BEAT_FAST - BEAT_SLOW) * s;
}

const ATTACK = .03;
const DECAY = .1;
const envelope = (x: number): number => x < 0 ? 0 : x < ATTACK ? (x / ATTACK) ** 2 * (3 - 2 * x / ATTACK) : Math.exp(-(x - ATTACK) / DECAY);

/** The swell 0..1 at a phase (in beats): the lub at the start, the weaker dub 0.28 of a period later. Reduced flashing gets none. */
export function beatSwell(phase: number, calm: boolean): number {
  if (calm) return 0;
  const p = phase - Math.floor(phase);
  return Math.max(envelope(p), DUB_STRENGTH * envelope(p - DUB_AT));
}

/** The peaks of the two beats, as a phase. */
export const LUB_PEAK = ATTACK;
export const DUB_PEAK = DUB_AT + ATTACK;

/** One lock's beat, advanced each frame; `lub` and `dub` say a beat has just begun (for the sound). */
export class LockBeat {
  phase = 0;
  swell = 0;
  /** 0..1: how much of the frame is shown (the fade the last of it leaves by). */
  level = 0;
  lub = false;
  dub = false;

  step(stress: number, dt: number, calm: boolean): void {
    this.lub = this.dub = false;
    if (!(dt > 0)) return;
    const on = stress > 0;
    this.level = on ? Math.min(1, this.level + dt / FADE_IN) : Math.max(0, this.level - dt / FADE_OUT);
    if (!on && this.level <= 0) { this.phase = 0; this.swell = 0; return; }
    const before = this.phase;
    this.phase += beatRate(stress) / 60 * dt;
    if (Math.floor(this.phase) > Math.floor(before)) this.lub = true;
    const a = before - Math.floor(before), b = this.phase - Math.floor(this.phase);
    if (this.lub ? (a < DUB_AT || b >= DUB_AT) : (a < DUB_AT && b >= DUB_AT)) this.dub = true;
    this.swell = beatSwell(this.phase, calm);
  }
}

/** The old halo's opacity for a walk that is not won: in the Ascent only the black fog's vignette (fog above .1) shows it, never the red of the monster's nearness; the main game's is `tension` as ever. */
export const haloOpacity = (night: boolean, fog: number, tension: number): number => night && fog <= .1 ? 0 : tension;
