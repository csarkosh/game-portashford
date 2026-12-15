import { TICK_DT } from "@csarkosh/engine/sim/constants";
import { WEATHER_PRESETS } from "@csarkosh/engine/game/weather";
import { wildlifePresenceUnder } from "@csarkosh/engine/game/wildlifeBehaviour";
import type { WalkSessionHost } from "../../game.js";
import { DAMP } from "../../look.js";
import type { WalkState } from "../../sim.js";
import { forecast, previewOf, waterPreset, type Location, type Preview } from "./forecast.js";
import { weatherTicks } from "./clock.js";

// A distinct object so that explicitly asking for /weather clear (or any
// other engine preset, including eerie) always takes control from the coast.
export const DRIVE_SKY = { ...WEATHER_PRESETS.clear };
export const COASTAL_WEATHER = import.meta.env.VITE_COASTAL_WEATHER === "1" ||
  (import.meta.env.DEV && new URLSearchParams(globalThis.location?.search).get("front") !== "off");

export function coastalWeather(host: WalkSessionHost, preview: Preview = import.meta.env.DEV
  ? previewOf(new URLSearchParams(globalThis.location?.search).get("front")) : null) {
  let lastWorld: object | null = null;
  let lastRenderer: WalkSessionHost["renderer"] | null = null;
  let lastTick = -Infinity;
  // Only the accelerated dev tour needs a finer cadence than the day clock.
  const interval = (preview === "tour" ? 0.15 : 1.5) / TICK_DT;

  // Reuse the clock's existing sky update. Only a new renderer, resumed
  // timeline or an explicit time change may require an additional push.
  return (world: object, state: Pick<WalkState, "tick" | "clockShift">, at: Location, clockMoved: boolean): boolean => {
    const base = host.base.weather;
    if ((base !== DAMP && base !== DRIVE_SKY) || host.appliedWeather.dread > 0) return false;
    const tick = weatherTicks(world, state);
    if (base === DRIVE_SKY && tick === 0) return false;
    if (!clockMoved && world === lastWorld && host.renderer === lastRenderer &&
        tick >= lastTick && tick - lastTick < interval) return false;
    const swapped = lastRenderer !== host.renderer;
    lastWorld = world;
    lastRenderer = host.renderer;
    lastTick = tick;

    const seconds = tick * TICK_DT;
    const next = forecast(host.seed, seconds, at, preview);
    // The arrival is directed. Let its clear sky give way to the coast
    // only after the player takes the wheel.
    if (base === DRIVE_SKY && seconds < 100) {
      const t = seconds / 100;
      const f = t*t*(3-2*t);
      next.cloudCover *= f;
      next.mist *= f;
      next.rain *= f;
      next.wetness *= f;
      next.bank *= f;
      next.opening *= f;
      next.pearl *= f;
    }
    host.appliedWeather = next;
    host.ambient.setWeather(next);
    host.wildlifePresence = wildlifePresenceUnder(next);
    const preset = waterPreset(next);
    if (host.weatherName !== preset || swapped) {
      host.weatherName = preset;
      host.renderer.setWeatherName(preset, 6);
    }
    return true;
  };
}
