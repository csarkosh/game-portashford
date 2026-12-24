/**
 * The church's lamps as pure code: where they stand, the geometry of the gates' lanterns and the lenses, and every number the lamps' light is drawn with each frame, from the live game's own
 * (`wood/church.ts`; survey A2, A4, A7, A8, A9). `lampFrame` is the one product: the bell's swing, each lens's colour, each halo card's place, colour and opacity and each point light's place,
 * colour and intensity, already multiplied by how much of the night is left and by the tier's gains, so the renderer only copies numbers to handles. Nothing here touches the GPU or the DOM.
 */
import type { MeshArrays, Vec3 } from "../town/meshBuilder.js";
import type { Progress } from "../../wood/world/progress.js";
import type { World } from "../../wood/world/types.js";
import { churchPoint, churchFrame, type ChurchFrame } from "./churchFrame.js";
import { gatePillars } from "./church.js";
import { EMBER_RISE, lanternCage } from "./lantern.js";
import { linearOf } from "./colour.js";
import { Joinery, smooth, worldMapper } from "./joinery.js";
import { LANTERN_RED, nightFor, nightLeft } from "./night.js";
import { ALL_LIT, PHONE_LENS, litMask } from "./phone.js";
import { GROUND_Y } from "./redWorld.js";
import { lanternAt, lanternPoles, runsOf } from "./line.js";
import { cellCentre } from "../../wood/world/geom.js";
import { cellAt } from "../../wood/world/walk.js";

// ---- the live numbers ----

export type Rgb = [number, number, number];
/**
 * On a pole lantern: `site`, whether its pole stands inside a site (`cellAt` says so), and `pool`, where its pool light stands from the lens, made once for the world: the unit direction in the plan (toward the
 * path's centre line, the way the arm hangs) and `max`, how far along it the light may stand (the tier's `poleShift.out` is clamped to it: never past the path's centre line). A lantern inside a site has no `pool`: it
 * carries no ground light (it would light only the timber beside it), lens and halo alone.
 */
export type Lamp = { x: number; y: number; z: number; kind: "phone" | "gate" | "pole"; site?: boolean; circuit?: number; pool?: { x: number; z: number; max: number } };

export function lampOn(l:Lamp, powered:number):boolean {
  return l.circuit===undefined || (powered & (1<<l.circuit))!==0;
}

// A stable list for each power state keeps the cone cache valid while standing still.
const circuits = new WeakMap<World, Map<number,Lamp[]>>();
export function poweredLamps(world:World, mask:number):Lamp[]{
  let byMask=circuits.get(world);
  if(!byMask)circuits.set(world,byMask=new Map());
  let lit=byMask.get(mask);
  if(!lit)byMask.set(mask,lit=lampsOf(world).filter(l=>lampOn(l,mask)));
  return lit;
}

/** How far from the path's centre line (m) a pole lantern's pool light stays. */
const POOL_CLEAR = 0.3;

/** The nearest point of any path's centre line to `at`, and its distance. */
function nearestOnPaths(world: World, at: { x: number; z: number }): { x: number; z: number; d: number } {
  let best = Infinity, qx = at.x, qz = at.z;
  for (const path of world.paths) {
    for (let i = 1; i < path.line.length; i++) {
      const a = path.line[i - 1] as { x: number; z: number }, b = path.line[i] as { x: number; z: number };
      const ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez;
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((at.x - a.x) * ex + (at.z - a.z) * ez) / l2)) : 0;
      const cx = a.x + ex * t, cz = a.z + ez * t;
      const d = Math.sqrt((cx - at.x) * (cx - at.x) + (cz - at.z) * (cz - at.z));
      if (d < best) { best = d; qx = cx; qz = cz; }
    }
  }
  return { x: qx, z: qz, d: best };
}

/** An outside pole lantern's pool light direction and reach, from its lens (`lens`). */
function poolOf(world: World, lens: { x: number; z: number }): NonNullable<Lamp["pool"]> {
  const q = nearestOnPaths(world, lens);
  if (q.d < 1e-9) return { x: 0, z: 0, max: 0 };
  return { x: (q.x - lens.x) / q.d, z: (q.z - lens.z) / q.d, max: q.d - POOL_CLEAR };
}

/** How far a pole lantern's pool light stands from its lens along `pool`'s direction: the tier's `out`, held to `max` (the light never passes the centre line or leaves the cell: where `max` is short it simply stands nearer the pole). */
const poolReach = (pool: NonNullable<Lamp["pool"]>, out: number): number => Math.max(0, Math.min(out, pool.max));

