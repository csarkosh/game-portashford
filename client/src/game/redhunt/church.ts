/**
 * The Red Hunt's church, as pure geometry: the live game's belfry and bell (`wood/church.ts`, `masonry.ts`, `figures.ts`: every size and place is theirs) and the
 * churchyard wall the generated world has and the live game does not. Nothing here touches the GPU or the DOM (`churchParts.ts` turns the arrays into meshes); the
 * same seed gives the same arrays: the only random number is the roof slabs' length (and the wall blocks' roll), from the world's own streams.
 *
 * - **The belfry** is built in the live scene's own axes (x right, y up, z toward the front: the gable with the vent set back) and put into the world through the
 *   church frame (`churchFrame.ts`): a scene point `(x, y, z)` stands at `origin + right * x + forward * z`, `GROUND_Y + y`. Each piece is a box or a rod of the town's
 *   `MeshBuilder`, given a town surface by the live game's own rule (`masonry.ts` picks it by colour): timber is `planks_weathered`, the block and lichen courses `stone`,
 *   the roof `roof_shingle`, every other colour `metal_aged`. The live tints are laid per corner (timber (3.35, 2.64, 2.16), stone (0.98, 1.0, 0.93), roof (1.08, 1.12, 1.16),
 *   iron its colour times 6), times the foot's occlusion the live shader bakes, times the tier's gain for that surface (`night.ts`, `church`). The textures are the live game's
 *   own files: a layer the town paints (roof, iron: neutral detail, mean 0.5, which the town's shader doubles) takes half the live tint, so the albedo is the same.
 *   UVs are the live game's: metres, with its tile sizes (2 m wood and stone, 1.68 m roof, 0.83 m iron).
 * - **The bell** is a lathe of the live profile at the live scale, with its bands, clapper and crown ring, in its own frame (the hang point at its origin).
 * - **The churchyard wall** follows the circle the walk keeps the church by (radius `world.wall`): between the gateways, two courses of the live block, and on them iron
 *   railings; at each gateway a stone pillar stands on the wall's side of each of the walk's two gate end points (`walk.ts`, `gateEndPoints`), its gateway face at the point, so
 *   the gateway stays 3 m clear and a walker's body, kept `BODY_R` from the point, never reaches the stone. Every base block and bar is held inside the band the walker's body
 *   (`BODY_R`) cannot enter, none in a gateway's opening.
 */
