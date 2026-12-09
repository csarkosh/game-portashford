/**
 * What a foot path's drawing (`pathGeometry.ts`) and its clutter (`pathClutter.ts`) both read of one routed piece (`pathRoute.ts`): the metres along it to each station, its direction, its width, and how steeply it climbs. Each is a function of the piece alone,
 * never of the chunk that asks (the piece is cut into chunks that share their end stations, and both must give the same bits), made once for a piece and kept (it allocates; never per frame).
 */
import { hash01 } from "../town/meshBuilder.js";
import type { PathPiece } from "./pathRoute.js";

/** The tread's half width runs from `HALF_MIN` to `HALF_MIN + HALF_SPAN`, metres, on a wave of 6 to 14 m, and tapers to nothing over `TAPER` at each end of a piece. */
export const HALF_MIN = 0.5;
export const HALF_SPAN = 0.25;
export const TAPER = 3;
/** The tread's centre stands this far over the ground (the shoulders a berm on top of it). */
export const PATH_LIFT = 0.02;
/** The fringe beyond the tread's edge reaches from `FRINGE_MIN` to `FRINGE_MIN + FRINGE_SPAN`, metres, hashed per station and side. */
export const FRINGE_MIN = 0.05;
export const FRINGE_SPAN = 0.3;

export type PathFrame = {
  readonly n: number;
  /** Metres along the piece to each station. */
  readonly s: Float64Array;
  readonly total: number;
  /** The unit direction of the piece at each station (the line between its neighbours). */
  readonly tx: Float64Array;
  readonly tz: Float64Array;
  /** The tread's half width at each station, tapered at the ends. */
  readonly half: Float64Array;
  /** Over the three stations about each, the ground's rise over the run along the piece: its absolute value and its sign (the metres of height per metre, positive where the piece climbs toward higher stations). */
  readonly grad: Float64Array;
  readonly slope: Float64Array;
  /** A number of the piece's own, from where it begins, that every hashed schedule of its clutter starts from. */
  readonly key: number;
};

/** The hash that makes a station's raggedness: of its own place, so that both chunks that hold it agree. */
export function stationHash(piece: PathPiece, k: number, salt: number): number {
  return hash01(Math.round((piece.xs[k] as number) * 64) + Math.imul(Math.round((piece.zs[k] as number) * 64), 7919), salt);
}

/** A hash of the piece's key, an index and a salt. */
export function hh(key: number, n: number, salt: number): number {
  return hash01(key + Math.imul(n | 0, 0x27d4eb2f), salt);
}

const KEPT = new WeakMap<PathPiece, PathFrame>();

export function frameOf(piece: PathPiece): PathFrame {
  const hit = KEPT.get(piece);
  if (hit !== undefined) return hit;
  const n = piece.xs.length;
  const s = new Float64Array(n);
  for (let k = 1; k < n; k++) s[k] = (s[k - 1] as number) + Math.hypot((piece.xs[k] as number) - (piece.xs[k - 1] as number), (piece.zs[k] as number) - (piece.zs[k - 1] as number));
  const total = n > 0 ? (s[n - 1] as number) : 0;
  const key = Math.round((piece.xs[0] as number) * 64) + Math.imul(Math.round((piece.zs[0] as number) * 64), 7919);
  const lambda = 6 + 8 * hash01(key, 21);
  const phase = 2 * Math.PI * hash01(key, 22);
  const t0 = piece.startTaper ?? TAPER;
  const tx = new Float64Array(n);
  const tz = new Float64Array(n);
  const half = new Float64Array(n);
  const grad = new Float64Array(n);
  const slope = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const a = Math.max(0, k - 1);
    const b = Math.min(n - 1, k + 1);
    const dx = (piece.xs[b] as number) - (piece.xs[a] as number);
    const dz = (piece.zs[b] as number) - (piece.zs[a] as number);
    const l = Math.sqrt(dx * dx + dz * dz) || 1;
    tx[k] = dx / l;
    tz[k] = dz / l;
    const sk = s[k] as number;
    const taper = Math.min(1, t0 > 0 ? sk / t0 : 1, (total - sk) / TAPER);
    const wave = 0.5 + 0.5 * Math.sin((2 * Math.PI * sk) / lambda + phase);
    half[k] = (HALF_MIN + HALF_SPAN * wave) * Math.max(0, taper);
    const run = (s[b] as number) - (s[a] as number);
    const rise = (piece.hs[b] as number) - (piece.hs[a] as number);
    slope[k] = run > 1e-9 ? rise / run : 0;
    grad[k] = Math.abs(slope[k] as number);
  }
  const f: PathFrame = { n, s, total, tx, tz, half, grad, slope, key };
  KEPT.set(piece, f);
  return f;
}

