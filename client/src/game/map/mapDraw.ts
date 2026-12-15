/**
 * Draws the map through a `MapCtx`: from the data through a view, back to front, only the parts of the grid the view shows. The grid's
 * 64 m cells are what the data is indexed by; the paths are made for a tile of 4 by 4 cells (256 m), once, in world metres, one path for
 * each class of feature, and drawn under the view's transform. A frame is then a few dozen path fills and strokes (a dozen for each tile
 * it shows, and a minimap shows a few tiles) and not a call for each feature, nor for each of the cells (which, driving, would be
 * several hundred operations a frame).
 *
 * Drawing operations are counted (`ops`), so that what a frame costs can be read.
 */
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { windowsOf } from "../../sim/roadside/windows.js";
import { BEACH, GAS } from "../../sim/town/roadsideTuning.js";
import { stationName } from "../../sim/roadside/names.js";
import { turnoutsNear } from "../../sim/valleyStops/lookup.js";
import { turnoutCentreAt, type Turnout } from "../../sim/valleyStops/record.js";
import { PASS } from "../../sim/town/passSites.js";
import { regionalEnd, type StopMark } from "./mapRegion.js";
import { TERRAIN_DAY, TERRAIN_NIGHT, TerrainSurvey, type Relief } from "./mapTerrain.js";
import { TextGate, type MapCtx, type PathLike } from "./mapCtx.js";
import { AVENUE, CELL, HIGHWAY, NAME_STEP, cellKey, type Label, type MapCell, type MapData, type MapPlace, type Poly, type Seg } from "./mapData.js";
import { HIGHWAY_W, LAND_EAST, coastFor, levelFor, overviewOf, realShore, type CoastChunk, type Overview } from "./mapCoast.js";
import { AREA_SIZE, areaBox, areasOf, type Inset } from "./mapAreas.js";
import { formatDistance } from "./mapNav.js";
import { rowOf, type VillageRow } from "./villageRow.js";
import { PIN_R, drawDriver, drawFlag, drawPin, drawWalker, placeSpots, ringSpots, type Spot } from "./mapMarks.js";
import { VILLAGE_STEP, villageGeo, villageJob, type VillageGeo, type VillageShop } from "./mapVillageGeo.js";
import type { Village } from "../../sim/villages/record.js";
import { tr } from "../../i18n/tr.js";
import { COAST_STEP_MS, type FrameBudget } from "./mapBudget.js";
import { WATCH_KEEP_OUT, WATCH_RING, drawWatchRim } from "./watchScreen.js";
import { mixColour, namedAt, paletteFor, streetColours, streetWidths, type Palette } from "./mapStyle.js";
import { directionOnScreen, worldToScreen, type MapView } from "./mapView.js";

export type Waypoint = { readonly id: number; readonly x: number; readonly z: number };

/** What a frame is drawn from, besides the data and the view. */
export type Scene = {
  readonly data: MapData;
  readonly view: MapView;
  /** The eased look (0 on foot, 1 driving) and night (0 day, 1 night). */
  readonly e: number;
  readonly night: number;
  /** Device pixels to a pixel of the view. */
  readonly dpr: number;
  /** The large map shows more names. */
  readonly large: boolean;
  /** The small map sits back: muted colours, lighter lettering, smaller pins. The large map is not soft. */
  readonly soft: boolean;
  /** The player: where they are, the angle of the vector (sin, cos) they face, and whether they are in a car. */
  readonly player: { readonly x: number; readonly z: number; readonly heading: number; readonly driving: boolean };
  readonly route: { readonly pts: readonly number[] } | null;
  readonly waypoints: readonly Waypoint[];
  /** The chosen destination: a place (by id) or a waypoint (by id). */
  readonly destination: { readonly kind: "place" | "waypoint"; readonly id: number } | null;
  /** The slim line's words, or none. */
  readonly slim: string | null;
  /** The villages the map knows that may lie in the view (`mapVillages.ts`): drawn as a dot and a name. */
  readonly villages?: readonly VillageRow[];
  /** The villages whose records are at hand and lie in the view (`villageWarm.ts`'s warmed list, passed in by the minimap): drawn up close, at `OVERVIEW_MPP` a pixel or nearer, with a pin for each of their shops. */
  readonly nearVillages?: readonly Village[];
  /** The road distance to each place of the data, metres, where the minimap has them (the border pins say it); else the straight line is said. */
  readonly placeMetres?: readonly number[];
  /** On the phone's large map, the rows at its top and bottom that its own text and pins keep clear of (`phoneInsets`): none elsewhere. */
  readonly inset?: Inset;
  /** The map is the watch's screen: the slim line stands lower, under the watch's status line, and the border pins keep clear of both. */
  readonly watch?: boolean;
};

type StreetGroup = { readonly cls: number; readonly w: number; readonly bridge: boolean; readonly path: PathLike };
type TilePaths = {
  green: PathLike | null; block: PathLike | null; water: PathLike | null; made: PathLike | null; deck: PathLike | null; deckDetail: PathLike | null; pavement: PathLike | null;
  building: PathLike | null; landmark: PathLike | null; enterable: PathLike | null;
  streets: StreetGroup[]; stairs: PathLike | null; rails: PathLike | null; trestles: PathLike | null;
};

/** A chunk of the coast layer as paths: what a tile has, and the land. */
type CoastPaths = TilePaths & { islands: PathLike | null; land: PathLike | null; stops: StopMark[]; inland: boolean; offshore: boolean; ends: number[] };

/** Beyond this many metres a pixel the town is drawn as its overview (the water, the built-up ground, the long streets, the railroad), not tile by tile: a tile of 256 m is then under 32 px. */
export const OVERVIEW_MPP = 8;
/** Pins on the border within this many pixels of each other are one marker. */
export const MERGE_PX = 40;
/** The large map draws a village's dot from this many metres a pixel; nearer it is the name alone, at the village's centre. The corner map and the watch draw the dot always. */
export const VILLAGE_DOT_MPP = 4;
/** Beyond this many metres a pixel the railroad is a thin solid line: its ties (dashes 4.5 px apart) are not drawn. */
export const TIES_MPP = 4;
/** How far past the view's z a chunk of the coast is asked for beforehand (made while the player drives toward it), metres. */
const COAST_AHEAD = 1000;

/** The large map shows the detail (piers, floats and gangways, the crossings' marks, the swing span, the landmarks' names) at this many metres a pixel or fewer: the corner map and the watch never do. */
export const DETAIL_MPP = 2.5;

/** How many villages are kept drawn up close at once: the nearest of those the minimap names. */
export const MAX_VILLAGE_LAYERS = 8;

/** What a village up close costs a frame at the most: two fills and two edges for its buildings (the shops' apart) and two strokes that make them stand out of open land, two groups of streets, and a pin of three operations and a name for each of three shops. */
export const OPS_PER_VILLAGE = 4 + 4 + 2 + 3 * 4;

/**
 * The widths of the driving route's band, pixels, as its casing and its fill: 10 and 6.5 up to the overview's scale; beyond it (the town a few pixels across, the highway and the shore the map's subject) 4 and 2.4, and from 64 m a pixel 3 and 1.8, so that the
 * band stays a blue line over the highway's yellow (3 px with a 5 px casing) and does not hide it or the shore.
 */
export function routeBand(mpp: number): readonly [number, number] {
  if (mpp <= OVERVIEW_MPP) return [10, 6.5];
  return mpp < 64 ? [4, 2.4] : [3, 1.8];
}

/** A village's pin as the last frame drew it: the shop, and where its tip stood on the screen. */
export type ShopPin = { readonly shop: VillageShop; readonly village: Village; x: number; y: number; /** Where the shop's door stood on the screen in the last frame, and whether the pin was moved from it by the fan. */ tx: number; ty: number; fanned: boolean; /** Whether the last frame drew this pin itself (not in the view, under the phone's field, or merged into its village's one pin: not). */ drawn: boolean };

/**
 * Where a village's pins would meet and the view is at `FAN_MPP` metres a pixel or nearer, they are each drawn, moved apart on the screen only as far as their boxes need, with a thin leader to the shop's true place, in place of the village's one pin.
 */
/** The farthest view, metres a pixel, at which the fan applies. */
export const FAN_MPP = 2;

type Box = { x0: number; y0: number; x1: number; y1: number };
const boxesMeet = (a: Box, b: Box): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
/**
 * Moves pins apart on the screen until no two of their boxes meet, each as close to where it stood as it can be: along the line through them that their spread follows (the village's lane, as far as the pins say; a level line where they stand
 * on one point), in the order they stand along it, by the least that keeps each from the one before (the nearest fit to where they stood, and so level about their middle). The spacing is made larger a step at a time if boxes of pins not next to one another still meet.
 */
function fanApart(pins: readonly ShopPin[], pin: number): void {
  const n = pins.length;
  if (n < 2) return;
  const w = 24 * pin, h = 36 * pin;
  let mx = 0, my = 0;
  for (const sp of pins) {
    mx += sp.x;
    my += sp.y;
  }
  mx /= n;
  my /= n;
  let sxx = 0, sxy = 0, syy = 0;
  for (const sp of pins) {
    sxx += (sp.x - mx) ** 2;
    sxy += (sp.x - mx) * (sp.y - my);
    syy += (sp.y - my) ** 2;
  }
  // The principal axis of the spread; a level line where there is none to speak of.
  let ux = 1, uy = 0;
  if (sxx + syy > 1e-6) {
    const a = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    ux = Math.cos(a);
    uy = Math.sin(a);
  }
  const order = pins.map((sp, i) => ({ sp, t: (sp.x - mx) * ux + (sp.y - my) * uy, i })).sort((a, b) => a.t - b.t || a.sp.shop.place - b.sp.shop.place);
  const box = (x: number, y: number): Box => ({ x0: x - w / 2, x1: x + w / 2, y0: y - 30 * pin, y1: y + 6 * pin });
  // The spacing along the axis at which two boxes stand clear: across a box's width or its height, whichever the line meets first.
  let gap = Math.min(Math.abs(ux) < 1e-9 ? Infinity : w / Math.abs(ux), Math.abs(uy) < 1e-9 ? Infinity : h / Math.abs(uy)) + 0.5;
  const at = new Array<number>(n);
  for (let round = 0; round < 12; round++) {
    // The nearest positions in order, a gap apart at the least: the pool-adjacent-violators fit of each position less its place in the row.
    const blocks: { sum: number; count: number }[] = [];
    order.forEach((o, k) => {
      blocks.push({ sum: o.t - k * gap, count: 1 });
      while (blocks.length > 1) {
        const b = blocks[blocks.length - 1] as { sum: number; count: number };
        const a = blocks[blocks.length - 2] as { sum: number; count: number };
        if (a.sum / a.count <= b.sum / b.count) break;
        blocks.splice(blocks.length - 2, 2, { sum: a.sum + b.sum, count: a.count + b.count });
      }
    });
    let k = 0;
    for (const b of blocks) for (let c = 0; c < b.count; c++, k++) at[k] = b.sum / b.count + k * gap;
    let clear = true;
    for (let i = 0; i < n && clear; i++) {
      for (let j = i + 1; j < n; j++) {
        const oi = order[i] as (typeof order)[number], oj = order[j] as (typeof order)[number];
        const di = (at[i] as number) - oi.t, dj = (at[j] as number) - oj.t;
        if (boxesMeet(box(oi.sp.x + di * ux, oi.sp.y + di * uy), box(oj.sp.x + dj * ux, oj.sp.y + dj * uy))) {
          clear = false;
          break;
        }
      }
    }
    if (clear) break;
    gap *= 1.25;
  }
  order.forEach((o, k) => {
    const d = (at[k] as number) - o.t;
    o.sp.x += d * ux;
    o.sp.y += d * uy;
    o.sp.fanned = Math.abs(d) > 0.01;
  });
}

/** A village's pins as a frame lays them out: its shown pins, whether they are one pin of the village's now, the village's centre and the box of its buildings on the screen, and the boxes its pins take. */
type PinGroup = { readonly village: Village; readonly pins: ShopPin[]; merged: boolean; cx: number; cy: number; extent: Box | null; readonly boxes: Box[] };

