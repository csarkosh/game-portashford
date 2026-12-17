/**
 * The dock the cold open starts on: the seaward end of the town's pier, in place of the bar's door.
 *
 * Pure: it reads the plan and the ground and draws nothing. `dockFor(seed)` is where she wakes (a point 1.5 m in from the deck's seaward
 * edge on its centre line, facing the water), the pier's root (its landward end) and `inland`, the unit vector from the seaward end toward
 * the root carried on into the town, which is the line home is looked for along (`withinCorridor`). `onDock` says whether a point is on the
 * dock: the monster may not appear while the player is.
 *
 * Which dock, in order: of the open piers (`plan.decks` of kind "pier" whose building is not a ruin) the one whose inland line has the furthest dwelling within `CORRIDOR_DEGREES` of it (ties to the longer
 * pier), of those with a place where both her looks are clear (`pierStart`: out to sea, open water with no building in the frame for `SEA_OPEN`;
 * no building within `TOWN_CLEAR` of her, so her look into town is no wall beside her; and nothing else with a body that stands over the deck
 * within `TOWN_CLEAR` of her either, `bodiesClear`: a travel lift's gantry, a moored boat, a dolphin, a yard's stack, a tree): the middle of the seaward end where it is so, else along
 * the end, else on a side edge, as near the seaward end as it is so (the working waterfront's piers run to an ice house, a harbour office or a
 * net shed, whose walls stood a metre or two from her before). Where no pier has such a place, the same choice with the start before the looks
 * were judged, in two steps: first with the bodies still kept clear and the buildings' reaches halved (`EASED`: no building within half
 * `TOWN_CLEAR`, open water for half `SEA_OPEN`), then with neither (`pierStartLoose`), so a town of piers still starts on one (which step chose it: `dockStage`); else the end of the quay's apron nearest the downtown (the office); else a float of the boat basin with a gangway to it; else
 * a start in the street at the bar's door (`barStart`, kind "bar", no deck, facing out of the door; the detective's start where the town has no bar), so the scene always plays. It is built from the bar's door alone, never from home.
 *
 * Dwellings are the houses and the flats (`DWELLINGS`: houses and `FLAT_KINDS`: apartment buildings, boarding houses, hotels), never the places every town has
 * (the office, the lodging, the bar, the cafe, the restaurant). Each is taken at its building's middle, not its street door: the corridor is
 * 18 degrees wide over hundreds of metres, and `home.ts` imports this module (the list of flat kinds lives here for that reason), so this module never imports it.
 */
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { SEA_LEVEL } from "@csarkosh/engine/sim/olympic";
import { treesInRect } from "@csarkosh/engine/sim/vegetation";
import { bearingU } from "../../sim/town/bearings.js";
import { baseGround, DECK_EPS, deckTopAt } from "../../sim/town/decks.js";
import { gearSize } from "../../sim/town/port/props/yardProps.js";
import { footGround } from "../../sim/footGround.js";
import { planFor } from "../../sim/town/planFor.js";
import { townConstrain } from "../../sim/town/solid.js";
import { constrainSteps } from "../../sim/town/steps/field.js";
import { siteFor } from "../../sim/town/siteFor.js";
import { arriveOut, insideRooms } from "../../sim/inside/rooms.js";
import { townStart } from "../../sim/town/start.js";
import type { BinKind, Building, Deck, GearKind, VehicleKind } from "../../sim/town/types.js";
import { CORRIDOR_DEGREES, FLAT_KINDS } from "./dwellings.js";

export { CORRIDOR_DEGREES, FLAT_KINDS };

/** How far in from the deck's seaward edge she stands, metres. */
export const DOCK_END_IN = 1.5;
/** How far from the pier's root along the quay's apron still counts as the dock, metres. */
export const DOCK_ROOT_REACH = 6;
/** How far past a deck's end the water is probed to tell its seaward end, metres. */
const PROBE = 4;
/** Half the middle of the frame her two looks are judged over (the sea's at 0 s, the town's): 40 degrees each side of the look, radians. */
export const VIEW_HALF = (40 * Math.PI) / 180;
/** How far her look out to sea runs over open water with no building in its frame, metres. */
export const SEA_OPEN = 30;
/** How far from where she stands no building stands at all, so that her look into town, wherever it lands, is not a wall beside her, metres. */
export const TOWN_CLEAR = 12;
/** How far over the deck she stands on a body's top must rise to stand in her looks, metres: a pile's head or a skiff's gunwale under it is under her feet. */
export const BODY_OVER = 0.5;
/** How far about a tree's trunk its body is taken, metres: the trunk and the crown over it. */
export const TREE_BODY = 1;
/** The kinds of building that are somebody's home: houses, and the flats. */
const DWELLINGS: readonly Building["kind"][] = Object.freeze(["house", ...FLAT_KINDS]);

