/**
 * The cold open's world and wire: the walk's, with the walker started at the dock's end facing the sea (`coldSpawn`), no car in the world,
 * and no press acted on (no car's door, no building's door); the town's red windows for the scene (`sceneRedFor`, `redWindows`); and the
 * opening the side plays (`openingFor`: the waking script, `wake.ts`, and the sweep, `sweep.ts`). Under the calm choice she starts where
 * she does otherwise: it changes her looks, not where she stands. Nothing here is simulation shared between machines: the cold open is
 * played alone, and its start is chosen on the host from the town's plan, as the game's own.
 */
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { Forest } from "@csarkosh/engine/sim/forest";
import type { Rules } from "@csarkosh/engine/sim/tick";
import { WALK } from "../../net.js";
import { DOCK_RED_FAR, LOOK_FAR, RED_REACH, lookedAsAPerson, type RedWindow } from "./redLook.js";
import { LINE1_AT, SWEEP_AT, CALM_END, dockEyeY, wakeScript, type WakeKey } from "./wake.js";
import { dockFor } from "./dock.js";
import { sweepEnd, sweepPath, sweepPlaces, type SweepPath } from "./sweep.js";
import { COLD_WINDOWS } from "./coldWindows.js";
import { directorTown } from "./coldTown.js";
import { townSkyline } from "./skyline.js";
import { KEEP_TAPER, keptSteps, type ForcedBox, type SceneKeep } from "../town/townMaterial.js";
import { stepGround } from "../../sim/town/steps/field.js";
import { buildingLevels, roofHeights } from "../../sim/town/steps/levels.js";
import type { Unit } from "../../sim/town/types.js";
import { TITLE_WINDOWS } from "../../titleLook.js";
import type { DirectorTown } from "./director.js";
import { homeFor, type Home } from "./home.js";
import { onStepOf, redInScene } from "../town/windowNight.js";
import { townOpenings } from "../town/airWindows.js";
import { walkGround } from "../../sim/car/start.js";
import { footGround } from "../../sim/footGround.js";
import { WALK_RULES, createWalkWorld, type WalkWorld, type Walker } from "../../sim.js";

/** Where the cold open's walker is put on a world's seed: the dock's start (`dockFor`: the seaward end of the pier, facing the water). */
export function coldSpawn(seed: number): { x: number; z: number; yaw: number } {
  const d = dockFor(seed);
  return { x: d.x, z: d.z, yaw: d.yaw };
}

/**
 * The walk's rules with the walker stood at the dock's start (`coldSpawn`) on what is there to stand on (the walk's ground, the pier's deck
 * laid over it: `footGround`). Never searched out from it as play's first place is (`spiralSpawn`): that search refuses ground under the sea's
 * level, which a pier's end stands over, and would put her on the shore, away from the eye the opening's sweep starts and ends at.
 */
export const COLD_RULES: Rules<WalkWorld, Walker> = {
  ...WALK_RULES,
  spawn: (world) => {
    const seed = world.forest.seed;
    const start = coldSpawn(seed);
    const ground = world.ground ?? footGround(seed);
    return { pos: { x: start.x, y: ground.heightAt(start.x, start.z) + PLAYER_HALF.y, z: start.z }, yaw: start.yaw };
  },
};

/** The walk's wire with the cold open's rules, and no press acted on: no car to get into, no door to go through. */
export const COLD_WALK: typeof WALK = { ...WALK, rules: COLD_RULES, pressed: () => null };

/** The walk's world with no car in it. */
export function createColdWorld(forest: Forest, authoritative: boolean): WalkWorld {
  const world = createWalkWorld(forest, authoritative);
  world.state.cars = [];
  return world;
}

/** The circle kept whole about the dock's start (`RED_REACH`, metres), and how far out of its wall a window's red is looked for by the sight test. */
export { RED_REACH };
const RED_OUT = 0.4;
/** The on-steps a home's lit window is given (`windowNight.ts`'s spread: 0 to 29). */
const SPREAD = 30;
/** The most windows (or shop rooms) a town lights red for the scene where none would be red in sight of her first look. */
export const FORCED_MOST = 3;

