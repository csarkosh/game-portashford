/**
 * A site's gates, as pure geometry and numbers: the live game's gate (survey A1, `yards.ts` `gate()`) at every gateway the rules make. A gateway is a 2.4 m gap in a wall (`GATE_HALF` 1.2 each way of the edge's
 * middle); the rules close a lock's or a shortcut's with a solid segment until its door bit is set. The frame stands on the wall's side of each end point (a post's inner face on the end point, so a walker held
 * `BODY_R` off the end keeps the eye's clearance from it), with a lintel over the gap at 2.52 m and above, the site's name on it where it is a way in. A lock's or shortcut's leaf is a mesh of its own, built at its
 * shut place and moved: a timber leaf rises 2.54 m and an iron one sinks 2.6 m over 0.61 s (`leafLift`), as the live ones do. The plates (the site's name, the tool's name, the shortcut's) are quads on one
 * picture of six rows (`stackPlates`), one merged mesh a site; the plate of a leaf moves with it by rewriting the four heights of its quad. Nothing here touches the GPU (`siteParts.ts`).
 */
import type { MeshArrays, Vec3 } from "../town/meshBuilder.js";
import type { Point } from "../../wood/region.js";
import { GATE_HALF } from "../../wood/world/geom.js";
import type { Doors } from "../../wood/world/walk.js";
import type { Area, World } from "../../wood/world/types.js";
import type { Footprint } from "./clearance.js";
import { siteGains, SITE_COPPER, SITE_IRON } from "./fence.js";
import { Joinery, worldMapper } from "./joinery.js";
import { nightFor } from "./night.js";
import { GATE_PLAQUES, SITE_PLAQUES, namePlaque } from "./phone.js";
import { GROUND_Y } from "./redWorld.js";
import { edgeLine } from "./siteFrame.js";

/** The gate's pieces (survey A1 "Three gates per yard", and the brief for what the rebuild adds). Sizes in metres; `y` is a centre above the ground. */
export const GATE = {
  post: { along: 0.24, high: 2.88, across: 0.29, y: 1.3 },
  band: { along: 0.285, high: 0.19, across: 0.34, y: 2.32 },
  /** The iron brace from the post's inner face to the lintel's underside, a rod of radius `r` from (`GATE_HALF`, `from`) to (`to` from the gap's middle, `top`), stood `off` from the leaf's plane on both faces. */
  brace: { r: 0.05, from: 2.0, to: 0.65, top: 2.54, off: 0.105 },
  lintel: { long: 2.92, high: 0.24, across: 0.34, y: 2.64 },
  leaf: {
    boards: 11, step: 0.212, high: 2.44, deep: 0.099, timber: 0.204, iron: 0.044,
    rails: { ys: [0.25, 1.04, 2.22], long: 2.35, high: 0.096, deep: 0.1 },
    bar: { long: 2.73, high: 0.103, deep: 0.065, y: 0.91 },
  },
  /** The chain: `links` short rods in a line sagging `0.86 + 0.004 j^2` (j the live game's link number, -12 to 12 in twos), `spacing` apart, `half` long each way, radius `r`, stood `off` the leaf's plane on the face side. */
  chain: { links: 13, spacing: 0.095, half: 0.09, r: 0.028, sag: 0.86, bend: 0.004, off: 0.075, stagger: 0.012 },
  padlock: { along: 0.22, high: 0.25, deep: 0.11, y: 0.74, off: 0.075 },
  lock: { along: 0.24, high: 0.34, deep: 0.05, y: 1.04, keyhole: { along: 0.035, high: 0.09, deep: 0.01, y: 1.02 } },
  travel: { timber: 2.54, iron: -2.6, seconds: 0.61 },
  /** The plates: 1.46 m wide on the lintel, 1.2 m on a leaf at height `leafY`; a body `body` thick behind the picture, which stands `lift` off its body. */
  plaque: { lintel: 1.46, leaf: 1.2, leafY: 1.59, body: 0.02, lift: 0.0008 },
} as const;

/** How near (m) an eye may come to a leaf that is moving before the leaf is cleared away (full travel at once): it is the leaf's furniture, the eye's clearance and the 0.09 m a walker covers in a tick at a run, with room. */
export const LEAF_NEAR = 0.6;

