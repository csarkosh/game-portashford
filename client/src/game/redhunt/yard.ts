/**
 * The churchyard inside the wall: what makes the safe ground a churchyard and not a fenced lawn. Round the belfry stand the ruins of the chapel it once rang over (a gable end with a lancet window behind it
 * and the stumps of the nave's walls), rings of graves between the three gateways (the live cemetery's headstone with its iron cross, stone crosses, broken stubs), a memorial cross on a stepped plinth, and
 * a timber lych-gate over each gateway. The worn tracks from each gate to the tower are kept clear, so the way to the phone is open.
 *
 * Pure. Laid with the church's joinery on the church's material (`churchParts.ts`). `yardSolids` gives what a walker is held out of (the walking rule's circles, `redWorld.ts`): only the walker comes here,
 * the hunt never does, so these are the scene's own and no part of the world's rules.
 */
import { hash01, type MeshArrays, type Vec3 } from "../town/meshBuilder.js";
import type { Point } from "../../wood/region.js";
import type { World } from "../../wood/world/types.js";
import { gateEnds, PILLAR } from "./church.js";
import { churchFrame } from "./churchFrame.js";
import { Joinery, worldMapper } from "./joinery.js";
import { nightFor } from "./night.js";
import { GROUND_Y } from "./redWorld.js";

/** A track from a gate to the tower is kept clear this far either side of its line, metres. */
export const TRACK_CLEAR = 1.9;
/** The rings the graves stand on, metres from the tower, and the distance between two on a ring. */
export const GRAVE_RINGS = [6.6, 8.7, 10.5] as const;
export const GRAVE_APART = 2.25;
/** The chapel's ruin in the church's frame: the gable's distance behind the tower, its half width, and how high its peak stands. */
export const CHAPEL = { back: 5.2, half: 3.1, front: 2.4, peak: 4.4, eave: 2.3 } as const;
const BLOCK = { long: 0.91, high: 0.36, deep: 0.41 } as const;
const UP: Vec3 = [0, 1, 0];

export type Grave = { x: number; z: number; /** unit, away from the tower */ nx: number; nz: number; kind: 0 | 1 | 2; a: number; b: number };
export type Stack = { x: number; z: number; /** unit, along the wall */ tx: number; tz: number; courses: number; a: number; /** the gable's lancet window: the courses left open, from and to */ open?: [number, number] };
export type Yard = { graves: Grave[]; stacks: Stack[]; memorial: Point };

/** How far `p` is from the nearest gate's track (the line from the tower through the gate), metres. */
function offTracks(world: World, p: Point): number {
  let best = Infinity;
  const px = p.x - world.tower.x, pz = p.z - world.tower.z;
  for (const g of world.gates) {
    const dx = g.at.x - world.tower.x, dz = g.at.z - world.tower.z, l = Math.hypot(dx, dz);
    const along = (px * dx + pz * dz) / l;
    best = Math.min(best, along < 0 ? Math.hypot(px, pz) : Math.abs((px * dz - pz * dx) / l));
  }
  return best;
}

const yards = new WeakMap<World, Yard>();

