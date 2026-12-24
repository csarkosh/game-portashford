/**
 * The live game's joinery (`masonry.ts`) as the town's polygons: boxes and rods given one of four surfaces by the colour the live game names (timber, block and lichen, roof, and every other
 * colour on iron), tinted as its shader tints them, times the tier's gain (`night.ts`, `church`). The belfry, the churchyard wall and the emergency phone are all laid with it. Pure.
 */
import { MeshBuilder, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import { PAINT_GAIN, townLayer, type LayerName } from "../town/townLayers.js";
import type { Surface } from "../town/townSurface.js";
import type { ChurchFrame } from "./churchFrame.js";
import { linearOf } from "./colour.js";
import { nightFor } from "./night.js";
import { GROUND_Y } from "./redWorld.js";

// ---- what a piece is made of (the live game's rule, `masonry.ts`) ----

export type Kind = "timber" | "block" | "lichen" | "roof" | "iron";
const LAYER: Record<Kind, LayerName> = { timber: "planks_weathered", block: "stone", lichen: "stone", roof: "roof_shingle", iron: "metal_aged" };
/** What the church's meshes are made of: the town layers the episode loads for it, from the table above (timber, stone, roof, iron), each once. */
export const CHURCH_LAYERS: readonly LayerName[] = [...new Set(Object.values(LAYER))];
/** The metres a texture tile spans in the live game: wood and stone 2, roof 1.68, iron 0.83. */
const LIVE_TILE: Record<Kind, number> = { timber: 2, block: 2, lichen: 2, roof: 1.68, iron: 0.83 };
/** The live game's colours (`church.ts`, `masonry.ts`): all but the iron's are overwritten by the tint below, and so only name the surface. */
export const IRON = 0x443d35;
/** The live tint of a surface (iron's is its colour times 6). The roof's and the iron's textures are neutral detail the town's shader doubles, so they take half of it. */
const TINT: Record<Exclude<Kind, "iron">, Rgb> = { timber: [3.35, 2.64, 2.16], block: [0.98, 1.0, 0.93], lichen: [0.98, 1.0, 0.93], roof: [1.08, 1.12, 1.16] };
/** What of the live tint a painted layer (roof, iron) takes: the town's shader multiplies its neutral texture by `PAINT_GAIN`, so the share is its inverse. */
export const PAINTED_SHARE = 1 / PAINT_GAIN;

export const smooth = (x: number, a: number, b: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** How scene points and directions become world ones. */
export type Mapper = { pos(x: number, y: number, z: number): Vec3; dir(x: number, y: number, z: number): Vec3 };
export const churchMapper = (frame: ChurchFrame): Mapper => ({
  pos: (x, y, z) => [frame.origin.x + frame.right.x * x + frame.forward.x * z, GROUND_Y + y, frame.origin.z + frame.right.z * x + frame.forward.z * z],
  dir: (x, y, z) => [frame.right.x * x + frame.forward.x * z, y, frame.right.z * x + frame.forward.z * z],
});
/** The world's own axes (the wall is laid in plan, in world points). */
export const worldMapper: Mapper = { pos: (x, y, z) => [x, GROUND_Y + y, z], dir: (x, y, z) => [x, y, z] };

/** `gain` multiplies the tier's gain for this one piece (the phone box's tint is tuned on its own). */
export type PieceOptions = { bottom?: boolean; colour?: number; wear?: number; gain?: number };

/** Boxes and rods of the live game's four surfaces, as the town's polygons with a surface each. */
export class Joinery {
  readonly mb = new MeshBuilder();
  private parts = 0;
  private readonly gain: Record<Kind, number>;
  constructor(readonly map: Mapper, tier: string, private readonly lichenWear: number) {
    const g = nightFor(tier).church;
    this.gain = { timber: g.timber, block: g.stone, lichen: g.stone, roof: g.roof, iron: g.iron };
  }

  /** The tint of one corner at world point `p` facing `n`: the live tint, its foot occlusion, the tier's gain (and a jitter on iron, as the live `Form.add` gives). */
  private tint(kind: Kind, p: Vec3, n: Vec3, id: number, colour: number, own = 1): Rgb {
    const y = p[1] - GROUND_Y;
    const foot = 1 - smooth(y, 0.06, 1.49);
    const occlusion = (1 - 0.46 * foot) * (0.71 + 0.29 * Math.max(0, n[1] + 0.72));
    const shade = occlusion * (0.93 + 0.11 * Math.sin(id * 0.387 * 21));
    let base: Rgb;
    if (kind === "iron") {
      const jitter = 0.85 + 0.15 * Math.sin(89 * y + 7 * p[2] + 17 * p[0]);
      const live = linearOf(colour);
      base = [live[0] * 6 * jitter * PAINTED_SHARE, live[1] * 6 * jitter * PAINTED_SHARE, live[2] * 6 * jitter * PAINTED_SHARE];
    } else {
      const t = TINT[kind];
      const share = kind === "roof" ? PAINTED_SHARE : 1;
      base = [t[0] * share, t[1] * share, t[2] * share];
    }
    const k = shade * this.gain[kind] * own;
    return [base[0] * k, base[1] * k, base[2] * k];
  }

  private surface(kind: Kind, origin: Vec3, u: Vec3, v: Vec3, wear: number): Surface {
    const tile = townLayer(LAYER[kind]).tile[0];
    return {
      layer: LAYER[kind], frame: { origin, u, v }, scale: tile / LIVE_TILE[kind],
      // Moss lies over the lichen courses, thicker at the foot; the stone courses wear a little.
      ...(wear > 0 ? { wear: (p: Vec3): number => wear * (0.55 + 0.45 * (1 - smooth(p[1] - GROUND_Y, 0.06, 1.49))), wearKind: "moss" as const } : {}),
    };
  }

  /** The wear a kind's pieces carry by default. */
  private wearOf(kind: Kind, given: number | undefined): number {
    if (given !== undefined) return given;
    return kind === "lichen" ? this.lichenWear : kind === "block" ? this.lichenWear * 0.3 : 0;
  }

  /** A box of `size` (full lengths along the axes `A`) centred on world point `c`. The bottom face is left out where `bottom` is false. */
  box(kind: Kind, c: Vec3, A: readonly [Vec3, Vec3, Vec3], size: Vec3, o: PieceOptions = {}): void {
    const id = this.parts++;
    const h: Vec3 = [size[0] / 2, size[1] / 2, size[2] / 2];
    const live = LIVE_TILE[kind];
    const offset = (id * 0.387) % 1;
    const upright = kind === "timber" && size[1] > Math.max(size[0], size[2]);
    const turn = upright || kind === "roof";
    const wear = this.wearOf(kind, o.wear);
    const colour = o.colour ?? IRON;
    for (let a = 0; a < 3; a++) {
      for (const s of [-1, 1]) {
        if (a === 1 && s < 0 && o.bottom === false) continue;
        const n = add([0, 0, 0], A[a] as Vec3, s);
        const b = (a + 1) % 3, d = (a + 2) % 3;
        const centre = add(c, n, h[a] as number);
        const corners = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([p, q]): Vec3 => add(add(centre, A[b] as Vec3, p * (h[b] as number)), A[d] as Vec3, q * (h[d] as number)));
        let u = a === 1 ? A[0] : a === 2 ? A[0] : A[2];
        let v = a === 1 ? A[2] : A[1];
        if (turn) [u, v] = [v, u];
        const origin = add(c, u, -offset * live);
        this.mb.poly(corners, n, corners.map((p) => this.tint(kind, p, n, id, colour, o.gain)), this.surface(kind, origin, u, v, wear));
      }
    }
  }

  /**
   * An ellipsoid (the live game's `oval`: a unit sphere scaled by `r`, so `r` are its radii) centred on world point `c`, its radii along the axes `A`, of `lat` rings and `lon` sides: a grid
   * of the town's builder on the kind's layer, tinted as a box of that kind is. Its UVs run round and down in metres, over the live game's tile.
   */
  oval(kind: Kind, c: Vec3, A: readonly [Vec3, Vec3, Vec3], r: Vec3, lat: number, lon: number, o: PieceOptions = {}): void {
    const id = this.parts++;
    const colour = o.colour ?? IRON;
    const tile = townLayer(LAYER[kind]).tile;
    const live = LIVE_TILE[kind];
    const rows: Vec3[][] = [];
    for (let i = 0; i <= lat; i++) {
      const p = (i / lat) * Math.PI;
      rows.push(Array.from({ length: lon + 1 }, (_, j): Vec3 => {
        const a = (j / lon) * Math.PI * 2;
        return add(add(add(c, A[0], Math.cos(a) * Math.sin(p) * r[0]), A[1], Math.cos(p) * r[1]), A[2], Math.sin(a) * Math.sin(p) * r[2]);
      }));
    }
    const at = (i: number, j: number): Rgb => {
      const p = rows[i]![j]!;
      return this.tint(kind, p, unit([p[0] - c[0], p[1] - c[1], p[2] - c[2]]), id, colour, o.gain);
    };
    const round = Math.PI * 2 * Math.max(r[0], r[2]), down = Math.PI * r[1];
    this.mb.grid(rows, c, {
      layer: LAYER[kind], colour: at, tint: at,
      uv: (i, j) => [(j / lon) * (round / live) * tile[0] + ((id * 0.387) % 1) * tile[0], (i / lat) * (down / live) * tile[1]],
    });
  }

  /** A rod from `a` to `b` (world points) of `sides` sides, radius `ra` at `a` and `rb` at `b`, capped, a hair longer at each end as the live game's are. */
  rod(kind: Kind, a: Vec3, b: Vec3, ra: number, rb: number, sides: number, o: PieceOptions = {}): void {
    const id = this.parts++;
    const axis = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const p0 = add(a, axis, -0.0015), p1 = add(b, axis, 0.0015);
    const u = unit(Math.abs(axis[1]) > 0.95 ? cross(axis, [1, 0, 0]) : cross(axis, [0, 1, 0]));
    const w = cross(axis, u);
    const live = LIVE_TILE[kind];
    const offset = (id * 0.387) % 1;
    const wear = this.wearOf(kind, o.wear);
    const colour = o.colour ?? IRON;
    const ring = (c: Vec3, r: number, i: number): Vec3 => {
      const t = ((i + 0.5) / sides) * Math.PI * 2;
      return add(add(c, u, Math.cos(t) * r), w, Math.sin(t) * r);
    };
    for (let i = 0; i < sides; i++) {
      const t = ((i + 1) / sides) * Math.PI * 2;
      const n = add([0, 0, 0], u, Math.cos(t)) as Vec3;
      const hint = add(n, w, Math.sin(t));
      const corners = [ring(p0, ra, i), ring(p0, ra, i + 1), ring(p1, rb, i + 1), ring(p1, rb, i)];
      const across = unit(cross(hint, axis));
      this.mb.poly(corners, hint, corners.map((p) => this.tint(kind, p, hint, id, colour, o.gain)), this.surface(kind, add(a, axis, -offset * live), axis, across, wear));
    }
    for (const [c, r, nrm] of [[p1, rb, axis], [p0, ra, add([0, 0, 0], axis, -1)]] as const) {
      if (!(r > 0)) continue;
      const corners = Array.from({ length: sides }, (_, i) => ring(c, r, i));
      this.mb.poly(corners, nrm, corners.map((p) => this.tint(kind, p, nrm, id, colour, o.gain)), this.surface(kind, add(a, axis, -offset * live), u, w, wear));
    }
  }
}
