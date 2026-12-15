/**
 * The title's look: Port Ashton's look held at one hour, 19:30, with no sunset in it: a deep dark-blue sky, paler and hazier blue
 * ridges with distance, near-black foreground, and red lit windows as the only warm colour. One palette (no grades), so the hour is held.
 * Chosen by eye against the reference on stills of the title film (2026-11-28). The title film (`film/titleFilm.ts`) is recorded in it,
 * and the cold open (`game/coldOpen/`) is played in it.
 */
import { gameLook, type GameLook, type LookFinish, type LookGlow, type LookRain, type LookWater } from "@csarkosh/engine/game/gameLook";
import type { PaintPalette } from "@csarkosh/engine/game/gradeParams";
import type { WeatherParams } from "@csarkosh/engine/game/weather";
import type { WindowLight } from "./game/town/townMaterial.js";
import { PORTASHTON_LOOK } from "./look.js";

/**
 * The hour the film's sky is held at: 19:30, the sun well below the horizon (the sunset is over), so the sky is dark and the palette's deep
 * blue pull is all the colour it has. The town's lights are lit as at a later hour (`TITLE_WINDOWS.lightsHour`).
 */
export const TITLE_HOUR = 19.5;

/** The weather: the game's damp cloud, no mist of the weather's own (the town's air already layers the ridges), wet streets, a steady rain (its look is `RAIN`). */
const WEATHER: WeatherParams = { cloudCover: 0.85, mist: 0, rain: 0.45, wetness: 0.8, dread: 0 };

/**
 * The rain, calm and read as rain, not snow: long, thin, faint streaks at the engine's speed, none within 3 m of the lens; rings on the
 * harbour that read at a distance; splashes on the streets, roofs and quay out to 150 m, a soft speckle of their own light; and drops on
 * the lens in a level shot. The streaks' and the splashes' light keep the frame at the dry film's darkness. Chosen by eye on clips of the
 * film (2026-11-29). Past 20 m the splashes lie a tenth as thick as near the eye, and their light is 0.3: at the engine's spread all the
 * way out, and 0.4, the far streets read as flooded (2026-11-29). And they fade with distance: a ring d metres past those 20 m is drawn
 * at 1/(1+(d/20)²) of its strength, so the far streets and roofs no longer read as noise (2026-12-10).
 */
const RAIN: LookRain = { speed: 1, light: 0.25, near: 3, lens: 1.5, length: 3, width: 0.4, alpha: 0.42, ripples: 2, splashes: 150, lensFloor: 0.7, splashLight: 0.3, splashFar: 0.1, splashFade: 20 };

/**
 * The palette: everything pulled hard to a deep blue (a band's pull is its density times 0.35 of the way, so 2.6 is about 90 %), the shadows to
 * a near-black blue and the midtones to the sky's, the highlights left alone; contrast high. A saturated warm colour is kept out of the
 * pull (`keepWarm`) and taken back to its hue after it (`warmSaturation`: the glass over a lit window reflects the blue sky and pales its
 * red to pink), so the lit windows are the frame's one red. Where the windows' red light fades into the blue air round them, its red is
 * graded as red over the air's blue (`keepRed`), so a glow dims to the navy through a darker red, not through magenta (2026-12-14).
 */
const PALETTE: PaintPalette = {
  shadows: { r: 0.006, g: 0.014, b: 0.05, density: 2.6, saturation: 0 },
  midtones: { r: 0.05, g: 0.14, b: 0.38, density: 2.6, saturation: 0 },
  highlights: { r: 1, g: 1, b: 1, density: 0.1, saturation: 0 },
  saturation: 0,
  contrast: 1.6,
  pivot: 0.18,
  lift: { r: 0.003, g: 0.004, b: 0.005 },
  keepWarm: 1,
  warmSaturation: 3,
  keepRed: 1,
};

/**
 * The halo round the lit windows: an absolute grade gain (the engine's own halation is 0.04), wider in mist. A saturated red counts as
 * bright (`warm` 1: luminance weighs red at a fifth), so the windows glow under a threshold the blue sky does not reach. Tuned by eye.
 */
const GLOW: LookGlow = { threshold: 0.5, strength: 3, radius: 3, mist: 1, warm: 1 };

/**
 * The harbour's water: near black, with the wind sea's chop catching the blue. Its own colour and the air over it are darkened (`deep`,
 * `haze`); the chop is kept on the surface at this distance (`chop`); below 0.45 of elevation toward the land the sky is not reflected
 * (`skyline`), so flat water mirrors the dark waterfront and only the facets that turn up catch the sky (`reflect`, `gloss`, `ripple`).
 * Chosen by eye on clips of the film (2026-11-29). Held to the bed under it as in play (`HARBOUR_WATER`).
 */
const WATER: LookWater = { ...PORTASHTON_LOOK.water, gloss: 0.6, ripple: 2, reflect: 3.5, chop: 1, skyline: 0.45, deep: 0.75, haze: 0.5 };

/** The finish: the game's grain and edge, no ink line (it drew every silhouette as a cartoon). */
const FINISH = { ...(PORTASHTON_LOOK.finish as LookFinish), line: 0 };

export const TITLE_LOOK: GameLook = gameLook({
  ...PORTASHTON_LOOK,
  hour: TITLE_HOUR,
  exposure: 2.4,
  weather: WEATHER,
  grades: [],
  palette: PALETTE,
  // The low tier has no post chain to lay the palette on: there it is worn in the materials' grade, so the scene is the title's blue on every tier.
  paletteOnLow: true,
  finish: FINISH,
  glow: GLOW,
  water: WATER,
  rain: RAIN,
  // The ground fog's and the red windows' light in the air (the scene sets them: `game/sceneAir.ts`). Each red window throws a shaft the
  // shape of its own opening straight out of its wall, with rigid edges, 45 m long and widening like a cone (0.4 m a metre), bright enough
  // to read and no more, so the sky and the far walls stay the palette's navy. Chosen by eye on stills of both films (2026-12-11); the
  // soft round glows before it (2026-12-08) either did not show or washed the whole frame magenta.
  air: { scatter: 0.12, fog: 0.4, lobe: 1, reach: 45, spread: 0.4 },
});

/**
 * The windows' light in the film: a pure red, the one warm colour. The night lights are lit as at 21:00 while the sky stays at 19:30;
 * the storefronts are dark (`shops` 0: no room behind a shop's glass, no lit sign, no light thrown on the sidewalk or the wall over a
 * front), so the frame is dark navy with red windows and nothing else (2026-12-11); 70 % (20 % until 2026-12-12, then 40 %: too few) of the windows never lit in play (above the
 * shops and offices) are lit, each window whole, a scatter; every other night light (a lamp, a porch light, a boat's cabin) is out
 * (`others` 0, 2026-12-11).
 */
export const TITLE_WINDOWS: WindowLight = { colour: [1, 0.015, 0.01], gain: 2.1, others: 0, lightsHour: 21, rooms: 1, darkWindows: 0.7, shops: 0 };