const EXTENTS = new WeakMap<VillageGeo, Box | null>();
/** The box of a village's houses and shops in world metres (x0, z0 to x1, z1), kept with the geometry; null for none. */
function extentOf(geo: VillageGeo | null): Box | null {
  if (geo === null) return null;
  let e = EXTENTS.get(geo);
  if (e === undefined) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const list of [geo.houses, geo.shopFootprints]) {
      for (const poly of list) {
        for (let i = 0; i + 1 < poly.length; i += 2) {
          x0 = Math.min(x0, poly[i] as number);
          x1 = Math.max(x1, poly[i] as number);
          z0 = Math.min(z0, poly[i + 1] as number);
          z1 = Math.max(z1, poly[i + 1] as number);
        }
      }
    }
    e = Number.isFinite(x0) ? { x0, y0: z0, x1, y1: z1 } : null;
    EXTENTS.set(geo, e);
  }
  return e === null ? null : e;
}

/** A village up close as the drawing keeps it: its making (a generator, until it is done), its geometry and its paths. */
type VillageLayer = { job: Generator<number, VillageGeo, void> | null; geo: VillageGeo | null; paths: TilePaths | null };

/** The side of a tile of the paths, in cells. */
export const TILE_CELLS = 4;

/** What a tile's paths cost at the most: a fill for each of its ten classes of ground and building, a stroke for the edges of three, two for the rails, two for a trestle and one for the stairs, and a casing and a fill for each group of streets (eleven at the most, from the classes and widths there are, a bridge's apart): the bound a frame is held to is this for each tile it shows. */
export const OPS_PER_TILE = 44;

/** How many drawing operations a frame has besides its tiles': the water, the land, the quays, the detail's few (a crossing's marks, the swing span, three landmarks' names), the route's two, the slim line, and the marks: three for a pin (four at the border) of each of four places, two for each of five flags, three for the player, and two for the fan's leaders (one stroke for their halos and one for the lines, all in one path each). The street names are one each besides, and a tile has at most as many as it has labels. */
export const OPS_FIXED = 72;

/** The survey grid's squares, pixels of the view. */
const GRID_PX = 30;

/** A tile: its place in the grid of tiles, its cells that hold something, and the world's rectangle it covers. */
export type Tile = { readonly tx: number; readonly tz: number; readonly cells: MapCell[]; readonly x0: number; readonly z0: number };

function polyPath(ctx: MapCtx, polys: readonly Poly[]): PathLike | null {
  if (polys.length === 0) return null;
  const path = ctx.newPath();
  for (const p of polys) {
    path.moveTo(p[0] as number, p[1] as number);
    for (let i = 2; i < p.length; i += 2) path.lineTo(p[i] as number, p[i + 1] as number);
    path.closePath();
  }
  return path;
}

/** The segments as a path, a run that continues from the segment before it (its start where that one ended) as one line: about half the path segments of `segPath`. */
function chainPath(ctx: MapCtx, segs: readonly Seg[]): PathLike | null {
  if (segs.length === 0) return null;
  const path = ctx.newPath();
  let ex = NaN;
  let ez = NaN;
  for (const s of segs) {
    if (s.x0 !== ex || s.z0 !== ez) path.moveTo(s.x0, s.z0);
    path.lineTo(s.x1, s.z1);
    ex = s.x1;
    ez = s.z1;
  }
  return path;
}

function segPath(ctx: MapCtx, segs: readonly Seg[]): PathLike | null {
  if (segs.length === 0) return null;
  const path = ctx.newPath();
  for (const s of segs) {
    path.moveTo(s.x0, s.z0);
    path.lineTo(s.x1, s.z1);
  }
  return path;
}


/** A box on the screen, turned: its centre, its unit axis (along the text) and its half extents along and across. */
export type TextBox = { cx: number; cy: number; ux: number; uy: number; hu: number; hv: number };

/** Whether two turned boxes overlap (the separating-axis test: they do not where some side of either has the other wholly beyond it). */
export function boxesOverlap(a: TextBox, b: TextBox): boolean {
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  for (const [ux, uy] of [[a.ux, a.uy], [-a.uy, a.ux], [b.ux, b.uy], [-b.uy, b.ux]] as const) {
    const reach = (q: TextBox): number => q.hu * Math.abs(q.ux * ux + q.uy * uy) + q.hv * Math.abs(-q.uy * ux + q.ux * uy);
    if (Math.abs(dx * ux + dy * uy) >= reach(a) + reach(b)) return false;
  }
  return true;
}

/** Whether a turned box lies wholly inside a view `w` by `h` pixels, `margin` in from its edges. */
export function boxInside(b: TextBox, w: number, h: number, margin: number, inset?: Inset): boolean {
  const ex = b.hu * Math.abs(b.ux) + b.hv * Math.abs(b.uy);
  const ey = b.hu * Math.abs(b.uy) + b.hv * Math.abs(b.ux);
  return b.cx - ex >= margin && b.cx + ex <= w - margin && b.cy - ey >= Math.max(margin, inset?.top ?? 0) && b.cy + ey <= h - Math.max(margin, inset?.bottom ?? 0);
}

/** What a street's name keeps clear round its letters on the large map, pixels: along the text, and across it (the halo and a little air), and from the view's edge. */
export const NAME_PAD_ALONG = 3, NAME_PAD_ACROSS = 1.5, NAME_EDGE = 3;
/** The least distance between two labels of one street, metres (a street's own names are not run together even where the room allows). */
export const NAME_APART = 150;
/** A street's name is drawn at most once for each of these many metres of the street on screen (and once whatever its length): a way of the long kind (the highway, the road inland) has the second. */
export const NAME_EVERY = 400, NAME_EVERY_LONG = 800;

/** The length of the part of the segment (x0, y0)-(x1, y1) that lies in the rectangle 0, 0 to `w`, `h` (Liang and Barsky), in the segment's own units. */
function clippedLength(x0: number, y0: number, x1: number, y1: number, w: number, h: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [[-dx, x0], [dx, w - x0], [-dy, y0], [dy, h - y0]] as const) {
    if (p === 0) {
      if (q < 0) return 0;
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return 0;
    }
  }
  return (t1 - t0) * Math.hypot(dx, dy);
}

/** The most a street may stray from the text's straight line under it, metres: a street's half width and a pixel and a half of the scale. */
export function strayAllowed(mpp: number): number {
  return 2.5 + 1.5 * mpp;
}

/** Whether a name `tw` pixels long fits along a candidate at `mpp` metres a pixel: the run goes on far enough either way, and strays from the straight line no further than allowed. */
export function nameFits(l: Label, tw: number, mpp: number): boolean {
  const half = (tw / 2 + NAME_PAD_ALONG) * mpp;
  const reach = l.reach as number;
  const bend = l.bend as readonly number[];
  if (half > reach) return false;
  const k = Math.min(bend.length - 1, Math.max(0, Math.ceil(half / NAME_STEP) - 1));
  return bend.length === 0 || (bend[k] as number) <= strayAllowed(mpp);
}

/** A street's name that could be drawn: the label, its box on the screen and where it stands. */
type Cand = { readonly l: Label; readonly box: TextBox; readonly angle: number };

export class MapDrawer {
  /** The drawing operations of the last frame, and the cells it showed. */
  ops = 0;
  /** The paths made while the last frame was drawn: how many tiles, and the milliseconds they took (a frame that made some is not a fair measure of drawing). */
  built = 0;
  buildMs = 0;
  tiles: Tile[] = [];
  /** Draws only the tiles whose paths are made (`makeNext` makes them, one a frame), so that no frame makes a view's all at once. Off, a draw makes what it lacks. */
  onlyMade = false;
  /** Whether the last frame left out a tile whose paths were not made. */
  partial = false;
  private readonly paths = new Map<Tile, TilePaths>();
  /** The villages drawn up close, by record: made in steps by `makeExtra` and dropped as soon as a frame does not ask for them. */
  private readonly vlayers = new Map<Village, VillageLayer>();
  private readonly wantVillages: Village[] = [];
  /** The paths of the villages the last frame drew. */
  private readonly drawnVillages: TilePaths[] = [];
  /** Whether a visible village or terrain tile is waiting for background work. */
  pending = false;
  /** The shop pins the last frame drew. */
  shopPins: ShopPin[] = [];
  private readonly coastPaths = new WeakMap<CoastChunk, CoastPaths>();
  private readonly overviews = new WeakMap<MapData, TilePaths>();
  /** What the last frame wanted of the coast layer and had not (the chunks as level and index) and whether it wanted the town's overview: `makeExtra` makes them, one a frame. */
  private readonly wanted: { level: number; index: number }[] = [];
  private wantOverview: MapData | null = null;
  /** The coast chunks the last frame drew (for what a test reads). */
  coastDrawn = 0;
  private readonly tileIndex = new Map<MapData, Map<number, Tile>>();
  private land: PathLike | null = null;
  private landFor: MapData | null = null;
  private quay: PathLike | null = null;
  private readonly widths = new Map<string, number>();
  private readonly spots: Spot[] = [];
  private readonly at: { x: number; y: number }[] = [];
  private readonly routeDots: { x: number; y: number }[] = [];
  private readonly dir = { x: 0, y: 0 };
  private readonly taken: TextBox[] = [];
  private onScreen: number[] = [];
  private readonly byName = new Map<string, { len: number; long: boolean }>();
  private readonly cands = new Map<number, Cand[]>();
  private readonly left = new Map<string, number>();

  /** The context's text, cached and (once `textBudget` is set) held to a few new strings a frame. */
  private readonly gate: TextGate;
  private readonly ctx: MapCtx;
  /** Whether the last frame left a string out (its measure or its first drawing) for the next: the frame is drawn again until none is. */
  textPending = false;

  constructor(ctx: MapCtx, private readonly clock: () => number = () => performance.now()) {
    this.gate = new TextGate(ctx);
    this.ctx = this.gate;
  }

  /** Holds the text to this many strings a frame that it has not measured or drawn before (the minimap's: `TEXT_NEW_MAX`); unlimited by default. */
  set textBudget(n: number) {
    this.gate.max = n;
  }

  /** How many strings the last frame measured and drew for the first time. */
  textFresh(): { measured: number; drawn: number } {
    return { measured: this.gate.measures, drawn: this.gate.fresh };
  }

  /** The tiles of a map's data, made on its first asking. */
  private tilesOf(data: MapData): Map<number, Tile> {
    let tiles = this.tileIndex.get(data);
    if (tiles === undefined) {
      tiles = new Map();
      for (const cell of data.cells.values()) {
        const tx = Math.floor(cell.cx / TILE_CELLS);
        const tz = Math.floor(cell.cz / TILE_CELLS);
        const key = cellKey(tx, tz);
        let tile = tiles.get(key);
        if (tile === undefined) {
          tile = { tx, tz, cells: [], x0: tx * TILE_CELLS * CELL, z0: tz * TILE_CELLS * CELL };
          tiles.set(key, tile);
        }
        tile.cells.push(cell);
      }
      this.tileIndex.set(data, tiles);
    }
    return tiles;
  }

  /** The paths of a tile, made on its first showing: what its cells hold, each feature once. */
  private pathsOf(tile: Tile): TilePaths {
    let p = this.paths.get(tile);
    if (p === undefined) {
      const t0 = this.clock();
      const ctx = this.ctx;
      const once = <T>(pick: (c: MapCell) => readonly T[]): T[] => {
        const seen = new Set<T>();
        for (const c of tile.cells) for (const v of pick(c)) seen.add(v);
        return [...seen];
      };
      const streets = this.groupStreets(once((c) => c.streets));
      p = {
        green: polyPath(ctx, once((c) => c.green)), block: polyPath(ctx, once((c) => c.block)), water: polyPath(ctx, once((c) => c.water)), made: polyPath(ctx, once((c) => c.made)), deck: polyPath(ctx, once((c) => c.deck)), deckDetail: polyPath(ctx, once((c) => c.deckDetail)), pavement: polyPath(ctx, once((c) => c.pavement)),
        building: polyPath(ctx, once((c) => c.building)), landmark: polyPath(ctx, once((c) => c.landmark)), enterable: polyPath(ctx, once((c) => c.enterable)),
        streets, stairs: segPath(ctx, once((c) => c.stairs)), rails: segPath(ctx, once((c) => c.rails)), trestles: segPath(ctx, once((c) => c.trestles)),
      };
      this.paths.set(tile, p);
      this.built++;
      this.buildMs += this.clock() - t0;
    }
    return p;
  }

