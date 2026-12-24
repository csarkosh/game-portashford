/**
 * What the hunt recolours besides the engine's cast, pure and with no engine import so a test can read it: the moon's colour and gain, the floor's multiply (the floor and the trails share the one material), the ground mist's colour
 * and the Low backdrop's glow, each a straight line from the night's own value at no hunt to `HELL`'s at full hell. The renderer calls `hellColours` once a frame with `hunt.cast` (the strength `hellOf` gives, calm scaling
 * included, so a calm player never sees the full red here either) and writes the result to light colours and uniforms; nothing is rebuilt.
 */
import { linearOf } from "./colour.js";
import { HELL, MIST, hellFor } from "./night.js";
import { MOON_COLOUR } from "./moon.js";

export type Rgb = { r: number; g: number; b: number };
/** The frame's colours: the moon's (linear) and the multiple of the night's moon intensity, the floor's multiply, the mist's colour (linear) and the backdrop's glow. */
export type HellColours = { moon: Rgb; moonGain: number; floor: Rgb; mist: Rgb; backdrop: Rgb };

/** An output record, made once. */
export const makeHellColours = (): HellColours => ({ moon: { r: 0, g: 0, b: 0 }, moonGain: 1, floor: { r: 1, g: 1, b: 1 }, mist: { r: 0, g: 0, b: 0 }, backdrop: { r: 0, g: 0, b: 0 } });

const NIGHT_MOON = linearOf(MOON_COLOUR), NIGHT_MIST = linearOf(MIST.colour);
const FIRE = { high: linearOf(HELL.high.moonFire), low: linearOf(HELL.low.moonFire) };
const CINDER = { high: linearOf(HELL.high.cinder), low: linearOf(HELL.low.cinder) };

/** `hell` (0 to 1: outside it is clamped) for `tier`, written into `out`. Allocates nothing. */
export function hellColours(tier: string, hell: number, out: HellColours): HellColours {
  const t = hell < 0 ? 0 : hell > 1 ? 1 : hell;
  const look = hellFor(tier);
  const low = tier === "low";
  const fire = low ? FIRE.low : FIRE.high, cinder = low ? CINDER.low : CINDER.high;
  out.moon.r = NIGHT_MOON[0] + (fire[0] - NIGHT_MOON[0]) * t;
  out.moon.g = NIGHT_MOON[1] + (fire[1] - NIGHT_MOON[1]) * t;
  out.moon.b = NIGHT_MOON[2] + (fire[2] - NIGHT_MOON[2]) * t;
  out.moonGain = 1 + look.moonGain * t;
  const k = look.sootShare * t;
  out.floor.r = 1 + (look.soot[0] - 1) * k;
  out.floor.g = 1 + (look.soot[1] - 1) * k;
  out.floor.b = 1 + (look.soot[2] - 1) * k;
  out.mist.r = NIGHT_MIST[0] + (cinder[0] - NIGHT_MIST[0]) * t;
  out.mist.g = NIGHT_MIST[1] + (cinder[1] - NIGHT_MIST[1]) * t;
  out.mist.b = NIGHT_MIST[2] + (cinder[2] - NIGHT_MIST[2]) * t;
  out.backdrop.r = look.backdrop[0] * t;
  out.backdrop.g = look.backdrop[1] * t;
  out.backdrop.b = look.backdrop[2] * t;
  return out;
}
