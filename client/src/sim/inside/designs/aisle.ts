/**
 * The grocery: the town's shop room with aisles, written against the width and depth it is given (the building's depth less a metre, no more than 13.5 m), for the downtown's open groceries (`townShops.ts`).
 *
 * The family has three arrangements, picked by the unit's own hash (`dressingOf`) and stepped down to the first that the room is big enough for. Every layout is written for the checkout on the left and mirrored when the
 * hash (or the door, which keeps the checkout out of its way) puts the checkout on the right, so the one set of numbers serves both sides. A free run of stock is 0.6 m deep and every aisle beside one is 1.4 m clear or more.
 *
 * - **straight** (6.5 by 7.0 m and up): the checkout is a belt 2.2 m long down the side wall behind the front hall, 1.0 m out from it, the clerk's aisle behind shut by sideboards. Runs of free gondolas go front to back, with aisles 1.4 m clear
 *   between them, shelving down the right wall past the produce bins, and across the back wall a chiller wall beside the back room's door. From the door the aisles recede to the chiller at the back.
 * - **side counter** (8.0 by 9.0 m): a long counter down the side wall from the hall to the middle of the room, the belt at its front end and the deli counter with its pastry case after it, and the chiller wall in the back half of the opposite wall.
 *   The stock stands in rows across the room, in pairs back to back, between a lane along the counter and a lane before the chiller. From the door the rows are seen end on, and the long counter is at your elbow.
 * - **island** (9.0 by 10.0 m): the checkout across the front corner, its clerk's aisle at the front wall, shelving along the side wall and the back wall in an L (the chiller beside the back room's door), low sideboards down the other side wall,
 *   and an island of free gondolas across the open floor with a lane all round it. From the door the island stands in the open floor, and the till is beside you.
 *
 * Every shop has the notice board by the door, two produce bins by the door on the far side from the checkout, and baskets by the door on its side, where the door's zone and the way in leave room. The goods lean one way by the hash (dry goods in warm colours, tins and jars in cool ones, or a mix).
 *
 * The street door's zone and the way in are reserved. The customer's place at the checkout (the mark `counter`) is 0.55 m in front of its customers' face.
 *
 * Simulation code: the arithmetic of AGENTS.md applies.
 */
import { DesignBuilder, FRONT_WALL, cm, hash01, onWall, type Design, type Item, type Spot } from "../design.js";
import { occupancy, planeOf, rectOf, samePlane, settleHangings, type Plane, type Rect, type Space } from "../wallSpace.js";
import { arrivalOf } from "../convert.js";
import { groceryMarks } from "../designMarks.js";
import { footOf } from "../kinds.js";
import { groceryFits } from "../townShops.js";

const { abs, floor, max, min } = Math;

/** `taken`: the arrangement and character ("straight:market") of the town's groceries made before this one, so that two shops of a town differ in one of them while a combination is left. */
export type AisleSite = { readonly id: number; readonly width: number; readonly maxDepth: number; readonly height: number; readonly doorS: number; readonly doorWidth: number; readonly name: string; readonly taken?: readonly string[] };
export type Character = "mercantile" | "market";
export const CHARACTERS: readonly Character[] = ["mercantile", "market"];
export type Arrangement = "straight" | "side-counter" | "island";
export const ARRANGEMENTS: readonly Arrangement[] = ["straight", "side-counter", "island"];
/** The smallest (width, depth) each arrangement is made at, metres. */
export const ARRANGEMENT_MIN: Readonly<Record<Arrangement, readonly [number, number]>> = { straight: [6.5, 7.0], "side-counter": [8.0, 9.0], island: [9.0, 10.0] };
/** The deepest a grocery room is made. */
export const AISLE_DEPTH_MAX = 13.5;

/** What the unit's hash decides about its room: the arrangement, the palette (0 to 3), the stock (0 to 2) and whether the checkout is on the left. Pure, so that a test and the furniture agree. */
export type Dressing = { readonly arrangement: Arrangement; readonly character: Character; readonly palette: number; readonly goods: number; readonly tillLeft: boolean };

const TOWARD_RIGHT: Spot = { s: 1, d: 0 };
const TOWARD_LEFT: Spot = { s: -1, d: 0 };
const TOWARD_BACK: Spot = { s: 0, d: 1 };
const TOWARD_FRONT: Spot = { s: 0, d: -1 };

/** The checkout belt's middle from the side wall (1.0 m for the clerk's aisle and half its 0.8 m depth), the customers' face of it, and the place a customer stands (0.55 m from it). */
const BELT_S = 1.4;
const COUNTER_FACE = 1.8;
/** How far from the keeper, along the counter, the mercantile's hanging scale hangs (the specials board is 1.3 m wide on the keeper, and the scale is 0.5 m beyond its end); at the counter's far end, over the clerk's side. */
const SCALE_FROM = 1.15;
const SCALE_U = -SCALE_FROM;
const SPOT_S = 2.35;
/** A free run of stock is 0.6 m deep, a pair back to back 1.22 m, and an aisle beside one is at least 1.4 m clear. */
const RUN_DEEP = 0.6;
const PAIR_DEEP = 1.22;
const AISLE_MIN = 1.4;
/** The shelving down a side wall takes 0.48 m. */
const WALL_SHELF = 0.48;
/** Where the front hall ends: nothing stands in it but what the entry keeps (the door's zone and way). */
const HALL = 2.6;

/** The room across the front a checkout may take from the wall, to the door's zone (0.55 m either side of the door's width, and a centimetre). */
function frontSpace(site: AisleSite, left: boolean): number {
  return (left ? site.doorS : site.width - site.doorS) - site.doorWidth / 2 - 0.56;
}

/** Whether arrangement number `k` fits the site (the island's checkout across the front also needs 2.0 m of the front wall beside the door's zone). */
function arrangementFits(site: AisleSite, k: number): boolean {
  const [w, d] = ARRANGEMENT_MIN[ARRANGEMENTS[k] as Arrangement];
  return site.width >= w && site.maxDepth >= d && (k < 2 || max(frontSpace(site, true), frontSpace(site, false)) >= 2.0);
}

/** The arrangement the hash picks (`hash01(id, 11)`, thirds in `ARRANGEMENTS` order), stepped down (island, side counter, straight) to the first that fits. */
function pickedOf(site: AisleSite): number {
  let k = min(2, floor(hash01(site.id, 11) * 3));
  while (k > 0 && !arrangementFits(site, k)) k--;
  return k;
}

/** The arrangement a site is made as, before the town's other shops are taken into account. */
export function arrangementOf(site: AisleSite): Arrangement {
  return ARRANGEMENTS[pickedOf(site)] as Arrangement;
}

/** The depth the room is made at: what the building has less a metre, no more than 13.5 m. */
export function aisleDepth(maxDepth: number): number {
  return cm(min(maxDepth, AISLE_DEPTH_MAX));
}

/** Whether the checkout is on the left: the hash's pick, unless the door is where the checkout would stand in the way in (nearer than 2.5 m to that side along the wall; for the island, less than 2.5 m of the front wall free of the door's zone). */
function tillLeftOf(site: AisleSite, arrangement: Arrangement): boolean {
  const left = hash01(site.id, 13) < 0.5;
  if (arrangement === "island") {
    const here = frontSpace(site, left);
    return here >= 2.5 || here >= frontSpace(site, !left) ? left : !left;
  }
  const near = left ? site.doorS : site.width - site.doorS;
  return near >= 2.5 ? left : !left;
}

export function dressingOf(site: AisleSite): Dressing {
  const k0 = pickedOf(site);
  const c0 = hash01(site.id, 20) < 0.5 ? 0 : 1;
  let k = k0;
  let c = c0;
  const taken = site.taken;
  if (taken !== undefined && taken.length > 0) {
    // The hash's own combination if it is free, else the same arrangement in the other character, else the smaller arrangements that fit, in both characters.
    const order: [number, number][] = [[k0, c0], [k0, 1 - c0]];
    for (let j = k0 - 1; j >= 0; j--) if (arrangementFits(site, j)) order.push([j, c0], [j, 1 - c0]);
    const free = order.find(([kk, cc]) => !taken.includes(`${ARRANGEMENTS[kk]}:${CHARACTERS[cc]}`));
    if (free !== undefined) [k, c] = free;
  }
  const arrangement = ARRANGEMENTS[k] as Arrangement;
  return { arrangement, character: CHARACTERS[c] as Character, palette: min(3, floor(hash01(site.id, 12) * 4)), goods: min(2, floor(hash01(site.id, 14) * 3)), tillLeft: tillLeftOf(site, arrangement) };
}

type Rgb = [number, number, number];
/** The four palettes: walls, wainscot, ceiling and the lamps' tone. White and green (the village store's), cream and navy, pale blue and red, sage and tan. */
const PALETTES: readonly { readonly wall: Rgb; readonly wainscot: Rgb; readonly ceiling: Rgb; readonly tone: Rgb }[] = [
  { wall: [1.15, 1.1, 1.0], wainscot: [0.3, 0.45, 0.35], ceiling: [1.0, 0.97, 0.9], tone: [1, 0.94, 0.82] },
  { wall: [1.12, 1.03, 0.84], wainscot: [0.2, 0.27, 0.5], ceiling: [1.0, 0.95, 0.85], tone: [1, 0.92, 0.78] },
  { wall: [0.84, 0.95, 1.15], wainscot: [0.62, 0.2, 0.2], ceiling: [0.95, 0.98, 1.05], tone: [0.96, 0.97, 1] },
  { wall: [0.86, 1.0, 0.86], wainscot: [0.72, 0.58, 0.38], ceiling: [1.0, 0.98, 0.9], tone: [1, 0.95, 0.8] },
];