/**
 * A window lit in play: where its red is looked for (`RED_OUT` out of its wall, at the middle of its opening), where it stands on its wall
 * (`wx`, `wz`: what the circle kept whole measures, as the town's material measures the window's own surface), its night code, and whether
 * its wall looks onto a street (a front or a flank, `LitOpening.street`).
 */
type LitWindow = { x: number; y: number; z: number; wx: number; wz: number; code: number; street: boolean };

const LIT = new Map<number, readonly LitWindow[]>();

/**
 * Every window of the town that the evening lights in play by the film's hour (`COLD_WINDOWS.lightsHour`), before any is thinned: the windows
 * the drawing itself lights by their night codes (`townLitWindows`: a home's, the flats and hotel rooms over a home or an open shop, a downtown
 * household's at its later hours, a flank's), read from the plan of the walls it draws; never home's own, which is washed white, and never a never-lit window (`dark`: a film lights those by their rank, `windowNight.ts`). Made once
 * for a seed.
 */
function litWindows(seed: number): readonly LitWindow[] {
  const kept = LIT.get(seed);
  if (kept !== undefined) return kept;
  const home = homeFor(seed)?.building ?? -1;
  const lit = { ...COLD_WINDOWS, litSteps: undefined };
  const out: LitWindow[] = [];
  for (const w of townOpenings(seed)) {
    if (w.dark === true || w.building === home || !redInScene(w.code, lit)) continue;
    out.push({ x: w.x + w.nx * RED_OUT, y: w.y, z: w.z + w.nz * RED_OUT, wx: w.x, wz: w.z, code: w.code, street: w.street });
  }
  LIT.set(seed, out);
  return out;
}

/** A building's front as the boxes are laid in: its origin (x, z), its along axis and its way out, both unit vectors (`BuildingLevels.xf`). */
export type FrontFrame = { readonly ox: number; readonly oz: number; readonly tx: number; readonly tz: number; readonly nx: number; readonly nz: number };
/** How much each box is let out past the window's own edges and heights, metres. */
const BOX_SLACK = 0.05;
/** How deep a window's box reaches in: its backing, its curtain, the shallow room drawn behind it, metres. */
const WINDOW_DEPTH = 1;

/** A box in the front's frame at stations `s0`..`s1` and heights `y0`..`y1`, `depth` in. */
function frontBox(xf: FrontFrame, s0: number, s1: number, y0: number, y1: number, depth: number, room: boolean): ForcedBox {
  return { ...xf, s0: Math.min(s0, s1), s1: Math.max(s0, s1), y0, y1, depth, room };
}

/**
 * The box of a window of a house's own (`BuildingUse.windows`), as `openingsGeometry.ts` draws it: from the building's floor (`floorY`), the
 * storeys sharing the walls' height, 0.85 m over its storey's floor, as tall as half its storey up to 1.3 m (1.5 m before 1940), as wide as
 * a replaced window at the most (a fifth wider than its own).
 */
export function windowBox(xf: FrontFrame, s: number, storey: number, lv: { readonly floorY: number; readonly wallTop: number; readonly storeys: number; readonly era: number }): ForcedBox {
  const old = lv.era < 1940;
  const fh = (lv.wallTop - lv.floorY) / Math.max(1, lv.storeys);
  const wh = Math.min(old ? 1.5 : 1.3, fh * 0.52);
  const half = ((old ? 0.85 : 1.05) * 1.2) / 2 + BOX_SLACK;
  const y0 = lv.floorY + storey * fh + 0.85;
  return frontBox(xf, s - half, s + half, y0 - BOX_SLACK, y0 + Math.max(wh, 0.1 + wh * 0.85) + BOX_SLACK, WINDOW_DEPTH, false);
}

/** The top of a shop front's ground storey, over the front's floor: its tallest fascia (3.2 m at the least) and 0.45 m (`frontGeometry.ts`). */
export function groundStoreyTopOf(units: readonly Pick<Unit, "fascia">[]): number {
  return units.reduce((m, u) => Math.max(m, u.fascia), 3.2) + 0.45;
}