/** The body of the plates' enamel (the live game's, as the stakes' tags have it). */
const ENAMEL_BODY = 0x182320;
const KEYHOLE = 0x0b0907;
const UP: Vec3 = [0, 1, 0];

export type Gate = {
  area: number;
  /** The cell that owns the edge in the rules' loop, and the edge's side (0 away from the church, 1 +u, 2 toward it, 3 -u). */
  cell: number;
  side: 0 | 1 | 2 | 3;
  kind: "entrance" | "locked" | "shortcut";
  /** The tool that opens a lock (its index in the barred site's `locked`: 0 bolt cutters, 1 iron key), else -1. */
  tool: -1 | 0 | 1;
  /** The edge's middle, the unit vector along the wall (+u or +v), the unit normal out of the cell the gate is read from (for a lock, out of its own `layout.locked` cell) and the one a player comes to it from. */
  mid: Point;
  along: Point;
  out: Point;
  face: Point;
  /** The door bit the walk gives the gateway (`Doors.gates` for a lock, `Doors.done` for a shortcut); -1 for an open entrance. */
  bit: number;
  /** Whether it is the site's way in: the first main cell's side toward the church, open or locked. */
  entry: boolean;
};

const DU = [0, 1, 0, -1];
const DV = [1, 0, -1, 0];
const GATES = new WeakMap<World, Gate[]>();

/** Every gateway of the world as the rules make it (an entrance, a lock, a shortcut), in the order `walk.ts` lays them: areas, their cells, their sides; the locks and the shortcuts are the leaves, in the same order. */
export function gatesOf(world: World): Gate[] {
  const cached = GATES.get(world);
  if (cached !== undefined) return cached;
  const out: Gate[] = [];
  for (const area of world.areas) {
    const cells = area.layout.cells;
    const dirs: Point[] = [area.ahead, area.right, { x: -area.ahead.x, z: -area.ahead.z }, { x: -area.right.x, z: -area.right.z }];
    cells.forEach((c, ci) => {
      for (let s = 0; s < 4; s++) {
        const nb = cells.findIndex((o) => o.u === c.u + (DU[s] as number) && o.v === c.v + (DV[s] as number));
        if (nb >= 0 && nb < ci) continue;
        const kind = c.edges[s as 0 | 1 | 2 | 3];
        if (kind !== "entrance" && kind !== "locked" && kind !== "shortcut") continue;
        const e = edgeLine(area, ci, s as 0 | 1 | 2 | 3);
        const mid = { x: (e.a.x + e.b.x) / 2, z: (e.a.z + e.b.z) / 2 };
        const along = (s & 1) === 0 ? area.right : area.ahead;
        let bit = -1;
        let tool: -1 | 0 | 1 = -1;
        let outN: Point = { x: e.out.x, z: e.out.z };
        let matched = false;
        let face: Point = { x: e.out.x, z: e.out.z };
        if (kind === "shortcut") {
          bit = area.index;
          face = { x: -e.out.x, z: -e.out.z };
        } else if (kind === "locked") {
          bit = 0;
          area.layout.locked.forEach((l, k) => {
            if ((l.cell === ci && l.side === s) || (nb >= 0 && l.cell === nb && l.side === (s + 2) % 4)) {
              bit = k;
              matched = true;
              // The lock is read from its own cell (`progress.ts`): the player stands outside it (the entrance, or a lock whose far cell comes earlier on the way) or inside.
              outN = dirs[l.side] as Point;
              const far = cells.findIndex((o) => o.u === (cells[l.cell] as (typeof cells)[number]).u + (DU[l.side] as number) && o.v === (cells[l.cell] as (typeof cells)[number]).v + (DV[l.side] as number));
              const mine = area.layout.main.indexOf(l.cell), theirs = far < 0 ? -1 : area.layout.main.indexOf(far);
              const outside = far < 0 || (theirs >= 0 && theirs < mine);
              face = outside ? { x: outN.x, z: outN.z } : { x: -outN.x, z: -outN.z };
            }
          });
          if (!matched) throw new Error("gatesOf: the locked gateway of area " + area.index + " cell " + ci + " side " + s + " matches no lock of the rules' layout.locked");
          tool = bit === 0 ? 0 : 1;
        }
        out.push({ area: area.index, cell: ci, side: s as 0 | 1 | 2 | 3, kind, tool, mid, along: { x: along.x, z: along.z }, out: outN, face, bit, entry: ci === area.layout.main[0] && s === 2 });
      }
    });
  }
  GATES.set(world, out);
  return out;
}