/** Where everything of the yard stands. */
export function yardOf(world: World): Yard {
  const known = yards.get(world);
  if (known !== undefined) return known;
  const f = churchFrame(world);
  const at = (x: number, z: number): Point => ({ x: f.origin.x + f.right.x * x + f.forward.x * z, z: f.origin.z + f.right.z * x + f.forward.z * z });
  const stacks: Stack[] = [];
  // The chapel: the gable end behind the tower, then the nave's two side walls coming forward past the belfry, broken where a track crosses.
  const wall = (x0: number, z0: number, x1: number, z1: number, height: (s: number, i: number) => number): void => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / BLOCK.long);
    const t = at(x1, z1), o = at(x0, z0);
    const tx = (t.x - o.x) / len, tz = (t.z - o.z) / len;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) / n;
      const p = at(x0 + (x1 - x0) * s, z0 + (z1 - z0) * s);
      const courses = Math.round(height(s, i) / BLOCK.high);
      if (courses < 1 || offTracks(world, p) < TRACK_CLEAR) continue;
      stacks.push({ x: p.x, z: p.z, tx, tz, courses, a: hash01(stacks.length, world.seed + 71) });
    }
  };
  const ragged = (i: number, salt: number): number => hash01(i, world.seed + salt);
  wall(-CHAPEL.half, -CHAPEL.back, CHAPEL.half, -CHAPEL.back, (s) => CHAPEL.eave + (CHAPEL.peak - CHAPEL.eave) * (1 - Math.abs(s * 2 - 1)));
  // The lancet window: the gable's middle stack stands open from a metre up to three.
  const middle = stacks[Math.floor(stacks.length / 2)];
  if (middle !== undefined && stacks.length % 2 === 1) middle.open = [3, 8];
  for (const side of [-1, 1]) wall(side * CHAPEL.half, -CHAPEL.back + 0.6, side * CHAPEL.half, CHAPEL.front, (s, i) => Math.max(0.36, (1 - s) * 2.2 * (0.45 + 0.75 * ragged(i, 73 + side))));
  const inChapel = (p: Point): boolean => {
    const dx = p.x - f.origin.x, dz = p.z - f.origin.z;
    const x = dx * f.right.x + dz * f.right.z, z = dx * f.forward.x + dz * f.forward.z;
    return Math.abs(x) < CHAPEL.half + 1 && z > -CHAPEL.back - 1 && z < CHAPEL.front + 1;
  };
  const graves: Grave[] = [];
  let memorial: Point | null = null;
  GRAVE_RINGS.forEach((r, ring) => {
    const n = Math.floor((2 * Math.PI * r) / GRAVE_APART);
    for (let i = 0; i < n; i++) {
      const k = ring * 100 + i;
      const a = ((i + 0.5 * (ring % 2) + 0.3 * (hash01(k, world.seed + 81) - 0.5)) / n) * Math.PI * 2;
      const rr = r + 0.5 * (hash01(k, world.seed + 82) - 0.5);
      const p = { x: world.tower.x + Math.cos(a) * rr, z: world.tower.z + Math.sin(a) * rr };
      if (offTracks(world, p) < TRACK_CLEAR || inChapel(p)) continue;
      // The first free place on the inner ring is the memorial's.
      if (ring === 0 && memorial === null) { memorial = p; continue; }
      const u = hash01(k, world.seed + 83);
      if (u < 0.1) continue;
      graves.push({ x: p.x, z: p.z, nx: Math.cos(a), nz: Math.sin(a), kind: u < 0.6 ? 0 : u < 0.84 ? 1 : 2, a: hash01(k, world.seed + 84), b: hash01(k, world.seed + 85) });
    }
  });
  const made = { graves, stacks, memorial: memorial ?? at(-4.6, 4.6) };
  yards.set(world, made);
  return made;
}

/** What a walker is held out of: a circle a grave, a wall stack and the memorial. */
export function yardSolids(world: World): { x: number; z: number; r: number }[] {
  const y = yardOf(world);
  return [
    ...y.graves.map((g) => ({ x: g.x, z: g.z, r: 0.3 })),
    ...y.stacks.map((s) => ({ x: s.x, z: s.z, r: 0.42 })),
    { x: y.memorial.x, z: y.memorial.z, r: 0.75 },
  ];
}