/** The ember: a cone-ended cylinder, radius 0.11 at the top and 0.09 at the foot, 0.28 high (`CylinderGeometry(0.11, 0.09, 0.28, 8)`). */
export const EMBER = { top: 0.11, foot: 0.09, high: 0.28 } as const;
/** The halos' sizes in metres (the live sprites' scale): the phone's 6 m, a gate lantern's 4.4 m and the belfry bloom's 8 m. Their colour is the night's soft white (`night.ts`' `lantern.halo`), reddened by the hunt. */
export const HALO = { phone: { size: 6 }, gate: { size: 4.4 }, bloom: { size: 8 } } as const;
/** The halo's alpha stops over the card's radius (the live `haloTexture()`): a white radial gradient, linear between them. */
export const HALO_STOPS: readonly (readonly [number, number])[] = [[0, 1], [0.035, 0.87], [0.09, 0.46], [0.2, 0.21], [0.47, 0.054], [1, 0]];

/** Where the church's own lights stand, in the church frame (x right, y up, z forward): `brass` in front of and left of the bell, the phone post's `lantern` at its lens offset plus the tier's `lanternShift` (`night.ts`), and the belfry bloom behind the bell. */
export const BRASS_AT = [-1.43, 4.36, 2.05] as const;
export const LANTERN_AT = [0.39, 2.67, 0.63] as const;
export const BLOOM_AT = [0, 4.1, -1.36] as const;
/** The eye's height above the ground, metres: the walker's eye for the distances the halos and pools fade by. */
export const EYE_HEIGHT = 1.6;
/** How far above an ember a pool light stands (the live 0.03). */
const POOL_RISE = 0.03;

// ---- where the lamps are ----

/** The cache of `lampsOf` by world: a world's lamps never change. */
const placed = new WeakMap<World, Lamp[]>();

/**
 * The phone's lantern (at the tower's centre, at the lens's height), then one lantern on the cap of the pillar that is on the left, for someone outside the wall facing the tower, of each church gate:
 * four in all. "Left" is read from the cross product of the walker's facing (from the gate toward the tower) and the pillar's offset from the gate's point, the world's own axes, so it holds on any seed.
 */
export function lampsOf(world: World): Lamp[] {
  const cached = placed.get(world);
  if (cached !== undefined) return cached;
  // The frame's halo cards (`FIRST_POLE_LAMP`, the bloom's at `halos[4]`) are laid out for the phone and three gates.
  if (world.gates.length !== FIRST_POLE_LAMP - 1) throw new Error(`lamps: seed ${world.seed} has ${world.gates.length} gates, the frame is laid out for ${FIRST_POLE_LAMP - 1}`);
  const out: Lamp[] = [{ x: world.tower.x, y: GROUND_Y + PHONE_LENS.y, z: world.tower.z, kind: "phone" }];
  const pillars = gatePillars(world);
  world.gates.forEach((g, i) => {
    const pair = [pillars[i * 2], pillars[i * 2 + 1]] as { at: { x: number; z: number }; top: number }[];
    // The walker's facing, from the gate toward the tower; the screen's right of a facing (fx, fz) is (fz, -fx) (`churchFrame.ts`), so a point is on the left where its offset's dot with that is negative.
    const dx = world.tower.x - g.at.x, dz = world.tower.z - g.at.z;
    const d = Math.hypot(dx, dz) || 1;
    const right = { x: dz / d, z: -dx / d };
    const left = pair.reduce((a, b) => (((a.at.x - g.at.x) * right.x + (a.at.z - g.at.z) * right.z) <= ((b.at.x - g.at.x) * right.x + (b.at.z - g.at.z) * right.z) ? a : b));
    out.push({ x: left.at.x, y: GROUND_Y + left.top + EMBER_RISE, z: left.at.z, kind: "gate" });
  });
  for (const { run, pole } of lanternPoles(world)) {
    const pole0 = (runsOf(world)[run] as ReturnType<typeof runsOf>[number]).poles[pole] as ReturnType<typeof runsOf>[number]["poles"][number];
    const at = lanternAt(pole0);
    const yard = cellAt(world, pole0.at) ?? cellAt(world,{x:at[0],z:at[2]});
    const site = yard !== null;
    out.push(site ? { x: at[0], y: at[1], z: at[2], kind: "pole", site, circuit:yard.area } : { x: at[0], y: at[1], z: at[2], kind: "pole", site, pool: poolOf(world, { x: at[0], z: at[2] }) });
  }
  // The little work lights hang below the ridge, drawing from the
  // existing nearest-light pool. Outside poles only light the fence.
  for(const a of world.areas)if(a.cell>=8){
    for(const cell of [a.layout.main.at(-1)!,a.layout.record]){
      const p=cellCentre(a,cell);
      out.push({x:p.x,y:2.86,z:p.z,kind:"pole",circuit:a.index});
    }
  }
  placed.set(world, out);
  return out;
}