const LEAVES = new WeakMap<World, Gate[]>();
/** The gates with a leaf (the locks and the shortcuts), in order: the index of a leaf is its place here. */
export function leavesOf(world: World): Gate[] {
  let l = LEAVES.get(world);
  if (l === undefined) {
    l = gatesOf(world).filter((g) => g.kind !== "entrance");
    LEAVES.set(world, l);
  }
  return l;
}

/** Whether a gateway's door bit is set: the bit of a lock in the gates' bits, of a shortcut in the done sites'. The one place the bits are read (`leafShut` and the per-frame lifts both go through it); the same test `walk.ts` makes for a solid. */
export function doorSet(kind: string, bit: number, gatesBits: number, doneBits: number): boolean {
  return (((kind === "locked" ? gatesBits : doneBits) >> bit) & 1) === 1;
}

/** Whether a leaf stands: its door is shut. */
export function leafShut(leaf: { kind: string; bit: number }, doors: Doors): boolean {
  return !doorSet(leaf.kind, leaf.bit, doors.gates, doors.done);
}

// ---- the leaf's motion ----

/** How far a leaf goes when open, signed (up is positive): a timber leaf (the shortcut's, the iron key's lock's) rises, an iron one (the bolt cutters' lock's) sinks, an open entrance has none. */
export function leafTravel(g: { kind: string; tool: number }): number {
  if (g.kind === "shortcut") return GATE.travel.timber;
  if (g.kind === "locked") return g.tool === 0 ? GATE.travel.iron : GATE.travel.timber;
  return 0;
}

/** A leaf's lift, metres up, `sinceOpen` seconds after its door was opened: smoothstep over 0.61 s. Negative, missing or not a number: shut. `Infinity`: open, no motion. */
export function leafLift(g: { kind: string; tool: number }, sinceOpen?: number): number {
  const travel = leafTravel(g);
  if (travel === 0 || sinceOpen === undefined || !(sinceOpen > 0)) return 0;
  const s = sinceOpen >= GATE.travel.seconds ? 1 : sinceOpen / GATE.travel.seconds;
  return travel * s * s * (3 - 2 * s);
}

/** The numbers of the frame, made once for a world: when each leaf's door was first seen set, its lift now, whether it changed this frame, and the leaves' own ends (for the nearness test). */
export type GateFrame = {
  readonly leaves: readonly Gate[];
  /** The second each leaf's bit was first seen set: NaN while it is not, `-Infinity` for one already set when the frame first saw the world or cleared for a near eye. */
  readonly first: Float64Array;
  readonly lift: Float64Array;
  readonly moved: Uint8Array;
  /** One flag: whether a frame has been seen. */
  readonly seen: Uint8Array;
  readonly ends: Float64Array;
};

export function makeGateFrame(world: World): GateFrame {
  const leaves = leavesOf(world);
  const n = leaves.length;
  const ends = new Float64Array(n * 4);
  leaves.forEach((g, i) => {
    ends[i * 4] = g.mid.x - g.along.x * GATE_HALF;
    ends[i * 4 + 1] = g.mid.z - g.along.z * GATE_HALF;
    ends[i * 4 + 2] = g.mid.x + g.along.x * GATE_HALF;
    ends[i * 4 + 3] = g.mid.z + g.along.z * GATE_HALF;
  });
  return { leaves, first: new Float64Array(n).fill(Number.NaN), lift: new Float64Array(n), moved: new Uint8Array(n), seen: new Uint8Array(1), ends };
}