/** The yard's geometry, on the church's material. */
export function yardGeometry(world: World, tier: string): MeshArrays {
  const low = tier === "low";
  const j = new Joinery(worldMapper, tier, nightFor(tier).church.lichenWear);
  const y = yardOf(world);
  const lean = (t: Vec3, k: number): [Vec3, Vec3] => {
    const c = Math.cos(k), s = Math.sin(k);
    return [[t[0] * c, s, t[2] * c], [-t[0] * s, c, -t[2] * s]];
  };
  for (const g of y.graves) {
    const n: Vec3 = [g.nx, 0, g.nz], t: Vec3 = [-g.nz, 0, g.nx];
    const [along, up] = lean(t, g.a * 0.36 - 0.18);
    const p = (h: number, out = 0, side = 0): Vec3 => [g.x + up[0] * h + n[0] * out + along[0] * side, GROUND_Y + up[1] * h + along[1] * side, g.z + up[2] * h + n[2] * out + along[2] * side];
    if (g.kind === 0) {
      // The live cemetery's headstone: a mossy slab with a rounded top and an iron cross on its face.
      const tall = 0.95 + 0.4 * g.b;
      j.box("lichen", p(tall / 2 - 0.12), [along, up, n], [0.68, tall, 0.25], { bottom: false });
      j.oval("lichen", p(tall - 0.14), [along, up, n], [0.345, 0.33, 0.13], low ? 4 : 6, low ? 6 : 10);
      j.box("iron", p(tall - 0.3, 0.14), [along, up, n], [0.048, 0.42, 0.021]);
      j.box("iron", p(tall - 0.2, 0.14), [along, up, n], [0.27, 0.044, 0.021]);
    } else if (g.kind === 1) {
      // A stone cross on a plinth.
      const tall = 1.25 + 0.45 * g.b;
      j.box("block", p(0.14), [along, up, n], [0.62, 0.34, 0.5], { bottom: false });
      j.box("lichen", p(0.3 + tall / 2), [along, up, n], [0.2, tall, 0.17]);
      j.box("lichen", p(0.3 + tall * 0.72), [along, up, n], [0.72, 0.19, 0.17]);
    } else {
      // A stone broken off short, and the piece of it lying behind.
      j.box("lichen", p(0.2), [along, up, n], [0.62, 0.5 + 0.3 * g.b, 0.24], { bottom: false });
      j.box("block", [g.x - n[0] * 0.55, GROUND_Y + 0.08, g.z - n[2] * 0.55], [lean(t, 0.1)[0], n, cross3(lean(t, 0.1)[0], n)], [0.6, 0.22, 0.55]);
    }
  }
  for (const s of y.stacks) {
    const t: Vec3 = [s.tx, 0, s.tz], n: Vec3 = [-s.tz, 0, s.tx];
    for (let c = 0; c < s.courses; c++) {
      if (s.open !== undefined && c >= s.open[0] && c < s.open[1]) continue;
      const [along, up] = lean(t, (hash01(c, s.a * 9973) - 0.5) * 0.12);
      j.box(c % 2 === 1 ? "lichen" : "block", [s.x, GROUND_Y + c * BLOCK.high + BLOCK.high / 2 + 0.01, s.z], [along, up, n], [BLOCK.long + 0.03, BLOCK.high + 0.05, BLOCK.deep * (c === 0 ? 1.15 : 1)], { bottom: c > 0 });
    }
  }
  // The memorial: three steps, a tall cross.
  const m = y.memorial;
  const X: Vec3 = [1, 0, 0], Z: Vec3 = [0, 0, 1];
  [[1.5, 0.2], [1.1, 0.2], [0.7, 0.24]].forEach(([w, h], i) => j.box("block", [m.x, GROUND_Y + i * 0.2 + (h as number) / 2, m.z], [X, UP, Z], [w as number, h as number, w as number], { bottom: false }));
  j.box("lichen", [m.x, GROUND_Y + 0.64 + 1.25, m.z], [X, UP, Z], [0.26, 2.5, 0.22]);
  j.box("lichen", [m.x, GROUND_Y + 0.64 + 1.9, m.z], [X, UP, Z], [1.1, 0.24, 0.22]);
  // A lych-gate over each gateway: a beam between the pillars' caps, a king post and a shingled roof.
  for (const g of world.gates) {
    const [e0, e1] = gateEnds(world, g);
    const dx = e1.centre.x - e0.centre.x, dz = e1.centre.z - e0.centre.z, span = Math.hypot(dx, dz);
    const t: Vec3 = [dx / span, 0, dz / span], n: Vec3 = [-t[2], 0, t[0]];
    const cx = (e0.centre.x + e1.centre.x) / 2, cz = (e0.centre.z + e1.centre.z) / 2, top = PILLAR.height + PILLAR.cap.height;
    for (const off of [-0.34, 0.34]) j.box("timber", [cx + n[0] * off, GROUND_Y + top + 0.11, cz + n[2] * off], [t, UP, n], [span + 0.9, 0.22, 0.2]);
    j.box("timber", [cx, GROUND_Y + top + 0.22 + 0.4, cz], [t, UP, n], [0.18, 0.8, 0.18]);
    j.box("timber", [cx, GROUND_Y + top + 1.05, cz], [t, UP, n], [span + 1.3, 0.14, 0.14]);
    for (const side of [-1, 1]) {
      // A roof slope either side of the ridge, pitched across the gateway.
      const c = Math.cos(0.72), s = Math.sin(0.72);
      const down: Vec3 = [n[0] * side * c, -s, n[2] * side * c], face: Vec3 = [n[0] * side * s, c, n[2] * side * s];
      j.box("roof", [cx + down[0] * 0.62, GROUND_Y + top + 1.08 + down[1] * 0.62, cz + down[2] * 0.62], [t, face, down], [span + 1.5, 0.07, 1.3]);
    }
  }
  return j.mb.finish();
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
