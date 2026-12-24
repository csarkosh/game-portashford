/**
 * The Red Hunt's night: every number the look's tuning may change, in one place, with no engine import beyond types (so a node test can read it).
 * The aim is the live game's night (`wood/weather.ts`, `wood/view.ts`): a colour grade of saturation 0.63 times (0.74, 0.81, 1.0), a vignette to 29 %
 * at the corners, a film grain of 0.031, an exponential fog of 0x414458 at 0.042 that takes a trunk to its colour by about 25 m (the sky is the engine's: the fog cannot fill it, and Low draws a fog-coloured backdrop for that), a cold
 * moon of 0x9babcf, and wet, mossy ground. Tuned by eye in the stills tool against the live pictures (`tools/redhunt/stills.mjs`), on seed 17.
 *
 * Two records of light: `high` (High and Medium) and `low`. Low has no post chain (the palette is worn in the materials, `paletteOnLow`) and no grain
 * or vignette, and its light was nearly black beside the live picture, so it is given more.
 */
import type { PaintPalette } from "@csarkosh/engine/game/gradeParams";
import type { LookAir, LookFinish, LookRain } from "@csarkosh/engine/game/gameLook";
import type { WeatherParams } from "@csarkosh/engine/game/weather";
import type { LookCast } from "@csarkosh/engine/game/castShape";

// ---- the rain ----

/**
 * How much rain there is, 0 to 1: the one constant. At 0 none is drawn and none is heard (the engine's rain loop follows the weather's `rain`, which is
 * this). Any other value gives the live game's thin rain (`redRain`, `redWeather`: the streak count and the sound follow the weather's `rain`, the streaks' alpha follows the look), scaled by it. This wood has no rain: the owner's ruling.
 */
export const RED_RAIN_AMOUNT = 0;

/**
 * The live game's rain (survey A4): 4,300 pale streaks (colour 0.48, 0.56, 0.69) of alpha 0.20, seen from 1 m to 15 m. What the engine's look can say of it:
 * - `near` 1: the live game's first metre (a field of the engine's, mapped as it is);
 * - `alpha` 0.20 over the engine's own streak alpha (0.45 to 0.75, about 0.6 in the middle), times the amount: mapped;
 * - the count: the engine's is its tier's share times the weather's `rain`, which is the amount (`redWeather`): there is no field for 4,300, so the count is the engine's;
 * - no field has a live counterpart for the far limit (15 m: the engine's fog ends the streaks) or the colour (the engine's is the fog's, lifted by `light`);
 * - `light` 0.5, `length` 2 and `width` 0.4 are this look's own estimates (a pale, thin, long streak), set by eye against the live stills, not measured.
 */
const LIVE_STREAK_ALPHA = 0.2;
const ENGINE_STREAK_ALPHA = 0.6;

/** The look's rain for an amount of it: none at 0 (the look carries no rain at all); else the live thin streaks, their alpha scaled by the amount. */
export function redRain(amount: number): LookRain | undefined {
  if (!(amount > 0)) return undefined;
  const share = Math.min(amount, 1);
  return { speed: 1, light: 0.5, near: 1, lens: 0, length: 2, width: 0.4, alpha: (LIVE_STREAK_ALPHA / ENGINE_STREAK_ALPHA) * share };
}

// ---- the sky, the air and the grade ----

/** The hour: the night held at 19:30 (the engine's sky at that hour is its deep night). The dawn of the ending starts from it. */
export const RED_HOUR = 19.5;

/**
 * How much of the night is left at an hour (the day's hour, 0 to 24, wrapped by the caller or not): 1 through the night, then down to 0 over the dawn the ending ramps
 * through (`ending.ts`: 19:30 through midnight to 08:15). The moon's key light is scaled by it, so a cold light does not shine at full strength into the morning.
 * The engine's sky brightens by itself over the same hours; the light has none of that.
 */
export const MOON_FADE = { from: 4.5, to: 6.5 } as const;
export function nightLeft(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 12) return 1;
  const t = h <= MOON_FADE.from ? 0 : h >= MOON_FADE.to ? 1 : (h - MOON_FADE.from) / (MOON_FADE.to - MOON_FADE.from);
  return 1 - t * t * (3 - 2 * t);
}