export type DockStart = {
  readonly x: number;
  readonly z: number;
  /** Faces the water. */
  readonly yaw: number;
  /** The pier's landward end (for the apron and a float, the point behind the start on the way off). */
  readonly root: { readonly x: number; readonly z: number };
  /** The unit vector from the seaward end toward the root, carried inland. */
  readonly inland: { readonly x: number; readonly z: number };
  /** The deck's id in `plan.decks`, null for "bar". */
  readonly deck: number | null;
  readonly kind: "pier" | "apron" | "float" | "bar";
};

/** Whether `p` lies within `degrees` of the line from `root` along `inland` (a unit vector), on the inland side. */
export function withinCorridor(root: { x: number; z: number }, inland: { x: number; z: number }, p: { x: number; z: number }, degrees: number): boolean {
  const dx = p.x - root.x;
  const dz = p.z - root.z;
  const len = Math.hypot(dx, dz);
  if (len === 0) return false;
  return (dx * inland.x + dz * inland.z) / len >= Math.cos((degrees * Math.PI) / 180);
}

/** A deck in the world's coordinates (the plan's, moved by the site's anchor). */
type Rect = { readonly cx: number; readonly cz: number; readonly ux: number; readonly uz: number; readonly hu: number; readonly hv: number };

/** What the choice reads of a town: its decks, the site's anchor, the ground without the decks, and the downtown's middle (the office). Built from a seed by `worldOf`; tests build small ones. */
export type DockWorld = {
  readonly decks: readonly Deck[];
  readonly anchor: { readonly x: number; readonly z: number };
  readonly height: (x: number, z: number) => number;
  readonly town: { readonly x: number; readonly z: number };
  /** The buildings (by id) that are ruins: a pier among them is not open. */
  readonly ruins: ReadonlySet<number>;
  /** Every building's footprint in the world but the piers' (which are decks): the sheds on piles, the harbour offices, the port's sheds among them. None: an empty town. */
  readonly buildings?: readonly DockBox[];
  /** Everything else with a body (`dockBodies`): its footprint and its top (a height in the world). None: nothing. */
  readonly bodies?: readonly DockBody[];
  /** Whether a walker's hull stands at (x, z) pushed by nothing (a bollard, gear, a rail): the walk's own constraint. None: everywhere. */
  readonly stands?: (x: number, z: number) => boolean;
};

/** A building's footprint in the world: its middle, its along axis (a unit vector) and its half extents. */
export type DockBox = { readonly cx: number; readonly cz: number; readonly ux: number; readonly uz: number; readonly hu: number; readonly hv: number };
/** A body that is not a building, as a footprint and its top, a height in the world (a tree's is `Infinity`). */
export type DockBody = DockBox & { readonly top: number };

function rectOf(w: DockWorld, d: Deck): Rect {
  const { anchor } = w;
  return { cx: anchor.x + d.centre.x, cz: anchor.z + d.centre.z, ux: d.axis.x, uz: d.axis.z, hu: d.halfAlong, hv: d.halfAcross };
}

function inRect(r: Rect, x: number, z: number): boolean {
  const dx = x - r.cx;
  const dz = z - r.cz;
  return Math.abs(dx * r.ux + dz * r.uz) <= r.hu + DECK_EPS && Math.abs(dx * r.uz - dz * r.ux) <= r.hv + DECK_EPS;
}

const rects = (w: DockWorld): readonly Rect[] => w.decks.map((d) => rectOf(w, d));

/** Which way (the deck's axis, or the reverse) runs to the sea: toward the end whose ground just past it is lower. */
function seaward(w: DockWorld, d: Deck): { x: number; z: number } {
  const r = rectOf(w, d);
  const g = { heightAt: w.height };
  const a = g.heightAt(r.cx + r.ux * (r.hu + PROBE), r.cz + r.uz * (r.hu + PROBE));
  const b = g.heightAt(r.cx - r.ux * (r.hu + PROBE), r.cz - r.uz * (r.hu + PROBE));
  return a <= b ? { x: r.ux, z: r.uz } : { x: -r.ux, z: -r.uz };
}

/** The start at the end of a deck toward `dir` (a unit vector along one of its axes, `half` metres from the middle to that edge), `along` metres across the deck's middle. */
function endOf(w: DockWorld, d: Deck, dir: { x: number; z: number }, half: number, kind: DockStart["kind"], along = 0): DockStart {
  const r = rectOf(w, d);
  const sx = -dir.z;
  const sz = dir.x;
  const x = r.cx + dir.x * (half - DOCK_END_IN) + sx * along;
  const z = r.cz + dir.z * (half - DOCK_END_IN) + sz * along;
  return {
    x,
    z,
    yaw: Math.atan2(dir.x, dir.z),
    root: { x: r.cx - dir.x * half + sx * along, z: r.cz - dir.z * half + sz * along },
    inland: { x: -dir.x, z: -dir.z },
    deck: d.id,
    kind,
  };
}

