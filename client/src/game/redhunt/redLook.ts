/**
 * The episode's own look (`RED_LOOK`): its night, from the values in `night.ts`. Pure (the engine's `gameLook` loads no engine), so a node test can read it.
 * No rain unless `RED_RAIN_AMOUNT` says so, wet ground for the floor's gloss, a moonlit night's hour and exposure, the live grade, fog from the weather's mist,
 * the live vignette and grain. The palette is worn on every tier (`paletteOnLow`), so the low tier has the same colour with no post chain.
 */
import { gameLook, type GameLook } from "@csarkosh/engine/game/gameLook";
import { GRADE_SUN, RED_FINISH, RED_HOUR, RED_RAIN_AMOUNT, RED_WEATHER, nightFor, redPaletteFor, redRain } from "./night.js";

const rain = redRain(RED_RAIN_AMOUNT);

/** The look on a tier (`night.ts`): the same night, with the tier's exposure, haze and lift. High and Medium share one. */
export function redLookFor(tier: string): GameLook {
  const night = nightFor(tier);
  const palette = redPaletteFor(night.lift, night.warm);
  const dawn = {
    ...palette, contrast: night.dawnContrast, saturation: 0.16, warmSaturation: 0.12, keepWarm: 0,
    shadows: { r: 1, g: 0.77, b: 0.51, density: 0.32, saturation: 0 },
    midtones: { r: 1, g: 0.75, b: 0.33, density: 0.56, saturation: 0 },
    highlights: { r: 1, g: 0.86, b: 0.56, density: 0.48, saturation: 0 },
    lift: { r: 0.034, g: 0.019, b: 0.006 },
  };
  return gameLook({
    hour: RED_HOUR,
    exposure: night.exposure,
    weather: RED_WEATHER,
    // The exposure follows the sun over the ending's dawn.
    grades: [
      { sun: GRADE_SUN.night, palette, exposure: night.exposure, overcast: night.exposure },
      { sun: GRADE_SUN.dawn, palette: dawn, exposure: night.dawnExposure, overcast: night.dawnExposure },
    ],
    palette,
    paletteOnLow: true,
    finish: RED_FINISH,
    haze: night.haze,
    ...(rain === undefined ? {} : { rain }),
  });
}

/** The High and Medium look: the one the session starts under. */
export const RED_LOOK: GameLook = redLookFor("high");