/** The moon's key light's intensity (linear) on a tier at an hour: the tier's own, times how much of the night is left. What the renderer hands the light each frame. */
export function moonIntensity(tier: string, hour: number): number {
  return nightFor(tier).moon * nightLeft(hour);
}

/**
 * The grade by the sun's height (the engine's `LookGrade`): the night's exposure while the sun is under `NIGHT_SUN` (hours before about 04:50 and after dusk), the tier's
 * `dawnExposure` at `DAWN_SUN` (06:30), mixed between by the sun's height as the engine does. The ending moves from cool shadows into golden daylight.
 */
export const GRADE_SUN = { night: -0.3, dawn: 0.12 } as const;

/** What the weather's exposure is multiplied by. */
export const RED_EXPOSURE = 2.1;

/**
 * The weather: a heavy cloud, mist for the fog (the fog's density is the engine's base times 1 + 11 mist), the ground wet, no rain unless `RED_RAIN_AMOUNT`.
 * `mist` is the fog's one number: tuned so a trunk is the fog's colour by about 25 m.
 */
export const redWeather = (amount: number): WeatherParams => ({ cloudCover: 0.9, mist: 0.9, rain: Math.min(Math.max(amount, 0), 1), wetness: 0.8, dread: 0 });
export const RED_WEATHER: WeatherParams = redWeather(RED_RAIN_AMOUNT);

/** The ground haze's density as a multiple of the engine's own. */
export const RED_HAZE = 45;

/**
 * The live grade, in the engine's bands: colour `mix(luma, col, 0.63) * (0.74, 0.81, 1.0)`. Each band is pulled `PULL` of the way toward the tint times
 * its own luminance, with the tint chosen so a grey comes out exactly times (0.74, 0.81, 1.0) (`1 - PULL + PULL * tint`), and what colour is left is kept
 * (a full pull would drain it all). The whole frame's saturation is 0.63 (the engine's is the amount taken off: -0.37). No contrast, the live lift.
 */
const PULL = 0.6;
const GREY_TIMES = [0.74, 0.81, 1.0] as const;
const LUMA = [0.2126, 0.7152, 0.0722] as const;
/** The live saturation, kept: the engine drains the frame after the bands, so the bands' tint is stronger by what the drain takes back. */
const KEPT = 0.63;
const times = (k: number): number => GREY_TIMES[k] as number;
const timesLuma = LUMA[0] * times(0) + LUMA[1] * times(1) + LUMA[2] * times(2);
/** What a band must multiply a grey by so that, after the drain, the grey is times (0.74, 0.81, 1.0): the mean kept, the rest widened by 1 / 0.63. */
const widened = (k: number): number => timesLuma + (times(k) - timesLuma) / KEPT;
const tint = (k: number): number => (widened(k) - 1 + PULL) / PULL;
/** The engine's density scale (`SPLIT_TONE_DENSITY_SCALE`, 0.35): a band's pull is its density times this. */
const DENSITY_SCALE = 0.35;
const BAND = { r: tint(0), g: tint(1), b: tint(2), density: PULL / DENSITY_SCALE, saturation: 0 } as const;
/** How far a saturated warm colour (the lamps' lit surfaces, the lenses and the halos) is kept out of the cold grade, and how much more saturated it is made (`PaintPalette`): the lamps read warm in the cold night, not white. */
const WARM_KEPT = 1;
const WARM_SATURATION = 0.8;
export const RED_PALETTE: PaintPalette = {
  shadows: { ...BAND },
  midtones: { ...BAND },
  highlights: { ...BAND },
  saturation: KEPT - 1,
  contrast: 1,
  pivot: 0.18,
  keepWarm: WARM_KEPT,
  warmSaturation: WARM_SATURATION,
  lift: { r: 0.004, g: 0.005, b: 0.008 },
};

/** The palette on a tier: the live grade with the tier's lift over black (Low has no post chain and its fog is dark, so it lifts its blacks) and the tier's `warm` values (how a saturated warm colour is kept out of the cold grade): both from the tier's record, so each tier's palette has one source. */
export const redPaletteFor = (lift: readonly [number, number, number], warm: { keep: number; saturation: number }): PaintPalette => ({
  ...RED_PALETTE, keepWarm: warm.keep, warmSaturation: warm.saturation, lift: { r: lift[0], g: lift[1], b: lift[2] },
});