/** The dwellings' middles in the world, for the corridor score. */
function dwellings(seed: number): { x: number; z: number }[] {
  const plan = planFor(seed);
  const { anchor } = siteFor(seed);
  const p = plan.places;
  const places = [p.office.building, p.lodging.building, p.bar.building, p.cafe.building, p.restaurant.building];
  const out: { x: number; z: number }[] = [];
  for (const b of plan.buildings) {
    if (!DWELLINGS.includes(b.kind) || b.state !== "open" || b.front === null || places.includes(b.id)) continue;
    out.push({ x: anchor.x + b.centre.x, z: anchor.z + b.centre.z });
  }
  return out;
}

/** Whether open water lies `DOCK_END_IN` and a little more ahead of the start: no deck stands there and the ground is below the sea. */
function openAhead(w: DockWorld, all: readonly Rect[], d: Deck, x: number, z: number, dir: { x: number; z: number }): boolean {
  const ax = x + dir.x * (DOCK_END_IN + 0.5);
  const az = z + dir.z * (DOCK_END_IN + 0.5);
  return !all.some((r, i) => i !== d.id && inRect(r, ax, az)) && w.height(ax, az) < SEA_LEVEL;
}

/** How far (x, z) lies from a building's footprint, metres: 0 inside it. */
function boxDistance(b: DockBox, x: number, z: number): number {
  const dx = x - b.cx;
  const dz = z - b.cz;
  const eu = Math.max(0, Math.abs(dx * b.ux + dz * b.uz) - b.hu);
  const ev = Math.max(0, Math.abs(dx * b.uz - dz * b.ux) - b.hv);
  return Math.sqrt(eu * eu + ev * ev);
}

/** Whether the ground track from (x, z) along (dx, dz), from 0 to 1, crosses a building's footprint. */
function rayMeets(b: DockBox, x: number, z: number, dx: number, dz: number): boolean {
  const ox = x - b.cx;
  const oz = z - b.cz;
  let t0 = 0;
  let t1 = 1;
  for (const [p, d, h] of [[ox * b.ux + oz * b.uz, dx * b.ux + dz * b.uz, b.hu], [ox * b.uz - oz * b.ux, dx * b.uz - dz * b.ux, b.hv]] as const) {
    if (Math.abs(d) < 1e-12) {
      if (Math.abs(p) > h) return false;
      continue;
    }
    let a = (-h - p) / d;
    let c = (h - p) / d;
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, c);
    if (t0 > t1) return false;
  }
  return true;
}

/** The rays a frame is judged by, a degree apart over `VIEW_HALF` each side of the look. */
const FRAME_RAYS = Math.round((VIEW_HALF * 180) / Math.PI);

/**
 * Whether her look out to sea from (x, z) along `dir` is open water: no deck in the first 2 m past the deck's edge (`DOCK_END_IN` ahead), the
 * ground below the sea for `SEA_OPEN` metres straight ahead (no bank, no shore), and no building's footprint within `SEA_OPEN` anywhere in the
 * middle of the frame (`VIEW_HALF` each side).
 */
function seaOpen(w: DockWorld, all: readonly Rect[], x: number, z: number, dir: { x: number; z: number }, ease = 1): boolean {
  const open = SEA_OPEN * ease;
  for (let t = DOCK_END_IN + 0.05; t <= DOCK_END_IN + 2; t += 0.25) if (all.some((r) => inRect(r, x + dir.x * t, z + dir.z * t))) return false;
  for (let t = DOCK_END_IN + 0.05; t <= open; t += 0.25) if (w.height(x + dir.x * t, z + dir.z * t) >= SEA_LEVEL) return false;
  const near = (w.buildings ?? []).filter((b) => boxDistance(b, x, z) <= open);
  if (near.length === 0) return true;
  const yaw = Math.atan2(dir.x, dir.z);
  for (let k = -FRAME_RAYS; k <= FRAME_RAYS; k++) {
    const a = yaw + (k * Math.PI) / 180;
    const dx = Math.sin(a) * open;
    const dz = Math.cos(a) * open;
    if (near.some((b) => rayMeets(b, x, z, dx, dz))) return false;
  }
  return true;
}

/** Whether no building's footprint comes within `TOWN_CLEAR` (times `ease`) of (x, z): her look into town, wherever its red window is, has no wall beside it. */
function townOpen(w: DockWorld, x: number, z: number, ease = 1): boolean {
  return !(w.buildings ?? []).some((b) => boxDistance(b, x, z) < TOWN_CLEAR * ease);
}