import { MeshBuilder, type MeshArrays, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import { CHURCH_LAYERS, Joinery, PAINTED_SHARE, add, churchMapper, unit, worldMapper, type Kind, type PieceOptions } from "./joinery.js";
import { PLINTH_X, PLINTH_Z } from "../../wood/world/church.js";
import { gateEndPoints } from "../../wood/world/walk.js";
import { townLayer, type LayerName } from "../town/townLayers.js";
import { KIND, stream } from "../../wood/world/rand.js";
import type { Point } from "../../wood/region.js";
import type { World } from "../../wood/world/types.js";
import { churchFrame, type ChurchFrame } from "./churchFrame.js";
import type { Footprint } from "./clearance.js";
import { linearOf } from "./colour.js";
import { nightFor } from "./night.js";
import { GROUND_Y } from "./redWorld.js";

/** The belfry's four posts (`belfryGeometry`): the live game's section and the height of their tops above the ground. The phone line's brackets are hung from them. */
export const BELFRY_POST = { top: 6.95, height: 7, size: 0.36, head: 0.53 } as const;

/** The bell's hang point in the church frame's scene axes: the yoke's place (the live yoke stands at y 5.86 on the tower's axis). */
export const BELL_HANG = { x: 0, y: 5.86, z: 0 } as const;

/** The flat colour a layer shows before its texture lands: the tint on the texture's mean (the painted layers' mean, doubled, is 1). */
const LAYER_MEAN: Partial<Record<LayerName, Rgb>> = { planks_weathered: [0.1338, 0.1245, 0.0976], stone: [0.0866, 0.0667, 0.037] };


// ---- the belfry ----

/** The church's own stream: apart from every other draw on `KIND.glade` (the tracks' salt is 7301, the mist's is its own). */
const ROOF_SALT = 8123;
const WALL_SALT = 8124;

/**
 * The live belfry (`church.ts:13-69`), piece by piece, in the church frame: four posts on their stone plinths, the iron collars and bolts, the head blocks, the diagonal braces, the plates
 * and beams, the headstock and gudgeons, the gables of boards (the front one, at `forward`, with the vent set back), the slatted vents, rafters and fascia, the eave beams and rafter ends,
 * the deep returns, the shingle roof, the ridge cap and the cross. The boxes have no bevel (the live ones have 0.014 m, 0.041 m on stone).
 */
export function belfryGeometry(world: World, tier: string): MeshArrays {
  const low = tier === "low";
  const frame = churchFrame(world);
  const m = churchMapper(frame);
  const f = new Joinery(m, tier, nightFor(tier).church.lichenWear);
  const sides = low ? 4 : 6;
  const rng = stream(world.seed, KIND.glade, ROOF_SALT);
  const AX = (roll: number): readonly [Vec3, Vec3, Vec3] => [m.dir(Math.cos(roll), Math.sin(roll), 0), m.dir(-Math.sin(roll), Math.cos(roll), 0), m.dir(0, 0, 1)];
  /** A box at scene `pos` of scene `size`, turned `roll` about the scene's z. */
  const box = (kind: Kind, pos: Vec3, size: Vec3, roll = 0, o: PieceOptions = {}): void => f.box(kind, m.pos(...pos), AX(roll), size, o);
  /** A rod between scene points. */
  const rod = (kind: Kind, a: Vec3, b: Vec3, ra: number, rb = ra, o: PieceOptions = {}): void => f.rod(kind, m.pos(...a), m.pos(...b), ra, rb, sides, o);

  // A belfry left standing after the walls fell.
  for (const s of [-1, 1]) {
    for (const k of [-1, 1]) {
      const x = s * PLINTH_X, z = k * PLINTH_Z;
      box("timber", [x, BELFRY_POST.top - BELFRY_POST.height / 2, z], [BELFRY_POST.size, BELFRY_POST.height, BELFRY_POST.size], 0, { bottom: false });
      for (let i = 0; i < 4; i++) box(i % 2 ? "block" : "lichen", [x, i * 0.37 + 0.12, z], [0.84 - 0.07 * i, 0.35, 0.79 - 0.04 * i], 0.02 * s, { bottom: i > 0 });
      for (const y of [1.58, 4.95, 6.39]) box("iron", [x, y, z], [0.41, 0.13, 0.41]);
      for (const y of [1.58, 4.95, 6.39]) for (const dx of [-0.113, 0.113]) rod("iron", [x + dx, y, z + k * 0.205], [x + dx, y, z + k * 0.247], 0.032);
      box("block", [x, 1.402, z], [0.78, 0.118, 0.77]);
      box("iron", [x, 1.465, z], [0.51, 0.064, 0.51]);
      box("timber", [x, 6.246, z], [0.53, 0.23, 0.49]);
      rod("timber", [x, 4.5, z], [s * 0.66, 6.44, z], 0.152);
      rod("timber", [x, 4.5, z], [x, 6.44, k * 0.32], 0.14);
    }
    box("timber", [0, 6.55, PLINTH_Z * s], [5.58, 0.29, 0.42]);
    box("timber", [s * PLINTH_X, 6.55, 0], [0.39, 0.32, 4.78]);
    box("timber", [s * PLINTH_X, 5.86, 0], [0.26, 0.41, 4.25]);
    // Recessed gables, a slatted vent, fascia and exposed rafter ends.
    for (let i = -13; i <= 13; i++) {
      const x = i * 0.181;
      const h = 2.21 - 0.86 * Math.abs(x);
      if (h <= 0) continue;
      const opening = Math.abs(i) < 3 && s > 0;
      const inset = opening ? 0.16 : 0;
      box("timber", [x, 6.66 + h * 0.5, s * (1.96 - inset)], [0.177, h, 0.111]);
      if (i % 3 === 0) box("timber", [x, 6.66 + h * 0.5, s * 2.02], [0.038, h, 0.053]);
    }
    for (const k of [-1, 1]) {
      box("timber", [k * 1.52, 7.949, s * 2.44], [4.09, 0.234, 0.19], -k * 0.716);
      box("iron", [k * 1.52, 8.081, s * 2.55], [4.12, 0.06, 0.052], -k * 0.716);
      box("timber", [k * 0.48, 7.45, s * 2.082], [0.092, 1.45, 0.13]);
    }
    for (let j = 0; j < 9; j++) box("timber", [0, 6.87 + j * 0.137, s * 2.028], [0.868, 0.085, 0.18]);
    box("timber", [0, 8.075, s * 2.086], [1.134, 0.094, 0.154]);
    box("timber", [0, 6.74, s * 2.086], [1.19, 0.094, 0.284]);
    box("timber", [s * 2.99, 6.667, 0], [0.134, 0.246, 5.13]);
    for (let j = 0; j < 9; j++) box("timber", [s * 2.63, 6.726, j * 0.554 - 2.216], [0.819, 0.165, 0.135], -s * 0.526);
    // Deep triangular returns carry the weight of the bell.
    box("timber", [s * 1.59, 5.02, 1.862], [0.25, 2.075, 0.274], s * 0.697);
    box("timber", [s * 1.59, 5.02, -1.862], [0.25, 2.075, 0.274], s * 0.697);
    box("iron", [s * 1.716, 5.87, 0], [0.215, 0.557, 0.462]);
    rod("iron", [s * 1.716, 5.87, 0.232], [s * 1.716, 5.87, 0.306], 0.076);
    for (let i = 0; i < 12; i++) box("roof", [s * (0.1 + i * 0.252), 9.31 - i * 0.223, 0], [0.41, 0.12, 4.98 + rng() * 0.1], -s * 0.7);
  }
  box("iron", [0, 9.42, 0], [0.28, 0.2, 5.18]);
  box("iron", [0, 10.54, 0], [0.155, 2.42, 0.17]);
  box("iron", [0, 10.94, 0], [1.48, 0.158, 0.16]);
  box("timber", [0, 5.87, 0], [4.54, 0.48, 0.42]);
  return f.mb.finish();
}

// ---- the bell ----

/** The live profile (`figures.ts`, `bell`): (radius, height) in unit space, crown out over the shoulder to the lip and back in. */
const PROFILE: readonly (readonly [number, number])[] = [
  [0.002, 0.113], [0.036, 0.111], [0.045, 0.095], [0.056, 0.047], [0.078, 0.008], [0.088, 0], [0.087, -0.01], [0.077, -0.009], [0.039, 0.071], [0.001, 0.087],
];
/** The live bands: height, radius; the casting's scale and where it hangs below the yoke. */
const BANDS: readonly (readonly [number, number])[] = [[0.014, 0.075], [0.025, 0.068], [0.082, 0.051], [0.115, 0.029]];
const BELL_SCALE = 17.8;
const BELL_DROP = -2.26;
const BRASS = 0x96744b, BAND = 0xffcb75, IRON_CLAPPER = 0x343235;
/** The live game's tint on the casting's colours: 4.1 less the patina's share (here the mean patina, none). */
const CASTING_TINT = 4.1;

/**
 * The bell in its own frame: the yoke's hang point at the origin, y up, the casting's rim at `BELL_DROP` below it. A shell of revolution (`segments` round, 24 on High, 14 on Low), the four brass bands as thin
 * rings, the clapper's rod and ball and the crown ring, all on `metal_aged` tinted as the live iron material tints the casting (`0x96744b` and the bands' `0xffcb75` times 4.1), times the tier's iron gain and the bell's own.
 * Every part is round about the y axis (the crown ring is a loop in the xy plane), so the church frame turns it about nothing but the swing.
 */
export function bellGeometry(tier = "high"): MeshArrays {
  const low = tier === "low";
  const segments = low ? 14 : 24;
  const tube = low ? 4 : 6;
  const gain = nightFor(tier).church.iron * nightFor(tier).church.bell;
  const mb = new MeshBuilder();
  const layer = townLayer("metal_aged");
  const tile = layer.tile;
  const y = (h: number): number => h * BELL_SCALE + BELL_DROP;
  const colourOf = (hex: number, jitterAt: Vec3): Rgb => {
    const live = linearOf(hex);
    const jitter = 0.85 + 0.15 * Math.sin(89 * jitterAt[1] + 7 * jitterAt[2] + 17 * jitterAt[0]);
    const k = CASTING_TINT * PAINTED_SHARE * jitter * gain;
    return [live[0] * k, live[1] * k, live[2] * k];
  };
  const look = (hex: number, pts: readonly (readonly Vec3[])[], wrap: number) => ({
    layer: "metal_aged" as const,
    colour: (i: number, j: number): Rgb => colourOf(hex, pts[i]![j]!),
    tint: (i: number, j: number): Rgb => colourOf(hex, pts[i]![j]!),
    // The live casting's cylindrical UVs: four turns round, 13 up the unit shell.
    uv: (i: number, j: number): readonly [number, number] => [(j / wrap) * 4 * tile[0], (pts[i]![j]![1] / BELL_SCALE) * 13 * tile[1]],
  });
  /** A surface of revolution about the y axis through the profile's points. */
  const lathe = (hex: number, profile: readonly (readonly [number, number])[]): void => {
    const rows = profile.map(([r, h]) => Array.from({ length: segments + 1 }, (_, j): Vec3 => {
      const a = (j / segments) * Math.PI * 2;
      return [Math.cos(a) * r * BELL_SCALE, y(h), Math.sin(a) * r * BELL_SCALE];
    }));
    mb.grid(rows, profile.map(([, h]): Vec3 => [0, y(h), 0]), look(hex, rows, segments));
  };
  lathe(BRASS, PROFILE);
  // A thin ring (a torus, its tube `r` across) of `ring` radius, round the y axis at height `h` or, for the crown loop, in the xy plane at the top.
  const torus = (hex: number, centre: Vec3, ring: number, r: number, vertical: boolean): void => {
    const nRing = segments * 2;
    const rows: Vec3[][] = [];
    const insides: Vec3[] = [];
    for (let i = 0; i <= nRing; i++) {
      const a = (i / nRing) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const c: Vec3 = vertical ? [centre[0] + ca * ring, centre[1] + sa * ring, centre[2]] : [centre[0] + ca * ring, centre[1], centre[2] + sa * ring];
      insides.push(c);
      // Outward from the ring's centre line: horizontal rings out and up, the loop out and along its own plane's normal.
      const radial: Vec3 = vertical ? [ca, sa, 0] : [ca, 0, sa];
      const lift: Vec3 = vertical ? [0, 0, 1] : [0, 1, 0];
      rows.push(Array.from({ length: tube + 1 }, (_, j): Vec3 => {
        const b = (j / tube) * Math.PI * 2;
        return add(add(c, radial, Math.cos(b) * r), lift, Math.sin(b) * r);
      }));
    }
    mb.grid(rows, insides, look(hex, rows, tube));
  };
  for (const [h, r] of BANDS) torus(BAND, [0, y(h), 0], r * BELL_SCALE, 0.0026 * BELL_SCALE, false);
  // The clapper: a rod from the crown down to a ball under the lip.
  const rodRows: Vec3[][] = [];
  const rodSides = low ? 4 : 6;
  for (const h of [0.09, -0.019]) rodRows.push(Array.from({ length: rodSides + 1 }, (_, j): Vec3 => {
    const a = (j / rodSides) * Math.PI * 2;
    return [Math.cos(a) * 0.005 * BELL_SCALE, y(h), Math.sin(a) * 0.005 * BELL_SCALE];
  }));
  mb.grid(rodRows, [[0, y(0.09), 0], [0, y(-0.019), 0]], look(IRON_CLAPPER, rodRows, rodSides));
  const ball: Vec3[][] = [];
  const lat = low ? 6 : 10, lon = low ? 8 : 14;
  const br = 0.019 * BELL_SCALE, bc: Vec3 = [0, y(-0.02), 0];
  for (let i = 0; i <= lat; i++) {
    const p = (i / lat) * Math.PI;
    ball.push(Array.from({ length: lon + 1 }, (_, j): Vec3 => {
      const a = (j / lon) * Math.PI * 2;
      return [bc[0] + Math.cos(a) * Math.sin(p) * br, bc[1] + Math.cos(p) * br, bc[2] + Math.sin(a) * Math.sin(p) * br];
    }));
  }
  mb.grid(ball, bc, look(IRON_CLAPPER, ball, lon));
  torus(BRASS, [0, y(0.117), 0], 0.013 * BELL_SCALE, 0.005 * BELL_SCALE, true);
  return mb.finish();
}

/** Writes into `out` the bell's turn at a swing `angle` (radians, the live `yoke.rotation.z`: positive swings the lip toward the church frame's `right`) as a quaternion (x, y, z, w) about the axis through the hang point along `forward`, and returns `out`. Allocates nothing. */
export function bellQuaternionInto(out: [number, number, number, number], frame: ChurchFrame, angle: number): [number, number, number, number] {
  // The scene turns x toward y by `angle`; in the world that is `right` toward up, which is the turn about `forward` by minus `angle` (right x up = -forward in the world's axes).
  const half = -angle / 2, s = Math.sin(half);
  out[0] = frame.forward.x * s; out[1] = 0; out[2] = frame.forward.z * s; out[3] = Math.cos(half);
  return out;
}

/** The bell's place (the hang point in the world: it never moves) and turn at a swing `angle`; see `bellQuaternionInto`. */
export function bellPose(frame: ChurchFrame, angle: number): { position: Vec3; quaternion: [number, number, number, number] } {
  const position = churchMapper(frame).pos(BELL_HANG.x, BELL_HANG.y, BELL_HANG.z);
  return { position, quaternion: bellQuaternionInto([0, 0, 0, 1], frame, angle) };
}

// ---- the churchyard wall ----

/** The block: 0.91 long, 0.41 high, in two courses 0.36 apart, stone below and lichen above. Its depth (0.38) keeps the eye's clearance: half of it (0.19) and the chord's sag are under the band the walker cannot enter (`BODY_R` 0.29) by more than `EYE_CLEAR`. */
export const BLOCK = { length: 0.91, height: 0.41, depth: 0.38, course: 0.36, roll: 0.05 } as const;
/** The railings: bars 1.3 m high and 0.046 across, a spacing by tier, rails at the foot and 0.25 m under the tips, a finial 0.11 across and 0.12 high on every fourth bar. */
export const RAILING = { bar: 1.3, across: 0.046, spacing: { high: 0.16, low: 0.32 }, rail: { thick: 0.04, high: 0.05, foot: 0.12, belowTips: 0.25 }, finial: { across: 0.11, high: 0.12, every: 4 }, sink: 0.02 } as const;
/** The gate pillar: 0.57 along the wall by 0.38 across it and 2.61 high, with a cap 0.73 along by 0.54 across and 0.189 high. (`across` is its width along the wall, `depth` across it.) */
export const PILLAR = { across: 0.57, depth: 0.38, height: 2.61, cap: { across: 0.73, depth: 0.54, height: 0.189 } } as const;
/** How far a railing's rails run in one straight piece, metres. */
const RAIL_PIECE = 0.8;

/** What a gate pillar needs of one end of a gateway: the walk's end point, its angle about the tower, which way the wall runs from it (+1 toward a larger angle, -1 toward a smaller), and the pillar's centre on the ring and the angle of that centre (the pillar's axes are the ring's tangent and radius there). */
export type GateEnd = { at: Point; angle: number; away: 1 | -1; centre: Point; centreAngle: number };

/**
 * A church gateway's two ends, from the walk's own end points (`walk.ts`, `gateEndPoints`: one source). The pillar stands on the wall's side of its point: its gateway face at the point, so its
 * centre is half its width (0.285 m) along the wall from the point, on the ring, its axes the ring's tangent and radius there. The walk keeps a body `BODY_R` (0.29 m) from the point and from the ring, so a
 * body (and its eye) never reaches the stone: its sides are 0.285 m from the ring, its gateway face is at the point.
 */
export function gateEnds(world: World, g: World["gates"][number]): [GateEnd, GateEnd] {
  const [p, q] = gateEndPoints(world, g);
  const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
  const make = (e: Point): GateEnd => {
    const angle = Math.atan2(e.z - world.tower.z, e.x - world.tower.x);
    // Away from the opening: the side of the point that is farther from the opening's middle along the tangent.
    const away = (e.x - mx) * -Math.sin(angle) + (e.z - mz) * Math.cos(angle) >= 0 ? 1 : -1;
    const centreAngle = angle + (away * PILLAR.across) / 2 / world.wall;
    return { at: e, angle, away, centreAngle, centre: { x: world.tower.x + Math.cos(centreAngle) * world.wall, z: world.tower.z + Math.sin(centreAngle) * world.wall } };
  };
  return [make(p), make(q)];
}

/** Where the church gates' pillars stand (two a gate: the centre of each) and how high each reaches (its cap's top), for the lanterns that stand on them. */
export function gatePillars(world: World): { at: Point; top: number }[] {
  const top = PILLAR.height + PILLAR.cap.height;
  return world.gates.flatMap((g) => gateEnds(world, g).map((e) => ({ at: e.centre, top })));
}

/** The gateways of the wall in the order round the ring: each one's two end points' angles (`lo` the smaller side, `hi` the larger, both in [0, 2 pi)), its own angle `th` and its two ends. */
function wallGaps(world: World): { lo: number; hi: number; th: number; ends: [GateEnd, GateEnd] }[] {
  const TAU = Math.PI * 2;
  const norm = (a: number): number => ((a % TAU) + TAU) % TAU;
  return world.gates.map((g) => {
    const [a, b] = gateEnds(world, g);
    const lo = a.away < 0 ? a : b, hi = a.away < 0 ? b : a;
    return { lo: norm(lo.angle), hi: norm(hi.angle), th: norm(Math.atan2(g.at.z - world.tower.z, g.at.x - world.tower.x)), ends: [a, b] as [GateEnd, GateEnd] };
  }).sort((a, b) => a.th - b.th);
}

/** The wall's runs of blocks: each from a gateway's far pillar to the next gateway's near one, as angles about the tower (`to` > `from`; the whole circle but the one gateway, when there is only one). */
function wallRuns(world: World): { from: number; to: number }[] {
  const TAU = Math.PI * 2;
  const norm = (a: number): number => ((a % TAU) + TAU) % TAU;
  const pad = PILLAR.across / world.wall;
  const gaps = wallGaps(world);
  return gaps.map((g, k) => {
    const nx = gaps[(k + 1) % gaps.length]!;
    const from = g.hi + pad;
    return { from, to: from + norm(nx.lo - pad - from) };
  });
}

/**
 * What of the church stands at eye height by the ground a walker can reach, for the eye's clearance (`clearance.ts`): the wall's stone base as a box per block (the
 * chord and 0.02 m long, `BLOCK.depth` deep, on the ring's tangent at its middle, as `wallPieces` lays it; the block's roll is allowed for) and each gate
 * pillar's shaft (the cap is 2.6 m up, above the eye). The railing is thin iron centred on the ring, inside the base's width.
 */
export function churchFootprints(world: World): Footprint[] {
  const W = world.wall, T = world.tower;
  const out: Footprint[] = [];
  for (const { from, to } of wallRuns(world)) {
    const arc = (to - from) * W;
    if (!(arc > 0.2)) continue;
    const n = Math.max(1, Math.ceil(arc / BLOCK.length));
    for (let s = 0; s < n; s++) {
      const a0 = from + ((to - from) * s) / n, a1 = from + ((to - from) * (s + 1)) / n;
      const p0 = { x: T.x + Math.cos(a0) * W, z: T.z + Math.sin(a0) * W }, p1 = { x: T.x + Math.cos(a1) * W, z: T.z + Math.sin(a1) * W };
      const mid = (a0 + a1) / 2;
      const chord = Math.hypot(p1.x - p0.x, p1.z - p0.z);
      const sag = W - W * Math.cos((a1 - a0) / 2);
      out.push({
        kind: "box",
        centre: { x: T.x + Math.cos(mid) * (W - sag / 2), z: T.z + Math.sin(mid) * (W - sag / 2) },
        along: { x: (p1.x - p0.x) / chord, z: (p1.z - p0.z) / chord },
        // (a block's roll, up to `BLOCK.roll` radians in the along/up plane, tips its top and bottom corners that far past its plan)
        halfAlong: (chord + 0.02) / 2 + (BLOCK.height / 2) * Math.sin(BLOCK.roll),
        halfAcross: BLOCK.depth / 2,
      });
    }
  }
  for (const g of wallGaps(world)) {
    for (const e of g.ends) out.push({ kind: "box", centre: e.centre, along: { x: -Math.sin(e.centreAngle), z: Math.cos(e.centreAngle) }, halfAlong: PILLAR.across / 2, halfAcross: PILLAR.depth / 2 });
  }
  return out;
}

export type Wall = { base: MeshArrays; railing: MeshArrays; pillars: MeshArrays; /** the bars standing */ bars: number };

/** The wall in its three parts: the base blocks, the railing (bars, rails, finials) and the pillars; `wallGeometry` joins them. */
export function wallPieces(world: World, tier: string): Wall {
  const low = tier === "low";
  const night = nightFor(tier).church;
  const rng = stream(world.seed, KIND.glade, WALL_SALT);
  const base = new Joinery(worldMapper, tier, night.lichenWear);
  const rails = new Joinery(worldMapper, tier, night.lichenWear);
  const pillars = new Joinery(worldMapper, tier, night.lichenWear);
  const W = world.wall, T = world.tower;
  const ring = (a: number, r = W): Vec3 => [T.x + Math.cos(a) * r, 0, T.z + Math.sin(a) * r];
  // The wall's runs start where a pillar ends: a pillar's width along the wall from the walk's end point.
  const gaps = wallGaps(world);
  const UP: Vec3 = [0, 1, 0];
  const frameAt = (a: number): { t: Vec3; n: Vec3 } => ({ t: [-Math.sin(a), 0, Math.cos(a)], n: [Math.cos(a), 0, Math.sin(a)] });
  let bars = 0;
  // A pillar beside each gate end point, on the wall's side of it, its axes along the ring's tangent and radius at its centre.
  for (const g of gaps) {
    for (const e of g.ends) {
      const { t, n } = frameAt(e.centreAngle);
      pillars.box("block", [e.centre.x, GROUND_Y + PILLAR.height / 2, e.centre.z], [t, UP, n], [PILLAR.across, PILLAR.height, PILLAR.depth], { bottom: false });
      pillars.box("block", [e.centre.x, GROUND_Y + PILLAR.height + PILLAR.cap.height / 2, e.centre.z], [t, UP, n], [PILLAR.cap.across, PILLAR.cap.height, PILLAR.cap.depth], { wear: 0 });
    }
  }
  wallRuns(world).forEach(({ from, to }) => {
    const arc = (to - from) * W;
    if (!(arc > 0.2)) return;
    // The blocks: n of them to the run, each a chord of the circle, two courses.
    const n = Math.max(1, Math.ceil(arc / BLOCK.length));
    for (let s = 0; s < n; s++) {
      const a0 = from + ((to - from) * s) / n, a1 = from + ((to - from) * (s + 1)) / n;
      const p0 = ring(a0), p1 = ring(a1);
      const mid = (a0 + a1) / 2;
      const chord = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
      const sag = W - W * Math.cos((a1 - a0) / 2);
      // The chord's centre is `sag` inside the circle; its box is moved out half of that, so the circle runs through it, not along its edge.
      const c = ring(mid, W - sag / 2);
      const rad = frameAt(mid).n;
      const tangent = unit([p1[0] - p0[0], 0, p1[2] - p0[2]]);
      for (let course = 0; course < 2; course++) {
        const roll = rng() * 2 * BLOCK.roll - BLOCK.roll;
        const cr = Math.cos(roll), sr = Math.sin(roll);
        const along: Vec3 = [tangent[0] * cr + UP[0] * sr, tangent[1] * cr + UP[1] * sr, tangent[2] * cr + UP[2] * sr];
        const up: Vec3 = [-tangent[0] * sr + UP[0] * cr, -tangent[1] * sr + UP[1] * cr, -tangent[2] * sr + UP[2] * cr];
        base.box(course === 0 ? "block" : "lichen", [c[0], GROUND_Y + course * BLOCK.course + BLOCK.height / 2, c[2]], [along, up, rad], [chord + 0.02, BLOCK.height, BLOCK.depth], { bottom: course > 0 });
      }
    }
    // The railing: bars at the tier's spacing along the run, a rail at the foot and one under the tips, a finial on every fourth bar.
    const top = BLOCK.course + BLOCK.height - RAILING.sink;
    const nb = Math.max(1, Math.floor(arc / (low ? RAILING.spacing.low : RAILING.spacing.high)));
    for (let i = 0; i < nb; i++) {
      const a = from + ((to - from) * (i + 0.5)) / nb;
      const c = ring(a), { t, n: rad } = frameAt(a);
      rails.box("iron", [c[0], GROUND_Y + top + RAILING.bar / 2, c[2]], [t, UP, rad], [RAILING.across, RAILING.bar, RAILING.across], { bottom: false });
      bars++;
      if (i % RAILING.finial.every === 0) {
        const f = RAILING.finial;
        const tip = top + RAILING.bar;
        rails.rod("iron", [c[0], GROUND_Y + tip, c[2]], [c[0], GROUND_Y + tip + f.high, c[2]], f.across / 2, 0.012, low ? 4 : 6);
      }
    }
    const pieces = Math.max(1, Math.ceil(arc / RAIL_PIECE));
    for (const y of [top + RAILING.rail.foot, top + RAILING.bar - RAILING.rail.belowTips]) {
      for (let s = 0; s < pieces; s++) {
        const a0 = from + ((to - from) * s) / pieces, a1 = from + ((to - from) * (s + 1)) / pieces;
        const p0 = ring(a0), p1 = ring(a1), mid = (a0 + a1) / 2;
        const c = ring(mid, W - (W - W * Math.cos((a1 - a0) / 2)) / 2);
        const tangent = unit([p1[0] - p0[0], 0, p1[2] - p0[2]]);
        rails.box("iron", [c[0], GROUND_Y + y, c[2]], [tangent, UP, frameAt(mid).n], [Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) + 0.02, RAILING.rail.high, RAILING.rail.thick]);
      }
    }
  });
  return { base: base.mb.finish(), railing: rails.mb.finish(), pillars: pillars.mb.finish(), bars };
}