/**
 * The finish: the live game's grain (±0.031) and vignette (the picture times `1 - 0.71` at the corners: 29 %). The engine's finish has both (`grain`
 * and `edge`, drawn by the grade on medium and high; the low tier draws neither). No ink line, no bands.
 */
export const RED_FINISH: LookFinish = { grain: 0.031, edge: 0.71, line: 0, lineColour: [1, 1, 1], lineFrom: 0.01, lineTo: 0.05, bands: 0 };

/** The air's light (the engine's: lights thrown into the fog), none: the torch is the one light and the episode lights no windows. */
export const RED_AIR: LookAir | undefined = undefined;

// ---- the light on the meshes, by tier ----

export type NightTier = {
  /** The look's own numbers by tier (`redLook.ts`): the weather's exposure, the ground haze's multiple and the grade's lift over black (a colour, linear). */
  exposure: number;
  /** The weather's exposure multiple at the ending's dawn (`DAWN_SUN`): the night's brightness shows nothing in a morning's fog: both tiers' night exposures took the church to a white page at 06:30, so each tier's is well under its night's (High 0.62, Low 0.45). */
  dawnExposure: number;
  /** The palette's contrast round its pivot at the dawn (`DAWN_SUN`); 1 is the night's. Shown by the pictures at 06:30 (church-19, belfry body against the fog beside it, same height): on High 1.3 widens the luma gap from 27.8 to 35.1 and the picture is no worse, so High has it; on Low 1.3 widened it only from 8.1 to 10.0 (under 3), so Low keeps 1. */
  dawnContrast: number;
  haze: number;
  lift: readonly [number, number, number];
  /** The moon's key light, the directional light's intensity (linear). */
  moon: number;
  /**
   * The floor's specular weight (the file-style `f0Factor`, 0 to 1): the wet floor's low roughness gave the moon a highlight at grazing angles that lit it whatever its albedo and its baked shade
   * (the lite lights take their specular colour from the diffuse one, so the light's own specular cannot be turned down).
   */
  floorSpecular: number;
  /** How much of the live colour the floor takes: the trail's worn earth and the wood's moss (`floor.ts`). */
  floorTrail: number;
  /** The floor's tint inside the church's wall, times this (1 leaves it): the live yard is darker than the town's mud tinted alike; it blends back to 1 over the last metre before the wall. */
  floorYard: number;
  floorWood: number;
  /** How much of the plugin's own olive moss overlay the wood's floor wears at full blend (0 to 0.25): the overlay is untinted and flat, and the baked shade cut it into pale bands, so the wood's dark is carried by the tint on the textured mud instead. */
  mossWear: number;
  /** The grey-box structures' (the sites' walls and the gates' leaves: the church's own pieces are drawn in `church.ts`) albedo, times their own grey (`greyWorld.ts`): darkened to sit in this night. */
  structure: number;
  /** The church's surfaces (`church.ts`): the gain on the live tint of each (timber, stone, roof, iron), `bell` the bell casting's own gain on top of `iron` (1 on High; Low tone-maps in its materials with Khronos PBR Neutral, which keeps a colour's hue, but the brass still clips per channel before the timber warms, so Low's is a tenth), and how much moss the lichen courses wear (0 to 1). Each gain was tuned by the pictures against the live church. The phone's: `signGlow` scales the emissive of every painted sign (the live plate's `0x77716a`, the plaques' `0x8a7b65`), `phoneBox` the red-brown box's tint on top of the iron gain, `lampGlow` the emissive of the lit lamps (the POWER bead, the switchboard's indicators). */
  church: { timber: number; stone: number; roof: number; iron: number; bell: number; lichenWear: number; signGlow: number; phoneBox: number; lampGlow: number };
  /** The phone line's poles and cable (`line.ts`): the gain on the live tint of the poles' and cross-arms' timber, of their iron (braces, pegs, insulators), and of the cable's own dark iron. Each starts at the church's gain for the surface. */
  line: { timber: number; iron: number; wire: number };
  /** The way marks' (`marks.ts`) gain on the live tint of their timber, stone (the block and lichen) and iron, each starting at the church's gain for the surface, and, each on top of its surface's gain: `cross` the lodge's cross-post (the thin post is lit less than the standing stone), `copper` the pipe's collar and the pail's hoops, `chock` the pipe's chocks (set by the pictures so the pipe, a dark verdigris, stays within about 12 luma of the ground beside it). */
  marks: { timber: number; stone: number; iron: number; cross: number; copper: number; chock: number };
  /** The sites' fences' (`fence.ts`) gain on the live tint of their timber (the mill's boards and rails), stone (the foot rails and posts of the well and the lodge) and iron (rails, rods and posts), and `copper` on top of the iron's for the well's collars. Each starts near the way marks' and is set by the pictures. */
  site: { timber: number; stone: number; iron: number; copper: number };
  /** The same for the stones (they share the floor's material, so they take `floorSpecular` too, on purpose: wet stone). */
  stone: number;
  /** How much of the look's wetness the floor takes (hollows gloss): the brief's `wetAt(0.8)`. */
  floorWet: number;
  /** The sky's share a fir's crown and a bark part take (the engine's `environmentIntensity`). */
  crownSky: number;
  barkSky: number;
  /**
   * The backdrop (`backdrop.ts`): a fog-coloured sphere round the player that closes the far side of the drawn world, on the tiers that have no post chain. Low has no chain, so its sky is the bare dome (dark, a hard line at where the floor and the wood stop); the chain's tiers do not show that.
   */
  backdrop: boolean;
  /** The lamps' light (`lamps.ts`): `lampGain` multiplies the four point lights' intensities (the live game's three.js numbers are candela-like with a distance cut; Lite's physical falloff is not the same scale, so it is tuned by the pictures), `haloGain` every halo card's colour (its brightness), `lensGain` the lenses' colour, and `pools` how many of the gate lanterns' pool lights there are (the nearest ones). */
  lampGain: number;
  haloGain: number;
  lensGain: number;
  /** What a lens (the phone's, the embers) shows once the night is gone, linear: the pale glass of a lamp that is out. A lens is unlit and unfogged, so at nothing it would be a black block in the morning's fog; its colour is its lit colour times `nightLeft` plus this times `1 - nightLeft` (`lampFrame`). Near the dawn fog's own colour in the picture, a little darker. */
  dawnGlass: readonly [number, number, number];
  /** How much more saturated than the live game's own the lights' colours are (1: as they are): the night's cold grade takes the warmth back, and a warm light read white. */
  lampWarmth: number;
  /** The same for the halo cards' colour (the grade whitens a bright warm card). */
  haloWarmth: number;
  /**
   * The lanterns' night light (`lamps.ts`): the soft white of a lantern in the wood. `lens` and `halo` are linear colours before the tier's gains and warmth (the gate and pole lenses, the phone's unlit lens, every halo card),
   * `pool` and `brass` sRGB hexes (the ground light's and the church's brass light's). The hunt mixes each by `hell` to the red targets (`LANTERN_RED`), and the lenses' gain by `hell` to `lensGain` times `redGain` (a bright lens through the High chain is desaturated, so a red lens is given less gain than a white one).
   */
  lantern: { lens: readonly [number, number, number]; halo: readonly [number, number, number]; pool: number; brass: number; redGain: number };
  /** The three kinds of light's ranges, metres (the live game's were 8, 9 and 8; a shorter one keeps the floor from taking the light the bell and rafters need). */
  range: { brass: number; lantern: number; pool: number };
  pools: number;
  /** The lanterns on the phone line's poles (`lamps.ts`): they fade out between these two distances (m) from the eye (a lens is unfogged, so a far one would be a bright dot through the trees), and `poleGain` multiplies their lens and halo over the gate lanterns'. */
  poleFade: readonly [number, number];
  poleGain: number;
  /** A pole lantern's halo card, metres across (the gate lantern's is the live 4.4). */
  poleHalo: number;
  /** A pole lantern's lens gain (the lens colour times it), apart from the halo's `poleGain`: the live lamp's glass is a clear lit block. */
  poleLens: number;
  /** The extra saturation of a pole lantern's lens colour (1: the gate's): the High chain whitens a bright warm lens, so its green and blue are taken down instead of its gain. */
  poleLensWarmth: number;
  /** Where a pole lantern's pool light stands from its lens, metres: `out` further toward the path's centre line and `down` lower, so the light burns the ground and the mist and not the pole's timber 0.42 m away. */
  poleShift: { out: number; down: number };
  /** How a saturated warm colour is treated by the palette on this tier (`keepWarm`, `warmSaturation`): High's are `RED_PALETTE`'s; Low's tone map keeps a highlight's hue by itself, so it needs none of the extra saturation. */
  warm: { keep: number; saturation: number };
  /** Where the phone lantern's point light stands, metres, from where the lantern is (church frame: right, up, toward gate 0); zero on High. Only the light moves: the lens and halo stay. A phone's 8-bit frame cannot hold the thirtyfold range between a brace at half a metre and a plinth at three, so Low's light stands in open air. */
  lanternShift: readonly [number, number, number];
};