/**
 * Whether nothing with a body that rises `BODY_OVER` over `deckTop` comes within `TOWN_CLEAR` of (x, z), whichever way: her look into town
 * lands wherever its red window is, so a gantry's post or a boat's wheelhouse anywhere near her could fill it, and out to sea the same.
 */
function bodiesClear(w: DockWorld, x: number, z: number, deckTop: number): boolean {
  return !(w.bodies ?? []).some((b) => b.top > deckTop + BODY_OVER && boxDistance(b, x, z) < TOWN_CLEAR);
}

/** Whether (x, z) stands on deck `d` and on no other (not a shed's platform laid over its end). */
function onlyOn(all: readonly Rect[], d: Deck, x: number, z: number): boolean {
  return all.every((r, i) => (i === d.id ? inRect(r, x, z) : !inRect(r, x, z)));
}

/**
 * Where on a pier she stands with both her looks clear (`seaOpen`: open water and no building out to sea; `townOpen`: no building near her;
 * `bodiesClear`: nothing else with a body near her, judged over the deck's lower end): the
 * first of, in order, the middle of its seaward end, along that end from its middle out, and its two side edges from the seaward end in, a metre
 * at a time, each `DOCK_END_IN` in from its edge and facing out over it, on this deck alone, where a walker's hull stands pushed by nothing
 * (`DockWorld.stands`). Null where none is. A point on a side edge keeps the
 * end's root and inland line: the pier is the same, so is the way home.
 */
function pierStart(w: DockWorld, all: readonly Rect[], d: Deck, ease = 1): DockStart | null {
  const dir = seaward(w, d);
  const end = endOf(w, d, dir, d.halfAlong, "pier");
  const r = rectOf(w, d);
  const side = { x: -dir.z, z: dir.x };
  const tries: { x: number; z: number; f: { x: number; z: number } }[] = [];
  const across = d.halfAcross - DOCK_END_IN;
  for (let a = 0; a <= across + 1e-9; a += 1) for (const s of a === 0 ? [1] : [1, -1]) tries.push({ x: end.x + side.x * a * s, z: end.z + side.z * a * s, f: dir });
  for (let back = DOCK_END_IN; back <= 2 * d.halfAlong - DOCK_END_IN + 1e-9; back += 1) {
    for (const s of [1, -1]) {
      const along = d.halfAlong - back;
      tries.push({ x: r.cx + dir.x * along + side.x * s * across, z: r.cz + dir.z * along + side.z * s * across, f: { x: side.x * s, z: side.z * s } });
    }
  }
  for (const t of tries) {
    if (!onlyOn(all, d, t.x, t.z) || !onlyOn(all, d, t.x - t.f.x * (DOCK_END_IN + 0.05), t.z - t.f.z * (DOCK_END_IN + 0.05))) continue;
    if (!townOpen(w, t.x, t.z, ease) || !bodiesClear(w, t.x, t.z, Math.min(d.top, d.topEnd)) || !seaOpen(w, all, t.x, t.z, t.f, ease)) continue;
    // Clear of what stands on the deck, so her way home starts where a walker can.
    if (w.stands !== undefined && !w.stands(t.x, t.z)) continue;
    return { ...end, x: t.x, z: t.z, yaw: Math.atan2(t.f.x, t.f.z) };
  }
  return null;
}

/**
 * The start before both looks were judged, for a town whose every pier fails them: the middle of its seaward end, facing the water; or, where
 * a shed's platform closes that end (the working waterfront's piers run to a shed), 2 m back from the shed on the pier's own side edge, facing
 * the water beside it. Null where neither has open water ahead.
 */
function pierStartLoose(w: DockWorld, all: readonly Rect[], d: Deck): DockStart | null {
  const dir = seaward(w, d);
  const end = endOf(w, d, dir, d.halfAlong, "pier");
  if (openAhead(w, all, d, end.x, end.z, dir)) return end;
  if (d.halfAlong < 2 + DOCK_END_IN) return null;
  const r = rectOf(w, d);
  for (const sign of [1, -1]) {
    const side = { x: -dir.z * sign, z: dir.x * sign };
    const back = d.halfAlong - 2;
    const x = r.cx + dir.x * back + side.x * (d.halfAcross - DOCK_END_IN);
    const z = r.cz + dir.z * back + side.z * (d.halfAcross - DOCK_END_IN);
    if (!openAhead(w, all, d, x, z, side)) continue;
    return { ...end, x, z, yaw: Math.atan2(side.x, side.z) };
  }
  return null;
}

