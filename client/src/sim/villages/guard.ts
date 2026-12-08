/**
 * Whether a village is being made right now, a counter of its own so that the turnouts' record (which asks whether a cell is covered) and the villages' hooks both read it without reading each other's code: while it is over
 * zero the hooks of both answer nothing, so making a village never reads ground that has a village or a turnout of a covered cell laid on it.
 *
 * Simulation code: nothing but a counter.
 */
const DEPTH = new Float64Array(1);

/** Whether a village is being made. */
export function villageMaking(): boolean {
  return (DEPTH[0] as number) > 0;
}

/** Enters a making. */
export function villageEnter(): void {
  DEPTH[0] = (DEPTH[0] as number) + 1;
}

/** Leaves a making. */
export function villageLeave(): void {
  DEPTH[0] = (DEPTH[0] as number) - 1;
}