/** The first lamps are the phone's and the three gates'; the lanterns on poles follow. */
export { lanternPoles };
export const FIRST_POLE_LAMP = 4;

// ---- geometry ----

/** A plain solid (positions, normals, indices): what a lens is, the lit mesh needing nothing more. */
export type Solid = { positions: Float32Array; normals: Float32Array; indices: Uint32Array };

/** A cylinder standing on `y0` at (`x`, `z`), of `rTop` and `rFoot` and `high`, with `sides` sides and flat caps. */
export function cylinderSolid(parts: { x: number; y0: number; z: number; rTop: number; rFoot: number; high: number }[], sides: number): Solid {
  const positions: number[] = [], normals: number[] = [], indices: number[] = [];
  for (const c of parts) {
    const slope = (c.rFoot - c.rTop) / c.high;
    const base = positions.length / 3;
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const n = Math.hypot(1, slope);
      for (const [r, y] of [[c.rFoot, c.y0], [c.rTop, c.y0 + c.high]] as const) {
        positions.push(c.x + ca * r, y, c.z + sa * r);
        normals.push(ca / n, slope / n, sa / n);
      }
    }
    for (let i = 0; i < sides; i++) {
      const a = base + i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    for (const [r, y, up] of [[c.rFoot, c.y0, -1], [c.rTop, c.y0 + c.high, 1]] as const) {
      const centre = positions.length / 3;
      positions.push(c.x, y, c.z);
      normals.push(0, up, 0);
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        positions.push(c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r);
        normals.push(0, up, 0);
      }
      for (let i = 0; i < sides; i++) indices.push(centre, centre + 1 + i + (up > 0 ? 1 : 0), centre + 1 + i + (up > 0 ? 0 : 1));
    }
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) };
}

/**
 * What the lamps are made of: the gates' lantern cages (two plates and two rods each, the town's `metal_aged` through the belfry's joinery, standing on the pillar caps), the phone's lens (the
 * 0.216 radius, 0.46 high cylinder of survey A3, whose cage is the phone's own) and the three embers (survey A4). The lenses are plain solids: unlit, they take their colour from the frame.
 */
export function lampGeometry(world: World, tier: string): { cages: MeshArrays; phoneLens: Solid; embers: Solid } {
  const sides = tier === "low" ? 8 : 12;
  const f = new Joinery(worldMapper, tier, 0);
  const lamps = lampsOf(world).filter((l) => l.kind === "gate");
  const embers: { x: number; y0: number; z: number; rTop: number; rFoot: number; high: number }[] = [];
  for (const l of lamps) {
    const a = Math.atan2(l.z - world.tower.z, l.x - world.tower.x);
    const t: Vec3 = [-Math.sin(a), 0, Math.cos(a)], n: Vec3 = [Math.cos(a), 0, Math.sin(a)];
    lanternCage(f, [l.x, l.y, l.z], t, n);
    embers.push({ x: l.x, y0: l.y - EMBER.high / 2, z: l.z, rTop: EMBER.top, rFoot: EMBER.foot, high: EMBER.high });
  }
  const tower = lampsOf(world)[0] as Lamp;
  const phoneLens = cylinderSolid([{ x: tower.x, y0: tower.y - PHONE_LENS.h / 2, z: tower.z, rTop: PHONE_LENS.r, rFoot: PHONE_LENS.r, high: PHONE_LENS.h }], sides + 4);
  return { cages: f.mb.finish(), phoneLens, embers: cylinderSolid(embers, 8) };
}

/** A church-frame point (x right, y up, z forward) as a world point. */
const at = (frame: ChurchFrame, p: readonly [number, number, number]): Vec3 => {
  const w = churchPoint(frame, p[0], p[2]);
  return [w.x, GROUND_Y + p[1], w.z];
};

// ---- the per-frame functions (the live numbers) ----

/** What of the bell the swing reads. */
export type BellView = { sinceRing: number; warned: boolean; remaining: number };