/**
 * The box of a window of a floor over a shop front (`BuildingUse.upper`), as `frontGeometry.ts` draws it: from the front's floor and its
 * ground storey's top, the storeys above sharing the rest of the walls, as tall as 0.62 of its storey up to 1.7 m, 0.42 of the rest under it,
 * 1 m wide (0.85 m before 1950).
 */
export function upperBox(
  xf: FrontFrame, s: number, storey: number, lv: { readonly frontFloorY: number; readonly wallTop: number; readonly storeys: number; readonly era: number; readonly groundStoreyTop: number },
): ForcedBox {
  const upperH = (lv.wallTop - lv.frontFloorY - lv.groundStoreyTop) / Math.max(1, Math.max(2, lv.storeys) - 1);
  const wh = Math.min(1.7, upperH * 0.62);
  const y0 = lv.frontFloorY + lv.groundStoreyTop + (storey - 1) * upperH + (upperH - wh) * 0.42;
  const half = (lv.era < 1950 ? 0.85 : 1) / 2 + BOX_SLACK;
  return frontBox(xf, s - half, s + half, y0 - BOX_SLACK, y0 + wh + BOX_SLACK, WINDOW_DEPTH, false);
}

/** The box of the room behind a shop's glass: the glass's stations, from its sill to its head over the front's floor, from the glass to the building's depth in. */
export function glassBox(xf: FrontFrame, s0: number, s1: number, sill: number, head: number, frontFloorY: number, depth: number): ForcedBox {
  return frontBox(xf, s0, s1, frontFloorY + sill, frontFloorY + head, depth, true);
}

/**
 * What a town keeps of its red windows for the cold open (`SceneKeep`, which the town's part draws by), the window or shop rooms it lights
 * red, and its counts. `all`: the windows lit in play; `before`: those the scene kept before it kept the opening's (one on-step in three);
 * `kept`: those in the circle; `near`: those within `RED_REACH` of her stop, where the circle keeps every one red; `past`: those kept past it;
 * `forced`: the places lit red; `now`: what is red now. `inlandThere`: whether any
 * window or shop's glass on the town's side of her (inland of the dock's start) is in sight from it; `candidates`: how many the places lit
 * red were chosen from.
 */
export type SceneRed = {
  readonly keep: SceneKeep;
  readonly counts: { readonly all: number; readonly before: number; readonly kept: number; readonly near: number; readonly past: number; readonly forced: number; readonly now: number };
  readonly inlandThere: boolean;
  readonly candidates: number;
  /** The places lit red, as her looks find them: `RED_OUT` out of the wall, at the middle of the window or the glass. */
  readonly forcedAt: readonly RedWindow[];
};

const SCENE_RED = new Map<number, SceneRed>();

/**
 * A world seed's red windows for the cold open, made once:
 * - **The circle kept whole**: `RED_REACH` about the dock's start (where she wakes), the reach of the windows her first look finds. Every window lit in play there stays
 *   red, and the never-lit windows the title lights there keep the title's share.
 * - **The rest thinned**: past the circle, the windows whose on-step is under `litSteps`, chosen so that the town's red windows are a third of
 *   its lit ones overall (none past it where the circle alone holds more); the never-lit ones past it at the title's share times the same.
 * - **Lit red for the scene**: where no window lit in play stands red in sight of the dock as a person looks (`lookedAsAPerson`: `LOOK_NEAR` to
 *   `DOCK_RED_FAR` off), the nearest windows or shops' glass in her sight there, up to `FORCED_MOST`.
 */
export function sceneRedFor(seed: number): SceneRed {
  const kept = SCENE_RED.get(seed);
  if (kept !== undefined) return kept;
  const made = sceneRedOf(seed);
  SCENE_RED.set(seed, made);
  return made;
}

/** How near a trip's route a lit window is kept red for the Ascent's night (metres). */
export const NIGHT_KEEP_REACH = 30;

/**
 * For the Ascent's night: which windows of the town stay red. Every window `sceneRedFor(seed).keep` keeps (its circle's on-steps), and every window within
 * `NIGHT_KEEP_REACH` of a point of any trip's route (points at most 4 m apart). `w` is a window's place and its code (`LitOpening`'s `x`, `z`, `code`); the caller
 * has already asked that it is lit (`redInScene`), as `redWindowLights` does. The main game's `sceneRedFor` is untouched.
 */