/** The pier whose inland line has the furthest dwelling in its corridor (ties to the longer), of those `start` finds a place on. */
function bestPier(w: DockWorld, all: readonly Rect[], homes: readonly { x: number; z: number }[], start: (d: Deck) => DockStart | null): DockStart | null {
  let best: DockStart | null = null;
  let bestScore = -1;
  let bestLen = -1;
  for (const d of w.decks) {
    if (d.kind !== "pier" || d.building === null || w.ruins.has(d.building)) continue;
    const dock = start(d);
    if (dock === null) continue;
    let score = 0;
    for (const h of homes) {
      if (withinCorridor(dock.root, dock.inland, h, CORRIDOR_DEGREES)) score = Math.max(score, Math.hypot(h.x - dock.root.x, h.z - dock.root.z));
    }
    const len = d.halfAlong * 2;
    if (score > bestScore || (score === bestScore && len > bestLen)) {
      best = dock;
      bestScore = score;
      bestLen = len;
    }
  }
  return best;
}

/** The share of `TOWN_CLEAR` and `SEA_OPEN` the eased step asks of the buildings, where no pier has a place with both looks wholly clear. */
export const EASED = 0.5;

/** Which step of the pier's choice made a start: both looks clear, the buildings' reaches eased (`EASED`, the bodies still clear), or neither judged. */
export type DockStage = "clear" | "eased" | "loose";
const STAGES = new WeakMap<DockStart, DockStage>();

/** Which step chose a pier start (`DockStage`); null for a start that is no pier's (the apron, a float, the bar) or not made here. */
export function dockStage(d: DockStart): DockStage | null {
  return STAGES.get(d) ?? null;
}

/** The pier start: of the piers with a place where both looks are clear, the best for home (`bestPier`); where no pier has one, the best with the buildings' reaches eased; else by the looser start. */
function pierDock(w: DockWorld, homes: readonly { x: number; z: number }[]): DockStart | null {
  const all = rects(w);
  const steps: [DockStage, (d: Deck) => DockStart | null][] = [
    ["clear", (d) => pierStart(w, all, d)],
    ["eased", (d) => pierStart(w, all, d, EASED)],
    ["loose", (d) => pierStartLoose(w, all, d)],
  ];
  for (const [stage, start] of steps) {
    const made = bestPier(w, all, homes, start);
    if (made !== null) {
      STAGES.set(made, stage);
      return made;
    }
  }
  return null;
}

/** The end of the quay's apron nearest the downtown (the module's header). Exported for the tests, which give it small worlds. */
export function apronDockIn(w: DockWorld): DockStart | null {
  const town = w.town;
  let best: DockStart | null = null;
  let bestD = Infinity;
  for (const d of w.decks) {
    if (d.kind !== "apron") continue;
    const r = rectOf(w, d);
    // The apron's water side is the long side whose ground just past it is lower.
    const nx = -r.uz;
    const nz = r.ux;
    const pa = w.height(r.cx + nx * (r.hv + PROBE), r.cz + nz * (r.hv + PROBE));
    const pb = w.height(r.cx - nx * (r.hv + PROBE), r.cz - nz * (r.hv + PROBE));
    const dir = pa <= pb ? { x: nx, z: nz } : { x: -nx, z: -nz };
    if (Math.min(pa, pb) >= SEA_LEVEL) continue;
    // Along the edge, the nearest the downtown, kept `DOCK_END_IN` in from the apron's ends.
    const room = Math.max(0, r.hu - DOCK_END_IN);
    const want = (town.x - r.cx) * r.ux + (town.z - r.cz) * r.uz;
    const along = Math.max(-room, Math.min(room, want));
    // `endOf` measures `along` on the axis (-dir.z, dir.x), which is the apron's own up to sign.
    const sign = -dir.z * r.ux + dir.x * r.uz >= 0 ? 1 : -1;
    const dock = endOf(w, d, dir, r.hv, "apron", along * sign);
    const dist = Math.hypot(dock.x - town.x, dock.z - town.z);
    if (dist < bestD) {
      best = dock;
      bestD = dist;
    }
  }
  return best && register(best, w);
}

/** A float of the boat basin with a gangway to it (the module's header). Exported for the tests. */
export function floatDockIn(w: DockWorld): DockStart | null {
  const gangways = w.decks.filter((d) => d.kind === "gangway");
  for (const d of w.decks) {
    if (d.kind !== "float") continue;
    const r = rectOf(w, d);
    const way = gangways.map((gw) => rectOf(w, gw)).find((gw) => Math.hypot(gw.cx - r.cx, gw.cz - r.cz) <= r.hu + r.hv + gw.hu + 2);
    if (way === undefined) continue;
    // Out along the float's longer side, away from the gangway.
    const long = r.hu >= r.hv ? { x: r.ux, z: r.uz } : { x: -r.uz, z: r.ux };
    const half = Math.max(r.hu, r.hv);
    const toward = (way.cx - r.cx) * long.x + (way.cz - r.cz) * long.z;
    const dir = toward > 0 ? { x: -long.x, z: -long.z } : long;
    if (half * 2 < DOCK_END_IN) continue;
    return register(endOf(w, d, dir, half, "float"), w);
  }
  return null;
}