/**
 * The bell's swing, radians (the live `yoke.rotation.z`): `0.49 sin(2.32 e) e^(-0.65 e)` when the call is answered (`wonFor` is the seconds since), else `0.21 sin((remaining - 2.65) 2.2)` while the
 * chain's warning sounds, else `0.48 sin(2.9 s) e^(-0.59 s)` after a toll (`s` the seconds since it).
 */
export function bellSwing(bell: BellView, wonFor: number | null): number {
  if (wonFor !== null) return 0.49 * Math.sin(wonFor * 2.32) * Math.exp(-wonFor * 0.65);
  if (bell.warned) return 0.21 * Math.sin((bell.remaining - 2.65) * 2.2);
  return 0.48 * Math.sin(bell.sinceRing * 2.9) * Math.exp(-bell.sinceRing * 0.59);
}

/** The slow flicker of a gate lantern (the live `dim`), 0.87 to 1.13: `x` and `z` the lamp's, `seconds` the clock. */
export function lampDim(x: number, z: number, seconds: number): number {
  return 1 - 0.09 * Math.sin(x + 2.16 * seconds) - 0.038 * Math.cos(z + 5.3 * seconds);
}

/** `out` as `c` with its saturation scaled by `k` about its luminance (1 leaves it; channels held at 0 or over): the lights' warmth, which the night's cold grade takes back. In place; `c` may be `out`. */
export function saturateInto(out: Rgb, c: Rgb, k: number): Rgb {
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  out[0] = Math.max(0, l + (c[0] - l) * k);
  out[1] = Math.max(0, l + (c[1] - l) * k);
  out[2] = Math.max(0, l + (c[2] - l) * k);
  return out;
}
/** `saturateInto` into a new colour (for the tests and the geometry's callers; the frame uses the in-place form). */
export function saturated(c: Rgb, k: number): Rgb {
  return saturateInto([0, 0, 0], c, k);
}

const mixInto = (out: Rgb, a: Rgb, b: Rgb, t: number): Rgb => {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
};
const EMBER_RED = linearOf(LANTERN_RED.ember), POOL_RED = linearOf(LANTERN_RED.pool);

/**
 * The lens colour of the frame, linear and before the tier's gain and warmth, written into `out` (allocates nothing): the tier's night white (`night.ts`' `lantern.lens`) at `hell` 0, the hunt's red ember
 * (`LANTERN_RED.ember`) at 1, linear between. Every lantern's lens (the gates', the poles', the phone's unlit one) is this; so is the colour the lanterns' cones of light are drawn in.
 */
export function lensColourInto(tier: "high" | "low", hell: number, out: { r: number; g: number; b: number }): void {
  const a = nightFor(tier).lantern.lens;
  out.r = a[0] + (EMBER_RED[0] - a[0]) * hell;
  out.g = a[1] + (EMBER_RED[1] - a[1]) * hell;
  out.b = a[2] + (EMBER_RED[2] - a[2]) * hell;
}
/** The halo cards' colour, linear: the tier's night halo white to the red ember by `hell`, written into `out` (allocates nothing). */
function haloColourInto(tier: string, hell: number, out: Rgb): Rgb {
  return mixInto(out, nightFor(tier).lantern.halo as Rgb, EMBER_RED, hell);
}
/** An ember's colour, linear: the night's soft white turned to `0xff2403` by the hunt's `hell` (0 to 1). */
export function emberColour(hell: number, tier: "high" | "low" = "high"): Rgb {
  const c = { r: 0, g: 0, b: 0 };
  lensColourInto(tier, hell, c);
  return [c.r, c.g, c.b];
}
/** The pool lights' colour, linear: the night's `0xfff4e6` to `0xff1607`. */
export function poolColour(hell: number, tier: "high" | "low" = "high"): Rgb {
  return mixInto([0, 0, 0], linearOf(nightFor(tier).lantern.pool), POOL_RED, hell);
}
/** A pool light's intensity (the live three.js number, before the tier's gain): `(6 + 5 hell) dim (1 - smooth(11, 22, d))`, `d` the eye's distance from its lantern. */
export function poolIntensity(hell: number, dim: number, eyeDistance: number): number {
  return (6 + 5 * hell) * dim * (1 - smooth(eyeDistance, 11, 22));
}
/** The brass light's colour (an sRGB hex): the tier's night white, `0xff2308` while a hunt is running. */
export function brassColour(active: boolean, tier: string): number {
  return active ? LANTERN_RED.brass : nightFor(tier).lantern.brass;
}
/** The brass light's intensity (before the gain): `21 + 13 e^(-s)`, flaring on a toll (`s` the seconds since it). */
export function brassIntensity(sinceRing: number): number {
  return 21 + 13 * Math.exp(-sinceRing);
}
/** The phone's lens once all three sites are repaired (an sRGB hex); until then it is the frame's lens colour (`lensColourInto`). */
export const LENS_REPAIRED = 0xe7faff;