/**
 * One frame of every leaf's lift, written into `f`: a leaf whose bit is set gets the second it was first seen set (a bit already set on the first frame ever seen, a rebuilt renderer's or a joined player's, is open with
 * no motion replayed); one whose bit is clear is shut. A walker's eye (`x`, `z`) within `LEAF_NEAR` of a leaf that is still moving clears it: a walker at a run (5.6 m/s) is 3.4 m on in the 0.61 s a leaf takes and
 * meets its slab in under 0.05 s from the nearest he can stand, so the leaf goes to its full travel at once (and stays) rather than let the eye into it. Returns how many leaves' lifts changed (`moved[i]` says which).
 * Allocates nothing.
 */
export function gateFrameInto(f: GateFrame, gatesBits: number, doneBits: number, seconds: number, x: number, z: number): number {
  const firstFrame = f.seen[0] === 0;
  f.seen[0] = 1;
  let count = 0;
  const near2 = LEAF_NEAR * LEAF_NEAR;
  for (let i = 0; i < f.leaves.length; i++) {
    const g = f.leaves[i] as Gate;
    const set = doorSet(g.kind, g.bit, gatesBits, doneBits);
    let since = -1;
    if (!set) f.first[i] = Number.NaN;
    else {
      if (Number.isNaN(f.first[i])) f.first[i] = firstFrame ? -Infinity : seconds;
      since = seconds - (f.first[i] as number);
      if (since < GATE.travel.seconds && f.first[i] !== -Infinity) {
        // the distance from the eye to the leaf's segment, squared
        const ax = f.ends[i * 4] as number, az = f.ends[i * 4 + 1] as number, bx = f.ends[i * 4 + 2] as number, bz = f.ends[i * 4 + 3] as number;
        const dx = bx - ax, dz = bz - az;
        let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = x - (ax + dx * t), ez = z - (az + dz * t);
        if (ex * ex + ez * ez <= near2) {
          f.first[i] = -Infinity;
          since = Infinity;
        }
      }
    }
    const lift = leafLift(g, since);
    if (lift !== f.lift[i]) {
      f.lift[i] = lift;
      f.moved[i] = 1;
      count++;
    } else f.moved[i] = 0;
  }
  return count;
}

// ---- footprints ----

/** The two posts of every gateway, as the footprints the eye's clearance is tested with; with `shut` also each leaf's body at its shut place (the furniture stands 0.135 m off the face at most). */
export function gateFootprints(world: World, shut = false): Footprint[] {
  const out: Footprint[] = [];
  for (const g of gatesOf(world)) {
    for (const e of [-1, 1]) {
      const d = e * (GATE_HALF + GATE.post.along / 2);
      out.push({ kind: "box", centre: { x: g.mid.x + g.along.x * d, z: g.mid.z + g.along.z * d }, along: g.along, halfAlong: GATE.post.along / 2, halfAcross: GATE.post.across / 2 });
    }
    if (shut && g.kind !== "entrance") out.push({ kind: "box", centre: g.mid, along: g.along, halfAlong: GATE_HALF, halfAcross: GATE.padlock.off + GATE.padlock.deep / 2 });
  }
  return out;
}

/** A leaf's body at its shut place: the gateway's width and the leaf's own thickness, the part of it the rules' solid segment holds. */
export function leafBody(g: Gate): Footprint {
  return { kind: "box", centre: g.mid, along: g.along, halfAlong: GATE_HALF, halfAcross: GATE.leaf.deep / 2 };
}

// ---- geometry ----

const axesOf = (g: Gate): [Vec3, Vec3, Vec3] => [[g.along.x, 0, g.along.z], UP, [-g.along.z, 0, g.along.x]];
const at = (g: Gate, along: number, y: number, across: number): Vec3 => [g.mid.x + g.along.x * along + -g.along.z * across, y, g.mid.z + g.along.z * along + g.along.x * across];
/** A distance toward `dir` (a unit vector across the gate), as a signed `across` of the gate's own axes. */
const sideOf = (g: Gate, dir: Point): number => (dir.x * -g.along.z + dir.z * g.along.x >= 0 ? 1 : -1);