export function nightKeep(seed: number, trips: readonly { readonly route: readonly { readonly x: number; readonly z: number }[] }[]): (w: { readonly x: number; readonly z: number; readonly code: number }) => boolean {
  const keep = sceneRedFor(seed).keep;
  const cell = (v: number): number => Math.floor(v / NIGHT_KEEP_REACH);
  const grid = new Map<string, { x: number; z: number }[]>();
  for (const t of trips) for (const p of t.route) {
    const k = `${cell(p.x)},${cell(p.z)}`, list = grid.get(k);
    if (list) list.push(p); else grid.set(k, [p]);
  }
  const near = (x: number, z: number): boolean => {
    for (let i = cell(x) - 1; i <= cell(x) + 1; i++) for (let j = cell(z) - 1; j <= cell(z) + 1; j++)
      for (const p of grid.get(`${i},${j}`) ?? []) if (Math.hypot(p.x - x, p.z - z) <= NIGHT_KEEP_REACH) return true;
    return false;
  };
  return (w) => onStepOf(w.code) < keptSteps(Math.hypot(w.x - keep.x, w.z - keep.z), keep.radius, keep.litSteps) || near(w.x, w.z);
}

function sceneRedOf(seed: number): SceneRed {
  // Her stop is where she wakes, the dock's start; "inland" is the town's side of it.
  const dock = dockFor(seed);
  const stop = { x: dock.x, z: dock.z };
  const eye = { x: stop.x, y: dockEyeY(seed, dock), z: stop.z };
  const town = directorTown(seed, walkGround(seed));
  const near = (p: { x: number; z: number }): boolean => Math.hypot(p.x - stop.x, p.z - stop.z) <= RED_REACH;
  const inland = (p: { x: number; z: number }): boolean => (p.x - stop.x) * dock.inland.x + (p.z - stop.z) * dock.inland.z > 0;
  const seen = (p: { x: number; y: number; z: number }): boolean => !town.blocked(eye.x, eye.y, eye.z, p.x, p.y, p.z);

  // The thinning: the circle kept whole and tapered at its rim, the rest to a third overall: the on-steps past it that come nearest a third.
  const lit = litWindows(seed);
  const all = lit.length;
  const radius = RED_REACH + KEEP_TAPER;
  const reach = lit.map((w) => Math.hypot(w.wx - stop.x, w.wz - stop.z));
  const countAt = (steps: number): { kept: number; past: number } => {
    let k = 0;
    let p = 0;
    lit.forEach((w, i) => {
      const d = reach[i] as number;
      if (onStepOf(w.code) >= keptSteps(d, radius, steps)) return;
      if (d < radius) k++;
      else p++;
    });
    return { kept: k, past: p };
  };
  let litSteps = SPREAD;
  let best = Infinity;
  for (let steps = 0; steps <= SPREAD; steps++) {
    const c = countAt(steps);
    const off = Math.abs(c.kept + c.past - all / 3);
    if (off < best - 1e-9) {
      best = off;
      litSteps = steps;
    }
  }
  const { kept, past } = countAt(litSteps);
  const before = lit.filter((w) => onStepOf(w.code) % 3 === 0).length;
  const nearBy = reach.filter((d) => d <= RED_REACH).length;

  // The places that may be lit red where no lit window is red in her sight.
  const homeId = homeFor(seed)?.building ?? -1;
  type Place = { at: RedWindow; place: ForcedBox; d: number };
  const places: Place[] = [];
  const g = stepGround(seed);
  for (const b of g.plan.buildings) {
    const use = g.plan.uses[b.id];
    if (use === undefined || b.id === homeId || b.lot === -1) continue;
    const lv = buildingLevels(g, b);
    const xf = lv.xf;
    if (xf === null) continue;
    const frame: FrontFrame = { ox: xf.ox, oz: xf.oz, tx: xf.tx, tz: xf.tz, nx: xf.nx, nz: xf.nz };
    const wallTop = roofHeights(b, lv).wallTop;
    const put = (box: ForcedBox): void => {
      // Where her looks find it: the middle of its box, `RED_OUT` out of the wall.
      const sm = (box.s0 + box.s1) / 2;
      const at = { x: frame.ox + frame.tx * sm + frame.nx * RED_OUT, y: (box.y0 + box.y1) / 2, z: frame.oz + frame.tz * sm + frame.nz * RED_OUT, seen: true };
      if (!lookedAsAPerson(stop, eye.y, at, DOCK_RED_FAR) || !seen(at)) return;
      places.push({ at, place: box, d: Math.hypot(at.x - stop.x, at.z - stop.z) });
    };
    // A window on the front, at the heights the drawing gives it; or the room behind a shop's glass.
    const levels = { floorY: lv.floorY, frontFloorY: lv.frontFloorY, wallTop, storeys: b.storeys, era: b.era, groundStoreyTop: groundStoreyTopOf(use.units) };
    for (const w of use.windows) if (w.wall === "front") put(windowBox(frame, w.s, w.storey, levels));
    for (const up of use.upper) for (const w of up.windows) if (w.wall === "front") put(upperBox(frame, w.s, up.storey, levels));
    for (const u of use.units) for (const w of u.openings) if (w.cover === "none" || w.cover === "display") put(glassBox(frame, w.s0, w.s1, w.sill, w.head, lv.frontFloorY, xf.depth));
  }
  places.sort((p, q) => p.d - q.d);
  const litNear = lit.filter((w) => w.street && near(w) && seen(w));
  const inlandThere = places.some((p) => inland(p.at)) || litNear.some(inland);
  // From the dock, her line 2 asks about the red windows, so one is in her sight as a person looks (`LOOK_NEAR` to `DOCK_RED_FAR` off): where no red
  // window lit in play is, the nearest places in her sight, up to `FORCED_MOST`.
  const looked = lit.some((w, i) => w.street && onStepOf(w.code) < keptSteps(reach[i] as number, radius, litSteps) && lookedAsAPerson(stop, eye.y, { x: w.x, y: w.y, z: w.z, seen: seen(w) }, DOCK_RED_FAR));
  const chosen: Place[] = looked ? [] : places.slice(0, FORCED_MOST);
  const candidates = looked ? 0 : places.length;
  const dark = TITLE_WINDOWS.darkWindows ?? 0;
  return {
    keep: { x: stop.x, z: stop.z, radius, litSteps, darkInside: dark, darkOutside: Math.max(1e-4, (dark * litSteps) / SPREAD), forced: chosen.map((p) => p.place) },
    counts: { all, before, kept, near: nearBy, past, forced: chosen.length, now: kept + past + chosen.length },
    inlandThere,
    candidates,
    forcedAt: chosen.map((p) => p.at),
  };
}