/** Where a pole lantern's pool light stands on `tier`, written into `out` (a gate lantern's is its own place): the lens's place `poolReach` along its direction, `poleShift.down` lower. */
export function poolPlace(l: Lamp, tier: string, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const sh = nightFor(tier).poleShift, o = l.pool;
  if (o === undefined) { out[0] = l.x; out[1] = l.y + POOL_RISE; out[2] = l.z; return out; }
  const r = poolReach(o, sh.out);
  out[0] = l.x + o.x * r; out[1] = l.y - sh.down; out[2] = l.z + o.z * r;
  return out;
}

/** How much of a pole lantern is seen at `eyeDistance` metres: 1 inside the tier's `poleFade[0]`, 0 beyond `poleFade[1]`, smooth between. */
export function poleFade(eyeDistance: number, tier: string): number {
  return fadeAt(eyeDistance, nightFor(tier).poleFade);
}
/** `poleFade` for a tier's pair already in hand (the frame reads it once). */
const fadeAt = (eyeDistance: number, pair: readonly [number, number]): number => 1 - smooth(eyeDistance, pair[0], pair[1]);

/**
 * A halo card's opacity before the tier's gain and the night's end: the phone's `(allLit ? 0.81 : 0.65 + 0.2 cos(2 t + i)) min(1, 36 / max(d, 1))`, a gate lantern's `0.67 dim (1 - smooth(19, 36, d))`
 * (`dim` the lantern's own flicker) and the belfry bloom's `0.42 + 0.055 sin t`. `d` the eye's distance from the lamp.
 */
export function haloOpacity(kind: "phone" | "gate" | "bloom", eyeDistance: number, seconds: number, index: number, allLit: boolean, dim = 1): number {
  if (kind === "phone") return (allLit ? 0.81 : 0.65 + 0.2 * Math.cos(2 * seconds + index)) * Math.min(1, 36 / Math.max(eyeDistance, 1));
  if (kind === "gate") return 0.67 * dim * (1 - smooth(eyeDistance, 19, 36));
  return 0.42 + 0.055 * Math.sin(seconds);
}

/** The eye's distance in the plan from a lamp's pool light: a pole lantern's stands `poolReach(shiftOut)` off its lens (shiftOut 0: at the lens), a gate lantern's at the lamp. */
function planDistance(l: Lamp, eye: { x: number; z: number }, shiftOut: number): number {
  let x = l.x, z = l.z;
  if (l.pool !== undefined && shiftOut > 0) {
    const r = poolReach(l.pool, shiftOut);
    x += l.pool.x * r; z += l.pool.z * r;
  }
  return Math.sqrt((x - eye.x) * (x - eye.x) + (z - eye.z) * (z - eye.z));
}

/** Writes into `out` the indices (into `lamps`) of the gate and pole lanterns nearest the eye (but for the pole lanterns inside a site, which carry no ground light), nearest first, ties by the lower index; as many as `out.length` and the gates allow, the rest -1. Allocates nothing. */
export function nearestInto(out: number[], lamps: readonly Lamp[], eye: { x: number; z: number }, shiftOut = 0, powered = ALL_LIT): number[] {
  out.fill(-1);
  const n = out.length;
  for (let i = 0; i < lamps.length; i++) {
    const l = lamps[i] as Lamp;
    // A pole lantern inside a site carries no ground light (it would light only the timber beside it): lens and halo only.
    if (l.kind === "phone" || l.site === true || !lampOn(l,powered)) continue;
    const d = planDistance(l, eye, shiftOut);
    let at = n;
    // Walk up from the back while the new one is strictly nearer (a tie stays behind the lower index, which came first).
    while (at > 0) {
      const j = out[at - 1] as number;
      if (j >= 0) {
        if (planDistance(lamps[j] as Lamp, eye, shiftOut) <= d) break;
      }
      at--;
    }
    if (at >= n) continue;
    for (let k = n - 1; k > at; k--) out[k] = out[k - 1] as number;
    out[at] = i;
  }
  return out;
}