/** How far (m) the backdrop stands beyond the farthest floor cell drawn: the fog has the floor's last cell by then. */
export const BACKDROP_MARGIN = 14;

/** High and Medium. */
/** The lanterns' soft white at night (start values, tuned by the pictures): the lens (1.0, 0.97, 0.92) and the halo (0.95, 0.95, 0.92) in linear light, the ground light 0xfff4e6 and the church's brass light the same. */
const LANTERN_WHITE = { lens: [1.0, 0.97, 0.92], halo: [0.95, 0.95, 0.92], pool: 0xfff4e6, brass: 0xfff4e6, redGain: 1 } as const;
/** High's: its cold grade takes the red and green of a bright lens down (a white read pale blue, r - b -43), so its white is a little warmer going in. */
const LANTERN_WHITE_HIGH = { lens: [1.0, 0.92, 0.7], halo: [0.95, 0.91, 0.78], pool: 0xfff4e6, brass: 0xfff4e6, redGain: 0.5 } as const;
/** What each lantern colour turns to in the hunt (sRGB hexes): the ember (lens and halo), the ground light and the brass light. */
export const LANTERN_RED = { ember: 0xff2403, pool: 0xff1607, brass: 0xff2308 } as const;

const HIGH: NightTier = { exposure: RED_EXPOSURE, dawnExposure: 0.62, dawnContrast: 1.3, haze: RED_HAZE, lift: [0.004, 0.005, 0.008], moon: 1.2, floorSpecular: 0.15, mossWear: 0.12, structure: 0.5, lampGain: 2.4, haloGain: 1.2, lensGain: 0.6, dawnGlass: [0.38, 0.45, 0.54], lampWarmth: 1, haloWarmth: 1, lantern: LANTERN_WHITE_HIGH, range: { brass: 6, lantern: 4.5, pool: 5 }, pools: 2, poleFade: [45, 75], poleGain: 0.38, poleHalo: 3.5, poleLens: 1.6, poleLensWarmth: 1, poleShift: { out: 2.8, down: 1.8 }, warm: { keep: WARM_KEPT, saturation: WARM_SATURATION }, lanternShift: [0, 0, 0], floorTrail: 0.3, floorYard: 0.35, church: { timber: 0.75, stone: 1.6, roof: 0.12, iron: 0.55, bell: 1, lichenWear: 0.5, signGlow: 2.2, phoneBox: 1.8, lampGlow: 1 }, line: { timber: 0.75, iron: 0.55, wire: 0.55 }, marks: { timber: 0.75, stone: 1.6, iron: 0.25, cross: 1.5, copper: 0.4, chock: 0.15 }, site: { timber: 0.75, stone: 1.6, iron: 0.3, copper: 1.2 }, floorWood: 0.4, stone: 0.3, floorWet: 0.8, crownSky: 0.6, barkSky: 0.35, backdrop: false };
/** Low: no post chain, so its light is brighter and bluer than the other tiers' (it was nearly black). It must differ from High. */
const LOW: NightTier = { exposure: 3.2, dawnExposure: 0.45, dawnContrast: 1, haze: 90, lift: [0.014, 0.019, 0.03], moon: 4.6, floorSpecular: 0.15, mossWear: 0.12, structure: 0.22, lampGain: 4, haloGain: 1.2, lensGain: 0.4, dawnGlass: [0.6, 0.72, 0.87], lampWarmth: 1, haloWarmth: 1, lantern: LANTERN_WHITE, range: { brass: 8, lantern: 9, pool: 10 }, pools: 1, poleFade: [35, 60], poleGain: 1.6, poleHalo: 4.4, poleLens: 1.6, poleLensWarmth: 1, poleShift: { out: 3.6, down: 2 }, warm: { keep: WARM_KEPT, saturation: 0 }, lanternShift: [0, -1.4, 1.6], floorTrail: 0.42, floorYard: 0.35, church: { timber: 1.05, stone: 2.2, roof: 0.17, iron: 0.75, bell: 0.1, lichenWear: 0.5, signGlow: 1.6, phoneBox: 1.2, lampGlow: 1 }, line: { timber: 1.05, iron: 0.75, wire: 0.75 }, marks: { timber: 1.05, stone: 2.2, iron: 0.25, cross: 3, copper: 0.3, chock: 0.1 }, site: { timber: 1.05, stone: 2.2, iron: 0.3, copper: 1.5 }, floorWood: 0.8, stone: 0.6, floorWet: 0.8, crownSky: 0.7, barkSky: 0.28, backdrop: true };