/** One area's gateways as frames: posts with a band, a brace each side of the gap, a lintel, and a plaque body where the gate is a way in. */
export function frameGeometry(world: World, area: Area, tier: string): MeshArrays {
  const low = tier === "low";
  const night = nightFor(tier);
  const gains = siteGains(tier);
  const j = new Joinery(worldMapper, tier, night.church.lichenWear);
  const sides = low ? 4 : 6;
  const post = area.theme === "lodge" ? "block" : "timber";
  for (const g of gatesOf(world).filter((x) => x.area === area.index)) {
    const A = axesOf(g);
    for (const e of [-1, 1]) {
      const d = e * (GATE_HALF + GATE.post.along / 2);
      j.box(post, at(g, d, GATE.post.y, 0), A, [GATE.post.along, GATE.post.high, GATE.post.across], { bottom: false, gain: gains[post] });
      j.box("iron", at(g, d, GATE.band.y, 0), A, [GATE.band.along, GATE.band.high, GATE.band.across], { gain: gains.iron, colour: SITE_IRON });
      for (const s of [-1, 1]) j.rod("iron", at(g, e * GATE_HALF, GATE.brace.from, s * GATE.brace.off), at(g, e * GATE.brace.to, GATE.brace.top, s * GATE.brace.off), GATE.brace.r, GATE.brace.r, sides, { gain: gains.iron, colour: SITE_IRON });
    }
    j.box(post, at(g, 0, GATE.lintel.y, 0), A, [GATE.lintel.long, GATE.lintel.high, GATE.lintel.across], { gain: gains[post] });
    if (g.entry) {
      const s = sideOf(g, g.out);
      j.box("iron", at(g, 0, GATE.lintel.y, s * (GATE.lintel.across / 2 + GATE.plaque.body / 2)), A, [GATE.plaque.lintel, (GATE.plaque.lintel * namePlaque("x").h) / namePlaque("x").w, GATE.plaque.body], { gain: gains.iron, colour: ENAMEL_BODY });
    }
  }
  return j.mb.finish();
}

/** One piece of a leaf, by name, and the vertices it owns in the leaf's merged arrays (`from` the first, `count` how many). */
export type LeafPart = { name: "board" | "bar" | "rail" | "crossbar" | "link" | "padlock" | "lockplate" | "keyhole" | "plaque"; from: number; count: number };

/** One leaf, built at its shut place in world coordinates (the mesh is moved by its lift): boards and three cross rails; the lock's furniture on the face a player comes to; the plate's body. */
export function leafGeometry(g: Gate, tier: string): MeshArrays {
  return buildLeaf(g, tier).arrays;
}

/** A leaf's pieces by name with their vertex ranges in `leafGeometry`'s arrays (the same build): timber `board`s or iron `bar`s, three `rail`s, the shortcut's `crossbar`, the chain's `link`s and the `padlock`, or the `lockplate` and `keyhole`, and the `plaque`'s body. */
export function leafParts(g: Gate, tier: string): LeafPart[] {
  return buildLeaf(g, tier).parts;
}