/**
 * The windows on a street within `LOOK_FAR` of `from` that the cold open's light draws red: a front's or a flank's window the drawing lights
 * in play by its night code (as `litWindows` reads them: a home's, a flat's or a hotel room's over a home or an open shop) and the town keeps red
 * (`sceneRedFor`: inside the circle kept whole, or past it by its on-step), and the places the town lights red for the scene; never home's
 * own, which is washed white, and never a shop's dark glass. Each with whether the buildings leave it in sight from an eye there
 * (`town.blocked`). The never-lit windows the title also lights red are chosen by a hash the GPU alone computes, and are none of them.
 */
export function redWindows(seed: number, from: { x: number; y: number; z: number }, town: Pick<DirectorTown, "blocked" | "groundAt">, far: number = LOOK_FAR): RedWindow[] {
  const scene = sceneRedFor(seed);
  const keep = scene.keep;
  const out: RedWindow[] = [];
  const add = (p: { x: number; y: number; z: number }): void => {
    if (Math.hypot(p.x - from.x, p.z - from.z) > far) return;
    out.push({ x: p.x, y: p.y, z: p.z, seen: !town.blocked(from.x, from.y, from.z, p.x, p.y, p.z) });
  };
  for (const w of litWindows(seed)) {
    if (!w.street) continue;
    const red = onStepOf(w.code) < keptSteps(Math.hypot(w.wx - keep.x, w.wz - keep.z), keep.radius, keep.litSteps);
    if (red) add(w);
  }
  for (const p of scene.forcedAt) add(p);
  return out;
}