export const NIGHT: { readonly high: NightTier; readonly low: NightTier } = { high: HIGH, low: LOW };

/** The record for a tier name (`low` or any other). */
export const nightFor = (tier: string): NightTier => (tier === "low" ? LOW : HIGH);

// ---- the ground mist ----

/** The ground mist: bands from the floor to `height` metres, of `colour`, at most `cap` drawn at once, none in the church's own ground. */
export const MIST = {
  colour: 0x677082, height: 2.4, cap: { high: 72, low: 24 }, reach: 60,
  /** Where inside `reach` (as a share of it) the far fade starts. */
  reachFrom: 0.6,
  width: 12.5,
  opacity: 0.48,
  bank: {floorFade: 0.045, from: 0.10, to: 0.53},
  /** The distances (m) from the eye over which a band fades in: not a wall in the face. */
  near: { from: 1.5, to: 7 },
  /** The band's shape, as smoothstep edges: across (0 at its ends, thickest by this share of the half width), up from the floor (gone at the ground, full by `floorFade`, fading from `topFrom` to the top) and how much of the drifting noise shows (grain from to). */
  shape: { across: 0.55, floorFade: 0.22, topFrom: 0.35, grainFrom: 0.28, grainTo: 0.8 },
} as const;

/** The most mist bands drawn on a tier. */
export const mistCap = (tier: string): number => (tier === "low" ? MIST.cap.low : MIST.cap.high);