  /** Street segments as groups of one class, width and bridge, each a path. */
  private groupStreets(segs: readonly Seg[], chain = false): StreetGroup[] {
    const groups = new Map<string, { cls: number; w: number; bridge: boolean; segs: Seg[] }>();
    for (const s of segs) {
      const w = Math.round(s.w * 2) / 2;
      const bridge = s.bridge === true;
      const key = `${s.cls}:${w}:${bridge ? 1 : 0}`;
      const g = groups.get(key);
      if (g === undefined) groups.set(key, { cls: s.cls, w, bridge, segs: [s] });
      else g.segs.push(s);
    }
    const streets: StreetGroup[] = [];
    for (const g of groups.values()) streets.push({ cls: g.cls, w: g.w, bridge: g.bridge, path: (chain ? chainPath(this.ctx, g.segs) : segPath(this.ctx, g.segs)) as PathLike });
    return streets;
  }

  /** A polyline path (x, z pairs, each line a subpath). */
  private linesPath(lines: readonly (readonly number[])[]): PathLike | null {
    if (lines.length === 0) return null;
    const path = this.ctx.newPath();
    for (const l of lines) {
      path.moveTo(l[0] as number, l[1] as number);
      for (let i = 2; i < l.length; i += 2) path.lineTo(l[i] as number, l[i + 1] as number);
    }
    return path;
  }

  /** A village's geometry as paths: its houses and its shops as buildings, its lane or side street as a group of streets. */
  private villagePaths(geo: VillageGeo): TilePaths {
    return { ...this.emptyPaths(), building: polyPath(this.ctx, geo.houses), enterable: polyPath(this.ctx, geo.shopFootprints), streets: this.groupStreets(geo.ways) };
  }

  /** How many villages are drawn up close, and how many of them have their geometry (a test's). */
  villageLayers(): { kept: number; made: number } {
    let made = 0;
    for (const l of this.vlayers.values()) if (l.paths !== null) made++;
    return { kept: this.vlayers.size, made };
  }

  /** One step of a village's making (at most `VILLAGE_STEP` units of work). */
  private stepVillage(v: Village, l: VillageLayer, budget?: FrameBudget): void {
    l.job ??= villageJob(v);
    const t0 = budget?.clock();
    let units = 0;
    for (;;) {
      const r = l.job.next();
      if (r.done === true) {
        l.geo = r.value;
        l.paths = this.villagePaths(r.value);
        l.job = null;
        return;
      }
      units += r.value;
      if (units >= VILLAGE_STEP) return;
      if (budget !== undefined) {
        const now = budget.clock();
        if (now - (t0 as number) >= COAST_STEP_MS || budget.over(now)) return;
      }
    }
  }

  private emptyPaths(): TilePaths {
    return { green: null, block: null, water: null, made: null, deck: null, deckDetail: null, pavement: null, building: null, landmark: null, enterable: null, streets: [], stairs: null, rails: null, trestles: null };
  }

  /** The town as a far view draws it, made on its first asking. */
  private overviewPaths(data: MapData): TilePaths {
    let p = this.overviews.get(data);
    if (p === undefined) {
      const t0 = this.clock();
      const ov: Overview = overviewOf(data);
      const ctx = this.ctx;
      p = { ...this.emptyPaths(), water: polyPath(ctx, ov.water), building: polyPath(ctx, ov.built), streets: this.groupStreets(ov.segs, true), rails: chainPath(ctx, ov.rails), trestles: chainPath(ctx, ov.trestles) };
      this.overviews.set(data, p);
      this.built++;
      this.buildMs += this.clock() - t0;
    }
    return p;
  }

  /** A coast chunk as paths, made on its first showing. */
  private coastPathsOf(scene: Scene, c: CoastChunk, inland: boolean, offshore: boolean): CoastPaths {
    const data = scene.data;
    const ends = c.level < 2 ? [] : c.roads.map(r => regionalEnd(data.seed, r, scene.villages, scene.player));
    let p = this.coastPaths.get(c);
    if (!p || p.inland !== inland || p.offshore !== offshore || ends.some((n, i) => p!.ends[i] !== n)) {
      const ctx = this.ctx;
      const style = coastFor(data).town.inland;
      const streets: StreetGroup[] = [];
      const hw = this.linesPath(c.highway);
      if (hw !== null) streets.push({ cls: HIGHWAY, w: HIGHWAY_W, bridge: false, path: hw });
      const br = this.linesPath(c.bridges);
      if (br !== null) streets.push({ cls: HIGHWAY, w: HIGHWAY_W, bridge: true, path: br });
      const roads = inland ? (ends.length ? c.roads.map((r, i) => r.slice(0, ends[i])).filter(r => r.length >= 4) : c.roads)
        : c.roads.map(r => {
          const cut = r.findIndex((x, i) => !(i & 1) && x > PASS.PASS_LOWER);
          return cut < 0 ? r : r.slice(0, cut + 2);
        });
      const rd = this.linesPath(inland ? [...roads, ...c.passes] : roads);
      if (rd !== null && style !== null) streets.push({ cls: style.cls, w: style.w, bridge: false, path: rd });
      const islands = offshore ? c.islands : c.islands.filter(poly => poly.some((x, i) => !(i & 1) && x >= -1000));
      p = { ...this.emptyPaths(), ends, inland, offshore, stops: c.stops, land: polyPath(ctx, c.land.length ? [c.land] : []), islands: polyPath(ctx, islands), water: polyPath(ctx, inland ? [...c.water, ...c.lakes] : c.water), streets, rails: this.linesPath(c.rails), trestles: this.linesPath(c.trestles) };
      this.coastPaths.set(c, p);
    }
    return p;
  }

  /**
   * Makes what the last frame wanted and had not (the town's overview, a chunk of the coast): one piece a call, the overview first and then the chunks in the order they were asked. Answers false when there is nothing to make.
   */
  makeExtra(budget?: FrameBudget): boolean {
    const data = this.wantOverview;
    if (data !== null) {
      this.wantOverview = null;
      if (!this.overviews.has(data)) {
        this.overviewPaths(data);
        return true;
      }
    }
    // Interleave visible terrain with the road network so an expensive
    // chunk on the edge cannot hold up the centre during a drag.
    this.terrainTurn = !this.terrainTurn;
    if (this.terrainTurn && this.terrain.advance(budget, true)) return true;
    // A chunk is made a step a call (at most `STEP_BUDGET` samples of the ground), so no frame is stalled by one; it stays asked for until its last step.
    const layer = this.layerOf;
    while (layer !== null && this.wanted.length > 0) {
      const w = this.wanted[0] as { level: number; index: number };
      if (layer.peek(w.level, w.index) !== undefined) {
        this.wanted.shift();
        continue;
      }
      if (layer.step(w.level, w.index, budget) !== undefined) this.wanted.shift();
      return true;
    }
    // A village up close, a step a call.
    for (const v of this.wantVillages) {
      const l = this.vlayers.get(v);
      if (l === undefined || l.paths !== null) continue;
      this.stepVillage(v, l, budget);
      return true;
    }
    return this.terrain.advance(budget);
  }

  private layerOf: ReturnType<typeof coastFor> | null = null;

  /** How many of these tiles have their paths, 0 to 1. */
  madeOf(tiles: readonly Tile[]): number {
    let n = 0;
    for (const t of tiles) if (this.paths.has(t)) n++;
    return tiles.length === 0 ? 1 : n / tiles.length;
  }

  /** Makes the paths of one tile that has none, one of `first` (in their order) before the others. Answers false once every tile has its paths. */
  makeNext(data: MapData, first: readonly Tile[] = []): boolean {
    for (const list of [first, this.tilesOf(data).values()]) {
      for (const tile of list) {
        if (this.paths.has(tile)) continue;
        this.pathsOf(tile);
        return true;
      }
    }
    return false;
  }

  private landPath(data: MapData): PathLike {
    if (this.land === null || this.landFor !== data) {
      const path = this.ctx.newPath();
      // The site's own samples: the shore the data carries straight on beyond them is the coast layer's to draw.
      const s = realShore(data);
      path.moveTo(s[0] as number, s[1] as number);
      for (let i = 2; i < s.length; i += 2) path.lineTo(s[i] as number, s[i + 1] as number);
      path.lineTo(data.east + LAND_EAST, s[s.length - 1] as number);
      path.lineTo(data.east + LAND_EAST, s[1] as number);
      path.closePath();
      this.land = path;
      const q = this.ctx.newPath();
      for (const quay of data.quays) {
        q.moveTo(quay.x0, quay.z0);
        q.lineTo(quay.x1, quay.z1);
      }
      this.quay = q;
      this.landFor = data;
    }
    return this.land;
  }

  /** The tiles of the data that the view shows, in no order. */
  tilesInView(data: MapData, v: MapView, out: Tile[] = []): Tile[] {
    out.length = 0;
    // Far away the town is drawn as its overview and no tile is shown.
    if (v.mpp > OVERVIEW_MPP) return out;
    const { x0, z0, x1, z1 } = this.worldBox(v);
    const side = TILE_CELLS * CELL;
    // A tile is shown if a circle about it, with a margin for the width of a street at its edge, meets the view.
    const reach = (side * Math.SQRT1_2 + 12) / v.mpp;
    const tiles = this.tilesOf(data);
    const q = { x: 0, y: 0 };
    for (let tx = Math.floor(x0 / side); tx <= Math.floor(x1 / side); tx++) {
      for (let tz = Math.floor(z0 / side); tz <= Math.floor(z1 / side); tz++) {
        const tile = tiles.get(cellKey(tx, tz));
        if (tile === undefined) continue;
        worldToScreen(v, (tx + 0.5) * side, (tz + 0.5) * side, q);
        if (q.x < -reach || q.x > v.w + reach || q.y < -reach || q.y > v.h + reach) continue;
        out.push(tile);
      }
    }
    return out;
  }