/** The pier chosen in a world, for the tests' small worlds; `homes` are the dwellings' points. */
export function pierDockIn(w: DockWorld, homes: readonly { x: number; z: number }[]): DockStart | null {
  const made = pierDock(w, homes);
  return made && register(made, w);
}

/** The world each dock was made in, so `onDock` needs no seed of its own. */
const WORLDS = new WeakMap<DockStart, DockWorld>();

function register(d: DockStart, w: DockWorld): DockStart {
  WORLDS.set(d, w);
  return d;
}

/** A world seed's town as the choice reads it (the downtown's middle is the anchor where the plan has no office). */
function worldOf(seed: number): DockWorld {
  const plan = planFor(seed);
  const { anchor } = siteFor(seed);
  const office = plan.buildings[plan.places.office.building];
  const g = baseGround(seed);
  const foot = footGround(seed);
  const pos = { x: 0, y: 0, z: 0 };
  const vel = { x: 0, y: 0, z: 0 };
  const stands = (x: number, z: number): boolean => {
    pos.x = x;
    pos.y = foot.heightAt(x, z) + PLAYER_HALF.y;
    pos.z = z;
    vel.x = vel.y = vel.z = 0;
    constrainSteps(seed, foot, pos, vel);
    townConstrain({ forest: { seed } }, pos, vel);
    return Math.hypot(pos.x - x, pos.z - z) < 1e-3;
  };
  return {
    decks: plan.decks,
    anchor,
    height: (x, z) => g.heightAt(x, z),
    town: office === undefined ? anchor : { x: anchor.x + office.centre.x, z: anchor.z + office.centre.z },
    ruins: new Set(plan.buildings.filter((b) => b.state === "ruin").map((b) => b.id)),
    buildings: plan.buildings.filter((b) => b.kind !== "pier").map((b) => {
      const u = bearingU(b.bearing);
      return { cx: anchor.x + b.centre.x, cz: anchor.z + b.centre.z, ux: u.x, uz: u.z, hu: b.halfAlong, hv: b.halfAcross };
    }),
    bodies: dockBodies(seed),
    stands,
  };
}

/** A gear's top over what it stands on, as `yardPropGeometry.ts` draws it: a stack of pots 0.32 m a pot and the buoy over it, totes 0.36 m each, pallets 0.15 m each. */
function gearTop(kind: GearKind, n: number): number {
  switch (kind) {
    case "pots": return n * 0.32 + 0.52;
    case "buoys": return 0.24;
    case "totes": return n * 0.36;
    case "coil": return 0.2;
    case "net": return 0.45;
    case "firewood": return 0.97;
    case "propane": return 0.75;
    case "pallet stack": return n * 0.15;
  }
}

/** A vehicle's roof over the ground by its kind (a rack, a ladder or a load raising it `LOAD_TOP` more). */
const VEHICLE_TOP: Readonly<Record<VehicleKind, number>> = { sedan: 1.5, suv: 1.9, pickup: 2.0, van: 2.2, "work truck": 2.6, camper: 3.2 };
const LOAD_TOP = 0.5;
/** A bin's footprint (along, across) and top as `yardProps.ts` places it and `yardPropGeometry.ts` draws it. */
const BIN_BODY: Readonly<Record<BinKind, readonly [number, number, number]>> = {
  dumpster: [1.9, 1.3, 1.25], cart: [0.62, 0.72, 1.05], "cart tipped": [1.0, 0.62, 0.62], drum: [0.7, 0.7, 0.88], pallets: [1.2, 1.0, 0.6],
};