/**
 * The opening as the side plays it (`coldSide.ts`): the waking script's looks (`keys`, `wake.ts`), when the sweep begins (`sweepAt`, null
 * under calm or with no home) and the sweep itself (`sweep`, `sweep.ts`), when her lines begin (`line1At`, `line2At`: the sweep's end, or
 * 8.0 s under calm), when the controls are the player's (`handOver`, the same moment) and home (null: none).
 */
export type ColdOpening = {
  readonly keys: readonly WakeKey[];
  readonly sweepAt: number | null;
  readonly sweep: SweepPath | null;
  readonly line1At: number;
  readonly line2At: number;
  readonly handOver: number;
  readonly home: Home | null;
};

/** The point her look lands on where no red window is in sight from the dock: this far inland along `dock.inland`, and this far over her eye. */
const TOWN_INLAND = 60;
const TOWN_UP = 4;

/** How far apart the sweep's way is named to the town's streamed parts, metres. */
export const WAY_STEP = 16;

/**
 * The sweep's way on a world seed, as places `WAY_STEP` apart (`sweep.ts`'s `sweepPlaces`), for the town's streamed parts to hold under the
 * loading cover (`townParts.ts`'s `held`): the camera's places on it are the opening's own (they do not depend on the look it starts from),
 * so the parts are asked for what the sweep will pass, and nothing is built on its frames. Null where there is no sweep: under the calm choice,
 * or where the town has no home.
 */
export function sweepWay(seed: number, calm: boolean): { x: number; z: number }[] | null {
  if (calm) return null;
  const home = homeFor(seed);
  if (home === null) return null;
  const dock = dockFor(seed);
  const ground = walkGround(seed);
  return sweepPlaces(sweepPath(dock, home, { yaw: dock.yaw, pitch: 0 }, dockEyeY(seed, dock), townSkyline(seed, ground), ground), WAY_STEP);
}

/**
 * The opening on a world's seed: she wakes at the dock's start looking out to sea and turns to the town, to the nearest red window
 * in sight a person looks at (`lookedAsAPerson`, within `DOCK_RED_FAR`; none: a point `TOWN_INLAND` inland, `TOWN_UP` over her eye), then the
 * sweep carries the camera to home and back from `SWEEP_AT`, line 2 and the hand-over at its end. Under the calm choice, no sweep and no town
 * look: she turns to home from `SWEEP_AT`, line 2 and the hand-over at `CALM_END`. With no home there is no sweep either, and the same times.
 */
export function openingFor(seed: number, calm: boolean, town: Pick<DirectorTown, "blocked" | "groundAt">): ColdOpening {
  const dock = dockFor(seed);
  const home = homeFor(seed);
  const eyeY = dockEyeY(seed, dock);
  const from = { x: dock.x, y: eyeY, z: dock.z };
  let look: { x: number; y: number; z: number } = { x: dock.x + dock.inland.x * TOWN_INLAND, y: eyeY + TOWN_UP, z: dock.z + dock.inland.z * TOWN_INLAND };
  let nearest = Infinity;
  for (const r of redWindows(seed, from, town, DOCK_RED_FAR)) {
    const d = Math.hypot(r.x - dock.x, r.z - dock.z);
    if (lookedAsAPerson(dock, eyeY, r, DOCK_RED_FAR) && d < nearest) {
      nearest = d;
      look = r;
    }
  }
  const keys = wakeScript(dock, look, home, calm, eyeY);
  if (calm || home === null) return { keys, sweepAt: null, sweep: null, line1At: LINE1_AT, line2At: CALM_END, handOver: CALM_END, home };
  const ground = walkGround(seed);
  const sweep = sweepPath(dock, home, (keys.at(-1) as WakeKey).look, eyeY, townSkyline(seed, ground), ground);
  const end = SWEEP_AT + sweepEnd(sweep);
  return { keys, sweepAt: SWEEP_AT, sweep, line1At: LINE1_AT, line2At: end, handOver: end, home };
}
