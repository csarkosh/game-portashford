// Page-side only. The simulation and the network never read cosmetic weather.
// A resumed world starts over at tick zero. Restore the offset, not a snapshot
// of the sky, so the same front can be sampled from the motel or the highway.
type Time = { tick: number; clockShift: number };
const offsets = new WeakMap<object, number>();

export function weatherTicks(world: object, state: Time): number {
  return Math.max(0, state.tick + state.clockShift + (offsets.get(world) ?? 0));
}

export function resumeWeather(world: object, state: Time, ticks: number): void {
  offsets.set(world, ticks - (state.tick + state.clockShift));
}
