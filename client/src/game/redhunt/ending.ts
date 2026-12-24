/** Morning starts within reach of the restored phone. Answering it starts the separate conversation clock. */
import type { WeatherParams } from "@csarkosh/engine/game/weather";
import { hourGap, wrapHour, PUSH_GATE } from "../dayClock.js";
import { redHour } from "./hour.js";
import { RED_HOUR, nightLeft } from "./night.js";

export const NIGHT_HOUR = RED_HOUR;
export const DAY_HOUR = 8.25;
const DAY_UNWRAPPED = DAY_HOUR + 24;
export const DAWN_SECONDS = 3.6;
/** Seconds after the answer at which the finale is called, as the live game's `finishTime`. */
export const FINISH_SECONDS = 28;

export function dawn(t: number): number {
  const x = Math.min(1, Math.max(0, t / DAWN_SECONDS));
  return NIGHT_HOUR + (DAY_UNWRAPPED - NIGHT_HOUR) * (1 - (1 - x) ** 3);
}

/** What the sky is pushed through: the session's renderer and the hour and weather it was last given. */
export type SkyHost = { readonly renderer: { setView(hour: number, weather: WeatherParams): void }; appliedHour: number; readonly appliedWeather: WeatherParams };

/** Seconds between pushes of the sky: a push recomputes it and the reflection probe, which is dear. */
export const PUSH_EVERY = 0.1;

/** Gives the renderer `hour` (wrapped to the day) when it has moved past the push gate from the one applied, or at once with `force`. Returns whether it did. */
export function pushHour(host: SkyHost, hour: number, force = false): boolean {
  const next = wrapHour(hour);
  if (!force && hourGap(next, host.appliedHour) <= PUSH_GATE) return false;
  const night = nightLeft(next);
  const w = host.appliedWeather;
  host.renderer.setView(next, night === 1 ? w : {
    ...w, cloudCover: 0.04 + (w.cloudCover - 0.04) * night,
    mist: 0.09 + (w.mist - 0.09) * night, rain: w.rain * night,
    wetness: 0.13 + (w.wetness - 0.13) * night, dread: w.dread * night,
  });
  host.appliedHour = next;
  redHour.current = next;
  return true;
}

/** The dawn as the session plays it: fed the seconds since reaching the phone and the frame's, it pushes at most ten times a second, and the last hour at the end. */
export function createDawn(host: SkyHost): { feed(t: number, dt: number): boolean } {
  let since = Infinity;
  let finished = false;
  return {
    feed(t, dt) {
      if (finished) return false;
      since += dt;
      if (t >= DAWN_SECONDS) {
        finished = true;
        return pushHour(host, dawn(t), true);
      }
      if (since < PUSH_EVERY - 1e-9) return false;
      since = 0;
      return pushHour(host, dawn(t));
    },
  };
}
