import { along, type RoutePoint } from "./passage.js";
import { standsClear } from "./home.js";
import { LAMP_RADIUS } from "../town/watchLights.js";

export type Figure = {
  readonly who: "her" | "mother" | "father" | "brother";
  readonly model: "f" | "m";
  readonly clip: string;
  readonly x: number; readonly z: number;
  readonly yaw: number;
  readonly from: number;
  readonly until?: number;
};
export type Prop = { readonly kind: "chair" | "table" | "bench" | "plate" | "door"; readonly x: number; readonly z: number; readonly yaw: number; readonly from: number };
export type Memory = { readonly figures: readonly Figure[]; readonly props: readonly Prop[]; readonly seconds: number };

export const MEMORY_FADE = 1.2;

const fig = (who: Figure["who"], model: Figure["model"], clip: string, x: number, z: number, yaw: number, from: number, until?: number): Figure =>
  until === undefined ? { who, model, clip, x, z, yaw, from } : { who, model, clip, x, z, yaw, from, until };
const prop = (kind: Prop["kind"], x: number, z: number, yaw: number, from: number): Prop => ({ kind, x, z, yaw, from });

// The family sits behind and at the left end of the table, facing her; her own chair stands nearest the road, empty, its back to the road.
const DINNER = [
  fig("father", "m", "sit_eat", -0.45, -0.6, 0, 0),
  fig("mother", "f", "sit_table", 0.45, -0.6, 0, 0.8),
  fig("brother", "m", "sit_eat", -1.1, 0, Math.PI / 2, 1.6),
];

// By lanterns lit: the porch, the dinner table, the bench.
export const MEMORIES: readonly [Memory, Memory, Memory] = [
  { figures: [fig("her", "f", "wait", 0.25, 0, -0.35, 0), fig("mother", "f", "talk", -0.3, -0.1, 1.1, 2.5)], props: [prop("door", 0, -1.1, 0, 0)], seconds: 9 },
  {
    figures: DINNER,
    props: [
      prop("table", 0, 0, 0, 0),
      ...DINNER.map(f => prop("chair", f.x, f.z, f.yaw, f.from)),
      prop("chair", 0, 0.6, Math.PI, 3),
      prop("plate", 0, 0.28, 0, 3.6),
    ],
    seconds: 10,
  },
  {
    figures: [fig("mother", "f", "sit_rest", -0.3, 0, 0, 0), fig("her", "f", "wait", 1.5, 0.3, -0.9, 0.5, 4), fig("her", "f", "sit_rest", 0.3, 0, 0, 4.6)],
    props: [prop("bench", 0, -0.05, 0, 0)],
    seconds: 10,
  },
];

/**
 * What a memory says: one cue of the walk's recording (`homeMusic.ts` `CUES`, captioned by `words.ts` `THOUGHTS`), from `at` seconds into the
 * memory, heard from the scene point (x, z) where its speaker is: the mother on the porch, the family at the table, herself at the bench.
 */
export type MemoryLine = { readonly cue: number; readonly at: number; readonly x: number; readonly z: number };
export const MEMORY_LINES: readonly [MemoryLine, MemoryLine, MemoryLine] = [
  { cue: 11, at: 3.0, x: -0.3, z: -0.1 },
  { cue: 23, at: 4.2, x: 0, z: -0.6 },
  { cue: 13, at: 3.4, x: 0.3, z: 0 },
];

export type Posed = { readonly shown: number; readonly clipTime: number };

const ramp = (t: number, at: number) => Math.min(1, Math.max(0, (t - at) / MEMORY_FADE));

/** How shown a figure is `t` seconds into its memory (0 before the memory begins): the one arithmetic `memoryAt` and the drawing both read. */
export function figureShown(f: Figure, t: number): number {
  return t < 0 ? 0 : ramp(t, f.from) * (f.until === undefined ? 1 : 1 - ramp(t, f.until));
}
/** How far into its clip a figure is `t` seconds into a memory of `seconds` (held at the memory's end). */
export function figureClipTime(f: Figure, seconds: number, t: number): number {
  return t < 0 ? 0 : Math.max(0, Math.min(t, seconds) - f.from);
}
/** How shown a prop is `t` seconds into its memory. */
export function propShown(p: Prop, t: number): number {
  return t < 0 ? 0 : ramp(t, p.from);
}

export function memoryAt(m: Memory, t: number): { figures: Posed[]; props: number[] } {
  return {
    figures: m.figures.map(f => ({ shown: figureShown(f, t), clipTime: figureClipTime(f, m.seconds, t) })),
    props: m.props.map(p => propShown(p, t)),
  };
}

export type Spot = { readonly x: number; readonly z: number; readonly yaw: number };

// A scene point (sx, sz) in the world: scene +z is the spot's facing, scene +x its right.
export function toWorld(spot: Spot, sx: number, sz: number): { x: number; z: number } {
  return toWorldInto(spot, sx, sz, { x: 0, z: 0 });
}
/** `toWorld` written into `out` (which it returns), for a caller that runs every frame. */
export function toWorldInto(spot: Spot, sx: number, sz: number, out: { x: number; z: number }): { x: number; z: number } {
  const c = Math.cos(spot.yaw), s = Math.sin(spot.yaw);
  out.x = spot.x + sx * c + sz * s;
  out.z = spot.z - sx * s + sz * c;
  return out;
}

const WIDE = 3.2, DEEP = 2.4;

export function memorySpot(seed: number, route: RoutePoint[], refuge: { x: number; z: number; path: number }, clear: (x: number, z: number) => boolean = (x, z) => standsClear(seed, x, z)): Spot | null {
  const p = along(route, refuge.path), a = along(route, refuge.path - 2), b = along(route, refuge.path + 2);
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
  for (const side of [1, -1]) for (const d of [3.4, 2.8, 4.0]) {
    const cx = p.x + side * d * dz, cz = p.z - side * d * dx;
    if (Math.hypot(cx - refuge.x, cz - refuge.z) > LAMP_RADIUS - 1) continue;
    const spots: [number, number][] = [[0, 0], ...[-1, 1].flatMap(i => [-1, 1].map(j => [i, j] as [number, number]))];
    const fits = spots.every(([i, j]) => clear(cx + i * WIDE / 2 * dx + j * DEEP / 2 * dz, cz + i * WIDE / 2 * dz - j * DEEP / 2 * dx));
    if (fits) return { x: cx, z: cz, yaw: Math.atan2(p.x - cx, p.z - cz) };
  }
  return null;
}