/** The indices of the `n` gate lanterns nearest the eye, nearest first, ties by the lower index (as many as there are gates). */
export function nearestLamps(lamps: readonly Lamp[], eye: { x: number; z: number }, n: number): number[] {
  return nearestInto(new Array<number>(n).fill(-1), lamps, eye).filter((i) => i >= 0);
}

// ---- the frame ----

/** A halo card for the frame: its centre, size, colour (linear), opacity (the night's end in) and the tier's gain, which is the colour's brightness: added light is the colour times the alpha, but a tier with no chain shows the colour first through its display curve, which turns a bright warm one white, so the gain must be in the colour. The colour is the one drawn up to the gain: already warmed (its saturation raised by the tier's `haloWarmth`, which the night's cold grade takes back). */
export type HaloCard = { x: number; y: number; z: number; size: number; r: number; g: number; b: number; opacity: number; gain: number };
/** A pole lantern's lens for the frame: its centre, its scale (1, or 0 where the lantern is beyond the fade distance and nothing is drawn) and its colour (linear, final: the lit colour times the night left and the fade, or the dawn's glass). */
export type LensCard = { x: number; y: number; z: number; size: number; r: number; g: number; b: number };
/** A point light for the frame: its place, colour (linear) and intensity. */
export type LampLight = { x: number; y: number; z: number; r: number; g: number; b: number; intensity: number };
/** What the renderer writes this frame. The halos are the phone's, the three gate lanterns', the belfry's bloom and then each pole lantern's (halo `5 + j` is lamp `4 + j`); the `lenses` are the pole lanterns' alone (the gates' are the one `embers` colour); the lights are `brass`, `lantern` and then the pools. */
export type LampFrame = { bell: number; phoneLens: Rgb; embers: Rgb; halos: HaloCard[]; lenses: LensCard[]; lights: LampLight[]; poolAt: number[] };

/** A frame to be filled by `lampFrame`: made once for a tier. */
export function makeLampFrame(world: World, tier: string): LampFrame {
  const card = (): HaloCard => ({ x: 0, y: 0, z: 0, size: 0, r: 0, g: 0, b: 0, opacity: 0, gain: 1 });
  const lens = (): LensCard => ({ x: 0, y: 0, z: 0, size: 0, r: 0, g: 0, b: 0 });
  const light = (): LampLight => ({ x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, intensity: 0 });
  const pools = nightFor(tier).pools;
  return { bell: 0, phoneLens: [0, 0, 0], embers: [0, 0, 0], halos: Array.from({ length: lampsOf(world).length + 1 }, card), lenses: Array.from({ length: lampsOf(world).length - FIRST_POLE_LAMP }, lens), lights: Array.from({ length: 2 + pools }, light), poolAt: new Array<number>(pools).fill(-1) };
}

/** What of the run the frame reads: the phase, the bell and the world and progress the repaired lamps are told from. A `Run` is one. */
export type LampRun = { phase: string; bell: BellView & { hell: number; active: boolean }; world: World; progress: Progress };

/** What depends on the world alone (and the tier's warmth): made once and kept, as the wood's are. */
type Fixed = {
  lamps: Lamp[]; gates: Lamp[]; frame: ChurchFrame;
  brass: Vec3; lantern: Vec3; bloom: Vec3;
  /** The warmed lights' colours: brass (night, hunt) and the phone's lens when all three sites are repaired (the unlit lens is the frame's `lensColourInto`). */
  brassWarm: [Rgb, Rgb]; lensRepaired: Rgb;
  /** The tier's ground light's night white in linear light, made once. */
  poolNight: Rgb;
  /** The lens colour of the frame (`lensColourInto` writes it). */
  lens: { r: number; g: number; b: number };
  /** What `lampFrame` writes into while it works: no allocation per frame. */
  scratch: Rgb; scratchB: Rgb; scratchC: Rgb; scratchD: Rgb; place: [number, number, number]; near: number[];
};
const fixed = new WeakMap<World, Map<string, Fixed>>();
function fixedFor(world: World, tier: string): Fixed {
  let byTier = fixed.get(world);
  if (byTier === undefined) fixed.set(world, (byTier = new Map()));
  const kept = byTier.get(tier);
  if (kept !== undefined) return kept;
  const night = nightFor(tier);
  const frame = churchFrame(world);
  const lamps = lampsOf(world);
  const warm = (hex: number): Rgb => saturated(linearOf(hex), night.lampWarmth);
  const made: Fixed = {
    lamps, gates: lamps.filter((l) => l.kind === "gate"), frame,
    brass: at(frame, BRASS_AT), lantern: at(frame, [LANTERN_AT[0] + night.lanternShift[0], LANTERN_AT[1] + night.lanternShift[1], LANTERN_AT[2] + night.lanternShift[2]]), bloom: at(frame, BLOOM_AT),
    brassWarm: [warm(brassColour(false, tier)), warm(brassColour(true, tier))], lensRepaired: warm(LENS_REPAIRED),
    poolNight: linearOf(night.lantern.pool), lens: { r: 0, g: 0, b: 0 },
    scratch: [0, 0, 0], scratchB: [0, 0, 0], scratchC: [0, 0, 0], scratchD: [0, 0, 0], place: [0, 0, 0], near: new Array<number>(night.pools).fill(-1),
  };
  byTier.set(tier, made);
  return made;
}

