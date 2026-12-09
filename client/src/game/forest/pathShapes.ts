/**
 * The shapes the foot path's clutter (`pathClutter.ts`) is made of, as smooth shaded grids (`MeshBuilder.grid`: vertices shared, normals averaged, so a stone or a log is round and costs a third of what a faceted one does):
 * a lump (a stone, a boulder, a stump: rings of corners about a middle, the last ring closing to a point), and a tube (a log, a root: rings along a line). Looks are the forest's own: the stone layer with moss, `planks_weathered` for bark
 * (the `bark` material's layer and scale 2, so the texture is laid twice as fine) and for sawn wood. Everything is in world coordinates, one builder, no state.
 */
import { MeshBuilder, hash01, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import type { LayerName } from "../town/townLayers.js";
import { surfaceOf, unit } from "./cabinGeometry.js";

export type Ground = (x: number, z: number) => number;

type Tone = { readonly layer: LayerName; readonly tint: Rgb; readonly colour: Rgb };

const times = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

/**
 * The stone layer's own picture is warm (its mean, linear: 0.077, 0.059, 0.029), and a tint multiplies it, so a tint near the shelter's `[1.9, 1.9, 1.85]` came out terracotta. The tint here is the grey the terrain's rock is (`ROCK` of the engine's
 * `terrainSurface.ts`, 0.081 on every channel; 0.085 here) divided by that mean, so the result is neutral.
 */
export const STONE_GREY = 0.085;
export const STONE_TINT: Rgb = [STONE_GREY / 0.0767, STONE_GREY / 0.0585, STONE_GREY / 0.0293];

/** The tones: each varied by `id`. Bark is the shelter's log colour (`LOG_COL` [0.3, 0.22, 0.14], tint [2.2, 1.95, 1.7]) at 0.2 of its brightness (0.35 of the earlier 0.55 figure), a little redder, colour AND tint together (a dark colour with a pale tint renders pale). */
export function toneOf(kind: "stone" | "bark" | "cut" | "top" | "tread", id: number): Tone {
  const v = 0.8 + 0.3 * hash01(id, 41);
  switch (kind) {
    case "stone": {
      const k = 0.9 + 0.2 * hash01(id, 41);
      return { layer: "stone", tint: times(STONE_TINT, k), colour: [STONE_GREY * k, STONE_GREY * k, STONE_GREY * k] };
    }
    case "bark":
      return { layer: "planks_weathered", tint: times([0.38, 0.22, 0.12], v), colour: times([0.055, 0.03, 0.015], v) };
    // A sawn face: a warm pale tan (0.6 of the earlier figure).
    case "cut":
      return { layer: "planks_weathered", tint: times([1.716, 1.344, 1.056], v), colour: times([0.216, 0.162, 0.102], v) };
    // A rotting stump's crumbled top: a dark rotting red-brown (0.6 of the earlier figure).
    case "top":
      return { layer: "planks_weathered", tint: times([0.4, 0.28, 0.22], v), colour: times([0.06, 0.04, 0.032], v) };
    case "tread":
      return { layer: "mud", tint: [0.62, 0.52, 0.42], colour: [0.3, 0.25, 0.2] };
  }
}

/** A flat face of one tone (a log's cut end, a stump's top, the earth behind a log): its corners, the way it faces, the tone and the wear (grime, with `moss` over it). */
export function face(b: MeshBuilder, pts: readonly Vec3[], hint: Vec3, tone: Tone, moss = 0, grime = 0.2, scale = 1): void {
  const a = pts[0] as Vec3;
  const c = pts[1] as Vec3;
  const u = unit([c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
  const h = unit(hint);
  const v = unit([h[1] * u[2] - h[2] * u[1], h[2] * u[0] - h[0] * u[2], h[0] * u[1] - h[1] * u[0]]);
  const f = { origin: a, u: [u[0] / scale, u[1] / scale, u[2] / scale] as Vec3, v: [v[0] / scale, v[1] / scale, v[2] / scale] as Vec3 };
  b.poly(pts, hint, tone.colour, surfaceOf({ layer: tone.layer, tint: tone.tint, colour: tone.colour, wear: grime, kind: "grime", wear2: moss, kind2: "moss" }, f));
}

export type Ring = {
  /** Radii along the lump's two axes, metres. */
  readonly rx: number;
  readonly rz: number;
  /** The height of a corner at (x, z). */
  readonly y: (x: number, z: number) => number;
};

export type LumpOpt = {
  readonly cx: number;
  readonly cz: number;
  readonly n: number;
  /** The turn of the lump's axes, radians. */
  readonly turn: number;
  readonly id: number;
  /** How far each corner's radius is varied, a share. */
  readonly vary: number;
  readonly kind: "stone" | "bark";
  /** Moss at ring i, corner j (0 to 1). */
  readonly moss: (i: number, j: number, angle: number) => number;
  readonly rings: readonly Ring[];
};

/** The corners of ring `i` of a lump. */
export function lumpRing(o: LumpOpt, i: number): Vec3[] {
  const ring = o.rings[i] as Ring;
  const out: Vec3[] = [];
  const cs = Math.cos(o.turn);
  const sn = Math.sin(o.turn);
  for (let j = 0; j <= o.n; j++) {
    const jj = j % o.n;
    const a = (jj / o.n) * Math.PI * 2;
    const vary = 1 + o.vary * (hash01(o.id, 100 + jj) * 2 - 1);
    const lx = Math.cos(a) * ring.rx * vary;
    const lz = Math.sin(a) * ring.rz * vary;
    const x = o.cx + lx * cs - lz * sn;
    const z = o.cz + lx * sn + lz * cs;
    out.push([x, ring.y(x, z), z]);
  }
  return out;
}

/** A lump: rings of `n` corners (each ring's first corner repeated to close it), smooth shaded, the layer and tint of its kind. */
export function lump(b: MeshBuilder, o: LumpOpt): void {
  const rows = o.rings.map((_, i) => lumpRing(o, i));
  const tone = toneOf(o.kind, o.id);
  const mean = (rows[0] as Vec3[]).reduce((s, p) => s + p[1], 0) / (o.n + 1);
  const top = (rows[rows.length - 1] as Vec3[])[0] as Vec3;
  const mid: Vec3 = [o.cx, (mean + top[1]) / 2, o.cz];
  const k = o.kind === "stone" ? 1 : 2;
  const around = 2 * Math.PI * Math.max((o.rings[0] as Ring).rx, 0.05);
  b.grid(rows, mid, {
    colour: tone.colour,
    layer: tone.layer,
    tint: tone.tint,
    uv: (i, j) => [(j / o.n) * around * k + hash01(o.id, 7) * 3, i * 0.3 * k],
    wear: () => [o.kind === "stone" ? 0.15 : 0.3, "grime"],
    wear2: (i, j) => [o.moss(i, j % o.n, ((j % o.n) / o.n) * Math.PI * 2), "moss"],
  });
}

export type TubePt = { readonly x: number; readonly y: number; readonly z: number; readonly r: number };

export type TubeOpt = {
  readonly n: number;
  readonly id: number;
  readonly kind: "bark";
  /** Moss on the upper side (0 to 1), and a little all round. */
  readonly moss: number;
  /** The bottom quads (the buried side) are left out. */
  readonly skipBottom: boolean;
  /** The ends: `"cut"` a pale sawn face, `"bark"` a face in the bark's look, null none. */
  readonly capA: "cut" | "bark" | null;
  readonly capB: "cut" | "bark" | null;
};

/** The ring of corners of a tube at point `i`: `n` corners round the line at that point, the first repeated at the end. */
export function tubeRing(pts: readonly TubePt[], i: number, n: number): Vec3[] {
  const a = pts[Math.max(0, i - 1)] as TubePt;
  const c = pts[Math.min(pts.length - 1, i + 1)] as TubePt;
  const p = pts[i] as TubePt;
  const t = unit([c.x - a.x, c.y - a.y, c.z - a.z]);
  // Across: the line crossed with up; along a vertical line, the x axis.
  let sx = t[1] * 0 - t[2] * 1;
  let sz = t[0] * 1 - t[1] * 0;
  const sl = Math.sqrt(sx * sx + sz * sz);
  if (sl < 1e-6) {
    sx = 1;
    sz = 0;
  } else {
    sx /= sl;
    sz /= sl;
  }
  const s: Vec3 = [sx, 0, sz];
  // Up across the line: side crossed with the line.
  const v: Vec3 = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]];
  const out: Vec3[] = [];
  for (let j = 0; j <= n; j++) {
    const th = ((j % n) / n) * Math.PI * 2;
    const cs = Math.cos(th) * p.r;
    const sn = Math.sin(th) * p.r;
    out.push([p.x + s[0] * cs + v[0] * sn, p.y + s[1] * cs + v[1] * sn, p.z + s[2] * cs + v[2] * sn]);
  }
  return out;
}

/** A tube through `pts` (at least two), smooth shaded round, with its ends. */
export function tube(b: MeshBuilder, pts: readonly TubePt[], o: TubeOpt): void {
  if (pts.length < 2) return;
  const rows = pts.map((_, i) => tubeRing(pts, i, o.n));
  const tone = toneOf(o.kind, o.id);
  const along: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1] as TubePt;
    const c = pts[i] as TubePt;
    along.push((along[i - 1] as number) + Math.sqrt((c.x - a.x) ** 2 + (c.y - a.y) ** 2 + (c.z - a.z) ** 2));
  }
  const r0 = (pts[0] as TubePt).r;
  const k = 2;
  const upside = (j: number): number => Math.sin(((j % o.n) / o.n) * Math.PI * 2);
  b.grid(
    rows,
    pts.map((p): Vec3 => [p.x, p.y, p.z]),
    {
      colour: tone.colour,
      layer: tone.layer,
      tint: tone.tint,
      uv: (i, j) => [(along[i] as number) * k + hash01(o.id, 9) * 3, (j / o.n) * 2 * Math.PI * r0 * k],
      wear: () => [0.12, "grime"],
      // Moss on the upper half (o.moss at the very top, 0.65 of it at the sides), a little under.
      wear2: (_i, j) => [upside(j) > 0 ? o.moss * (0.65 + 0.35 * upside(j)) : 0.08, "moss"],
    },
    o.skipBottom ? (_i, j) => Math.sin((((j + 0.5) % o.n) / o.n) * Math.PI * 2) < -0.35 : undefined,
  );
  const capOf = (i: number, kind: "cut" | "bark", sign: number): void => {
    const ring = (rows[i] as Vec3[]).slice(0, o.n);
    const a = pts[Math.max(0, i - 1)] as TubePt;
    const c = pts[Math.min(pts.length - 1, i + 1)] as TubePt;
    const t = unit([c.x - a.x, c.y - a.y, c.z - a.z]);
    face(b, sign > 0 ? ring : ring.slice().reverse(), [t[0] * sign, t[1] * sign, t[2] * sign], toneOf(kind === "cut" ? "cut" : "bark", o.id + 5), kind === "cut" ? 0.05 : 0.2);
  };
  if (o.capA !== null) capOf(0, o.capA, -1);
  if (o.capB !== null) capOf(pts.length - 1, o.capB, 1);
}