/** The index of the station at or before `along` metres (the last but one at the very end). */
export function stationBefore(f: PathFrame, along: number): number {
  let lo = 0;
  let hi = f.n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((f.s[mid] as number) <= along) lo = mid;
    else hi = mid;
  }
  return lo;
}

export type Spot = { x: number; z: number; tx: number; tz: number; half: number; slope: number; k: number };

/** The piece at `along` metres, between its stations: the place, the direction (unit), the half width and the slope. */
export function spotAt(f: PathFrame, piece: PathPiece, along: number, out: Spot): Spot {
  const k = stationBefore(f, along);
  const a = f.s[k] as number;
  const u = Math.min(1, Math.max(0, (along - a) / Math.max(1e-9, (f.s[k + 1] as number) - a)));
  out.x = (piece.xs[k] as number) + ((piece.xs[k + 1] as number) - (piece.xs[k] as number)) * u;
  out.z = (piece.zs[k] as number) + ((piece.zs[k + 1] as number) - (piece.zs[k] as number)) * u;
  let tx = (f.tx[k] as number) + ((f.tx[k + 1] as number) - (f.tx[k] as number)) * u;
  let tz = (f.tz[k] as number) + ((f.tz[k + 1] as number) - (f.tz[k] as number)) * u;
  const l = Math.sqrt(tx * tx + tz * tz) || 1;
  tx /= l;
  tz /= l;
  out.tx = tx;
  out.tz = tz;
  out.half = (f.half[k] as number) + ((f.half[k + 1] as number) - (f.half[k] as number)) * u;
  out.slope = (f.slope[k] as number) + ((f.slope[k + 1] as number) - (f.slope[k] as number)) * u;
  out.k = k;
  return out;
}

export type Near = { d: number; half: number; along: number; seg: number };

/** The nearest point of the piece's line (the segments from station `a` to `b`) to `(x, z)`: the distance, the half width and the metres along the piece there, and the segment's index. */
export function nearestOnRoute(f: PathFrame, piece: PathPiece, x: number, z: number, a: number, b: number, out: Near): Near {
  let best = Infinity;
  const lo = Math.max(0, a);
  const hi = Math.min(f.n - 1, b);
  out.d = Infinity;
  out.half = 0;
  out.along = 0;
  out.seg = lo;
  for (let k = lo; k < hi; k++) {
    const x0 = piece.xs[k] as number;
    const z0 = piece.zs[k] as number;
    const dx = (piece.xs[k + 1] as number) - x0;
    const dz = (piece.zs[k + 1] as number) - z0;
    const l2 = dx * dx + dz * dz;
    const u = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / l2));
    const ex = x - (x0 + dx * u);
    const ez = z - (z0 + dz * u);
    const d = Math.sqrt(ex * ex + ez * ez);
    if (d < best) {
      best = d;
      out.d = d;
      out.half = (f.half[k] as number) + ((f.half[k + 1] as number) - (f.half[k] as number)) * u;
      out.along = (f.s[k] as number) + ((f.s[k + 1] as number) - (f.s[k] as number)) * u;
      out.seg = k;
    }
  }
  return out;
}