  /** The world's rectangle that bounds the view. */
  private worldBox(v: MapView): { x0: number; z0: number; x1: number; z1: number } {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const p = { x: 0, z: 0 };
    for (const [sx, sy] of [[0, 0], [v.w, 0], [v.w, v.h], [0, v.h]] as const) {
      screenToWorldInto(v, sx, sy, p);
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z);
      z1 = Math.max(z1, p.z);
    }
    return { x0, z0, x1, z1 };
  }

  /**
   * The coast chunks the view shows (made ones as paths; with `onlyMade` the others are left for `makeExtra`), and those just beyond it in z, which are asked for beforehand. Answers the paths and whether some shown chunk is missing.
   */
  private coastIn(scene: Scene, out: CoastPaths[]): boolean {
    const { data, view: v } = scene;
    out.length = 0;
    const layer = coastFor(data);
    this.layerOf = layer;
    const box = this.worldBox(v);
    const level = levelFor(v.mpp);
    const near = layer.indicesIn(level, box.z0 - 30, box.z1 + 30, box.x1);
    let missing = false;
    for (const index of near) {
      let c = layer.peek(level, index);
      if (c === undefined) {
        if (this.onlyMade) {
          this.wanted.push({ level, index });
          missing = true;
          continue;
        }
        c = layer.get(level, index);
      }
      out.push(this.coastPathsOf(scene, c, box.x1 >= PASS.PASS_LOWER, box.x0 <= -1000));
    }
    if (this.onlyMade) {
      const ahead = scene.large ? Math.max(COAST_AHEAD, (box.z1 - box.z0) / 3) : COAST_AHEAD;
      for (const index of layer.indicesIn(level, box.z0 - ahead, box.z1 + ahead, box.x1)) {
        if (!near.includes(index) && layer.peek(level, index) === undefined) this.wanted.push({ level, index });
      }
    }
    this.coastDrawn = out.length;
    return missing;
  }

  private readonly terrain = new TerrainSurvey();
  private terrainTurn = false;
  private readonly coastList: CoastPaths[] = [];

  /**
   * The villages up close: where the view is at `OVERVIEW_MPP` a pixel or nearer, the villages the scene names (at most `MAX_VILLAGE_LAYERS`) are drawn with the tiles' paths, each made once and kept while it is named; one that is not named is dropped. With `onlyMade`
   * a village that is not made is left for `makeExtra` (`pending`), else it is made at once.
   */
  private nearVillagesIn(s: Scene, list: TilePaths[]): void {
    const want = s.view.mpp <= OVERVIEW_MPP && s.nearVillages !== undefined ? s.nearVillages.slice(0, MAX_VILLAGE_LAYERS) : [];
    for (const v of this.vlayers.keys()) if (!want.includes(v)) this.vlayers.delete(v);
    this.wantVillages.length = 0;
    this.pending = false;
    this.shopPins.length = 0;
    this.drawnVillages.length = 0;
    for (const v of want) {
      let l = this.vlayers.get(v);
      if (l === undefined) {
        l = { job: null, geo: null, paths: null };
        this.vlayers.set(v, l);
      }
      if (l.paths === null) {
        if (this.onlyMade) {
          this.wantVillages.push(v);
          this.pending = true;
          continue;
        }
        const geo = villageGeo(v);
        l.geo = geo;
        l.paths = this.villagePaths(geo);
      }
      list.push(l.paths);
      this.drawnVillages.push(l.paths);
      for (const shop of (l.geo as VillageGeo).shops) this.shopPins.push({ shop, village: v, x: 0, y: 0, tx: 0, ty: 0, fanned: false, drawn: false });
    }
  }

  /** Draws a frame. */
  draw(s: Scene): void {
    const ctx = this.ctx;
    const { data, view: v, e } = s;
    const pal = paletteFor(e, s.night, s.soft);
    const k = s.dpr;
    this.ops = 0;
    this.built = 0;
    this.buildMs = 0;
    this.gate.begin();
    const tiles = this.tilesInView(data, v, this.tiles);
    const mpp = v.mpp;
    this.wanted.length = 0;
    this.wantOverview = null;
    const coastMissing = this.coastIn(s, this.coastList);
    const coast = this.coastList;

    // The sea, then the land over it, under the view's transform.
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.fillRect(0, 0, v.w, v.h, pal.water);
    this.ops++;
    const a = (k * v.cos) / mpp;
    const b = (k * v.sin) / mpp;
    ctx.setTransform(a, b, b, -a, k * v.markX - a * v.cx - b * v.cz, k * v.markY - b * v.cx + a * v.cz);
    if (coastMissing && s.large) {
      // A quiet land base behind incoming road chunks, never a screen of sea.
      const box = this.worldBox(v);
      ctx.fillRect(180, box.z0, LAND_EAST, box.z1 - box.z0, pal.land);
      this.ops++;
    }
    ctx.fill(this.landPath(data), pal.land);
    this.ops++;
    for (const c of coast) {
      if (c.islands !== null) {
        ctx.fill(c.islands, s.large ? pal.green : pal.land);
        this.ops++;
      }
      if (c.land !== null) {
        ctx.fill(c.land, pal.land);
        this.ops++;
      }
    }
    if (!s.large) this.terrain.pause();
    const relief = s.large ? this.terrain.request(ctx, data.seed, this.worldBox(v), mpp, this.onlyMade) : null;
    if (relief) {
      const inks = s.night >= 0.5 ? TERRAIN_NIGHT : TERRAIN_DAY;
      const water = mixColour(pal.water, pal.shore, 0.5);
      for (const t of relief.tiles) {
        ctx.raster?.(t, t.x0, t.z0, (t.x1 - t.x0) / t.width, inks);
        this.ops++;
      }
      for (const t of relief.tiles) if (t.streams) {
        ctx.stroke(t.streams, water, Math.max(12, mpp * 1.45), { cap: "round" });
        this.ops++;
      }
    }
    const quay = this.quay;
    if (quay !== null) {
      ctx.stroke(quay, pal.streetCasing, 1.5 * mpp);
      this.ops++;
    }
    const list: TilePaths[] = [];
    const shown: Tile[] = [];
    for (const t of tiles) {
      if (this.onlyMade && !this.paths.has(t)) continue;
      shown.push(t);
      list.push(this.pathsOf(t));
    }
    const tilesMade = list.length;
    // Far away: the town's overview stands for the tiles.
    let overviewMissing = false;
    if (v.mpp > OVERVIEW_MPP) {
      if (this.onlyMade && !this.overviews.has(data)) {
        overviewMissing = true;
        this.wantOverview = data;
      } else {
        list.push(this.overviewPaths(data));
      }
    }
    for (const c of coast) list.push(c);
    this.nearVillagesIn(s, list);
    if (relief?.pending) this.pending = true;
    this.partial = tilesMade < tiles.length || coastMissing || overviewMissing;
    if (this.partial && !s.large) this.surveyGrid(v, pal);
    const detail = s.large && mpp <= DETAIL_MPP;
    const fillAll = (field: "water" | "made" | "green" | "block" | "deck" | "deckDetail" | "pavement" | "building" | "landmark" | "enterable", colour: string): void => {
      for (const c of list) {
        const p = c[field];
        if (p !== null) {
          ctx.fill(p, colour);
          this.ops++;
        }
      }
    };
    const edgeAll = (field: "building" | "landmark" | "enterable", colour: string, width: number): void => {
      for (const c of list) {
        const p = c[field];
        if (p !== null) {
          ctx.stroke(p, colour, width);
          this.ops++;
        }
      }
    };
    // The estuary's water over the land (the sea's colour), then the made ground, which stands over it.
    fillAll("water", pal.water);
    fillAll("made", pal.made);
    fillAll("green", pal.green);
    fillAll("block", pal.block);
    fillAll("deck", pal.deck);
    if (detail) fillAll("deckDetail", pal.deck);
    // The railroad: where it is on a trestle over the water, a timber deck under it; then its ties as short bars across a thin grey line.
    for (const c of list) {
      if (c.trestles === null) continue;
      ctx.stroke(c.trestles, pal.trestleEdge, 6 * mpp + 2);
      ctx.stroke(c.trestles, pal.trestle, 4.2 * mpp + 1);
      this.ops += 2;
    }
    for (const c of list) {
      if (c.rails === null) continue;
      // Beyond `TIES_MPP` the ties would be too close to tell apart: a thin solid line.
      if (mpp <= TIES_MPP) {
        ctx.stroke(c.rails, pal.rail, 4 * mpp, { dash: [1.1 * mpp, 3.4 * mpp] });
        ctx.stroke(c.rails, pal.rail, 1.4 * mpp);
        this.ops += 2;
      } else {
        ctx.stroke(c.rails, pal.rail, 1.2 * mpp);
        this.ops++;
      }
    }
    // The streets, all their casings and then all their fills, so that where they cross they are one.
    // Beyond the overview's scale, in either look: the highway in the driving look's yellow, as the strongest line, and every other way a thinner amber line.
    const wide = mpp > OVERVIEW_MPP;
    const drive = wide ? paletteFor(1, s.night, s.soft) : pal;
    for (let pass = 0; pass < 2; pass++) {
      for (const c of list) {
        for (const g of c.streets) {
          if (wide && !g.bridge) {
            const hw = g.cls === HIGHWAY;
            if (pass === 0 && !hw) continue;
            ctx.stroke(g.path, pass === 0 ? drive.majorCasing : hw ? drive.major : drive.majorCasing, (hw ? (pass === 0 ? 5 : 3) : 1.8) * mpp, { cap: "round" });
            this.ops++;
            continue;
          }
          const w = streetWidths(g.cls, g.w, e, mpp);
          const col = streetColours(pal, g.cls);
          // A bridge's casing is a darker, wider edge and has square ends: it stands out of the road that runs on at either end.
          if (g.bridge) ctx.stroke(g.path, pass === 0 ? pal.bridge : col.fill, pass === 0 ? w.casing + 4 * mpp : w.fill, { cap: pass === 0 ? "butt" : "round" });
          else ctx.stroke(g.path, pass === 0 ? col.casing : col.fill, pass === 0 ? w.casing : w.fill, { cap: "round" });
          this.ops++;
        }
      }
    }
    fillAll("pavement", pal.street);
    if (detail) this.railDetail(s, pal);
    for (const c of list) {
      if (c.stairs === null) continue;
      ctx.stroke(c.stairs, pal.stair, Math.max(3, 2 * mpp), { dash: [0.5, 0.75] });
      this.ops++;
    }
    // Buildings, fainter and without edges driving.
    const edges = e < 0.98;
    fillAll("building", pal.building);
    if (edges) edgeAll("building", pal.buildingEdge, mpp);
    fillAll("landmark", pal.landmark);
    if (edges) edgeAll("landmark", pal.landmarkEdge, mpp);
    fillAll("enterable", pal.enterable);
    edgeAll("enterable", pal.enterableEdge, 1.5 * mpp);
    // A village stands on open land, not on the town's blocks: its buildings are edged in a colour well off the land's in both looks (the driving look draws the town's with no edges and a fill a shade off the land's, which a lone house on bare ground is lost in).
    if (this.drawnVillages.length > 0) {
      const edge = mixColour(pal.building, pal.text, 0.5);
      for (const vp of this.drawnVillages) {
        if (vp.building !== null) {
          ctx.stroke(vp.building, edge, 1.3 * mpp);
          this.ops++;
        }
        if (vp.enterable !== null) {
          ctx.stroke(vp.enterable, mixColour(pal.enterableEdge, pal.text, 0.25), 1.5 * mpp);
          this.ops++;
        }
      }
    }

    // Everything else is in the view's pixels.
    ctx.setTransform(k, 0, 0, k, 0, 0);
    this.labels(s, pal, shown);
    this.pinLayout(s);
    this.vBlock.length = 0;
    this.villageMarks(s, pal);
    this.roadsideMarks(s, pal);
    if (detail) this.namedPlaces(s, pal);
    if (relief) this.geography(s, pal, relief);
    if (s.route !== null) this.route(s, pal);
    this.marks(s, pal);
    if (s.slim !== null) this.slim(s, pal, s.slim);
    // The round screen's rim, over everything.
    if (s.watch === true) {
      drawWatchRim(ctx, v.w, v.h);
      this.ops += 2;
    }
    this.textPending = this.gate.deferred;
  }

  /** Towns, pins and roadside places have first claim on the lettering. */
  private geography(s: Scene, pal: Palette, r: Relief): void {
    const v = s.view, ctx = this.ctx, p = { x: 0, y: 0 };
    const ink = mixColour("#236343", "#ade2b6", s.night);
    const blue = mixColour("#1b6499", "#89c9fa", s.night);
    const stone = mixColour("#635953", "#e0cfc4", s.night);
    const used = new Set<string>();
    const gap = v.mpp > 60 ? 12 : 6;
    // Give the largest summits and the woods near the centre first choice.
    // Water labels keep their own space even on the regional overview.
    const limit = v.mpp >= 96 ? 2 : v.mpp >= 48 ? 3 : v.mpp >= 24 ? 5 : Infinity;
    let forests = 0, peaks = 0, rivers = 0;
    const rank = (f: Relief["names"][number]): number => {
      if (f.kind === "lake") return -10000;
      const distance = Math.hypot(f.x - v.cx, f.z - v.cz) / v.mpp;
      return distance - (f.height ?? 0) * 0.4;
    };
    r.names.sort((a, b) => rank(a) - rank(b));
    for (const f of r.names) {
      if (f.kind === "river" && rivers >= 2 * limit) continue;
      if ((f.kind === "peak" && peaks >= limit) || (f.kind === "forest" && forests >= limit)) continue;
      worldToScreen(v, f.x, f.z, p);
      if (p.x < 0 || p.x > v.w || p.y < 0 || p.y > v.h) continue;
      const lake = f.kind === "lake", peak = f.kind === "peak";
      const water = lake || f.kind === "river";
      const colour = water ? blue : peak ? stone : ink;
      if (lake && v.mpp >= 12 && p.y >= (s.inset?.top ?? 0) + 4 && p.y <= v.h - (s.inset?.bottom ?? 0) - 4) {
        const l = ctx.newPath();
        l.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
        ctx.stroke(l, blue, 1.4);
        ctx.fill(l, pal.water);
        this.ops += 2;
      }
      if (used.has(f.name)) continue;
      const size = v.mpp > 60 ? 10 : f.kind === "forest" ? 12 : 11;
      const name = peak && v.mpp <= 24 ? f.name + " · " + f.height + " m" : f.name;
      const half = ctx.measure(name, size, !water) / 2 + 4;
      const area = f.kind === "forest";
      const x = area ? Math.max(half + 5, Math.min(v.w - half - 5, p.x)) : p.x;
      const y = p.y - (water || peak ? 12 : 0);
      const box = { x0: x - half, x1: x + half, y0: y - 8, y1: y + (water || peak ? 16 : 8) };
      if (box.x0 < 4 || box.x1 > v.w - 4 || box.y0 < (s.inset?.top ?? 0) || box.y1 > v.h - (s.inset?.bottom ?? 0)) continue;
      if (this.vBlock.some(q => q.x0 < box.x1 + 4 && q.x1 > box.x0 - 4 && q.y0 < box.y1 + gap && q.y1 > box.y0 - gap)) continue;
      if (peak) {
        const summit = ctx.newPath();
        summit.moveTo(x - 4.5, p.y + 3);
        summit.lineTo(x, p.y - 4);
        summit.lineTo(x + 4.5, p.y + 3);
        summit.closePath();
        ctx.stroke(summit, pal.halo, 2);
        ctx.fill(summit, stone);
        this.ops += 2;
      }
      ctx.text(name, x, y, { size, bold: !water, colour, halo: pal.halo });
      this.ops++;
      this.vBlock.push(box);
      used.add(f.name);
      if (f.kind === "river") rivers++;
      if (peak) peaks++;
      if (area) forests++;
    }
  }

  private readonly turnouts: Turnout[] = [];

  /** Close-up labels are drawn from the records that placed the objects.
   * A distant map never asks a worker to survey a highway window for a pin. */
  private roadsideMarks(s: Scene, pal: Palette): void {
    const v = s.view;
    if (!s.large || v.mpp > 6) return;
    const seed = s.data.seed, ctx = this.ctx;
    const point = { x: 0, y: 0 };
    const reach = Math.hypot(v.w, v.h) * v.mpp / 2;
    const used: { x: number; y: number }[] = [];
    const mark = (x: number, z: number, label: string): void => {
      worldToScreen(v, x, z, point);
      const px = point.x, py = point.y;
      if (used.length >= 12 || py < Math.max(25, (s.inset?.top ?? 0) + 22) || py > v.h - Math.max(12, (s.inset?.bottom ?? 0) + 6)) return;
      if (px < 12 || px > v.w - 12) return;
      const half = ctx.measure(label, 11, true) / 2 + 4;
      if (px < half || px > v.w - half) return;
      if (used.some(q => Math.abs(px - q.x) < 140 && Math.abs(py - q.y) < 28)) return;
      if (Math.hypot(px - v.markX, py - v.markY) < 36) return;
      used.push({ x: px, y: py });
      this.vBlock.push({ x0: px - 76, y0: py - 22, x1: px + 76, y1: py + 6 });
      const dot = ctx.newPath();
      dot.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.stroke(dot, pal.halo, 3);
      ctx.fill(dot, pal.grocery);
      ctx.text(label, px, py - 12, { size: 11, colour: pal.text, halo: pal.halo, align: "center", bold: true });
      this.ops += 3;
    };
    for (const c of this.coastList) for (const p of c.stops) mark(p.x, p.z, p.label);
    for (const { table } of windowsOf(seed)) {
      for (let i = 0; i < table.n; i++) {
        const z = table.z[i]!;
        if (Math.abs(v.cz - z) > reach) continue;
        const label = table.kind[i] === GAS ? stationName(table.hash[i]!) : table.kind[i] === BEACH ? "Beach Access" : "Viewpoint";
        mark(roadCenterX(seed, z) + table.near[i]! * table.side[i]!, z, label);
      }
    }
    if (v.mpp > 2 || v.cx + reach < 1400) return;
    turnoutsNear(seed, v.cx, v.cz, Math.min(3600, reach), this.turnouts);
    for (const t of this.turnouts) mark(t.x0 + 16, turnoutCentreAt(t, t.x0 + 16) + t.side * 11, t.name);
  }

  /** Where the village pins stand this frame: each village's drawn pins, or its one pin where they would meet, and the screen box of its buildings. */
  private readonly groups: PinGroup[] = [];
  /** The boxes of every village pin drawn this frame (a shop's pin, or a village's one), which the town's border marker's words keep clear of. */
  private readonly pinBoxes: Box[] = [];

  /**
   * Lays out the shop pins of the villages drawn up close: each pin's place on the screen, which of them are drawn, and, where two or more of a village's pins would meet on the screen (their boxes touch), at `FAN_MPP` metres a pixel or nearer
   * the pins are fanned apart (each moved only as far as its box needs, with a leader to the shop's door), and farther out one pin for the village at its centre (a dot with a halo) stands in place of them, except the destination's, which is always drawn itself.
   */
  private pinLayout(s: Scene): void {
    const { view: v } = s;
    this.groups.length = 0;
    this.pinBoxes.length = 0;
    const pin = s.soft ? 0.85 : 1;
    const q = { x: 0, y: 0 };
    const dest = s.destination !== null && s.destination.kind === "place" ? s.destination.id : -1;
    const byVillage = new Map<Village, PinGroup>();
    for (const sp of this.shopPins) {
      sp.drawn = false;
      sp.fanned = false;
      worldToScreen(v, sp.shop.x, sp.shop.z, q);
      sp.x = q.x;
      sp.y = q.y;
      sp.tx = q.x;
      sp.ty = q.y;
      let g = byVillage.get(sp.village);
      if (g === undefined) {
        g = { village: sp.village, pins: [], merged: false, cx: 0, cy: 0, extent: null, boxes: [] };
        byVillage.set(sp.village, g);
        this.groups.push(g);
        const e = extentOf(this.vlayers.get(sp.village)?.geo ?? null);
        if (e !== null) {
          // The buildings' box on the screen: the corners of the world box carried through the view.
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const [wx, wz] of [[e.x0, e.y0], [e.x1, e.y0], [e.x0, e.y1], [e.x1, e.y1]] as const) {
            worldToScreen(v, wx, wz, q);
            x0 = Math.min(x0, q.x);
            x1 = Math.max(x1, q.x);
            y0 = Math.min(y0, q.y);
            y1 = Math.max(y1, q.y);
          }
          g.extent = { x0, y0, x1, y1 };
        }
        const row = rowOf(sp.village);
        worldToScreen(v, row.x, row.z, q);
        g.cx = q.x;
        g.cy = q.y;
        worldToScreen(v, sp.shop.x, sp.shop.z, q);
      }
      // A pin's head stands 26 px over its tip: none under the search field or the sheet.
      if (q.x < 6 || q.x > v.w - 6 || q.y - 26 * pin < Math.max(0, s.inset?.top ?? 0) || q.y < 24 || q.y > v.h - Math.max(4, s.inset?.bottom ?? 0)) continue;
      g.pins.push(sp);
    }
    const box = (sp: ShopPin): Box => ({ x0: sp.x - 12 * pin, x1: sp.x + 12 * pin, y0: sp.y - 30 * pin, y1: sp.y + 6 * pin });
    for (const g of this.groups) {
      let meet = false;
      for (let i = 0; i < g.pins.length && !meet; i++) for (let j = i + 1; j < g.pins.length; j++) if (boxesMeet(box(g.pins[i] as ShopPin), box(g.pins[j] as ShopPin))) meet = true;
      const alone: ShopPin[] = [];
      if (meet && v.mpp <= FAN_MPP) {
        fanApart(g.pins, pin);
      } else if (meet) {
        g.merged = true;
        for (const sp of g.pins) if (sp.shop.place === dest) alone.push(sp);
        const rest = g.pins.length - alone.length;
        if (rest < 1) g.merged = false;
      }
      const draw = g.merged ? alone : g.pins;
      for (const sp of draw) {
        sp.drawn = true;
        const b = box(sp);
        g.boxes.push(b);
        this.pinBoxes.push(b);
      }
      if (g.merged) {
        const b = { x0: g.cx - 7, x1: g.cx + 7, y0: g.cy - 7, y1: g.cy + 7 };
        g.boxes.push(b);
        this.pinBoxes.push(b);
      }
    }
  }

  private readonly vCand: { row: VillageRow; x: number; y: number; d: number }[] = [];
  private readonly vBlock: { x0: number; y0: number; x1: number; y1: number }[] = [];

  /**
   * The villages the map knows, in the view: a dot (from `VILLAGE_DOT_MPP` on the large map, always on the small maps) and the name, in capitals, over it (at the centre itself where there is no dot). The names nearest the view's middle come
   * first; one that would lie over another, over the town's name, over a pin, a flag or the player's mark, or that does not lie wholly in the view, is left out.
   */
  private villageMarks(s: Scene, pal: Palette): void {
    const ctx = this.ctx;
    // A village whose pins meet has one pin of its own at its centre (a larger dot), whether or not the index knows its row.
    const merged = this.groups.filter((g) => g.merged);
    if (merged.length > 0) {
      const big = ctx.newPath();
      for (const g of merged) {
        big.moveTo(g.cx + 4.8, g.cy);
        big.arc(g.cx, g.cy, 4.8, 0, Math.PI * 2);
      }
      ctx.stroke(big, pal.halo, 3.5);
      ctx.fill(big, pal.text);
      this.ops += 2;
    }
    const list = s.villages ?? [];
    if (!list.length && !s.large) return;
    const { view: v } = s;
    const cand = this.vCand;
    cand.length = 0;
    const p = { x: 0, y: 0 };
    for (const row of list) {
      worldToScreen(v, row.x, row.z, p);
      if (p.x < 4 || p.x > v.w - 4 || p.y < 4 || p.y > v.h - 4) continue;
      cand.push({ row, x: p.x, y: p.y, d: Math.hypot(p.x - v.w / 2, p.y - v.h / 2) });
    }
    if (cand.length === 0 && !s.large) return;
    cand.sort((a, b) => a.d - b.d);
    if (cand.length > 48) cand.length = 48;
    const dots = !s.large || v.mpp >= VILLAGE_DOT_MPP;
    // The plain dot of a village whose pins meet is its one pin (drawn above).
    const groupOf = (row: VillageRow): PinGroup | undefined => this.groups.find((g) => g.village.k === row.k && g.village.site === row.site);
    if (dots && cand.length) {
      const path = ctx.newPath();
      for (const c of cand) {
        if (groupOf(c.row)?.merged === true) continue;
        path.moveTo(c.x + 3.4, c.y);
        path.arc(c.x, c.y, 3.4, 0, Math.PI * 2);
      }
      ctx.stroke(path, pal.halo, 3);
      ctx.fill(path, pal.text);
      this.ops += 2;
    }
    // What the names keep clear of: the town's, the pins and flags, the player.
    const block = this.vBlock;
    block.length = 0;
    if (s.large) {
      for (const area of areasOf(s.data)) {
        const b = this.areaPlace(s, area);
        if (b !== null) block.push({ x0: b.x0 - 2, y0: b.y0, x1: b.x1 + 2, y1: b.y1 });
      }
    }
    this.placeMarks(s);
    s.data.places.forEach((place, i) => {
      const spot = this.spots[i] as Spot;
      if (this.pinShown(s, i, spot.border)) block.push({ x0: spot.x - 12, y0: spot.y - 30, x1: spot.x + 12, y1: spot.y + 6 });
    });
    for (const w of s.waypoints) {
      worldToScreen(v, w.x, w.z, p);
      block.push({ x0: p.x - 3, y0: p.y - 22, x1: p.x + 14, y1: p.y });
    }
    worldToScreen(v, s.player.x, s.player.z, p);
    block.push({ x0: p.x - 16, y0: p.y - 16, x1: p.x + 16, y1: p.y + 16 });
    for (const c of cand) {
      const g = groupOf(c.row);
      const b = g === undefined ? areaBox(ctx, v, c.row.name, c.row.x, c.row.z, 2, dots ? -13 : 0, s.inset) : this.nameClear(ctx, s, c.row, g, block);
      if (b === null || block.some((q) => q.x0 < b.x1 && q.x1 > b.x0 && q.y0 < b.y1 && q.y1 > b.y0)) continue;
      ctx.text(b.text, b.x, b.y, { size: b.size, colour: pal.text, halo: pal.halo, bold: true, align: "center" });
      this.ops++;
      block.push({ x0: b.x0 - 2, y0: b.y0, x1: b.x1 + 2, y1: b.y1 });
    }
  }

  /**
   * The box of a village's name where its pins are drawn: clear of its own pins and buildings, tried above its extent, then below, then on the land side (to the east of it); null where none is free (the name is dropped, the pins win).
   * `block` holds what other names, pins and marks take.
   */
  private nameClear(ctx: MapCtx, s: Scene, row: VillageRow, g: PinGroup, block: readonly Box[]): ReturnType<typeof areaBox> {
    const v = s.view;
    const size = AREA_SIZE[1] as number;
    const text = row.name.toUpperCase();
    const tw = ctx.measure(text, size, true);
    const h = size + 4;
    // Everything of the village's that the name keeps off: its buildings' box, its pins and its one pin.
    let x0 = g.cx - 5, x1 = g.cx + 5, y0 = g.cy - 5, y1 = g.cy + 5;
    if (g.extent !== null) {
      x0 = Math.min(x0, g.extent.x0);
      x1 = Math.max(x1, g.extent.x1);
      y0 = Math.min(y0, g.extent.y0);
      y1 = Math.max(y1, g.extent.y1);
    }
    for (const b of g.boxes) {
      x0 = Math.min(x0, b.x0);
      x1 = Math.max(x1, b.x1);
      y0 = Math.min(y0, b.y0);
      y1 = Math.max(y1, b.y1);
    }
    const mid = (x0 + x1) / 2;
    const side = { cx: x1 + 6 + tw / 2, cy: (y0 + y1) / 2 };
    // Above, below, the land side; then further above and below, up to 60 px from the box, before the name is given up.
    const cands: { cx: number; cy: number }[] = [{ cx: mid, cy: y0 - 3 - h / 2 }, { cx: mid, cy: y1 + 3 + h / 2 }, side];
    for (const off of [20, 40, 60]) cands.push({ cx: mid, cy: y0 - 3 - h / 2 - off }, { cx: mid, cy: y1 + 3 + h / 2 + off });
    const top = s.inset?.top ?? 0;
    const bottom = v.h - (s.inset?.bottom ?? 0);
    for (const c of cands) {
      const b = { x0: c.cx - tw / 2, x1: c.cx + tw / 2, y0: c.cy - h / 2, y1: c.cy + h / 2 };
      if (b.x0 < 4 || b.x1 > v.w - 4 || b.y0 < Math.max(0, top) || b.y1 > bottom) continue;
      if (boxesMeet(b, { x0, y0, x1, y1 }) && c !== side) continue;
      if (c === side && g.boxes.some((q) => boxesMeet(b, q))) continue;
      if (block.some((q) => boxesMeet(b, q))) continue;
      return { ...b, x: c.cx, y: c.cy, size, text };
    }
    return null;
  }

  /** The railroad's detail, in the view's world transform: the swing span's housing across the line and a crossbuck at each grade crossing. */
  private railDetail(s: Scene, pal: Palette): void {
    const { data, view: v } = s;
    const ctx = this.ctx;
    const mpp = v.mpp;
    const reach = 40 * mpp + 60;
    const near = (x: number, z: number): boolean => Math.abs(x - v.cx) < v.w * mpp + reach && Math.abs(z - v.cz) < v.h * mpp + reach;
    const sw = data.swing;
    if (sw !== null && near(sw.x, sw.z)) {
      const span = ctx.newPath();
      span.moveTo(sw.x - sw.dx * sw.half, sw.z - sw.dz * sw.half);
      span.lineTo(sw.x + sw.dx * sw.half, sw.z + sw.dz * sw.half);
      ctx.stroke(span, pal.swing, 3.4 * mpp + 1);
      const pivot = ctx.newPath();
      pivot.moveTo(sw.x + 3.2 * mpp + 2, sw.z);
      pivot.arc(sw.x, sw.z, 3.2 * mpp + 2, 0, Math.PI * 2);
      ctx.fill(pivot, pal.swing);
      this.ops += 2;
    }
    // The private drives to the station and the depot: thin tracks.
    let tracks: PathLike | null = null;
    for (const d of data.drives) {
      const first = d[0];
      if (first === undefined || !near(first.x, first.z)) continue;
      tracks ??= ctx.newPath();
      tracks.moveTo(first.x, first.z);
      for (let i = 1; i < d.length; i++) tracks.lineTo((d[i] as { x: number }).x, (d[i] as { z: number }).z);
    }
    if (tracks !== null) {
      ctx.stroke(tracks, pal.track, 1.1 * mpp + 0.5);
      this.ops++;
    }
    let marks: PathLike | null = null;
    for (const c of data.crossings) {
      if (!near(c.x, c.z)) continue;
      marks ??= ctx.newPath();
      // A crossbuck: two short bars crossing at the track, a little over the way's half width from its middle.
      const r = Math.max(5, 3 * mpp);
      for (const sgn of [-1, 1]) {
        const ax = c.dx * Math.cos(sgn * 0.7) - c.dz * Math.sin(sgn * 0.7);
        const az = c.dx * Math.sin(sgn * 0.7) + c.dz * Math.cos(sgn * 0.7);
        marks.moveTo(c.x - ax * r, c.z - az * r);
        marks.lineTo(c.x + ax * r, c.z + az * r);
      }
    }
    if (marks !== null) {
      ctx.stroke(marks, pal.crossing, 1.6 * mpp + 0.4);
      this.ops++;
    }
  }

  /** The names of the depot, the terminal and the mill beside their buildings, on the zoomed large map. */
  private namedPlaces(s: Scene, pal: Palette): void {
    const { data, view: v } = s;
    const p = { x: 0, y: 0 };
    for (const n of data.named) {
      worldToScreen(v, n.x, n.z, p);
      if (p.x < 40 || p.x > v.w - 40 || p.y < 20 || p.y > v.h - 14) continue;
      this.ctx.text(n.name, p.x, p.y - 12, { size: 10.5, colour: pal.text, halo: pal.halo, bold: false });
      this.ops++;
    }
  }

  /** The sheet the streets arrive on while some of the view's tiles are still to be made: a faint square grid, under the world's transform. */
  private surveyGrid(v: MapView, pal: Palette): void {
    const step = GRID_PX * v.mpp;
    const reach = Math.hypot(v.w, v.h) * v.mpp;
    const grid = this.ctx.newPath();
    for (let x = Math.floor((v.cx - reach) / step) * step; x <= v.cx + reach; x += step) {
      grid.moveTo(x, v.cz - reach);
      grid.lineTo(x, v.cz + reach);
    }
    for (let z = Math.floor((v.cz - reach) / step) * step; z <= v.cz + reach; z += step) {
      grid.moveTo(v.cx - reach, z);
      grid.lineTo(v.cx + reach, z);
    }
    this.ctx.stroke(grid, pal.stair, v.mpp, { alpha: 0.35 });
    this.ops++;
  }

  private labels(s: Scene, pal: Palette, tiles: readonly Tile[]): void {
    if (s.large) {
      this.streetNames(s, pal, tiles);
      // Where the streets' names are gone the areas keep theirs.
      for (const a of areasOf(s.data)) {
        const b = this.areaPlace(s, a);
        if (b === null) continue;
        this.ctx.text(b.text, b.x, b.y, { size: b.size, colour: pal.text, halo: pal.halo, bold: true, align: "center" });
        this.ops++;
      }
      return;
    }
    const { view: v, e } = s;
    const size = s.soft ? 9.5 : s.large || e > 0.5 ? 11 : 10;
    const p = { x: 0, y: 0 };
    for (const tile of tiles) {
      for (const c of tile.cells) for (const l of c.labels) {
        if (!namedAt(l.cls, e)) continue;
        const runPx = l.run / v.mpp;
        if (runPx < 60) continue;
        worldToScreen(v, l.x, l.z, p);
        if (p.x < 14 || p.x > v.w - 14 || p.y < 14 || p.y > v.h - 14) continue;
        const key = `${l.text}|${size}`;
        let tw = this.widths.get(key);
        if (tw === undefined) {
          tw = this.ctx.measure(l.text, size, !s.soft && e > 0.5);
          this.widths.set(key, tw);
        }
        if (runPx < tw + 12) continue;
        directionOnScreen(v, l.dx, l.dz, this.dir);
        let angle = Math.atan2(this.dir.y, this.dir.x);
        // Upright: never turned past a quarter turn either way.
        if (angle > Math.PI / 2) angle -= Math.PI;
        else if (angle < -Math.PI / 2) angle += Math.PI;
        this.ctx.text(l.text, p.x, p.y, { size, colour: pal.text, halo: pal.halo, angle, bold: !s.soft && e > 0.5 });
        this.ops++;
      }
    }
  }

  /**
   * The large map's street names. A street is every stretch of one name (`nameLines`), and it is named at most once for each 400 m of it that is on screen (800 for the highway and the road inland), and once at the
   * least where any of its candidates has room. The ways compete for room in this order: the highway and the road inland, then the avenues, then the streets, the longer on screen first; and the pins, the places'
   * names, the distances at the border, the landmarks' names and the player's mark are kept clear before any of them. A name lies along its street (a candidate's `reach` is how far the street stays
   * straight), upright, wholly inside the view, and clear of every other name: where there is no room a name is left out, and comes back as the view comes nearer.
   */
  private streetNames(s: Scene, pal: Palette, tiles: readonly Tile[]): void {
    const { view: v, e, data } = s;
    const size = 11;
    const bold = e > 0.5;
    const taken = this.taken;
    taken.length = 0;
    // What stands on the map already, kept clear: the pins and their names and distances, the landmarks' names, the player.
    const keep = (x0: number, y0: number, x1: number, y1: number): void => void taken.push({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, ux: 1, uy: 0, hu: (x1 - x0) / 2, hv: (y1 - y0) / 2 });
    this.placeMarks(s);
    data.places.forEach((place, i) => {
      const spot = this.spots[i] as Spot;
      if (!this.pinShown(s, i, spot.border)) return;
      const chosen = s.destination !== null && s.destination.kind === "place" && s.destination.id === place.id;
      const scale = spot.border ? (chosen ? 0.9 : 0.7) : chosen ? 1.35 : 1;
      const r = PIN_R * scale;
      keep(spot.x - r - 2, spot.y - 3.2 * r - 2, spot.x + r + 2, spot.y + 2);
      if (spot.border) {
        if (spot.label) {
          const tw = this.ctx.measure(this.borderText(s, i), 11, true);
          const lx = this.labelX(s, spot, tw, 14);
          if (lx !== null) keep(lx - tw / 2, spot.ly - 7, lx + tw / 2, spot.ly + 7);
        }
        return;
      }
      if (v.mpp > OVERVIEW_MPP) return;
      const tw = this.ctx.measure(place.name, 11, true);
      const left = spot.x + 10 * scale + 2;
      if (left + tw <= v.w - 4) keep(left - 1, spot.y - 8 * scale * 1.1 - 7, left + tw + 1, spot.y - 8 * scale * 1.1 + 7);
    });
    const p = { x: 0, y: 0 };
    if (v.mpp <= DETAIL_MPP) {
      for (const n of data.named) {
        worldToScreen(v, n.x, n.z, p);
        if (p.x < 40 || p.x > v.w - 40 || p.y < 20 || p.y > v.h - 14) continue;
        const tw = this.ctx.measure(n.name, 10.5, false);
        keep(p.x - tw / 2 - 1, p.y - 12 - 7, p.x + tw / 2 + 1, p.y - 12 + 7);
      }
    }
    for (const area of areasOf(data)) {
      const b = this.areaPlace(s, area);
      if (b !== null) keep(b.x0 - 2, b.y0, b.x1 + 2, b.y1);
    }
    worldToScreen(v, s.player.x, s.player.z, p);
    keep(p.x - 16, p.y - 16, p.x + 16, p.y + 16);
    for (const w of s.waypoints) {
      worldToScreen(v, w.x, w.z, p);
      keep(p.x - 3, p.y - 22, p.x + 14, p.y);
    }

    // How much of each named street is on screen, and of each name.
    const lines = data.nameLines;
    const onScreen = this.onScreen;
    onScreen.length = lines.length;
    const byName = this.byName;
    byName.clear();
    const a = { x: 0, y: 0 };
    const b = { x: 0, y: 0 };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      let len = 0;
      if (namedAt(line.cls, e)) {
        const sg = line.segs;
        for (let k = 0; k < sg.length; k += 4) {
          worldToScreen(v, sg[k]!, sg[k + 1]!, a);
          worldToScreen(v, sg[k + 2]!, sg[k + 3]!, b);
          len += clippedLength(a.x, a.y, b.x, b.y, v.w, v.h);
        }
      }
      onScreen[i] = len * v.mpp;
      if (len > 0) {
        const n = byName.get(line.text);
        if (n === undefined) byName.set(line.text, { len: len * v.mpp, long: line.long });
        else {
          n.len += len * v.mpp;
          n.long = n.long || line.long;
        }
      }
    }

    // The candidates that could be drawn here, by street.
    const cands = this.cands;
    cands.clear();
    for (const tile of tiles) {
      for (const c of tile.cells) {
        for (const l of c.names) {
          if (!namedAt(l.cls, e)) continue;
          worldToScreen(v, l.x, l.z, p);
          if (p.x < 0 || p.x > v.w || p.y < 0 || p.y > v.h) continue;
          const key = `${l.text}|${size}|${bold ? 1 : 0}`;
          let tw = this.widths.get(key);
          if (tw === undefined) {
            tw = this.ctx.measure(l.text, size, bold);
            this.widths.set(key, tw);
          }
          // The text lies within the run, and over a stretch where the street strays from the straight line no further than a street's width on this scale.
          if (!nameFits(l, tw, v.mpp)) continue;
          directionOnScreen(v, l.dx, l.dz, this.dir);
          let angle = Math.atan2(this.dir.y, this.dir.x);
          // Upright: never turned past a quarter turn either way.
          if (angle > Math.PI / 2) angle -= Math.PI;
          else if (angle < -Math.PI / 2) angle += Math.PI;
          const box: TextBox = { cx: p.x, cy: p.y, ux: Math.cos(angle), uy: Math.sin(angle), hu: tw / 2 + NAME_PAD_ALONG, hv: size * 0.6 + NAME_PAD_ACROSS };
          if (!boxInside(box, v.w, v.h, NAME_EDGE, s.inset)) continue;
          const list = cands.get(l.line as number);
          const cand: Cand = { l, box, angle };
          if (list === undefined) cands.set(l.line as number, [cand]);
          else list.push(cand);
        }
      }
    }

    // The streets with a candidate, in the order they have the room: the long ways, the avenues, the streets by their length on screen.
    const order = [...cands.keys()];
    const tier = (i: number): number => ((lines[i] as { long: boolean }).long ? 0 : (lines[i] as { cls: number }).cls === AVENUE ? 1 : 2);
    order.sort((i, j) => tier(i) - tier(j) || (onScreen[j] as number) - (onScreen[i] as number) || (lines[i] as { text: string }).text.localeCompare((lines[j] as { text: string }).text) || i - j);
    const left = this.left;
    left.clear();
    const chosen: Cand[] = [];
    for (const i of order) {
      const line = lines[i]!;
      const name = byName.get(line.text) as { len: number; long: boolean };
      // What of each count is left: for the street itself and for its name over all its classes.
      const own = Math.max(1, Math.floor((onScreen[i] as number) / (line.long ? NAME_EVERY_LONG : NAME_EVERY)));
      let all = left.get(line.text);
      if (all === undefined) {
        all = Math.max(1, Math.floor(name.len / (name.long ? NAME_EVERY_LONG : NAME_EVERY)));
        left.set(line.text, all);
      }
      const list = cands.get(i) as Cand[];
      let cx = 0;
      let cy = 0;
      for (const c of list) {
        cx += c.box.cx;
        cy += c.box.cy;
      }
      cx /= list.length;
      cy /= list.length;
      const mine: Cand[] = [];
      for (let n = 0; n < own && (left.get(line.text) as number) > 0; n++) {
        let best: Cand | null = null;
        let bestScore = Infinity;
        for (const c of list) {
          if (mine.some((q) => Math.hypot(q.l.x - c.l.x, q.l.z - c.l.z) < NAME_APART)) continue;
          if (taken.some((q) => boxesOverlap(q, c.box))) continue;
          // The first of a street stands nearest its candidates' middle; the next, farthest from the street's others.
          let score = Math.hypot(c.box.cx - cx, c.box.cy - cy);
          if (mine.length > 0) {
            let near = Infinity;
            for (const q of mine) near = Math.min(near, Math.hypot(q.l.x - c.l.x, q.l.z - c.l.z));
            score = -near;
          }
          if (score < bestScore) {
            bestScore = score;
            best = c;
          }
        }
        if (best === null) break;
        mine.push(best);
        taken.push(best.box);
        left.set(line.text, (left.get(line.text) as number) - 1);
        chosen.push(best);
      }
    }
    for (const c of chosen) {
      this.ctx.text(c.l.text, c.box.cx, c.box.cy, { size, colour: pal.text, halo: pal.halo, angle: c.angle, bold });
      this.ops++;
    }
  }

  /** The route: a line of blue dots on foot, a blue band with a darker edge driving. */
  private route(s: Scene, pal: Palette): void {
    const { view: v, e } = s;
    const pts = (s.route as { pts: readonly number[] }).pts;
    const ctx = this.ctx;
    const p = { x: 0, y: 0 };
    if (e >= 0.5) {
      const band = ctx.newPath();
      // A far route has a point every 64 m or so of road: those within two pixels of the last drawn are not drawn (the last point always is), so that the path has no more segments than the screen has room for.
      let lx = NaN, ly = NaN;
      for (let i = 0; i < pts.length; i += 2) {
        worldToScreen(v, pts[i] as number, pts[i + 1] as number, p);
        if (i === 0) band.moveTo(p.x, p.y);
        else if (i === pts.length - 2 || Math.hypot(p.x - lx, p.y - ly) >= 2) band.lineTo(p.x, p.y);
        else continue;
        lx = p.x;
        ly = p.y;
      }
      const [edge, fill] = routeBand(v.mpp);
      ctx.stroke(band, pal.routeEdge, edge, { cap: "round" });
      ctx.stroke(band, pal.route, fill, { cap: "round" });
      this.ops += 2;
      return;
    }
    const ring = ctx.newPath();
    const dots = ctx.newPath();
    let px = 0, py = 0, carry = 0, n = 0;
    for (let i = 0; i < pts.length; i += 2) {
      worldToScreen(v, pts[i] as number, pts[i + 1] as number, p);
      if (i > 0) {
        const len = Math.hypot(p.x - px, p.y - py);
        let at = carry;
        while (at < len && n < 400) {
          const t = at / len;
          const x = px + (p.x - px) * t;
          const y = py + (p.y - py) * t;
          if (x > -8 && x < v.w + 8 && y > -8 && y < v.h + 8) {
            ring.moveTo(x + 4.2, y);
            ring.arc(x, y, 4.2, 0, Math.PI * 2);
            dots.moveTo(x + 2.8, y);
            dots.arc(x, y, 2.8, 0, Math.PI * 2);
            n++;
          }
          at += 9;
        }
        carry = at - len;
      }
      px = p.x;
      py = p.y;
    }
    ctx.fill(ring, pal.ring);
    ctx.fill(dots, pal.route);
    this.ops += 2;
  }

  /** Which places' pins are left out (a member of a merged marker other than its nearest, or a place that is not named at a far scale) and which stand for several. */
  private hidden: boolean[] = [];
  private merged: boolean[] = [];

  /**
   * Where the places' pins stand on the screen (into `spots`): at the place, or on the view's border (or the watch's ring) where it lies beyond. Pins on the border that would stand within `MERGE_PX` of each other
   * (before they are slid apart) are one marker, which stands for the nearest of them (`merged`; the others are `hidden`), and the destination's pin is never merged into one.
   */
  private placeMarks(s: Scene): void {
    const { view: v, data } = s;
    const m = { x: v.markX, y: v.markY };
    const n = data.places.length;
    const at = this.at;
    at.length = n;
    data.places.forEach((place, i) => {
      at[i] = worldToScreen(v, place.x, place.z, at[i] ?? { x: 0, y: 0 });
    });
    const avoid = this.routeDots;
    if (s.watch === true) {
      // The distances keep off the route's dots where they can: the route as points on the screen.
      avoid.length = 0;
      if (s.route !== null) {
        const q = { x: 0, y: 0 };
        for (let i = 0; i < s.route.pts.length && avoid.length < 200; i += 2) {
          worldToScreen(v, s.route.pts[i] as number, s.route.pts[i + 1] as number, q);
          avoid.push({ x: q.x, y: q.y });
        }
      }
    }
    const slide = (list: readonly { x: number; y: number }[], out: Spot[]): void => {
      if (s.watch === true) ringSpots(v.w / 2, v.h / 2, WATCH_RING, m.x, m.y, list, out, 30, avoid, WATCH_KEEP_OUT);
      else placeSpots(v.w, v.h, m.x, m.y, list, out, Math.max(22, (s.inset === undefined ? 0 : s.inset.top + 22) - 16), s.inset === undefined ? 0 : s.inset.bottom + 10);
    };
    // Where each would stand on the border, before the pins are slid apart.
    const raw: { x: number; y: number; border: boolean }[] = [];
    const one: Spot[] = [];
    for (let i = 0; i < n; i++) {
      slide([at[i] as { x: number; y: number }], one);
      const o = one[0] as Spot;
      raw.push({ x: o.x, y: o.y, border: o.border });
    }
    const dest = s.destination !== null && s.destination.kind === "place" ? s.destination.id : -1;
    const dist = (i: number): number => s.placeMetres?.[i] ?? Math.hypot((data.places[i] as MapPlace).x - s.player.x, (data.places[i] as MapPlace).z - s.player.z);
    const parent = raw.map((_, i) => i);
    const find = (i: number): number => ((parent[i] as number) === i ? i : (parent[i] = find(parent[i] as number)));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = raw[i] as { x: number; y: number; border: boolean };
        const b = raw[j] as { x: number; y: number; border: boolean };
        if (!a.border || !b.border || (data.places[i] as MapPlace).id === dest || (data.places[j] as MapPlace).id === dest) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) < MERGE_PX) parent[find(j)] = find(i);
      }
    }
    // One entry for each marker: the nearest of a group stands for it.
    const rep: number[] = [];
    this.hidden.length = n;
    this.merged.length = n;
    for (let i = 0; i < n; i++) {
      this.hidden[i] = false;
      this.merged[i] = false;
      const root = find(i);
      let best = i;
      for (let j = 0; j < n; j++) if (find(j) === root && dist(j) < dist(best)) best = j;
      if (best === i) {
        rep.push(i);
        for (let j = 0; j < n; j++) if (j !== i && find(j) === root) this.merged[i] = true;
      } else this.hidden[i] = true;
    }
    const tmp: Spot[] = [];
    slide(rep.map((i) => at[i] as { x: number; y: number }), tmp);
    this.spots.length = n;
    rep.forEach((i, k) => {
      this.spots[i] = { ...(tmp[k] as Spot) };
    });
    for (let i = 0; i < n; i++) if (this.hidden[i]) this.spots[i] = { ...(this.spots[rep.find((r) => find(r) === find(i)) as number] as Spot) };
  }

  /**
   * Where a border pin's words are centred along their line, or null where they cannot be drawn. On a rectangle they are held inside the view's width; on the watch's round face they are held inside the circle's chord at
   * the height of their line (the box's far corner), and where the words are wider than that chord there is no place for them and the pin stands alone.
   */
  private labelX(s: Scene, spot: Spot, tw: number, size: number): number | null {
    const v = s.view;
    if (s.watch !== true) return Math.min(v.w - tw / 2 - 2, Math.max(tw / 2 + 2, spot.lx));
    const cx = v.w / 2, cy = v.h / 2, r = Math.min(v.w, v.h) / 2 - 2;
    const dy = Math.abs(spot.ly - cy) + size / 2;
    if (dy >= r) return null;
    const room = Math.sqrt(r * r - dy * dy) - tw / 2;
    if (room < 0) return null;
    return cx + Math.min(room, Math.max(-room, spot.lx - cx));
  }

  /** The words at a border pin: its distance, or for a marker that stands for several places the town's name and the distance to the nearest. */
  private borderText(s: Scene, i: number): string {
    const place = s.data.places[i] as MapPlace;
    const d = formatDistance(s.placeMetres?.[i] ?? Math.hypot(place.x - s.player.x, place.z - s.player.z));
    if (this.merged[i] !== true) return d;
    const area = areasOf(s.data)[0];
    return area === undefined ? d : `${area.name.toUpperCase()} ${d}`;
  }

  /** Whether a place's pin is drawn: not a member of a merged marker, and beyond the overview's scale only the destination's (or a border pin). */
  private pinShown(s: Scene, i: number, border: boolean): boolean {
    if (this.hidden[i] === true) return false;
    const place = s.data.places[i] as MapPlace;
    // A pointer at the border to the place the player stands in (its distance says 0 m) is no use, unless it is the destination.
    if (border && !(s.destination !== null && s.destination.kind === "place" && s.destination.id === place.id) && (s.placeMetres?.[i] ?? Math.hypot(place.x - s.player.x, place.z - s.player.z)) < 2.5) return false;
    if (s.view.mpp <= OVERVIEW_MPP || border) return true;
    return s.destination !== null && s.destination.kind === "place" && s.destination.id === place.id;
  }

  /** The box of an area's name: where the scale names the area as a whole, at the place (above it where the streets are drawn; at the place itself, kept clear of the pins, flags and the player's mark, where the town is a few pixels). */
  private areaPlace(s: Scene, area: { name: string; x: number; z: number; importance: number }): ReturnType<typeof areaBox> {
    const v = s.view;
    const wide = v.mpp > OVERVIEW_MPP;
    let dy = wide ? 0 : -24;
    let b = areaBox(this.ctx, v, area.name, area.x, area.z, area.importance, dy, s.inset);
    if (b === null || !wide) return b;
    const p = { x: 0, y: 0 };
    const stuff: { x0: number; y0: number; x1: number; y1: number }[] = [];
    this.placeMarks(s);
    s.data.places.forEach((place, i) => {
      const spot = this.spots[i] as Spot;
      if (this.pinShown(s, i, spot.border)) stuff.push({ x0: spot.x - 12, y0: spot.y - 30, x1: spot.x + 12, y1: spot.y + 6 });
    });
    for (const w of s.waypoints) {
      worldToScreen(v, w.x, w.z, p);
      stuff.push({ x0: p.x - 3, y0: p.y - 22, x1: p.x + 14, y1: p.y });
    }
    worldToScreen(v, s.player.x, s.player.z, p);
    stuff.push({ x0: p.x - 16, y0: p.y - 16, x1: p.x + 16, y1: p.y + 16 });
    for (let t = 0; t < 6 && b !== null; t++) {
      const box = b;
      if (!stuff.some((q) => q.x0 < box.x1 && q.x1 > box.x0 && q.y0 < box.y1 && q.y1 > box.y0)) break;
      dy -= 22;
      b = areaBox(this.ctx, v, area.name, area.x, area.z, area.importance, dy, s.inset);
    }
    return b;
  }

  /** The places' pins, the waypoints' flags and the player. */
  private marks(s: Scene, pal: Palette): void {
    const { view: v, data } = s;
    const ctx = this.ctx;
    const p = { x: 0, y: 0 };
    const small = v.mpp > 1.3 && !s.large;
    // The small map's pins are a little smaller.
    const pin = s.soft ? 0.85 : 1;
    this.placeMarks(s);
    data.places.forEach((place, i) => {
      const spot = this.spots[i] as Spot;
      if (!this.pinShown(s, i, spot.border)) return;
      const chosen = s.destination !== null && s.destination.kind === "place" && s.destination.id === place.id;
      if (spot.border) {
        drawPin(ctx, pal, place.kind, spot.x, spot.y, (chosen ? 0.9 : 0.7) * pin);
        this.ops += 3;
        if (spot.label) {
          const size = s.large ? 11 : 9.5;
          const text = this.borderText(s, i);
          const tw = ctx.measure(text, size, !s.soft);
          const lx = this.labelX(s, spot, tw, size);
          // A village's pin wins over the marker's words: they are left off where they would lie over one.
          const words = { x0: (lx ?? 0) - tw / 2, x1: (lx ?? 0) + tw / 2, y0: spot.ly - size / 2, y1: spot.ly + size / 2 };
          if (lx !== null && !this.pinBoxes.some((b) => boxesMeet(b, words))) {
            ctx.text(text, lx, spot.ly, { size, colour: pal.text, halo: pal.halo, bold: !s.soft });
            this.ops++;
          }
        }
        return;
      }
      const scale = (chosen ? 1.35 : 1) * pin;
      drawPin(ctx, pal, place.kind, spot.x, spot.y, scale);
      this.ops += 3;
      if ((!small || chosen) && v.mpp <= OVERVIEW_MPP) this.placeName(s, pal, place, spot.x, spot.y, scale);
    });
    this.shopMarks(s, pal, pin, small);
    for (const w of s.waypoints) {
      worldToScreen(v, w.x, w.z, p);
      if (p.x < -20 || p.x > v.w + 20 || p.y < -20 || p.y > v.h + 20) continue;
      const chosen = s.destination !== null && s.destination.kind === "waypoint" && s.destination.id === w.id;
      drawFlag(ctx, pal, p.x, p.y, chosen ? 1.25 : 1);
      this.ops += 2;
    }
    worldToScreen(v, s.player.x, s.player.z, p);
    directionOnScreen(v, Math.sin(s.player.heading), Math.cos(s.player.heading), this.dir);
    if (s.e < 0.5) drawWalker(ctx, pal, p.x, p.y, this.dir.x, this.dir.y);
    else drawDriver(ctx, pal, p.x, p.y, this.dir.x, this.dir.y);
    this.ops += s.e < 0.5 ? 3 : 2;
  }

  /**
   * The pins of the shops of the villages drawn up close: at the door, in the town's pin style for a bar and a cafe and a store's own. A name stands beside its pin as a place's does, but where two pins' boxes meet the names are dropped but the destination's, and a name is never drawn over
   * another pin.
   */
  private shopMarks(s: Scene, pal: Palette, pin: number, small: boolean): void {
    const shown = this.shopPins.filter((sp) => sp.drawn);
    const box = (sp: ShopPin): { x0: number; y0: number; x1: number; y1: number } => ({ x0: sp.x - 12 * pin, x1: sp.x + 12 * pin, y0: sp.y - 30 * pin, y1: sp.y + 6 * pin });
    const boxes = shown.map(box);
    const meets = (a: { x0: number; y0: number; x1: number; y1: number }, b: { x0: number; y0: number; x1: number; y1: number }): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
    // A pin the fan moved has a thin leader from its foot to the shop's true place (under the pins): one path, stroked twice.
    const moved = shown.filter((sp) => sp.fanned);
    if (moved.length > 0) {
      const lead = this.ctx.newPath();
      for (const sp of moved) {
        lead.moveTo(sp.x, sp.y);
        lead.lineTo(sp.tx, sp.ty);
        lead.moveTo(sp.tx + 2, sp.ty);
        lead.arc(sp.tx, sp.ty, 2, 0, Math.PI * 2);
      }
      this.ctx.stroke(lead, pal.halo, 2.5);
      this.ctx.stroke(lead, pal.text, 1);
      this.ops += 2;
    }
    shown.forEach((sp) => {
      const chosen = s.destination !== null && s.destination.kind === "place" && s.destination.id === sp.shop.place;
      const scale = (chosen ? 1.35 : 1) * pin;
      drawPin(this.ctx, pal, sp.shop.kind, sp.x, sp.y, scale);
      this.ops += 3;
    });
    shown.forEach((sp, i) => {
      const chosen = s.destination !== null && s.destination.kind === "place" && s.destination.id === sp.shop.place;
      if (small && !chosen) return;
      const crowded = boxes.some((b, j) => j !== i && meets(b, boxes[i] as (typeof boxes)[number]));
      if (crowded && !chosen) return;
      const scale = (chosen ? 1.35 : 1) * pin;
      const size = s.soft ? 10 : 11;
      const name = tr(sp.shop.name);
      const left = sp.x + 10 * scale + 2;
      const label = { x0: left, x1: left + this.ctx.measure(name, size, !s.soft), y0: sp.y - 8 * scale * 1.1 - size / 2, y1: sp.y - 8 * scale * 1.1 + size / 2 };
      if (boxes.some((b, j) => j !== i && meets(b, label))) return;
      this.placeName(s, pal, { name }, sp.x, sp.y, scale);
    });
  }

  /** A place's name beside its pin, when there is room for it in the view. */
  private placeName(s: Scene, pal: Palette, place: { readonly name: string }, x: number, y: number, scale: number): void {
    const size = s.soft ? 10 : 11;
    const tw = this.ctx.measure(place.name, size, !s.soft);
    const left = x + 10 * scale + 2;
    if (left + tw > s.view.w - 4) return;
    this.ctx.text(place.name, left, y - 8 * scale * 1.1, { size, colour: pal.text, halo: pal.halo, align: "left", bold: !s.soft });
    this.ops++;
  }

  /** The slim line under the map's top edge: a destination and the distance left, or the street the player is on. */
  private slim(s: Scene, pal: Palette, text0: string): void {
    const ctx = this.ctx;
    const watch = s.watch === true;
    const size = watch ? 10.5 : 11.5;
    // On the round screen the line is short, inside the circle with a margin. What gives way is the name: the distance after it ("· 210 m") is kept whole, and a name too long for the room ends in an ellipsis.
    const room = watch ? 124 : s.view.w - 16;
    const pad = watch ? 14 : 22;
    const cut = text0.lastIndexOf(" \u00b7 ");
    const tail = cut > 0 ? text0.slice(cut) : "";
    let name = cut > 0 ? text0.slice(0, cut) : text0;
    while (name.length > 1 && ctx.measure(name + tail, size, true) + pad > room) name = `${name.slice(0, -2).trimEnd()}\u2026`;
    const words = name + tail;
    const tw = ctx.measure(words, size, true);
    const w = Math.min(room, tw + pad);
    const h = 21;
    const x = (s.view.w - w) / 2;
    const y = watch ? 25 : 7;
    const box = ctx.newPath();
    const r = h / 2;
    box.moveTo(x + r, y);
    box.lineTo(x + w - r, y);
    box.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
    box.lineTo(x + r, y + h);
    box.arc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5);
    box.closePath();
    // On the watch the line has the face's own colour behind it, faintly, and no white lozenge.
    if (watch) ctx.fill(box, pal.land, 0.6);
    else ctx.fill(box, pal.panel, 0.92);
    ctx.text(words, s.view.w / 2, y + h / 2 + 0.5, { size, colour: pal.panelText, bold: true });
    this.ops += 2;
  }
}

function screenToWorldInto(v: MapView, sx: number, sy: number, out: { x: number; z: number }): void {
  const u = (sx - v.markX) * v.mpp;
  const t = (sy - v.markY) * v.mpp;
  out.x = v.cx + v.cos * u + v.sin * t;
  out.z = v.cz + v.sin * u - v.cos * t;
}
