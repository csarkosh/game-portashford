/**
 * The looking count (the Ascent): seconds the player has looked at the monster, 0 to `GAZE.seconds`; at the top they are dead. It runs down at
 * the pace it ran up. Nearness inside `GAZE.near`, or the monster in view at any distance, is shown softly (`level`, at most 0.22) and never reaches the first stage of looking. Pure: no clock, no random.
 */
import { GAZE, STALK } from "./tiers.js";
import { figureShows, type DirectorTown, type DirectorView } from "./director.js";

/** Time constant (seconds) of the exponential ease of `near` and `seen`: slow, so the soft stage never steps. */
const SOFT_TAU = 1.3;
/** The most the shown level may rise per second: the hand-over from the soft stage to the looking stage ramps in over about 0.2 s. */
const SHOWN_RISE = 0.7;
/** The soft stage's ceiling, below the first stage of looking (0.35). */
const SOFT_MAX = 0.22;

const smooth = (u: number): number => { const c = Math.min(1, Math.max(0, u)); return c * c * (3 - 2 * c); };

export class Gaze {
  /** Seconds looked, 0 to `GAZE.seconds`. */
  count = 0;
  /** 0 to 1: how near the monster is inside `GAZE.near`, eased. */
  near = 0;
  /** 0 to 1: how much the monster in view counts at its distance (0 at `STALK.far`, 1 by half `GAZE.near`), eased. */
  seen = 0;
  /** The level shown: its target, risen to at no more than `SHOWN_RISE` a second (down it follows at once). */
  private shown = 0;

  /** One frame of `dt` seconds: `looking` is whether the monster is looked at; `gap` the metres to it, null when there is none; `inView` whether it is on screen (`seesIt`). */
  step(dt: number, looking: boolean, gap: number | null, inView: boolean): void {
    if (dt <= 0) return;
    const counts = looking && gap !== null && gap <= GAZE.range;
    this.count = Math.min(GAZE.seconds, Math.max(0, this.count + (counts ? dt : -dt)));
    const wantNear = gap === null ? 0 : Math.min(1, Math.max(0, 1 - gap / GAZE.near));
    const wantSeen = gap === null || !inView ? 0 : smooth((STALK.far - gap) / (STALK.far - GAZE.near / 2));
    const k = 1 - Math.exp(-dt / SOFT_TAU);
    this.near += (wantNear - this.near) * k;
    this.seen += (wantSeen - this.seen) * k;
    const s = this.stare;
    const target = Math.max(SOFT_MAX * Math.max(this.near, this.seen), s > 0 ? 0.35 + 0.65 * s : 0);
    this.shown = target <= this.shown ? target : Math.min(target, this.shown + SHOWN_RISE * dt);
  }

  reset(): void {
    this.count = 0;
    this.near = 0;
    this.seen = 0;
    this.shown = 0;
  }

  get stare(): number {
    return this.count / GAZE.seconds;
  }

  /** What the screen shows, 0 to 1. */
  get level(): number {
    return this.shown;
  }

  get dead(): boolean {
    return this.count >= GAZE.seconds;
  }
}

/** Whether the monster standing at (`x`, `y`, `z`) is looked at: in the frame shrunk by `GAZE.edge`, within `GAZE.range`, not hidden. */
export function looksAt(town: Pick<DirectorTown, "blocked">, view: DirectorView, x: number, y: number, z: number): boolean {
  return figureShows(town, view, x, y, z, false, GAZE.range, -GAZE.edge);
}

/** Whether the monster at (`x`, `y`, `z`) is on screen (the whole frame), not hidden, out to `STALK.far`, where the figure is still drawn. */
export function seesIt(town: Pick<DirectorTown, "blocked">, view: DirectorView, x: number, y: number, z: number): boolean {
  return figureShows(town, view, x, y, z, false, STALK.far, 0);
}