/**
 * Everything at a world seed's waterfront with a body that is not a building, as the choice weighs it (`bodiesClear`), each to its drawn top
 * over the deck or the ground it stands on:
 * - the props: the gear on the decks and in the yards (`gearTop`), the vehicles (`VEHICLE_TOP`), the boat trailers and their boats (0.6 m
 *   bare, 1.5 m with a skiff, 2 m with a runabout), the bins (`BIN_BODY`), the utility poles, the mailboxes (1.3 m on a post, 1.7 m a
 *   cluster), the fence runs (1.8 m), the street's furniture (1.2 m; a sign post 2.5 m) and the park's tables and benches (0.9 m);
 * - the harbour: its travel lifts (a boatyard's gantry, its posts and beams, to its height), its boats (to the wheelhouse: 0.3 of the length
 *   over the water, at least 2.5 m; a sunk one's 1.5 m), the terminal's ship (12 m) and barge (3 m), the yard's stacks, sheds and tanks and
 *   a mill's burner, every pile and dolphin and the log pond's boom piles (to their tops), its logs and its jack ladder's house (3 m over the
 *   ladder's top), the fuel float's tank (1.9 m) and pump (1.8 m), and the jetties' caps (to `top`);
 * - the trees within `TOWN_CLEAR` and 2 m of a pier (`TREE_BODY` about the trunk, no top): the forest's own `treesInRect`, whose density
 *   reads the town's clearing (the coast's feature mask) as the forest's drawing does (`treeInCell`), so a cleared tree is never one.
 * A harbour lamp's post is none: thinner than a hand, it frames nothing.
 */
export function dockBodies(seed: number): DockBody[] {
  const plan = planFor(seed);
  const { anchor } = siteFor(seed);
  const g = baseGround(seed);
  const h = plan.harbour;
  const out: DockBody[] = [];
  const under = (x: number, z: number): number => deckTopAt(seed, anchor.x + x, anchor.z + z) ?? g.heightAt(anchor.x + x, anchor.z + z);
  const put = (x: number, z: number, ux: number, uz: number, hu: number, hv: number, top: number): void => {
    out.push({ cx: anchor.x + x, cz: anchor.z + z, ux, uz, hu, hv, top });
  };
  /** A body standing on the deck or the ground under it, `tall` metres. */
  const stand = (x: number, z: number, ux: number, uz: number, hu: number, hv: number, tall: number): void => put(x, z, ux, uz, hu, hv, under(x, z) + tall);
  const p = plan.props;
  for (const o of p.gear) {
    const [l, wd] = gearSize(o.kind, o.n);
    stand(o.x, o.z, o.hx, o.hz, l / 2, wd / 2, gearTop(o.kind, o.n));
  }
  for (const v of p.vehicles) stand(v.x, v.z, v.hx, v.hz, v.length / 2, v.width / 2, VEHICLE_TOP[v.kind] + (v.load === "none" ? 0 : LOAD_TOP));
  for (const t of p.trailers) stand(t.x, t.z, t.hx, t.hz, t.length / 2, t.width / 2, t.boat === "skiff" ? 1.5 : t.boat === "runabout" ? 2 : 0.6);
  for (const b of p.bins) {
    const [l, wd, tall] = BIN_BODY[b.kind];
    stand(b.x, b.z, b.hx, b.hz, l / 2, wd / 2, tall);
  }
  for (const o of p.poles) put(o.x, o.z, 1, 0, 0.21, 0.21, under(o.x, o.z) + o.height);
  for (const m of p.mailboxes) stand(m.x, m.z, m.hx, m.hz, m.kind === "cluster" ? 0.5 : 0.21, m.kind === "cluster" ? 0.25 : 0.21, m.kind === "cluster" ? 1.7 : 1.3);
  for (const f of p.fences) {
    const len = Math.sqrt((f.bx - f.ax) ** 2 + (f.bz - f.az) ** 2);
    if (len > 1e-6) stand((f.ax + f.bx) / 2, (f.az + f.bz) / 2, (f.bx - f.ax) / len, (f.bz - f.az) / len, len / 2, 0.07, 1.8);
  }
  for (const f of p.furniture) stand(f.x, f.z, f.hx, f.hz, 0.4, 0.4, f.kind === "sign post" ? 2.5 : 1.2);
  for (const k of p.parks) for (const t of [...k.tables, ...k.benches]) stand(t.x, t.z, t.hx, t.hz, 1, 0.5, 0.9);
  for (const l of h.travelLifts) put(l.x, l.z, l.axis.x, l.axis.z, l.length / 2, l.span / 2, l.height);
  for (const b of h.boats) put(b.x, b.z, b.heading.x, b.heading.z, b.length / 2, b.beam / 2, SEA_LEVEL + (b.state === "sunk" ? 1.5 : Math.max(2.5, 0.3 * b.length)));
  const t = h.terminal;
  if (t?.ship) put(t.ship.x, t.ship.z, t.ship.heading.x, t.ship.heading.z, t.ship.length / 2, t.ship.beam / 2, SEA_LEVEL + 12);
  if (t?.barge) put(t.barge.x, t.barge.z, t.barge.heading.x, t.barge.heading.z, t.barge.length / 2, t.barge.beam / 2, SEA_LEVEL + 3);
  for (const y of [...(t?.yard ?? []), ...h.tanks]) stand(y.x, y.z, 1, 0, y.halfX, y.halfZ, y.height);
  if (h.burner !== null) stand(h.burner.x, h.burner.z, 1, 0, h.burner.radius, h.burner.radius, h.burner.height);
  const pond = h.logPond;
  for (const o of [...h.pilings.flatMap((f) => f.piles), ...h.dolphins, ...(pond?.piles ?? [])]) put(o.x, o.z, 1, 0, o.radius, o.radius, o.top);
  for (const l of pond?.logs ?? []) put(l.x, l.z, l.heading.x, l.heading.z, l.length / 2, l.radius, SEA_LEVEL + 2 * l.radius);
  const jl = pond?.jackLadder ?? null;
  if (jl !== null) {
    const len = Math.sqrt((jl.b.x - jl.a.x) ** 2 + (jl.b.z - jl.a.z) ** 2);
    if (len > 1e-6) put((jl.a.x + jl.b.x) / 2, (jl.a.z + jl.b.z) / 2, (jl.b.x - jl.a.x) / len, (jl.b.z - jl.a.z) / len, len / 2, jl.width / 2, jl.top + 3);
  }
  const ff = h.fuelFloat;
  const float = ff === null ? undefined : plan.decks[ff.float];
  if (ff !== null && float !== undefined) {
    put(ff.tank.x, ff.tank.z, 1, 0, 1.1, 1.1, float.top + 1.9);
    put(ff.tank.x, ff.tank.z - 3.2, 1, 0, 0.18, 0.15, float.top + 1.8);
  }
  for (const j of h.jetties) {
    const len = Math.sqrt((j.tip.x - j.root.x) ** 2 + (j.tip.z - j.root.z) ** 2);
    if (len > 1e-6) put((j.root.x + j.tip.x) / 2, (j.root.z + j.tip.z) / 2, (j.tip.x - j.root.x) / len, (j.tip.z - j.root.z) / len, len / 2, j.halfCap, j.top);
  }
  const reach = TOWN_CLEAR + 2;
  for (const d of plan.decks) {
    if (d.kind !== "pier") continue;
    const r = d.halfAlong + d.halfAcross + reach;
    const cx = anchor.x + d.centre.x;
    const cz = anchor.z + d.centre.z;
    for (const tree of treesInRect(seed, cx - r, cz - r, cx + r, cz + r)) out.push({ cx: tree.x, cz: tree.z, ux: 1, uz: 0, hu: TREE_BODY, hv: TREE_BODY, top: Infinity });
  }
  return out;
}

