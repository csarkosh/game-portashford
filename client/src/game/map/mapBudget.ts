/**
 * The map's background work shares one budget a frame. Whatever the map makes beforehand (a coast chunk, a village's layer, the street graph's slices, a tile's paths, the road distance tables, the phone, the route to a destination) is made in units, and a frame does units
 * until `FRAME_BUDGET_MS` have passed since it began, then stops: so a frame never spends more than the budget and one unit of work. A unit is itself held to time where it can be (`COAST_STEP_MS`: a step of a chunk or a village runs until that long has passed, the sample count
 * being a ceiling), because near the town one sample of the ground is costly and a count is the wrong limit. The clock is the page's (`performance.now`) and a test's fake.
 */

/** What a frame's background work may spend in all, milliseconds. */
export const FRAME_BUDGET_MS = 1.0;
/** What one step of a chunk's or a village's making may spend, milliseconds. */
export const COAST_STEP_MS = 0.6;
/** The most units of work a frame does whatever the clock says (a clock that does not move, a test's or a throttled page's, must not make a frame do it all). */
export const UNITS_MAX = 8;

export type Clock = () => number;

export class FrameBudget {
  /** The clock's reading when the frame began. */
  private t0 = 0;
  /** The units of work done in the frame (a test's count). */
  units = 0;
  /** Whether a graph search (a route's, a table's distances) has already been given its slices this frame: one search a frame, so that two do not add up. */
  searched = false;

  constructor(readonly clock: Clock = () => performance.now(), readonly frameMs: number = FRAME_BUDGET_MS) {}

  /** A frame begins. */
  begin(): void {
    this.units = 0;
    this.searched = false;
    this.t0 = this.clock();
  }

  /** Milliseconds since the frame began. */
  spent(): number {
    return this.clock() - this.t0;
  }

  /** Whether the frame has spent its budget. */
  exhausted(): boolean {
    return this.units >= UNITS_MAX || this.spent() >= this.frameMs;
  }

  /** Whether, the clock reading `now`, the frame has spent its budget (a reading made once and shared). */
  over(now: number): boolean {
    return this.units >= UNITS_MAX || now - this.t0 >= this.frameMs;
  }
}
