// Being soaked: the detective who has stood in heavy rain outside on foot. The game has no wetness of its own (the shower's `wet` is a screen effect), so it is derived here: 45 s of rain of 0.35 or more fills it, 240 s
// of anything else empties it, indoors included. Screen only, never saved.

export type Soak = { wet: number };

/** At and over this much the detective counts as soaked. */
export const SOAKED_AT = 0.6;
const RAIN_MIN = 0.35;
const FILL_S = 45;
const DRAIN_S = 240;

/** One step of `dt` seconds: `rain` is the real weather's (0 to 1), `outside` is true while the player is in the street, `onFoot` false in the car. */
export function stepSoak(s: Soak, rain: number, outside: boolean, onFoot: boolean, dt: number): void {
  if (!(dt > 0)) return;
  if (outside && onFoot && rain >= RAIN_MIN) s.wet = Math.min(1, s.wet + dt / FILL_S);
  else s.wet = Math.max(0, s.wet - dt / DRAIN_S);
}

/** Whether the detective counts as soaked. */
export const soakOf = (s: Soak): boolean => s.wet >= SOAKED_AT;