/** A browsing customer's place: where they stand and the way they face. */
type Place = { readonly s: number; readonly d: number; readonly face: Spot };
/** What a layout hands back: the keeper's place at the till, the customer's place at the counter (the mark), and the places a customer may stand to browse. */
type Layout = { readonly keeper: Place; readonly spot: Spot; readonly browse: readonly Place[] };

/** The most free gondolas (the ones with goods on both faces, in the open floor) a room holds, and so the most vertices the stock takes. */
const MAX_FREE = 8;
/** The strip lights' columns start at this depth and repeat at this pitch, each 2.0 m long. */
const STRIP_FROM = 1.6;
const STRIP_PITCH = 2.6;
/** A free gondola is 2.4 m long. */
const GONDOLA = 2.4;
/** A free gondola is 0.6 m deep: half of it, and how far in front of its face a browsing customer stands (0.55 to 0.7 m). */
const GONDOLA_HALF = 0.3;
const STAND_FROM = 0.62;


// ---- the walls' dressing: panelling, the painted frieze or the ghost sign, a mural or a chart, the working clutter of a store's walls and its wear (hash salts 30 to 39).

export type WallName = "left" | "right" | "back" | "front";
/** What the placing reads of a design: the parts a wall's face is measured against, and the items (tall shelving and the counters' wall fittings are items with no hanging of their own). */
export type WallSpace = Space & { readonly items: readonly Item[] };
/** The top of the mercantile's tall wall shelving with its lamps and pans, over the floor. */
export const TALL_TOP = 2.75;
/** The hung things that are paint and wear (they lie on the wall and fill none of it). */
const FLAT: readonly string[] = ["wall_panelling", "wall_wear"];
/** The largest empty stretch of a wall above 1.1 m that the placing leaves: no more than this wide by this tall (the test holds the rule at 2.2 by 1.2 m). */
const HOLE_W = 2.0;
const HOLE_H = 1.05;
const WORDS: readonly string[] = ["GROCERIES", "MEATS", "PRODUCE", "DAIRY", "BAIT", "ICE", "COFFEE"];

function planeOfWall(wall: WallName, width: number, depth: number): Plane {
  return wall === "left" ? { axis: "s", sign: 1, c: 0 } : wall === "right" ? { axis: "s", sign: -1, c: width } : wall === "back" ? { axis: "d", sign: -1, c: depth } : { axis: "d", sign: 1, c: FRONT_WALL };
}

/** The wall an item that stands against one faces from (the way it looks is the wall's own). */
function wallOfItem(it: Item): WallName {
  return it.face.s > 0.5 ? "left" : it.face.s < -0.5 ? "right" : it.face.d < -0.5 ? "back" : "front";
}

/**
 * Everything on a wall's face as a rectangle along it and up it: what meets it (`occupancy`), every hung thing but the paint and wear (`ignore`), the mercantile's tall shelving to its lamps and pans, the cigarette case and the chiller wall.
 * The placing and the density test both read it.
 */
export function wallBoxes(sp: WallSpace, wall: WallName, merc: boolean, ignore: readonly string[] = FLAT): Rect[] {
  const p = planeOfWall(wall, sp.width, sp.depth);
  const out: Rect[] = occupancy(sp, p).filter((r) => r.what !== "floor slab" && r.what !== "ceiling slab").map((r) => ({ t0: r.t0, t1: r.t1, y0: r.y0, y1: r.y1 }));
  for (const dc of sp.decor) {
    if (ignore.includes(dc.kind)) continue;
    const dp = planeOf(dc);
    if (dp !== null && samePlane(dp, p)) out.push(rectOf(dc));
  }
  for (const it of sp.items) {
    if (wallOfItem(it) !== wall) continue;
    const t = wall === "left" || wall === "right" ? it.d : it.s;
    if (it.kind === "cigarette_case") out.push({ t0: t - 0.6, t1: t + 0.6, y0: 1.25, y1: 2.0 });
    else if (it.kind === "chiller_wall") out.push({ t0: t - (it.p[0] ?? 2.4) / 2, t1: t + (it.p[0] ?? 2.4) / 2, y0: 0, y1: 2.1 });
    else if (merc && it.kind === "grocery_shelf" && it.p[1] === 1 && it.face.d === 0) out.push({ t0: t - (it.p[0] ?? 2) / 2, t1: t + (it.p[0] ?? 2) / 2, y0: 0, y1: TALL_TOP });
  }
  return out;
}

/** The largest empty rectangle of `rects` in a stretch of a wall (`lo` to `hi` along it, `y0` to `y1` up) that is at least `needW` by `needH`, found on a grid of 5 cm with every cell a rectangle touches taken; or null. */
function emptyHole(rects: readonly Rect[], lo: number, hi: number, y0: number, y1: number, needW: number, needH: number): Rect | null {
  const g = 0.05;
  const nc = floor((hi - lo) / g);
  const nr = floor((y1 - y0) / g);
  if (nc < 1 || nr < 1) return null;
  const taken: boolean[] = new Array<boolean>(nc * nr).fill(false);
  for (const r of rects) {
    const i0 = max(0, floor((r.t0 - lo) / g));
    const i1 = min(nc - 1, -floor(-(r.t1 - lo) / g) - 1);
    const j0 = max(0, floor((r.y0 - y0) / g));
    const j1 = min(nr - 1, -floor(-(r.y1 - y0) / g) - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) taken[j * nc + i] = true;
  }
  const wc = -floor(-needW / g);
  const hc = -floor(-needH / g);
  const up: number[] = new Array<number>(nc).fill(0);
  let best: Rect | null = null;
  let bestArea = 0;
  for (let j = 0; j < nr; j++) {
    for (let i = 0; i < nc; i++) up[i] = taken[j * nc + i] === true ? 0 : (up[i] as number) + 1;
    let i = 0;
    while (i < nc) {
      if ((up[i] as number) < hc) {
        i++;
        continue;
      }
      let e = i;
      let m = up[i] as number;
      while (e < nc && (up[e] as number) >= hc) {
        m = min(m, up[e] as number);
        e++;
      }
      if (e - i >= wc && (e - i) * m > bestArea) {
        bestArea = (e - i) * m;
        best = { t0: lo + i * g, t1: lo + e * g, y0: y0 + (j + 1 - m) * g, y1: y0 + (j + 1) * g };
      }
      i = e;
    }
  }
  return best;
}

/** What `dressWalls` is told of the room the shop made. */
type WallCtx = {
  readonly id: number; readonly W: number; readonly D: number; readonly H: number; readonly merc: boolean; readonly palette: number; readonly name: string;
  readonly doorS: number; readonly doorWidth: number; readonly doorHead: number; readonly archS: number;
  /** The wall behind the keeper, and where along it the keeper stands (an island's front wall has none: its keeper's wall is taken as the side wall nearest). */
  readonly keeperWall: WallName; readonly keeperAt: number;
  /** The coastal corner's wall and where its stretch starts along it. */
  readonly cornerWall: WallName; readonly cornerAt: number;
};

/**
 * The dressing of the walls of a grocery, in the order of what matters: the paint (panelling to a metre, the market's frieze or the mercantile's ghost sign), the mural or chart, the clutter by the hash (none of the stretches is chosen twice), the wear, and
 * last a filler in every empty stretch left over 2.0 by 1.05 m above 1.1 m (the density rule). Every piece goes where `wallBoxes` says the wall is free.
 */