/** The last fallback: in the street at the bar's door (`arriveOut`) facing out of it, from the bar's door alone (the detective's start where there is no bar). Exported for the tests. */
export function barStart(seed: number): DockStart {
  const bar = insideRooms(seed).find((room) => room.name === "bar");
  const s = bar === undefined ? townStart(seed) : { ...arriveOut(bar), yaw: Math.atan2(bar.nx, bar.nz) };
  return { x: s.x, z: s.z, yaw: s.yaw, root: { x: s.x, z: s.z }, inland: { x: Math.sin(s.yaw), z: Math.cos(s.yaw) }, deck: null, kind: "bar" };
}

/** The dock chosen in a world, as `dockFor` chooses it: a pier, else the apron, else a float, else `fallback`. Exported for the tests, which give it small worlds. */
export function dockIn(w: DockWorld, homes: readonly { x: number; z: number }[], fallback: () => DockStart): DockStart {
  const piers = pierDock(w, homes);
  if (piers !== null) register(piers, w);
  return piers ?? apronDockIn(w) ?? floatDockIn(w) ?? fallback();
}

const DOCKS = new Map<number, DockStart>();

/** The dock a world seed's cold open starts on (the module's header), cached per seed. */
export function dockFor(seed: number): DockStart {
  let made = DOCKS.get(seed);
  if (made === undefined) {
    made = dockIn(worldOf(seed), dwellings(seed), () => barStart(seed));
    DOCKS.set(seed, made);
  }
  return made;
}

/**
 * Whether (x, z) is on the dock: on the chosen deck's rectangle, or on the quay's apron within `DOCK_ROOT_REACH` of the root. The bar start
 * has no dock, and a `DockStart` not made by `dockFor` (or one of the `...In` choosers) returns false.
 */
export function onDock(d: DockStart, x: number, z: number): boolean {
  const w = WORLDS.get(d);
  if (d.deck === null || w === undefined) return false;
  const deck = w.decks[d.deck];
  if (deck !== undefined && inRect(rectOf(w, deck), x, z)) return true;
  if (Math.hypot(x - d.root.x, z - d.root.z) > DOCK_ROOT_REACH) return false;
  return w.decks.some((k) => k.kind === "apron" && inRect(rectOf(w, k), x, z));
}