const dist3 = (l: Lamp, eye: { x: number; z: number }): number => Math.sqrt((l.x - eye.x) * (l.x - eye.x) + (l.y - GROUND_Y - EYE_HEIGHT) * (l.y - GROUND_Y - EYE_HEIGHT) + (l.z - eye.z) * (l.z - eye.z));
const setCard = (h: HaloCard, x: number, y: number, z: number, size: number, c: Rgb, opacity: number, left: number, gain: number, warmth: number): void => {
  h.x = x; h.y = y; h.z = z;
  h.size = size;
  // The colour warmed about its luminance (as `saturateInto`, written into the card's own fields: nothing allocated).
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  h.r = Math.max(0, l + (c[0] - l) * warmth); h.g = Math.max(0, l + (c[1] - l) * warmth); h.b = Math.max(0, l + (c[2] - l) * warmth);
  h.opacity = opacity * left;
  h.gain = gain;
};
const setLight = (l: LampLight, x: number, y: number, z: number, c: Rgb, intensity: number): void => {
  l.x = x; l.y = y; l.z = z;
  l.r = c[0]; l.g = c[1]; l.b = c[2];
  l.intensity = intensity;
};

/**
 * Every number the lamps are drawn with at `seconds`, at `hour`, for a walker at `eye`, on `tier`: written into `out` (made by `makeLampFrame` for the tier) and returned. With no run (before a play)
 * the bell is still, the hunt is off and no site is mended; `wonFor` is the seconds since the call was answered, or null. All lights and halos are multiplied by `nightLeft(hour)` and the tier's gains.
 * Allocates nothing per call (what depends on the world is made once, `fixedFor`).
 */