function dressWalls(b: DesignBuilder, c: WallCtx): void {
  const { W, D, H, merc } = c;
  // The hangings the room already has are settled (the builder's own pass would move them over what is put here): from here on they stand where they will be drawn.
  if (DesignBuilder.settling) {
    const settled = settleHangings({ width: W, depth: D, height: H, doorS: c.doorS, doorWidth: c.doorWidth, doorHead: c.doorHead, surfaces: b.surfaces, blocks: b.blocks, walls: b.walls, slabs: b.slabs, stairs: b.stairs, windows: b.windows, decor: b.decor });
    b.decor.splice(0, b.decor.length, ...settled.decor);
  }
  const lo = (wall: WallName): number => (wall === "left" || wall === "right" ? FRONT_WALL + 0.1 : 0.1);
  const hi = (wall: WallName): number => (wall === "left" || wall === "right" ? D - 0.1 : W - 0.1);
  const space = (): WallSpace => ({ width: W, depth: D, height: H, doorS: c.doorS, doorWidth: c.doorWidth, doorHead: c.doorHead, surfaces: b.surfaces, blocks: b.blocks, walls: b.walls, slabs: b.slabs, stairs: b.stairs, windows: b.windows, decor: b.decor, items: b.items });
  const hv = (n: number): number => hash01(c.id * 17 + n * 131, 30 + (n % 10));
  const rotate = <T>(xs: readonly T[], k: number): T[] => xs.map((_, i) => xs[(i + k) % xs.length] as T);
  const sides: WallName[] = rotate<WallName>(["left", "right"], hv(1) < 0.5 ? 0 : 1);
  /** The stretches of a wall, along it, that nothing is within `m` of over the heights `y0` to `y1`. */
  const spans = (wall: WallName, y0: number, y1: number, m: number, ignore: readonly string[] = FLAT): [number, number][] => {
    const cut = wallBoxes(space(), wall, merc, ignore).filter((r) => r.y0 < y1 + m && r.y1 > y0 - m).sort((p, q) => p.t0 - q.t0);
    const out: [number, number][] = [];
    let at = lo(wall);
    for (const r of cut) {
      if (min(r.t0 - m, hi(wall)) > at) out.push([at, min(r.t0 - m, hi(wall))]);
      at = max(at, r.t1 + m);
    }
    if (hi(wall) > at) out.push([at, hi(wall)]);
    return out;
  };
  const hang = (wall: WallName, kind: string, text: string, w: number, h: number, y: number, t: number): void => {
    const at = onWall(wall, cm(t), W, D);
    b.decorate({ kind, s: at.s, d: at.d, y: cm(y), face: at.face, w: cm(w), h: cm(h), text });
  };
  /** A place for a piece `w` by `h` at the first of the heights `ys` that has one on the walls (in the order given): in a stretch the fraction `u` picks, or nearest `pref` along the wall. */
  const fit = (walls: readonly WallName[], w: number, h: number, ys: readonly number[], u: number, o: { readonly pref?: number; readonly m?: number; readonly ignore?: readonly string[] } = {}): { wall: WallName; t: number; y: number } | null => {
    const m = o.m ?? 0.1;
    for (const y of ys) {
      if (y + h / 2 > H - 0.05 || y - h / 2 < 0) continue;
      let best: { wall: WallName; t: number; y: number } | null = null;
      let bestDist = 1e9;
      for (const wall of walls) {
        const ok = spans(wall, y - h / 2, y + h / 2, m, o.ignore).filter(([a, z]) => z - a >= w);
        if (ok.length === 0) continue;
        if (o.pref === undefined) {
          const k = min(ok.length - 1, floor(u * ok.length));
          const [a, z] = ok[k] as [number, number];
          return { wall, t: cm(a + w / 2 + (u * ok.length - k) * (z - a - w)), y };
        }
        for (const [a, z] of ok) {
          const t = max(a + w / 2, min(z - w / 2, o.pref));
          if (abs(t - o.pref) < bestDist) {
            bestDist = abs(t - o.pref);
            best = { wall, t: cm(t), y };
          }
        }
      }
      if (best !== null) return best;
    }
    return null;
  };
  const place = (walls: readonly WallName[], kind: string, text: string, w: number, h: number, ys: readonly number[], u: number, o: { readonly pref?: number; readonly m?: number; readonly ignore?: readonly string[]; readonly span?: number } = {}): { wall: WallName; t: number; y: number } | null => {
    const r = fit(walls, o.span ?? w, h, ys, u, o);
    if (r !== null) hang(r.wall, kind, text, w, h, r.y, r.t);
    return r;
  };
  const range = (from: number, to: number, step: number): number[] => {
    const out: number[] = [];
    for (let y = from; y <= to + 1e-9; y += step) out.push(cm(y));
    return out;
  };
  /** Whether pointing the way `s` (the back wall) or `d` (a side wall) increases is along a decoration's own right-hand axis (+1: the left wall's runs toward the back, the right wall's toward the front, the back wall's toward the right). */
  const along = (wall: WallName, increasing: boolean): 1 | -1 => ((wall === "left" || wall === "back") === increasing ? 1 : -1);

  // ---- the panelling to a metre, along every stretch of the side walls and the back wall that nothing stands against.
  for (const wall of ["left", "right", "back"] as const) {
    for (const [a, z] of spans(wall, 0.15, 0.9, 0.02)) if (z - a >= 0.6) hang(wall, "wall_panelling", `${merc ? 0 : 1}:${c.palette}`, z - a, 1.0, 0.5, (a + z) / 2);
  }

  // ---- the mural or the chart of the bay: the wall with 2.6 m free over its shelving, if any.
  const muralKind = hv(3) < 0.5 ? "bay_mural" : "tide_chart";
  const mw = muralKind === "bay_mural" ? 2.4 : 2.0;
  const mh = muralKind === "bay_mural" ? 1.2 : 1.3;
  const clearTop = merc ? H - 0.15 : H - 0.55;
  for (const wall of rotate<WallName>(["back", "left", "right"], floor(hv(2) * 3))) {
    const base = wall === "back" || !merc ? 1.95 : TALL_TOP + 0.1;
    const mid = max(2.9, base + mh / 2);
    const ys = range(base + mh / 2, clearTop - mh / 2, 0.1).sort((p, q) => abs(p - mid) - abs(q - mid));
    if (ys.length === 0) continue;
    if (place([wall], muralKind, muralKind, mw, mh, ys, hv(4), { span: 2.4 }) !== null) break;
  }

  // ---- the market's frieze under the ceiling along each side wall, and the mercantile's ghost sign on the biggest free stretch.
  if (!merc) {
    let wi = 0;
    for (const wall of sides) {
      for (const [a, z] of spans(wall, H - 0.5, H - 0.05, 0.05)) {
        const len = z - a;
        const picks: string[] = [];
        let sum = 0;
        const start = floor(hv(5 + wi) * WORDS.length);
        for (let k = 0; k < WORDS.length; k++) {
          const word = WORDS[(start + k) % WORDS.length] as string;
          const wide = (word.length * 6 - 1) * 0.04;
          if (picks.length >= 3 || sum + wide + (picks.length + 2) * 0.8 > len) break;
          picks.push(word);
          sum += wide;
        }
        if (picks.length > 0) hang(wall, "wall_frieze", `${c.palette}:${picks.join("|")}`, len, 0.45, H - 0.275, (a + z) / 2);
        wi++;
      }
    }
  } else {
    let pick: { wall: WallName; a: number; z: number; y: number } | null = null;
    for (const wall of rotate<WallName>(["back", "left", "right"], floor(hv(6) * 3))) {
      const base = wall === "back" ? 1.95 : TALL_TOP + 0.1;
      for (const y of range(base + 0.5, H - 0.15 - 0.5, 0.1)) {
        for (const [a, z] of spans(wall, y - 0.5, y + 0.5, 0.1)) if (z - a >= 1.8 && (pick === null || z - a > pick.z - pick.a + 0.2)) pick = { wall, a, z, y };
      }
    }
    if (pick !== null) {
      const nm = c.name.toUpperCase().replace(/[^A-Z0-9 ]/g, "").trim();
      const words = nm.split(" ").filter((x) => x.length > 0);
      // The first line is the tenant's first word or two when they fit the board (13 characters: MARTHA STREET), else the first word cut to 12.
      const two = words.slice(0, 2).join(" ");
      const first = words.length === 0 ? "GENERAL" : two.length <= 13 ? two : (words[0] as string).slice(0, 12);
      const year = 1889 + floor(hv(7) * 43);
      const len = min(3.0, pick.z - pick.a - 0.2);
      hang(pick.wall, "ghost_sign", `${c.palette}:${first}|EST ${year}`, len, 1.0, pick.y, (pick.a + pick.z) / 2);
    }
  }

  // ---- the high shelf of slow stock along a side wall (the market) or the crossed oars and life ring (the mercantile).
  if (!merc) {
    let best: { wall: WallName; a: number; z: number } | null = null;
    for (const wall of sides) for (const [a, z] of spans(wall, 2.55, 3.1, 0.05)) if (z - a >= 2.0 && (best === null || z - a > best.z - best.a)) best = { wall, a, z };
    if (best !== null) {
      const len = min(4.2, best.z - best.a - 0.1);
      hang(best.wall, "wall_fitting", "shelf", len, 0.55, 2.825, (best.a + best.z) / 2);
    }
  } else {
    place(sides, "wall_fitting", "oars", 1.5, 1.0, range(TALL_TOP + 0.65, H - 0.65, 0.1), hv(8));
  }

  // ---- the mirror high in a back corner, the fan, the conduit with its junction box and switch by the door, the extinguisher with its sign.
  const corner = hv(9) < 0.5 ? 0.9 : W - 0.9;
  const mirrorYs = [min(H - 1.0, 3.0), 2.7, 2.4, 2.2];
  if (place(["back"], "wall_fitting", "mirror", 0.6, 0.6, mirrorYs, 0, { pref: corner }) === null) place(sides, "wall_fitting", "mirror", 0.6, 0.6, mirrorYs, hv(10), { pref: D - 1.0 });
  if (hv(11) < 0.75) place(sides, "wall_fitting", "fan", 0.5, 0.5, [2.6, 2.4, 2.3], hv(12));
  {
    const near: WallName = c.doorS < W / 2 ? "left" : "right";
    const top = H - 0.1;
    const h = top - 1.22;
    for (const wall of [near, near === "left" ? "right" : "left"] as const) {
      if (h > 0.8 && place([wall], "wall_fitting", "conduit", 0.16, h, [(top + 1.22) / 2], 0, { pref: FRONT_WALL + 0.5, m: 0.06 }) !== null) break;
    }
  }
  place(sides, "wall_fitting", "extinguisher", 0.34, 1.0, [1.55, 1.65, 1.45], hv(13), { pref: 3.0 });
  {
    // The exit sign over the street door, if nothing else is hung there.
    const y = c.doorHead + 0.3;
    const clear = !wallBoxes(space(), "front", merc).some((r) => r.t0 < c.doorS + 0.3 && r.t1 > c.doorS - 0.3 && r.y0 < y + 0.15 && r.y1 > y - 0.15);
    if (clear && y + 0.15 <= H - 0.1) hang("front", "wall_fitting", `exit:${c.palette % 2 === 0 ? "g" : "r"}`, 0.46, 0.2, y, c.doorS);
  }
  place(sides, "wall_fitting", "thermostat", 0.14, 0.14, [1.5, 1.6], hv(14));

  // ---- by the counter: the calendar, the dispenser and the hanging clipboard; the wall phone (mercantile) or the gumball machine by the door (market, on the floor).
  {
    const walls: WallName[] = c.keeperWall === "front" ? sides : [c.keeperWall];
    const at = c.keeperWall === "front" ? 2.0 : c.keeperAt;
    place(walls, "wall_fitting", "calendar", 0.34, 0.55, [1.6, 1.7, 1.5], hv(15), { pref: at - 1.1 });
    place(walls, "wall_fitting", "dispenser", 0.3, 0.3, [1.4, 1.5, 1.3], hv(16), { pref: at + 1.1 });
    place(walls, "wall_fitting", "clipboard", 0.24, 0.32, [1.5, 1.4, 1.6], hv(17), { pref: at + 1.6 });
  }
  if (merc) place(sides, "wall_fitting", "phone", 0.22, 0.5, [1.5, 1.6, 1.4], hv(18));
  else {
    const dir = hv(18) < 0.5 ? -1 : 1;
    for (let k = 0; k < 24; k++) {
      const side = k % 2 === 0 ? dir : -dir;
      const s = c.doorS + side * (c.doorWidth / 2 + 0.55 + 0.3 + floor(k / 2) * 0.3);
      if (s > 0.4 && s < W - 0.4 && b.item("gumball_machine", cm(s), cm(FRONT_WALL + 0.2 + 0.03), TOWARD_BACK, [], { gap: 0.2 })) break;
    }
  }
  // The coat hooks (a slicker and a hat) near the back room's door.
  if (place(["back"], "wall_fitting", "hooks", 0.9, 1.0, [1.7, 1.85, 2.05], hv(19), { pref: c.archS + (hv(20) < 0.5 ? -1.9 : 1.9) }) === null) place(sides, "wall_fitting", "hooks", 0.9, 1.0, [1.7, 1.85, 2.05], hv(21));

  // ---- the hand-painted arrows: RESTROOM on the back wall toward the back room's door, BAIT on the coastal corner's wall toward the corner.
  {
    const w = 47 * 0.02 + 0.45;
    const r = fit(["back"], w, 0.22, [2.35, 2.2, 2.05, 2.6], 0, { pref: c.archS + (hv(22) < 0.5 ? -1.9 : 1.9) });
    if (r !== null) hang("back", "wall_label", `RESTROOM${r.t < c.archS ? ">" : "<"}`, w, 0.22, r.y, r.t);
    const wb = 23 * 0.02 + 0.45;
    const rb = fit([c.cornerWall], wb, 0.22, [2.3, 2.15, 2.5, 2.0], 0, { pref: c.cornerAt - 1.4 });
    if (rb !== null) hang(c.cornerWall, "wall_label", `BAIT${along(c.cornerWall, rb.t < c.cornerAt + 1.0) === 1 ? ">" : "<"}`, wb, 0.22, rb.y, rb.t);
  }

  // ---- wear: faded rectangles where old signs hung, water stains under the ceiling near a corner, scuffs at trolley height.
  const SUNS: readonly (readonly [number, number])[] = [[0.7, 0.4], [0.5, 0.3], [0.8, 0.25]];
  for (let k = 0; k < SUNS.length; k++) {
    if (hv(23 + k) < 0.25) continue;
    const [w, h] = SUNS[k] as readonly [number, number];
    place(sides, "wall_wear", "sun", w, h, [2.1 + 0.5 * k, 2.8 - 0.2 * k, 3.2], hv(26 + k), { m: 0.05 });
  }
  for (let k = 0; k < 2; k++) {
    const wall = (k === 0 ? sides[0] : hv(29) < 0.5 ? "back" : sides[1]) as WallName;
    place([wall], "wall_wear", "stain", 0.5, 0.6, [H - 0.35], 0, { pref: k === 0 ? hi(wall) - 0.5 : lo(wall) + 0.5, m: 0.05, ignore: [...FLAT, "wall_frieze"] });
  }
  for (let k = 0; k < 3; k++) place(sides, "wall_wear", "scuff", 1.4 + 0.3 * k, 0.35, [0.75], hv(31 + k), { m: 0.05 });

  // ---- a filler in every stretch of a wall left empty over 2.0 by 1.05 m above 1.1 m: a photograph, an enamel sign, a pennant, a hand-lettered notice or a calendar.
  const LABELS: readonly string[] = ["CASH ONLY", "ICE", "BAIT", "WORMS", "OPEN", "SALE"];
  type Filler = { readonly kind: string; readonly text: string; readonly w: number; readonly h: number };
  const pool: Filler[] = merc
    ? [{ kind: "old_photo", text: "", w: 0.6, h: 0.4 }, { kind: "enamel_sign", text: "", w: 0.6, h: 0.4 }, { kind: "wall_fitting", text: "calendar", w: 0.34, h: 0.55 }, { kind: "old_photo", text: "", w: 0.5, h: 0.4 }]
    : [{ kind: "old_photo", text: "", w: 0.5, h: 0.4 }, { kind: "enamel_sign", text: "", w: 0.7, h: 0.45 }, { kind: "pennant", text: "", w: 0.7, h: 0.4 }, { kind: "wall_fitting", text: "calendar", w: 0.34, h: 0.55 }, { kind: "old_photo", text: "", w: 0.45, h: 0.55 }];
  let n = 0;
  for (const wall of ["left", "right", "back"] as const) {
    for (let it = 0; it < 16; it++) {
      const hole = emptyHole(wallBoxes(space(), wall, merc), lo(wall), hi(wall), 1.1, H, HOLE_W, HOLE_H);
      if (hole === null) break;
      n++;
      let f = pool[floor(hv(40 + n) * pool.length) % pool.length] as Filler;
      if (n % 4 === 0) {
        const label = LABELS[floor(hv(60 + n) * LABELS.length) % LABELS.length] as string;
        f = { kind: "wall_label", text: label, w: (label.length * 6 - 1) * 0.02 + 0.2, h: 0.22 };
      }
      const t = max(hole.t0 + f.w / 2 + 0.1, min(hole.t1 - f.w / 2 - 0.1, (hole.t0 + hole.t1) / 2 + (hv(80 + n) - 0.5) * 0.5));
      const y = max(hole.y0 + f.h / 2 + 0.2, min(hole.y1 - f.h / 2 - 0.2, (hole.y0 + hole.y1) / 2 + (hv(100 + n) - 0.5) * 0.3));
      hang(wall, f.kind, f.kind === "old_photo" || f.kind === "enamel_sign" || f.kind === "pennant" ? "" : f.text, f.w, f.h, y, t);
    }
  }
}