// ---- the hunt's red ----

/** The engine's colour cast's strength at its two ends: 0 is this night, 1 the hunt's red (`HELL_CAST`). `look.ts` maps the bell's hell onto them. */
export const CAST = { night: 0, red: 1 } as const;

/**
 * The hell's cast, the shape the frame is taken to as the cast's strength rises (`look.cast`, the engine's `LookCast`): the live game's inferno grade (`wood/weather.ts`: `mix(l, col, 0.92) * (1.23, 0.62, 0.6)` plus a
 * small red lift, over a fire-lit fog), with a gradient map of its own so the dark stays black and the middle goes red (a ramp of black, ember, red and fire). One object a tier, never rebuilt: the frame hands the same one every time.
 * The post chain (High, Medium) draws all of it. Low has no chain: the engine takes the ramp's colour at three brightnesses for its colour curves, ignores the lift, and multiplies the frame's exposure by 1 + (the tint's brightness - 1) x strength,
 * so Low's tint is chosen not to brighten the frame (a tint of brightness below 1 darkens it, as High's red and black does).
 */
const HELL_RAMP = [
  { at: 0, colour: { r: 0, g: 0, b: 0 } },
  { at: 0.03, colour: { r: 0, g: 0, b: 0 } },
  { at: 0.09, colour: { r: 0.6, g: 0.045, b: 0.013 } },
  { at: 1, colour: { r: 1, g: 0.45, b: 0.22 } },
] as const;
/** Low's ramp: its colours are read at three brightnesses only (0.15, 0.5, 0.85), so they are set directly: a deep red in the shadows, red in the middle, orange-red in the lights. */
const HELL_RAMP_LOW = [
  { at: 0, colour: { r: 0, g: 0, b: 0 } },
  { at: 0.15, colour: { r: 0.2, g: 0, b: 0 } },
  { at: 0.5, colour: { r: 1, g: 0.15, b: 0.04 } },
  { at: 0.85, colour: { r: 1, g: 0.45, b: 0.2 } },
] as const;
const hellRamp = (stops: typeof HELL_RAMP | typeof HELL_RAMP_LOW): LookCast["ramp"] => stops.map((s) => ({ at: s.at, colour: { ...s.colour } }));
export const HELL_CAST: { readonly high: LookCast; readonly low: LookCast } = {
  high: { tint: { r: 2.9, g: 0.6, b: 0.5 }, lift: { r: 0, g: 0, b: 0 }, saturation: 0.9, ramp: hellRamp(HELL_RAMP), rampShare: 0.95 },
  low: { tint: { r: 2.6, g: 0.5, b: 0.4 }, lift: { r: 0, g: 0, b: 0 }, saturation: 0.6, ramp: hellRamp(HELL_RAMP_LOW), rampShare: 1 },
};