function buildLeaf(g: Gate, tier: string): { arrays: MeshArrays; parts: LeafPart[] } {
  const low = tier === "low";
  const night = nightFor(tier);
  const gains = siteGains(tier);
  const copper = gains.iron * night.site.copper;
  const j = new Joinery(worldMapper, tier, night.church.lichenWear);
  const A = axesOf(g);
  const L = GATE.leaf;
  const iron = g.kind === "locked" && g.tool === 0;
  const face = sideOf(g, g.face);
  const boardKind = iron ? "iron" : "timber";
  const parts: LeafPart[] = [];
  let last = 0;
  const part = (name: LeafPart["name"]): void => {
    parts.push({ name, from: last, count: j.mb.vertices - last });
    last = j.mb.vertices;
  };
  for (let k = -(L.boards - 1) / 2; k <= (L.boards - 1) / 2; k++) {
    const w = iron ? L.iron : L.timber;
    if (iron) j.box("iron", at(g, k * L.step, L.high / 2, 0), A, [w, L.high, L.deep], { bottom: false, gain: gains.iron, colour: SITE_IRON });
    else j.box(boardKind, at(g, k * L.step, L.high / 2, 0), A, [w, L.high, L.deep], { bottom: false, gain: gains.timber });
    part(iron ? "bar" : "board");
  }
  for (const y of L.rails.ys) {
    j.box("iron", at(g, 0, y, 0), A, [L.rails.long, L.rails.high, L.rails.deep], { gain: gains.iron, colour: SITE_IRON });
    part("rail");
  }
  if (g.kind === "shortcut") {
    j.box("iron", at(g, 0, L.bar.y, 0), A, [L.bar.long, L.bar.high, L.bar.deep], { gain: gains.iron, colour: SITE_IRON });
    part("crossbar");
  }
  if (iron) {
    const C = GATE.chain;
    const sidesChain = low ? 4 : 6;
    for (let i = 0; i < C.links; i++) {
      const jj = (i - (C.links - 1) / 2) * 2;
      const x = jj * C.spacing, y = C.sag + C.bend * jj * jj;
      const slope = (2 * C.bend * jj * 2) / (2 * C.spacing);
      const norm = Math.hypot(1, slope);
      const dx = (C.half * 1) / norm, dy = (C.half * slope) / norm;
      const across = face * (C.off + (i % 2 === 0 ? C.stagger : -C.stagger));
      j.rod("iron", at(g, x - dx, y - dy, across), at(g, x + dx, y + dy, across), C.r, C.r, sidesChain, { gain: copper, colour: SITE_COPPER });
      part("link");
    }
    const P = GATE.padlock;
    j.box("iron", at(g, 0, P.y, face * P.off), A, [P.along, P.high, P.deep], { gain: gains.iron, colour: SITE_IRON });
    part("padlock");
  } else if (g.kind === "locked") {
    const K = GATE.lock;
    j.box("iron", at(g, 0, K.y, face * (L.deep / 2 + K.deep / 2)), A, [K.along, K.high, K.deep], { gain: gains.iron, colour: SITE_IRON });
    part("lockplate");
    const H = K.keyhole;
    j.box("iron", at(g, 0, H.y, face * (L.deep / 2 + K.deep + H.deep / 2)), A, [H.along, H.high, H.deep], { gain: gains.iron, colour: KEYHOLE, wear: 0 });
    part("keyhole");
  }
  const P = GATE.plaque;
  j.box("iron", at(g, 0, P.leafY, face * (L.deep / 2 + P.body / 2)), A, [P.leaf, (P.leaf * namePlaque("x").h) / namePlaque("x").w, P.body], { gain: gains.iron, colour: ENAMEL_BODY });
  part("plaque");
  return { arrays: j.mb.finish(), parts };
}

// ---- the plates ----

/** The six plates' words, in the order of the picture's rows: the three sites' names, then the tool names and the shortcut's. */
export const PLATE_WORDS: readonly string[] = [SITE_PLAQUES.mill, SITE_PLAQUES.well, SITE_PLAQUES.lodge, GATE_PLAQUES.bolt, GATE_PLAQUES.key, GATE_PLAQUES.shortcut];

export type Sign = {
  word: string;
  area: number;
  /** The leaf (an index of `leavesOf`) the plate moves with, or -1 on the lintel. */
  leaf: number;
  /** The face's centre in the plan, its height above the ground, size, and unit normal. */
  centre: Point;
  y: number;
  width: number;
  height: number;
  normal: Point;
};

/** The plates of a world: each way in's name on its lintel, each lock's tool and each shortcut's "CHURCH PATH" on its leaf. */
export function gatePlates(world: World): Sign[] {
  const out: Sign[] = [];
  const ratio = namePlaque("x").h / namePlaque("x").w;
  const leaves = leavesOf(world);
  const P = GATE.plaque;
  for (const g of gatesOf(world)) {
    const area = world.areas[g.area] as Area;
    if (g.entry) {
      const d = GATE.lintel.across / 2 + P.body + P.lift;
      out.push({ word: SITE_PLAQUES[area.theme], area: g.area, leaf: -1, centre: { x: g.mid.x + g.out.x * d, z: g.mid.z + g.out.z * d }, y: GATE.lintel.y, width: P.lintel, height: P.lintel * ratio, normal: { x: g.out.x, z: g.out.z } });
    }
    if (g.kind !== "entrance") {
      const d = GATE.leaf.deep / 2 + P.body + P.lift;
      const word = g.kind === "shortcut" ? GATE_PLAQUES.shortcut : g.tool === 0 ? GATE_PLAQUES.bolt : GATE_PLAQUES.key;
      out.push({ word, area: g.area, leaf: leaves.indexOf(g), centre: { x: g.mid.x + g.face.x * d, z: g.mid.z + g.face.z * d }, y: P.leafY, width: P.leaf, height: P.leaf * ratio, normal: { x: g.face.x, z: g.face.z } });
    }
  }
  return out;
}