/** The design; throws for a site under the straight minimum (callers asked `groceryFits` first). */
export function aisleDesign(site: AisleSite): Design {
  if (!groceryFits(site.width, site.maxDepth)) throw new Error(`a grocery of ${site.width} by ${site.maxDepth} m is under the smallest arrangement`);
  const W = site.width;
  const D = aisleDepth(site.maxDepth);
  const H = site.height;
  const b = new DesignBuilder(W, D, H, site.id, footOf);
  const roll = (salt: number): number => b.roll(salt);
  const { arrangement, character, palette, goods, tillLeft: left } = dressingOf(site);
  const merc = character === "mercantile";
  const ch = merc ? 0 : 1;
  const look = PALETTES[palette] as (typeof PALETTES)[number];
  // The checkout's own frame turns `r` (along the counter) toward the door when the checkout is on the right and away from it when on the left (`checkout_belt`'s `p3`: -1 or 1), and the mercantile's hanging scale (`p4`) hangs
  // `SCALE_FROM` from the keeper along the counter (negative: away from the door): 0.5 m beyond the end of the specials board's 1.3 m span, which is centred on the keeper.
  const doorR = left ? -1 : 1;

  // The layouts are written for the checkout on the left: `X` turns a place into the room's, `F` a facing.
  const X = (s: number): number => (left ? s : cm(W - s));
  const F = (f: Spot): Spot => (left ? f : { s: f.s === 0 ? 0 : -f.s, d: f.d });
  const put = (kind: string, s: number, d: number, face: Spot, p: readonly number[] = [], opts: { readonly gap?: number; readonly margin?: number; readonly anywhere?: boolean; readonly y?: number } = {}): boolean => b.item(kind, X(s), cm(d), F(face), p, opts);

  // ---- what is kept clear: the door's zone and the way in.
  const zoneL = site.doorS - site.doorWidth / 2 - 0.55;
  const zoneR = site.doorS + site.doorWidth / 2 + 0.55;
  const way = max(2.5, min(3, D * 0.4));
  b.reserve({ s0: zoneL - 0.01, s1: zoneR + 0.01, d0: 0, d1: 2.5 });
  b.reserve({ s0: site.doorS - 0.7, s1: site.doorS + 0.7, d0: 0, d1: way });
  /** The way from the arrival to the customer's place at the checkout, for a hull: in from the door to the hall, along the hall, and to the place. Nothing that is not `anywhere` stands on it. */
  const route = (spotS: number, spotD: number): void => {
    const arr = arrivalOf(W, site.doorS);
    const at = X(spotS);
    const hall = spotD <= 2.5 ? spotD : 2.0;
    b.reserve({ s0: arr.s - 0.5, s1: arr.s + 0.5, d0: 0, d1: hall + 0.5 });
    b.reserve({ s0: min(arr.s, at) - 0.5, s1: max(arr.s, at) + 0.5, d0: hall - 0.5, d1: hall + 0.5 });
    b.reserve({ s0: at - 0.5, s1: at + 0.5, d0: hall - 0.5, d1: spotD + 0.5 });
  };

  // The mercantile's floor is worn dark planks and its ceiling dark boards (a calm dark paint with joint lines every 0.14 m along the depth); the market's is cream vinyl with dark squares over it (`floor_checker`) under acoustic tiles.
  b.slab({ kind: "floor", s0: 0, s1: W, d0: FRONT_WALL, d1: D, y: 0, thick: 0, mat: merc ? "dark_wood" : "painted", tint: merc ? [0.8, 0.7, 0.65] : [1.15, 1.13, 1.05] });
  b.slab({ kind: "ceiling", s0: 0, s1: W, d0: FRONT_WALL, d1: D, y: H, thick: 0, mat: merc ? "ceiling_dark" : "painted", tint: merc ? [0.4, 0.33, 0.26] : look.ceiling });
  if (!merc) {
    b.item("floor_checker", 0, 0, TOWARD_RIGHT, [W, FRONT_WALL, D, palette], { anywhere: true });
    b.item("ceiling_tiles", 0, 0, TOWARD_RIGHT, [W, FRONT_WALL, D, site.id], { anywhere: true });
  } else {
    // Old dark boards running the room's depth: a thin darker joint every 0.14 m (`ceiling_tiles`' `p4` 1).
    b.item("ceiling_tiles", 0, 0, TOWARD_RIGHT, [W, FRONT_WALL, D, site.id, 1], { anywhere: true });
  }
  b.surface({ kind: "floor", s0: 0, s1: W, d0: 0, d1: D, y: 0 });

  // ---- shared parts of the layouts.
  /** A gondola of `len` metres: `single` against a wall (0.44 m deep, goods on its front) or free (0.6 m, goods on both faces); the stock leans by the goods. */
  const gondola = (s: number, d: number, face: Spot, len: number, single: boolean, gap: number, cap = false): boolean => put("grocery_shelf", s, d, face, [cm(len), single ? 1 : 0, goods, palette, cap ? 1 : 0, ch], { gap });
  /**
   * Free gondolas end to end, a hand's breadth apart, `total` metres of them in all (no more than the stretch `from` to `to`; as many pieces as 2.4 m goes into it, one at least, none under 1.2 m), centred in that stretch of a run along `d` (at `s`) or along `s` (at `d`).
   * The room's stock is a budget: 8 gondolas of 2.4 m, 19.2 m of free run, shared out among the runs.
   */
  /** The aisle signs wanted: the middle of an aisle (the layout's frame) and the way the aisle runs. */
  const signs: { readonly s: number; readonly d: number; readonly along: "d" | "s" }[] = [];
  /** The places a customer browses at, one before each free gondola's face (see `stand`). */
  const stands: Place[] = [];
  let floorStocks = 0;
  /** A browsing customer's place before a free gondola's face: 0.62 m from it (0.92 from the gondola's middle), at the middle of the piece (at least 0.6 m from its ends), facing it. `side` is the face's side (-1 the low side of the gondola's cross axis). */
  const stand = (along: "d" | "s", at: number, c: number, side: -1 | 1): void => {
    const o = GONDOLA_HALF + STAND_FROM;
    if (along === "d") stands.push({ s: cm(at + side * o), d: cm(c), face: side > 0 ? TOWARD_LEFT : TOWARD_RIGHT });
    else stands.push({ s: cm(c), d: cm(at + side * o), face: side > 0 ? TOWARD_FRONT : TOWARD_BACK });
  };
  const run = (along: "d" | "s", at: number, from: number, to: number, face: Spot, total: number, gap = 0.1): void => {
    const length = min(to - from, total);
    const m = max(1, floor(length / GONDOLA + 1e-6));
    const len = (length - (m - 1) * 0.1) / m;
    if (len < 1.2) return;
    const start = from + (to - from - length) / 2;
    for (let i = 0; i < m; i++) {
      const c = start + i * (len + 0.1) + len / 2;
      // The first piece of a run along the depth has its end to the door: it wears an end-cap display there.
      const ok = along === "d" ? gondola(at, c, face, len, false, gap, i === 0) : gondola(c, at, face, len, false, gap);
      if (!ok) continue;
      // Along the depth either side of the run is an aisle; across it, the pairs back to back (island, side counter) are stood before on the outer face only.
      const side: -1 | 1 = along === "d" ? ((stands.length + i) % 2 === 0 ? 1 : -1) : face.d < 0 ? -1 : 1;
      stand(along, at, c, side);
      if (along === "d" && i === m - 1 && floorStocks < 3 && arrangement === "straight" && put("floor_stock", at, cm(c + len / 2 + 0.5), TOWARD_FRONT, [floorStocks], { gap: 0.1 })) floorStocks++;
    }
  };
  /** Shelving down the left wall (`s` 0.26) from `d0` to `d1`, and the right wall's, in gondolas of 2.0 m against the wall. */
  const sideShelves = (d0: number, d1: number, leftWall: boolean, rightWall: boolean): void => {
    for (let d = d0 + 1.0; d + 1.0 <= d1; d += 2.1) {
      if (leftWall) gondola(0.26, d, TOWARD_RIGHT, 2.0, true, 0.1);
      if (rightWall) gondola(cm(W - 0.26), d, TOWARD_LEFT, 2.0, true, 0.1);
    }
  };
  /**
   * The back wall: the back room's door a little off the middle by the hash, the chiller wall (`chiller` metres, up to 3.6) on the side of it with more room and standing against the door's jamb, and wall shelves along the rest, from the left corner's shelving to the right corner's.
   * The chiller is not drawn in the checkout's frame: it goes to whichever side the room has more of.
   */
  const archS = cm(W / 2 + (roll(19) - 0.5) * min(4, W - 5));
  const backWall = (chiller: boolean): void => {
    b.item("archway", archS, cm(D - 0.12), TOWARD_FRONT, [1.1], { gap: 0.02 });
    const gaps: [number, number][] = [[0.6, archS - 0.85], [archS + 0.85, W - 0.6]];
    const big = gaps[0]![1] - gaps[0]![0] >= gaps[1]![1] - gaps[1]![0] ? 0 : 1;
    for (let k = 0; k < 2; k++) {
      let [a, c] = gaps[k] as [number, number];
      if (arrangement === "side-counter" && k === big) {
        if (big === 0) a += 2.6;
        else c -= 2.6;
      }
      if (chiller && k === big && c - a >= 2.4) {
        const len = cm(min(3.6, c - a));
        // Against the jamb of the back room's door.
        const at = k === 0 ? c - len / 2 : a + len / 2;
        b.item("chiller_wall", cm(at), cm(D - 0.42), TOWARD_FRONT, [len, palette], { gap: 0.1 });
        if (k === 0) c -= len + 0.1;
        else a += len + 0.1;
      }
      for (let s = a + 1.0; s + 1.0 <= c; s += 2.1) b.item("grocery_shelf", cm(s), cm(D - 0.26), TOWARD_FRONT, [2.0, 1, goods, palette, 0, ch], { gap: 0.1, margin: 0.02 });
    }
  };
  /** The checkout down the left wall: a belt `len` long at depth `d`, its clerk's aisle behind it shut by sideboards, a strip light over the till; the keeper's desk is the belt's own. */
  const wallBelt = (len: number, d: number): void => {
    put("checkout_belt", BELT_S, d, TOWARD_RIGHT, [len, palette, ch, doorR, SCALE_U], { gap: 0, anywhere: true });
    for (let t = d - len / 2 + 0.6; t <= d + len / 2; t += 1.2) put("sideboard", 0.25, t, TOWARD_RIGHT, [], { gap: 0, anywhere: true });
    b.light({ s: X(0.9), d: cm(d - len / 2 + 0.8), y: 2.2, kind: "strip", power: 0.8, reach: 2.0, tone: [1, 0.88, 0.62] });
  };
  /** Two produce bins, 1.6 m each, against the right wall just inside the entry (opposite the checkout): they keep off the door's zone and the way, as anything not placed anywhere does. The depth they end at is answered. */
  const bins = (): number => {
    let end = HALL;
    for (const d of [1.1, 2.8]) if (put("produce_bin", cm(W - 0.43), d, TOWARD_LEFT, [1.6], { gap: 0.05 })) end = max(end, d + 0.8 + 0.1);
    return end;
  };
  /** A stack of baskets by the door on the checkout's side, against the front wall, just off the door's zone. */
  const baskets = (): void => {
    const near = left ? site.doorS : W - site.doorS;
    put("basket_stack", cm(near - site.doorWidth / 2 - 0.55 - 0.35), 0.5, TOWARD_BACK, [], { gap: 0.05 });
  };

  // ---- the places kept for the local things (every shop has them). By the door, on the side away from the checkout, a strip along the front wall holds the firewood, the ice chest, the coffee table and the newspaper rack, as many as the wall leaves
  // beside the door's zone (the notice board has its own). In a coastal corner of 2.5 m of wall, kept free of shelving, stand the bait fridge, the rod barrel, the slicker rack with the boots before it, and over them hang the tackle pegboard and the crab gear.
  const queue = ["firewood_stack", "ice_chest", "coffee_table", "newspaper_rack"];
  const strip = (dir: 1 | -1): void => {
    let cursor = dir > 0 ? zoneR + 0.1 : zoneL - 0.1;
    for (const kind of [...queue]) {
      const foot = footOf(kind, []);
      const hb = foot?.hb ?? 0.3;
      const ha = foot?.ha ?? 0.3;
      const c = cursor + dir * hb;
      if (c - hb < 0.25 || c + hb > W - 0.25) continue;
      if (b.item(kind, cm(c), cm(FRONT_WALL + ha + 0.03), TOWARD_BACK, [], { anywhere: true, gap: 0 })) {
        cursor = c + dir * (hb + 0.1);
        queue.splice(queue.indexOf(kind), 1);
      }
    }
  };
  strip(left ? 1 : -1);
  if (queue.length > 2) strip(left ? -1 : 1);
  // The corner's wall and where it starts along it: the straight's far side wall and the island's near one, behind the shelving's end; the side-counter's back wall, at the outer end of its wider gap.
  const gapsB: [number, number][] = [[0.6, archS - 0.85], [archS + 0.85, W - 0.6]];
  const bigB = gapsB[0]![1] - gapsB[0]![0] >= gapsB[1]![1] - gapsB[1]![0] ? 0 : 1;
  const corner: { readonly wall: "back" | "right" | "left"; readonly u0: number } =
    arrangement === "straight" ? { wall: "right", u0: cm(D - 3.3) } : arrangement === "island" ? { wall: "left", u0: cm(D - 3.3) } : { wall: "back", u0: cm(bigB === 0 ? gapsB[0]![0] + 0.05 : gapsB[1]![1] - 2.55) };
  {
    const at = (u: number, v: number): { s: number; d: number } => (corner.wall === "back" ? { s: u, d: D - v } : { s: corner.wall === "right" ? W - v : v, d: u });
    const face = corner.wall === "back" ? TOWARD_FRONT : corner.wall === "right" ? TOWARD_LEFT : TOWARD_RIGHT;
    const stand: [string, number, number][] = [["bait_fridge", 0.3, 0.34], ["rod_barrel", 0.9, 0.29], ["slicker_rack", 1.8, 0.29], ["boot_row", 1.8, 0.7]];
    for (const [kind, u, v] of stand) {
      const a = at(corner.u0 + u, v);
      if (corner.wall === "back") b.item(kind, cm(a.s), cm(a.d), face, [], { anywhere: true, gap: 0 });
      else put(kind, a.s, cm(a.d), face, [], { anywhere: true, gap: 0 });
    }
    // The wall over them: wall name in the room's frame (the layout's left is the room's right when the checkout is on the right).
    const wallName = corner.wall === "back" ? "back" : (corner.wall === "left") === left ? "left" : "right";
    for (const [kind, u, w, h, y] of [["tackle_board", 0.6, 1.0, 0.9, 1.95], ["crab_gear", 1.9, 1.6, 1.0, 2.1]] as const) {
      const a = at(corner.u0 + u, 0);
      const pos = corner.wall === "back" ? a.s : a.d;
      const on = onWall(wallName, cm(pos), W, D);
      if (H >= 2.8) b.decorate({ kind, s: on.s, d: on.d, y: min(y, H - 0.4), face: on.face, w, h });
    }
  }

  let layout: Layout;
  if (arrangement === "straight") {
    // ---- the checkout 2.2 m long down the left wall behind the front hall, at a depth the hash picks.
    const tillD = cm(3.7 + 0.5 * floor(roll(18) * min(4, 1 + floor((D - 7.4) / 0.5))));
    route(SPOT_S, tillD);
    b.reserve(left ? { s0: COUNTER_FACE, s1: COUNTER_FACE + AISLE_MIN, d0: 2.0, d1: tillD + 1.2 } : { s0: cm(W - COUNTER_FACE - AISLE_MIN), s1: cm(W - COUNTER_FACE), d0: 2.0, d1: tillD + 1.2 });
    wallBelt(2.2, tillD);
    const binEnd = bins();
    baskets();
    sideShelves(HALL, D - 0.5, true, false);
    for (let d = max(HALL, binEnd) + 1.0; d + 1.0 <= D - 3.5; d += 2.1) gondola(cm(W - 0.26), d, TOWARD_LEFT, 2.0, true, 0.1);
    backWall(true);
    // Free runs, front to back, with aisles between them and the shelving: at most 8 free gondolas in all.
    const xL = COUNTER_FACE;
    const xR = W - WALL_SHELF;
    const n = min(MAX_FREE, max(0, floor((xR - xL - AISLE_MIN) / (RUN_DEEP + AISLE_MIN))));
    const aisle = (xR - xL - RUN_DEEP * n) / (n + 1);
    const runEnd = D - 2.4;
    for (let k = 0; k < n; k++) {
      const s = cm(xL + aisle * (k + 1) + RUN_DEEP * k + RUN_DEEP / 2);
      // A run whose far face is nearer than an aisle to the produce bins starts after them.
      const start = W - 0.83 - (s + RUN_DEEP / 2) < AISLE_MIN ? max(HALL, binEnd + 0.8) : HALL;
      run("d", s, start, runEnd, TOWARD_RIGHT, (MAX_FREE * GONDOLA) / n);
    }
    for (let j = 0; j <= n; j++) signs.push({ s: xL + aisle * (j + 0.5) + RUN_DEEP * j, d: HALL + 1.2, along: "d" });
    // (Customers browse before the runs' faces: `stands`.)
    const browse: Place[] = [];
    for (let j = 1; j <= n; j++) {
      const s = cm(xL + (aisle + RUN_DEEP) * j + aisle / 2);
      browse.push({ s, d: cm(HALL + 0.4), face: j % 2 === 0 ? TOWARD_RIGHT : TOWARD_LEFT });
      browse.push({ s, d: cm(runEnd - 0.4), face: j % 2 === 0 ? TOWARD_LEFT : TOWARD_RIGHT });
    }
    layout = { keeper: { s: 0.75, d: tillD, face: TOWARD_RIGHT }, spot: { s: SPOT_S, d: tillD }, browse };
  } else if (arrangement === "side-counter") {
    // ---- the long counter down the left wall from the front hall: the belt at its front end, the deli counter (with its pastry case) after it; across the room the chiller wall in the back half of the right wall, shelves before it.
    const beltD = cm(HALL + 0.1 + 1.1);
    const deliLen = cm(min(2.6, D - 1.9 - (beltD + 1.1) - 0.1));
    const deliD = cm(beltD + 1.1 + deliLen / 2);
    route(SPOT_S, beltD);
    b.reserve(left ? { s0: COUNTER_FACE, s1: COUNTER_FACE + AISLE_MIN, d0: 2.0, d1: deliD + deliLen / 2 + 0.3 } : { s0: cm(W - COUNTER_FACE - AISLE_MIN), s1: cm(W - COUNTER_FACE), d0: 2.0, d1: deliD + deliLen / 2 + 0.3 });
    wallBelt(2.2, beltD);
    put("cafe_counter", 1.4, deliD, TOWARD_RIGHT, [deliLen], { gap: 0, anywhere: true });
    for (let t = deliD - deliLen / 2 + 0.6; t <= deliD + deliLen / 2; t += 1.2) put("sideboard", 0.25, t, TOWARD_RIGHT, [], { gap: 0, anywhere: true });
    put("pastry_case", 1.4, deliD - 0.5, TOWARD_RIGHT, [1.1], { anywhere: true, y: 1.0 });
    put("tabletop", 1.4, deliD + 0.5, TOWARD_RIGHT, [2], { anywhere: true, y: 1.0 });
    const binEnd = bins();
    baskets();
    const chillerLen = cm(min(3.6, D - 5.4));
    const chillerD = cm(D - 0.7 - chillerLen / 2);
    put("chiller_wall", cm(W - 0.43), chillerD, TOWARD_LEFT, [chillerLen, palette], { gap: 0.1 });
    for (let d = max(HALL, binEnd) + 1.0; d + 1.0 <= chillerD - chillerLen / 2 - 0.1; d += 2.1) gondola(cm(W - 0.26), d, TOWARD_LEFT, 2.0, true, 0.1);
    // The left wall's shelving past the deli, to the back corner.
    for (let d = deliD + deliLen / 2 + 0.5 + 1.0; d + 1.0 <= D - 0.5; d += 2.1) gondola(0.26, d, TOWARD_RIGHT, 2.0, true, 0.1);
    backWall(false);
    // Rows of stock across the room, in pairs back to back: each pair 1.22 m deep with 1.4 m aisles, from the lane beside the counter to the lane before the chiller.
    const xa = cm(COUNTER_FACE + AISLE_MIN + 0.02);
    const xb = cm(W - 0.8 - AISLE_MIN - 0.02);
    const rows = min(3, floor((D - 1.9 - PAIR_DEEP / 2 - 3.72) / (PAIR_DEEP + AISLE_MIN)) + 1);
    const each = (MAX_FREE * GONDOLA) / (2 * rows);
    const browse: Place[] = [];
    for (let r = 0; r < rows; r++) {
      const dc = cm(3.72 + r * (PAIR_DEEP + AISLE_MIN));
      run("s", cm(dc - 0.31), xa, xb, TOWARD_FRONT, each, 0.02);
      run("s", cm(dc + 0.31), xa, xb, TOWARD_BACK, each, 0.02);
      signs.push({ s: xa + 1.0, d: dc + PAIR_DEEP / 2 + AISLE_MIN / 2, along: "s" });
      browse.push({ s: cm(xa + (xb - xa) * 0.25), d: cm(dc + PAIR_DEEP / 2 + AISLE_MIN / 2), face: TOWARD_FRONT });
      browse.push({ s: cm(xa + (xb - xa) * 0.75), d: cm(dc + PAIR_DEEP / 2 + AISLE_MIN / 2), face: TOWARD_BACK });
    }
    layout = { keeper: { s: 0.75, d: beltD, face: TOWARD_RIGHT }, spot: { s: SPOT_S, d: beltD }, browse };
  } else {
    // ---- the checkout across the front corner, its customers' side to the room, the clerk's aisle between it and the front wall shut by a slat screen at its far end.
    const space = frontSpace(site, left);
    const len = cm(min(2.2, space - 0.53));
    const tillS = cm(0.4 + len / 2);
    const tillD = 1.55;
    const spotD = cm(tillD + 0.4 + 0.55);
    route(tillS, spotD);
    put("checkout_belt", tillS, tillD, TOWARD_BACK, [len, palette, ch, doorR, cm(0.4 + len / 2 - SCALE_FROM >= 0.3 ? -SCALE_FROM : SCALE_FROM)], { gap: 0, anywhere: true });
    put("slat_screen", cm(0.4 + len + 0.07), 0.66, TOWARD_RIGHT, [0.96], { gap: 0, anywhere: true, margin: 0.01 });
    b.light({ s: X(tillS), d: 0.9, y: 2.2, kind: "strip", power: 0.8, reach: 2.0, tone: [1, 0.88, 0.62] });
    b.reserve(left ? { s0: 0.3, s1: cm(tillS + 1.4), d0: 1.9, d1: 3.3 } : { s0: cm(W - tillS - 1.4), s1: cm(W - 0.3), d0: 1.9, d1: 3.3 });
    const binEnd = bins();
    baskets();
    // Shelving down the left wall past the checkout and across the back wall, an L; low sideboards down the right wall past the bins.
    for (let d = 4.1; d + 1.0 <= D - 3.5; d += 2.1) gondola(0.26, d, TOWARD_RIGHT, 2.0, true, 0.1);
    backWall(true);
    for (let d = max(3.6, binEnd + 0.7); d + 0.6 <= D - 0.9; d += 1.3) put("sideboard", cm(W - 0.25), d, TOWARD_LEFT, [], { gap: 0.1 });
    // The island: two rows of free gondolas back to back, 1.22 m deep, with a lane of 1.4 m round it, in the open floor.
    const sa = WALL_SHELF + AISLE_MIN;
    const sb = W - 0.8 - AISLE_MIN;
    const length = cm(min(6.0, sb - sa));
    const s0 = cm(sa + (sb - sa - length) / 2);
    const dc = cm(4.2 + (D - 6.8) * (0.3 + 0.4 * roll(18)));
    run("s", cm(dc - 0.31), s0, s0 + length, TOWARD_FRONT, length, 0.02);
    run("s", cm(dc + 0.31), s0, s0 + length, TOWARD_BACK, length, 0.02);
    signs.push({ s: s0 + 1.0, d: dc - PAIR_DEEP / 2 - AISLE_MIN / 2, along: "s" }, { s: s0 + 1.0, d: dc + PAIR_DEEP / 2 + AISLE_MIN / 2, along: "s" });
    const browse: Place[] = [
      { s: cm(sa - AISLE_MIN / 2 - 0.1), d: cm(dc - 0.5), face: TOWARD_LEFT },
      { s: cm(sa - AISLE_MIN / 2 - 0.1), d: cm(dc + 0.7), face: TOWARD_LEFT },
      { s: cm(s0 + length * 0.4), d: cm(dc + PAIR_DEEP / 2 + AISLE_MIN / 2), face: TOWARD_FRONT },
      { s: cm(s0 + length + 0.7), d: dc, face: TOWARD_RIGHT },
    ];
    layout = { keeper: { s: tillS, d: 0.65, face: TOWARD_BACK }, spot: { s: tillS, d: spotD }, browse };
  }

  // ---- the local things, placed by the hash stream (salts 21 to 26) in free floor on the walls, never in a way or the door's zone: by the door, in the coastal corner, and the market's chest freezer.
  const place = (kind: string, p: readonly number[], salt: number, tries = 10, gap = 0.65): boolean => {
    const foot = footOf(kind, p);
    const ha = foot?.ha ?? 0.3;
    const hb = foot?.hb ?? 0.3;
    for (let k = 0; k < tries; k++) {
      const w = floor(hash01(site.id * 13 + k * 29, salt) * 4);
      const u = hash01(site.id * 7 + k * 31, salt + 50);
      let ok = false;
      if (w === 0) ok = b.item(kind, cm(0.4 + hb + u * max(0, W - 0.8 - 2 * hb)), cm(FRONT_WALL + ha + 0.03), TOWARD_BACK, p, { gap });
      else if (w === 1) ok = b.item(kind, cm(ha + 0.04), cm(1.4 + hb + u * max(0, D - 2.8 - 2 * hb)), TOWARD_RIGHT, p, { gap });
      else if (w === 2) ok = b.item(kind, cm(W - ha - 0.04), cm(1.4 + hb + u * max(0, D - 2.8 - 2 * hb)), TOWARD_LEFT, p, { gap });
      else ok = b.item(kind, cm(0.4 + hb + u * max(0, W - 0.8 - 2 * hb)), cm(D - ha - 0.04), TOWARD_FRONT, p, { gap });
      if (ok) return true;
    }
    return false;
  };
  if (!merc) place("chest_freezer", [], 25 + 20);
  // The cigarette case on the wall behind the keeper, and the front window's OPEN neon and two sheets of butcher paper, off the door's glass (beyond the notice board's side).
  const kp = layout.keeper;
  // The wall behind the keeper: the cigarette case, and above it the specials board (the shop's name on its first line if it is short enough for the sign font, else TODAY), flat on the wall.
  const keeperWall = arrangement === "island" ? "front" : left ? "left" : "right";
  if (arrangement === "island") b.item("cigarette_case", cm(X(kp.s)), 0.06, TOWARD_BACK, [], { anywhere: true });
  else b.item("cigarette_case", left ? 0.06 : cm(W - 0.06), cm(kp.d), left ? TOWARD_RIGHT : TOWARD_LEFT, [], { anywhere: true });
  if (H >= 2.9) {
    const nm = site.name.toUpperCase().replace(/[^A-Z0-9 ]/g, "").trim();
    const at = onWall(keeperWall, cm(arrangement === "island" ? X(kp.s) : kp.d), W, D);
    b.decorate({ kind: "chalkboard", s: at.s, d: at.d, y: min(H - 0.45, 2.45), face: at.face, w: 1.3, h: 0.7, text: `${nm.length > 0 && nm.length <= 10 ? nm : "TODAY"}|JOJOS|CHICKEN` });
  }
  const winL = zoneL - 1.75;
  const winR = zoneR + 1.75;
  const neonAt = roll(27) < 0.5 ? winL : winR;
  const paperAt = neonAt === winL ? winR : winL;
  if (neonAt >= 0.9 && neonAt <= W - 0.9) {
    const at = onWall("front", cm(neonAt), W, D);
    b.decorate({ kind: "neon_sign", s: at.s, d: at.d, y: 2.0, face: at.face, w: 0.8, h: 0.3, text: "OPEN" });
  }
  if (paperAt >= 0.9 && paperAt <= W - 0.9) {
    const at = onWall("front", cm(paperAt), W, D);
    b.decorate({ kind: "butcher_paper", s: at.s, d: at.d, y: 1.6, face: at.face, w: 1.3, h: 0.6 });
  }

  // ---- the floor's wear: the mercantile's pale path from the door to the counter and down the main aisle; the market's scuffed bands at the door and before the counter. Laid in pieces that never overlap.
  {
    const arr = arrivalOf(W, site.doorS);
    const spotS = X(layout.spot.s);
    const spotD = layout.spot.d;
    const w = merc ? 0.9 : 1.2;
    const wear = (s0: number, d0: number, s1: number, d1: number, wd: number): void => void b.item("floor_wear", 0, 0, TOWARD_RIGHT, [s0, d0, s1, d1, wd, ch], { anywhere: true });
    if (merc) {
      if (spotD - w / 2 > 0.4) wear(arr.s, 0.15, arr.s, spotD - w / 2, w);
      wear(min(arr.s, spotS) - w / 2, spotD, max(arr.s, spotS) + w / 2, spotD, w);
      if (D - 1.2 > spotD + w / 2 + 1) wear(arr.s, spotD + w / 2, arr.s, min(D - 1.2, spotD + 4.5), 0.8);
    } else {
      wear(arr.s, 0.12, arr.s, 0.8, 1.8);
      wear(spotS, spotD - 0.4, spotS, spotD + 0.4, 1.2);
    }
  }

  // ---- the lights. The market: rows of long double fluorescent tubes (2.0 m, 0.6 m apart end to end) in columns along the depth. The mercantile: two old tube fittings, over the counter's end and the middle, and bare bulbs on cords at the lamps' places.
  const cols = max(2, min(5, floor(W / 3.6)));
  const lightRows = D < 9 ? [2.4, D - 2.2] : [2.4, cm(D / 2), D - 2.2];
  const colS = (i: number): number => cm((W * (i + 0.5)) / cols);
  for (let i = 0; i < cols; i++) {
    if (!merc) for (let d = STRIP_FROM; d + 1.0 <= D - 0.3; d += STRIP_PITCH) b.item("strip_light", colS(i), cm(d + 1.0), TOWARD_RIGHT, [2.0, 1], { anywhere: true });
    for (const d of lightRows) {
      b.light({ s: colS(i), d: cm(d), y: cm(H - 0.1), kind: "pendant", beam: 40, power: merc ? 3.0 * (1.2 - 0.6 * (d / D)) : 3.5, reach: 3.4, tone: merc ? [1, 0.82, 0.58] : look.tone });
      if (merc && (i + lightRows.indexOf(d)) % 2 === 0) b.item("bulb_cord", colS(i), cm(d), TOWARD_RIGHT, [0.5 + 0.4 * hash01(site.id + i * 7 + d * 13, 21)], { anywhere: true });
    }
  }
  if (merc) for (const d of [3.2, cm(D * 0.55)]) b.item("strip_light", cm(W * 0.5 + 0.9 * (d > 4 ? -1 : 1)), cm(d), TOWARD_RIGHT, [1.2], { anywhere: true });
  // The mercantile's tin signs, crab-pot buoys and a small flag hang on wires over its aisles, in place of numbered boards.
  if (merc) {
    for (let i = 0; i < signs.length; i++) {
      const sg = signs[i]!;
      b.item("hung_thing", cm(X(sg.s)), cm(sg.along === "d" ? sg.d + 0.6 : sg.d), TOWARD_RIGHT, [i % 3, 0.5 + 0.3 * hash01(site.id + i, 28)], { anywhere: true });
    }
  }
  // The aisle signs: one over each aisle, nudged clear of the strip lights (a sign along the depth hangs in the gap between two strips; one across it, off every strip's column), so that no strip passes within 0.15 m of its rods or board.
  let aisleNo = 0;
  for (const sg of merc ? [] : signs) {
    let at = sg.d;
    let sr = X(sg.s);
    if (sg.along === "d") {
      const k = max(0, Math.round((sg.d - (STRIP_FROM + 2.3)) / STRIP_PITCH));
      at = min(D - 1.0, STRIP_FROM + 2.3 + k * STRIP_PITCH);
    } else {
      const clear = (v: number): boolean => Array.from({ length: cols }, (_, i) => colS(i)).every((c) => Math.abs(v - c) >= 0.28);
      for (let off = 0; off <= 1.6 && !clear(sr); off += 0.1) {
        if (clear(sr + off)) sr += off;
        else if (clear(sr - off)) sr -= off;
      }
    }
    b.item("aisle_sign", cm(sr), cm(at), sg.along === "d" ? TOWARD_BACK : TOWARD_RIGHT, [++aisleNo, palette], { anywhere: true });
  }

  // ---- the walls: a board over the back wall's shelving, and pictures and shelves on the bare stretches of the side walls.
  if (H >= 3.0) {
    const at = onWall("back", cm(W / 2), W, D);
    b.decorate({ kind: "chalkboard", s: at.s, d: at.d, y: min(H - 0.45, 2.6), face: at.face, w: cm(min(2.6, W * 0.35)), h: 0.55, text: `${site.name.toUpperCase().slice(0, 24)}|WATER  PRETZELS|PASTRY  SANDWICHES` });
  }
  // The notice board on the front wall's inside, beside the door and off its zone, on the side the hash prefers when both have room.
  const sides = roll(17) < 0.5 ? [zoneL - 0.3 - 0.45, zoneR + 0.3 + 0.45] : [zoneR + 0.3 + 0.45, zoneL - 0.3 - 0.45];
  const board = sides.find((s) => s >= 0.55 && s <= W - 0.55);
  if (board !== undefined) {
    const at = onWall("front", cm(board), W, D);
    b.decorate({ kind: "notice_board", s: at.s, d: at.d, y: 1.5, face: at.face, w: 0.9, h: 0.7 });
  }
  // The walls above the shelving, along both side walls (and the mercantile's back wall): old photographs a little uneven, brand-less enamel signs, a clock, a pennant and a licences board in the market; the mercantile's photographs and signs only where
  // the ceiling leaves 0.4 m over its tall shelving. Kept off the wall behind the keeper and the coastal corner's stretch.
  const HIGH: readonly { readonly kind: string; readonly w: number; readonly h: number }[] = merc
    ? [{ kind: "old_photo", w: 0.5, h: 0.4 }, { kind: "enamel_sign", w: 0.6, h: 0.4 }, { kind: "old_photo", w: 0.6, h: 0.4 }]
    : [{ kind: "old_photo", w: 0.5, h: 0.4 }, { kind: "enamel_sign", w: 0.7, h: 0.45 }, { kind: "clock", w: 0.4, h: 0.4 }, { kind: "pennant", w: 0.7, h: 0.4 }, { kind: "old_photo", w: 0.45, h: 0.55 }, { kind: "license_board", w: 0.6, h: 0.3 }, { kind: "enamel_sign", w: 0.6, h: 0.4 }, { kind: "old_photo", w: 0.6, h: 0.45 }];
  const highY = merc ? (2.75 + H - 0.05) / 2 : min(2.15, H - 0.5);
  if (!merc || H >= 3.3) {
    let n = 0;
    for (const wall of ["left", "right"] as const) {
      const layoutLeft = (wall === "left") === left;
      for (let d = 1.2; d + 0.6 < D - 0.5; d += 1.7) {
        if (layoutLeft && abs(d - kp.d) < 1.7 && arrangement !== "island") continue;
        if (corner.wall !== "back" && (corner.wall === "left") === layoutLeft && d + 0.8 > corner.u0 - 0.1) continue;
        const sp = HIGH[n++ % HIGH.length] as (typeof HIGH)[number];
        const at = onWall(wall, cm(d), W, D);
        b.decorate({ kind: sp.kind, s: at.s, d: at.d, y: highY + (hash01(site.id + n * 9, 29) - 0.5) * 0.08, face: at.face, w: sp.w, h: sp.h });
      }
    }
  }
  if (merc) {
    // The back wall, to each side of the shop's board: two photographs and an enamel sign.
    for (const [kind, s0, w, h, y] of [["old_photo", 0.8, 0.5, 0.4, 2.15], ["old_photo", W - 0.8, 0.5, 0.4, 2.3], ["enamel_sign", 1.7, 0.6, 0.4, 2.2]] as const) {
      if (corner.wall === "back" && s0 > corner.u0 - 0.2 && s0 < corner.u0 + 2.7) continue;
      const at = onWall("back", cm(s0), W, D);
      b.decorate({ kind, s: at.s, d: at.d, y, face: at.face, w, h });
    }
  }

  // ---- the walls' own dressing (panelling, frieze or ghost sign, mural, clutter, wear, fillers), from the free wall that is left.
  dressWalls(b, {
    id: site.id, W, D, H, merc, palette, name: site.name, doorS: site.doorS, doorWidth: site.doorWidth, doorHead: min(2.05, H - 0.2), archS,
    keeperWall: keeperWall as WallName, keeperAt: cm(arrangement === "island" ? X(kp.s) : kp.d),
    cornerWall: (corner.wall === "back" ? "back" : (corner.wall === "left") === left ? "left" : "right") as WallName, cornerAt: corner.u0,
  });

  // ---- the people: the clerk at the till. The customers walk (`game/town/room/`), so none stands in the design.
  b.person({ s: X(layout.keeper.s), d: layout.keeper.d, face: F(layout.keeper.face), activity: "till", role: "staff", sits: null, family: "chair" });

  // The panelling's own board under the decor's joints and rail (`wall_panelling`): old stained boards (mercantile), the palette's paint (market); the walls over it a little different from one to the next: the front a shade lighter, the back a shade darker.
  const wainscot = { h: min(1.0, H - 1.2), mat: merc ? "dark_wood" : "painted", tint: merc ? ([1.5, 1.2, 1.0] as Rgb) : look.wainscot };
  const shade = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
  const design = b.build({
    name: "grocery",
    // A shop stands open in its hours: the street door is drawn propped open (the mesh is static, so it is so at every hour; no one is in the room outside them).
    doorPropped: true,
    dressing: { arrangement, character, palette, goods },
    legacy: false,
    doorS: site.doorS,
    doorWidth: site.doorWidth,
    doorHead: min(2.05, H - 0.2),
    arrive: arrivalOf(W, site.doorS),
    shell: {
      front: { mat: "painted", tint: shade(look.wall, 1.06), skirt: "oak" },
      left: { mat: "painted", tint: shade(look.wall, 1 + (hash01(site.id, 36) - 0.5) * 0.05), wainscot, skirt: "oak" },
      right: { mat: "painted", tint: shade(look.wall, 1 + (hash01(site.id, 37) - 0.5) * 0.05), wainscot, skirt: "oak" },
      back: { mat: "painted", tint: shade(look.wall, 0.92), wainscot, skirt: "oak" },
      floor: merc ? "dark_wood" : "painted",
      ceiling: merc ? "ceiling_dark" : "painted",
    },
    mood: merc ? { exposure: 1.2, ambient: [1, 0.88, 0.7], ambientK: 0.08, day: 1.0, bounce: 1.4 } : { exposure: 1.25, ambient: [1, 0.94, 0.84], ambientK: 0.08, day: 1.05, bounce: 1.5 },
    marks: [{ name: "counter", s: X(layout.spot.s), d: layout.spot.d, y: 0 }],
  });
  // The places the room's people use (`designMarks.ts`), made from the built design: the line and the stops, the sidesteps and the staff's posts.
  const kf = F(layout.keeper.face);
  return {
    ...design,
    marks: groceryMarks({
      design, spot: { s: X(layout.spot.s), d: layout.spot.d }, counterFace: { s: kf.s === 0 ? 0 : -kf.s, d: kf.d === 0 ? 0 : -kf.d }, board,
      stands: stands.map((p) => ({ s: X(p.s), d: p.d, face: F(p.face) })),
    }),
  };
}