/**
 * What else the hunt recolours (`hell.ts`, `hellColours`), by tier, at full hell; the night's own values are the other end. All start from the live game (`wood/view.ts`, `wood/weather.ts`) and are tuned by the pictures.
 * - `moonFire` (sRGB hex): the moon's colour at full hell (the live `fire`), and `moonGain` how much of the night's gain is added to its intensity (the live moon's goes from 0.59 to 1.43);
 * - `soot` (linear): the colour the floor and the trails are taken toward (the live ground soot), by `sootShare`: a multiply on the floor's colour, 1 at no hunt;
 * - `cinder` (sRGB hex): the ground mist's colour at full hell;
 * - `backdrop` (linear): the Low backdrop's glow at full hell (the live far fog beyond 88 m); black at no hunt.
 */
export type HellLook = { moonFire: number; moonGain: number; soot: readonly [number, number, number]; sootShare: number; cinder: number; backdrop: readonly [number, number, number] };
export const HELL: { readonly high: HellLook; readonly low: HellLook } = {
  high: { moonFire: 0xf95028, moonGain: 0.84, soot: [0.005, 0.004, 0.005], sootShare: 0.89, cinder: 0x1b1114, backdrop: [0.45, 0.049, 0.017] },
  low: { moonFire: 0xf95028, moonGain: 0.84, soot: [0, 0, 0], sootShare: 1, cinder: 0x1b0e12, backdrop: [1.0, 0.12, 0.04] },
};

// ---- the lanterns' cones of light in the air ----

/**
 * A lantern's cone of light in the air (`cones.ts`, `conesParts.ts`): a rigid shaft of the hood's shape, `top` metres across its radius at the hood and `bottom` at the ground, `sides` facets; the `count` nearest lanterns draw one.
 * `gain` is the colour's brightness (the lens colour of the frame times it); `edge` is the width, as a share of the radius, over which the side eases from full light to none (a shaft with a soft edge, as the owner asked on 2026-12-21, and still a shaft: a glow has no edge at all);
 * `fadeNear` is the view distance (m) by which a cone is fully there (it thins to nothing at the eye: never a wall in the face) and `fog` the density (1/m) of the same exponential-squared mist law the scene's air uses (`exp(-(d fog)^2)^2.2`), so a cone far off sits in the mist (`mistPow` the law's outer power, 2.2 as the air's); `fall` is the power of the fall from the hood to the floor, `(1 - v)^fall`; `chordFloor` the share of full light the outline keeps where the ray's chord through the shaft is nothing (so the shape still reads).
 */
export type ConeLook = { count: number; top: number; bottom: number; sides: number; gain: number; edge: number; fadeNear: number; fog: number; mistPow: number; fall: number; chordFloor: number };

/** The cones, by tier (start values: tuned by the pictures). */
export const CONES: { readonly high: ConeLook; readonly low: ConeLook } = {
  high: { count: 12, top: 0.16, bottom: 1.9, sides: 24, gain: 0.3, edge: 0.35, fadeNear: 0.8, fog: 0.055, mistPow: 2.2, fall: 2.5, chordFloor: 0.22 },
  low: { count: 6, top: 0.16, bottom: 1.9, sides: 24, gain: 0.2, edge: 0.35, fadeNear: 0.8, fog: 0.055, mistPow: 2.2, fall: 2.5, chordFloor: 0.22 },
};

/** The record for a tier name (`low` or any other). */
export const conesFor = (tier: string): ConeLook => (tier === "low" ? CONES.low : CONES.high);

/** The hell's record for a tier name (`low` or any other). */
export const hellFor = (tier: string): HellLook => (tier === "low" ? HELL.low : HELL.high);
/** The hell's cast for a tier name (`low` or any other). */
export const hellCastFor = (tier: string): LookCast => (tier === "low" ? HELL_CAST.low : HELL_CAST.high);