export function lampFrame(run: LampRun | null, hour: number, seconds: number, eye: { x: number; z: number }, tier: string, world: World, out: LampFrame = makeLampFrame(world, tier), wonFor: number | null = null, strength?: number): LampFrame {
  const night = nightFor(tier);
  const left = nightLeft(hour);
  const f = fixedFor(world, tier);
  if (out.halos.length !== f.lamps.length + 1) throw new Error("lampFrame: the frame was made for another world");
  // The hunt's strength is the frame's one number (`hunt.cast`: the calm cap in it, 0 once the call is answered) when given, else the bell's.
  const hell = run === null ? 0 : strength ?? run.bell.hell;
  const sinceRing = run === null ? 99 : run.bell.sinceRing;
  const powered = run ? litMask(run.world, run.progress) : 0;
  const allLit = powered === ALL_LIT;
  out.bell = run === null ? 0 : bellSwing(run.bell, run.phase === "won" ? (wonFor ?? 0) : null);

  // A lens is unlit and unfogged: its colour is its lit colour while the night lasts and the tier's pale glass once it is gone (never black in the morning's fog).
  // One lens colour for every lantern (white at hell 0, the red ember at 1): the gates', the poles' and the phone's while its sites are unmended.
  lensColourInto(tier as "high" | "low", hell, f.lens);
  const ember = f.scratch;
  ember[0] = f.lens.r; ember[1] = f.lens.g; ember[2] = f.lens.b;
  saturateInto(ember, ember, night.lampWarmth);
  const lens = allLit ? f.lensRepaired : saturateInto(f.scratchD, ember, 1), k = left * night.lensGain * (1 + (night.lantern.redGain - 1) * hell), glass = night.dawnGlass, d = 1 - left;
  out.phoneLens[0] = lens[0] * k + glass[0] * d; out.phoneLens[1] = lens[1] * k + glass[1] * d; out.phoneLens[2] = lens[2] * k + glass[2] * d;
  out.embers[0] = ember[0] * k + glass[0] * d; out.embers[1] = ember[1] * k + glass[1] * d; out.embers[2] = ember[2] * k + glass[2] * d;

  const phone = f.lamps[0] as Lamp;
  const halo = haloColourInto(tier, hell, f.scratchB);
  setCard(out.halos[0] as HaloCard, phone.x, phone.y, phone.z, HALO.phone.size, halo, haloOpacity("phone", dist3(phone, eye), seconds, 0, allLit), left, night.haloGain, night.haloWarmth);
  // Every halo's colour is the night's soft white turned to the red ember by `hell`, unwarmed (`setCard` warms it).
  const plain = halo;
  for (let i = 0; i < f.gates.length; i++) {
    const l = f.gates[i] as Lamp;
    setCard(out.halos[1 + i] as HaloCard, l.x, l.y, l.z, HALO.gate.size, plain, haloOpacity("gate", dist3(l, eye), seconds, i + 1, allLit, lampDim(l.x, l.z, seconds)), left, night.haloGain, night.haloWarmth);
  }
  // The pole lanterns: the gate's ember and halo, as faint as the eye is far (`poleFade`), the lens left out beyond it. The lens's colour is the gate ember's with the tier's extra warmth (the chain whitens a bright lens; its green and blue are taken down instead of its gain).
  const pl = saturateInto(f.scratchC, ember, night.poleLensWarmth), fadePair = night.poleFade;
  for (let j = 0; j < out.lenses.length; j++) {
    const l = f.lamps[FIRST_POLE_LAMP + j] as Lamp;
    const fade = lampOn(l,powered) ? fadeAt(dist3(l, eye), fadePair) : 0, dim = lampDim(l.x, l.z, seconds);
    const lc = out.lenses[j] as LensCard, m = k * night.poleLens * dim * fade;
    lc.x = l.x; lc.y = l.y; lc.z = l.z;
    lc.size = fade > 0 ? 1 : 0;
    lc.r = pl[0] * m + glass[0] * d; lc.g = pl[1] * m + glass[1] * d; lc.b = pl[2] * m + glass[2] * d;
    setCard(out.halos[FIRST_POLE_LAMP + 1 + j] as HaloCard, l.x, l.y, l.z, night.poleHalo, plain, 0.67 * dim * fade, left, night.haloGain * night.poleGain, night.haloWarmth);
  }
  setCard(out.halos[4] as HaloCard, f.bloom[0], f.bloom[1], f.bloom[2], HALO.bloom.size, halo, haloOpacity("bloom", 0, seconds, 4, allLit), left, night.haloGain, night.haloWarmth);

  const gain = left * night.lampGain;
  setLight(out.lights[0] as LampLight, f.brass[0], f.brass[1], f.brass[2], f.brassWarm[run !== null && run.bell.active ? 1 : 0], brassIntensity(sinceRing) * gain);
  setLight(out.lights[1] as LampLight, f.lantern[0], f.lantern[1], f.lantern[2], lens, 6 * gain);
  const pc = saturateInto(f.scratch, mixInto(f.scratch, f.poolNight, POOL_RED, hell), night.lampWarmth);
  nearestInto(f.near, f.lamps, eye, night.poleShift.out, powered);
  for (let p = 0; p < night.pools; p++) {
    const light = out.lights[2 + p] as LampLight;
    const i = f.near[p] as number;
    out.poolAt[p] = i;
    if (i < 0) {
      light.intensity = 0;
      continue;
    }
    const l = f.lamps[i] as Lamp;
    // A pole lantern's light stands off the pole, toward the path and lower (`poolReach`, made once for the world), so it lights the ground and the mist and not the timber beside it; its intensity is by its own place.
    if (l.pool !== undefined) {
      const at = poolPlace(l, tier, f.place);
      const dx = at[0] - eye.x, dy = at[1] - GROUND_Y - EYE_HEIGHT, dz = at[2] - eye.z;
      setLight(light, at[0], at[1], at[2], pc, poolIntensity(hell, lampDim(l.x, l.z, seconds), Math.sqrt(dx * dx + dy * dy + dz * dz)) * gain);
    } else setLight(light, l.x, l.y + POOL_RISE, l.z, pc, poolIntensity(hell, lampDim(l.x, l.z, seconds), dist3(l, eye)) * gain);
  }
  return out;
}