export type PlateArrays = {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  /** Each vertex's height at the leaf's shut place; the leaf's plate is written as this plus the leaf's lift. */
  base: Float32Array;
  /** For each leaf of the world, the quad of this area's mesh that moves with it, or -1. */
  leafQuad: Int32Array;
};

const ROWS = PLATE_WORDS.length;
/** The plates' own height in texels (every plate is laid out the same: `namePlaque`), the texels of each row's edge repeated above and below it against a mip's bleed (four reach the third level), and a row's whole height. */
export const PLATE_TEXELS = namePlaque("x").h;
export const ROW_PAD = 4;
const ROW_STRIDE = PLATE_TEXELS + 2 * ROW_PAD;
/** The picture's height: the six rows, each with its padding. */
const ATLAS_TEXELS = ROWS * ROW_STRIDE;

/** One area's plates as quads (bottom left, bottom right, top right, top left, as a viewer in front sees them) on the picture of six rows. */
export function platesGeometry(world: World, area: Area): PlateArrays {
  const signs = gatePlates(world).filter((s) => s.area === area.index);
  const n = signs.length;
  const positions = new Float32Array(n * 12), normals = new Float32Array(n * 12), uvs = new Float32Array(n * 8), indices = new Uint32Array(n * 6), base = new Float32Array(n * 4);
  const leafQuad = new Int32Array(leavesOf(world).length).fill(-1);
  signs.forEach((s, q) => {
    // the viewer's right (the church frame's: for a face toward `forward` it is (-forward.z, forward.x))
    const rx = -s.normal.z, rz = s.normal.x;
    const hw = s.width / 2, hh = s.height / 2;
    const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as const;
    corners.forEach(([a, b], c) => {
      const y = GROUND_Y + s.y + b;
      positions.set([s.centre.x + rx * a, y, s.centre.z + rz * a], q * 12 + c * 3);
      normals.set([s.normal.x, 0, s.normal.z], q * 12 + c * 3);
      base[q * 4 + c] = y;
    });
    const row = PLATE_WORDS.indexOf(s.word);
    // the plate's own texels, half a texel in from its edge rows
    const v0 = (row * ROW_STRIDE + ROW_PAD + 0.5) / ATLAS_TEXELS, v1 = (row * ROW_STRIDE + ROW_PAD + PLATE_TEXELS - 0.5) / ATLAS_TEXELS;
    uvs.set([0, v1, 1, v1, 1, v0, 0, v0], q * 8);
    indices.set([0, 1, 2, 0, 2, 3].map((i) => i + q * 4), q * 6);
    if (s.leaf >= 0) leafQuad[s.leaf] = q;
  });
  return { positions, normals, uvs, indices, base, leafQuad };
}

/** A painted picture's pixels (`signPaint.ts`'s `Painted`, the same shape). */
export type Picture = { pixels: Uint8Array; width: number; height: number };

/** The six plates' pictures stacked, row after row, into one, each with `ROW_PAD` rows above and below it that repeat its first and last, so a mip never reads a neighbour's letters; null if any is missing (a page without a canvas). */
export function stackPlates(parts: readonly (Picture | null)[]): Picture | null {
  if (parts.some((p) => p === null)) return null;
  const ps = parts as Picture[];
  const width = ps[0]!.width;
  const height = ps.reduce((n, p) => n + p.height + 2 * ROW_PAD, 0);
  const pixels = new Uint8Array(width * height * 4);
  const rowBytes = width * 4;
  let y = 0;
  for (const p of ps) {
    for (let r = 0; r < p.height + 2 * ROW_PAD; r++) {
      const from = Math.min(p.height - 1, Math.max(0, r - ROW_PAD));
      pixels.set(p.pixels.subarray(from * rowBytes, (from + 1) * rowBytes), (y + r) * rowBytes);
    }
    y += p.height + 2 * ROW_PAD;
  }
  return { pixels, width, height };
}
