import type { WeatherParams, WeatherPresetName } from "@csarkosh/engine/game/weather";
import { DAMP } from "../../look.js";

// Weather on the coast has no access to the story's dread channel. The three
// additional weights drive a low bank of mist, breaks in the cloud and the
// original Pearl light respectively. All three fade with the front.
type Air = Pick<WeatherParams, "cloudCover" | "mist" | "rain" | "wetness"> & {
  bank: number; opening: number; pearl: number;
};
const skies = {
  pearl: { ...DAMP, bank: 0, opening: 0, pearl: 1 },
  fog: { cloudCover: 0.86, mist: 0.76, rain: 0, wetness: 0.73, bank: 1, opening: 0, pearl: 0 },
  drizzle: { cloudCover: 0.86, mist: 0.35, rain: 0.23, wetness: 0.81, bank: 0.17, opening: 0, pearl: 0 },
  downpour: { cloudCover: 0.99, mist: 0.42, rain: 0.96, wetness: 1, bank: 0.10, opening: 0, pearl: 0 },
  clearing: { cloudCover: 0.50, mist: 0.31, rain: 0, wetness: 0.98, bank: 0.57, opening: 0.56, pearl: 0 },
  sunbreak: { cloudCover: 0.24, mist: 0.09, rain: 0, wetness: 0.46, bank: 0, opening: 1, pearl: 0 },
  clear: { cloudCover: 0.06, mist: 0.025, rain: 0, wetness: 0.14, bank: 0, opening: 0, pearl: 0 },
} satisfies Record<string, Air>;

export type Sky = keyof typeof skies;
export type Forecast = Air & { dread: 0 };
export type Location = { x: number; z: number };
export type Preview = Sky | "tour" | null;

// Join short weather sequences at Pearl. No jump from hard rain to dry sun,
// and no dependence on how often the forecast was sampled before a sleep.
const sequences: readonly (readonly Sky[])[] = [
  ["pearl", "drizzle", "downpour", "clearing"],
  ["pearl", "fog", "drizzle", "fog"],
  ["pearl", "sunbreak", "clear", "sunbreak"],
  ["pearl", "fog", "sunbreak", "clear"],
  ["pearl", "downpour", "clearing", "sunbreak"],
  ["pearl", "drizzle", "fog", "sunbreak"],
];
const tour: readonly Sky[] = ["pearl", "fog", "drizzle", "downpour", "clearing", "sunbreak", "clear"];
const INTERVAL = 900;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
function ease(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t*t*(3 - 2*t);
}

function random(seed: number, slot: number): number {
  let h = seed ^ Math.imul(slot + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function skyAt(seed: number, slot: number): Sky {
  const sequence = Math.floor(slot / 4);
  const path = sequences[Math.floor(random(seed, sequence) * sequences.length)]!;
  return path[slot % 4]!;
}

// Each boundary can shift two minutes either way. Adjacent boundaries
// remain ordered, even at highway speeds or after skipping several days.
function boundary(seed: number, slot: number): number {
  return slot * INTERVAL + (random(seed ^ 0x487adc, slot) - 0.5) * 240;
}

export function front(a: Sky, b: Sky, progress: number): Forecast {
  const p: Air = skies[a], q: Air = skies[b];
  const t = ease(progress);
  // Clouds precede the first drops. On clearing, stop the rain early
  // and keep the tarmac wet as the light returns.
  const rain = q.rain > p.rain ? ease((progress - 0.25) / 0.75) : ease(progress / 0.66);
  const wetStart = q.wetness < p.wetness ? 0.4 : 0.25;
  const wet = ease((progress - wetStart) / (1 - wetStart));
  return {
    cloudCover: mix(p.cloudCover, q.cloudCover, t),
    mist: mix(p.mist, q.mist, t),
    rain: mix(p.rain, q.rain, rain),
    wetness: mix(p.wetness, q.wetness, wet),
    bank: mix(p.bank, q.bank, t), opening: mix(p.opening, q.opening, t),
    pearl: mix(p.pearl, q.pearl, t), dread: 0,
  };
}

/** Seconds of world time, including skipped nights. The sea is west (-X).
 * Fronts run inland at ~7 m/s, curling along the coast. Limit the delay
 * so any point on the endless highway stays in the same regional system. */
export function forecast(seed: number, seconds: number, at: Location, preview: Preview = null): Forecast {
  let w: Forecast;
  if (preview === "tour") {
    const step = Math.floor(seconds / 22);
    w = front(tour[step % tour.length]!, tour[(step + 1) % tour.length]!, (seconds % 22 - 10) / 12);
  } else if (preview !== null) {
    w = front(preview, preview, 0);
  } else {
    const phase = random(seed, -2) * 6.28;
    const delay = 178 * Math.tanh(at.x / 1250) + 94 * Math.sin(at.z / 1650 + phase);
    const time = Math.max(0, seconds - delay);
    let slot = Math.round(time / INTERVAL);
    if (time < boundary(seed, slot)) slot--;
    slot = Math.max(0, slot);
    const remaining = boundary(seed, slot + 1) - time;
    const duration = 90 + 110 * random(seed ^ 0x10df, slot);
    w = front(skyAt(seed, slot), skyAt(seed, slot + 1), 1 - remaining / duration);
  }

  // Openings and showers travel over a stationary player, too. Use the
  // same position for a return journey, never a per-frame random draw.
  const wave = Math.sin(at.x * 0.003 - seconds * 0.021 + random(seed, -3) * 6.28
    + 0.66 * Math.sin(at.z * 0.004 - seconds * 0.013));
  w.cloudCover += w.opening * (0.04 + 0.14 * wave);
  // Local fog moves in the wind field. Walking through it must not
  // also advance the background air's slow change in density.
  w.mist *= 1 + 0.055 * Math.sin(random(seed, -3) * 6.28 - seconds * 0.021);
  w.rain *= 0.95 + 0.05 * wave;
  return w;
}

export function waterPreset(w: WeatherParams): WeatherPresetName {
  if (w.rain > 0.1) return "rain";
  if (w.mist > 0.63) return "mist";
  if (w.cloudCover < 0.15) return "clear";
  return w.cloudCover < 0.5 ? "bright" : "overcast";
}

export function previewOf(value: string | null): Preview {
  if (value === "tour") return value;
  return value && Object.hasOwn(skies, value) ? value as Sky : null;
}