/**
 * The creatures (`creatures.ts`, `creatureParts.ts`): the Sextons and the shadows as they are drawn, by tier. Every value starts from the live game (`wood/view.ts`, `wood/shroud.ts`) and is tuned by the pictures.
 * - `detail`: the Sexton's geometry (`sextonParts`): Low halves the hair; `beak` the side, in pixels, the beak portrait is decoded at; `skin` and `shade` are gains on the Sextons' and the shadows' vertex colours (the patina's own dark).
 * - `light`: the Sexton's red light (live `spill`: 0xe20d00, range 7, intensity 8 times what is left of its rise, 1.13 m above the root); `gain` is Lite's own scale for it.
 * - `shadows`: the one whose hand holds the player is drawn come in on them, to `lunge` metres off as its grip becomes fatal (the rules leave it at its post: most stand among the trees, where no body can be dragged); those within `range` metres and inside the view (a sphere of `radius` metres about the figure's middle against the camera's frustum, as the live game culls) are drawn, at most `cap` of them, those within `near` metres first and with the whole figure, the rest with a plain one (`shade.ts`); each rises from `sink` metres under the ground over `rise` seconds, after `delay` times (1 + sin(13.1 i)) seconds (the live numbers).
 * - `eyes`: the live eye shader's pair of hot cores and scattering halos (colour linear, times its gain), the intensity fading from `fade[0]` to `fade[1]` metres of depth, and the flicker's rate.
 */
export type CreatureLook = {
  detail: "high" | "low";
  beak: number;
  roughness: number;
  skin: number;
  shade: number;
  /** The Sexton's red light; null on Low, whose hunt is already red and which saves a light on every lit fragment. */
  light: { colour: number; range: number; intensity: number; lift: number; gain: number } | null;
  shadows: { range: number; cap: number; near: number; radius: number; sink: number; rise: number; delay: number; lunge: number };
  /**
   * The shadows' ink and smoke (`ink.wgsl`, `smoke.wgsl`; the live `shroud.ts` and `vapour.ts`). `ink` and `smoke` are gains on the live colours; both sink into the scene's own far fog colour times `haze` by `1 - exp(-sink d^2)`.
   * A smoke card is `half` metres to a side and `tall` high for a figure of size 1 and stands `fore` metres before the body; `thick` is its optical depth, `face` how much of it is cleared before the face, `lift` how much of the
   * air's red shines through its thin edges, and it is gone within `clear[0]` metres of the eye and whole from `clear[1]`.
   */
  shroud: { ink: number; smoke: number; haze: number; sink: number; half: number; tall: number; fore: number; thick: number; face: number; lift: number; clear: readonly [number, number] };
  eyes: { core: readonly [number, number, number]; coreGain: number; halo: readonly [number, number, number]; haloGain: number; fade: readonly [number, number]; flicker: number };
};

const SEXTON_LIGHT = { colour: 0xe20d00, range: 7, intensity: 8, lift: 1.13, gain: 1 } as const;

const CREATURE_SHARED = {
  roughness: 0.83,
  shroud: { ink: 0.35, smoke: 0.25, haze: 0.5, sink: 0.00125, half: 2.2, tall: 2.2, fore: 0.7, thick: 2.1, face: 0.6, lift: 0.46, clear: [0.6, 1.9] },
  eyes: { core: [1, 0.93, 0.59], coreGain: 1.64, halo: [1, 0.139, 0.013], haloGain: 0.2, fade: [8, 26], flicker: 0.87 },
} as const;

/** The creatures, by tier (start values: tuned by the pictures). */
export const CREATURES: { readonly high: CreatureLook; readonly low: CreatureLook } = {
  high: { ...CREATURE_SHARED, light: SEXTON_LIGHT, detail: "high", beak: 512, skin: 1, shade: 1, shadows: { range: 36, cap: 320, near: 13, radius: 1.6, sink: 2.65, rise: 0.76, delay: 0.17, lunge: 0.62 } },
  low: { ...CREATURE_SHARED, light: null, detail: "low", beak: 256, skin: 1, shade: 1, shadows: { range: 24, cap: 140, near: 8, radius: 1.6, sink: 2.65, rise: 0.76, delay: 0.17, lunge: 0.62 } },
};

/** The creatures' record for a tier name (`low` or any other). */
export const creaturesFor = (tier: string): CreatureLook => (tier === "low" ? CREATURES.low : CREATURES.high);