/** Several meshes' arrays as one (indices shifted). */
export function joinArrays(parts: readonly MeshArrays[]): MeshArrays {
  const vertices = parts.reduce((n, p) => n + p.positions.length / 3, 0), indices = parts.reduce((n, p) => n + p.indices.length, 0);
  const out: MeshArrays = {
    positions: new Float32Array(vertices * 3), normals: new Float32Array(vertices * 3), colors: new Float32Array(vertices * 4),
    uvs: new Float32Array(vertices * 2), surface: new Float32Array(vertices * 12), indices: new Uint32Array(indices),
  };
  let v = 0, i = 0;
  for (const p of parts) {
    const n = p.positions.length / 3;
    out.positions.set(p.positions, v * 3);
    out.normals.set(p.normals, v * 3);
    out.colors.set(p.colors, v * 4);
    out.uvs.set(p.uvs, v * 2);
    out.surface.set(p.surface, v * 12);
    for (let k = 0; k < p.indices.length; k++) out.indices[i + k] = (p.indices[k] as number) + v;
    v += n;
    i += p.indices.length;
  }
  return out;
}

/** The wall as one mesh's arrays: base blocks, railing and pillars. */
export function wallGeometry(world: World, tier: string): MeshArrays {
  const w = wallPieces(world, tier);
  return joinArrays([w.base, w.railing, w.pillars]);
}

/**
 * The colours a vertex shows before its layer's texture lands: its tint on the layer's mean colour (the painted layers' mean, doubled by the town's shader, is 1: the tint itself).
 * Written over `colors` of arrays made by this module (the builder wrote the tint there).
 */
export function flatColours(g: MeshArrays): MeshArrays {
  const names = new Map<number, LayerName>();
  for (const name of CHURCH_LAYERS) names.set(townLayer(name).index, name);
  const n = g.positions.length / 3;
  for (let v = 0; v < n; v++) {
    const mean = LAYER_MEAN[names.get(g.surface[v * 12] as number) ?? "metal_aged"] ?? [1, 1, 1];
    for (let k = 0; k < 3; k++) g.colors[v * 4 + k] = (g.surface[v * 12 + 4 + k] as number) * (mean[k] as number);
  }
  return g;
}
