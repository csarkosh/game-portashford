/**
 * Who is seen in a car from outside: a soft figure in each seat someone holds, the driver's and the passengers', and no one in an empty
 * seat. Pure arithmetic over the car's record and its drawn matrix, so which seats show a figure is tested without a renderer;
 * `carParts.ts` makes the mesh and writes these matrices into its instances.
 *
 * - **A seat shows a figure while the car's record holds a player in it** (`Car.seats`, a player's id, 0 for none): from the moment a
 *   player takes it at the door to the moment they are put back on foot, which every peer reads from the same record. A parked car
 *   with no one in it shows no one.
 * - **The figure is a silhouette, not a character**: a seated torso, a neck and a head, lofted through a few ellipses in the seat's own
 *   frame (`FIGURE`), a mid-toned shirt, a lighter face, dark trousers and hair, and a faint dash glow while the car's lights are on. Behind the car's glass, which is the shops' glass where the frame behind it is kept
 *   (`carGlass.ts`), it reads as a person out of focus; the glass does the rest.
 * - **The model's axes** are the car's (`carPose.ts`): +x the nose, +y up, +z the car's left, which is the seats' negative `right`
 *   (`SEATS` in `sim/car/seats.ts`: seat 0 the driver's, front left). A figure stands at its seat's place on the wheels' plane and
 *   leans with the body on its springs: its matrix is the body's, moved to the seat.
 */
import type { CommandSpec } from "@csarkosh/engine/game/commands";
import { SEATS } from "../../sim/car/seats.js";

/** The seats a car has. */
export const SEAT_COUNT = 4;

/** Whether a car's record has anyone in it: the car whose glass shows a cabin with people in it (`carGlass.ts`). */
export function occupied(seats: readonly number[]): boolean {
  for (let s = 0; s < SEAT_COUNT; s++) if ((seats[s] ?? 0) !== 0) return true;
  return false;
}

/** The seats that show a figure, in seat order, written into `out` (emptied first): those the record holds a player in. Returns how many. */
export function ridersOf(seats: readonly number[], out: number[]): number {
  out.length = 0;
  for (let s = 0; s < SEAT_COUNT; s++) if ((seats[s] ?? 0) !== 0) out.push(s);
  return out.length;
}

/**
 * The console's `riders`, a development command for looking at a car with passengers on a page played alone: `riders n` (0 to 3) shows a
 * stand-in figure in the first `n` empty passenger seats of the car the local player drives, while they drive it. Drawn only: no seat of
 * the record is taken, nothing goes on the wire, and no other screen sees them. 0 (the default) shows only who is there.
 */
export const CAR_RIDERS = { standIns: 0 };
/** What a stand-in's seat holds as the drawing reads it: no player's id (those are positive). */
export const STAND_IN = -1;

/** `seats` with `standIns` of its empty passenger seats (front right, then the rear) held by a stand-in, written into `out`; only where a driver is in it. */
export function withStandIns(seats: readonly number[], standIns: number, out: number[]): void {
  let left = (seats[0] ?? 0) !== 0 ? Math.max(0, Math.min(SEAT_COUNT - 1, Math.floor(standIns))) : 0;
  for (let s = 0; s < SEAT_COUNT; s++) {
    const id = seats[s] ?? 0;
    if (id === 0 && s > 0 && left > 0) {
      out[s] = STAND_IN;
      left--;
    } else out[s] = id;
  }
}

export function ridersProblem(args: readonly string[]): string | null {
  return args.length === 1 && /^[0-3]$/.test(args[0] as string) ? null : "riders takes a number of passengers, 0 to 3";
}

/** `riders`: applied by the game's own half (`side.ts`); kept out of the address. */
export const RIDERS_COMMANDS: readonly CommandSpec[] = [
  { name: "riders", kind: "view", validate: (args) => ridersProblem(args), scriptValue: (args) => args.join(" "), defaultValue: "" },
];

/** A seat's place in the model's frame, metres: along the nose, and to the left (the seat's negative `right`). */
export function seatInModel(seat: number): { x: number; z: number } {
  const s = SEATS[seat] as { along: number; right: number };
  return { x: s.along, z: -s.right };
}

/** `body` (sixteen floats, column by column) moved to a seat's place in its own frame, written into `out` at `offset`. */
export function figureMatrix(body: Float32Array, seat: number, out: Float32Array, offset: number): void {
  const { x, z } = seatInModel(seat);
  for (let i = 0; i < 12; i++) out[offset + i] = body[i] as number;
  for (let r = 0; r < 3; r++) out[offset + 12 + r] = (body[12 + r] as number) + (body[r] as number) * x + (body[8 + r] as number) * z;
  out[offset + 15] = 1;
}

/** A drawn car as the figures read it: its body's matrix (with its lean) and its record's seats. */
export type RiddenCar = { readonly matrix: Float32Array; readonly seats: readonly number[] };

const SEATS_SHOWN: number[] = [];

/** Every drawn car's figures' matrices, written into `out` one after another: how many there are. `out` holds at most `out.length / 16`. */
export function placeRiders(cars: readonly RiddenCar[], out: Float32Array): number {
  const most = Math.floor(out.length / 16);
  let n = 0;
  for (const car of cars) {
    ridersOf(car.seats, SEATS_SHOWN);
    for (const seat of SEATS_SHOWN) {
      if (n >= most) return n;
      figureMatrix(car.matrix, seat, out, n * 16);
      n++;
    }
  }
  return n;
}

/**
 * The figure's shape in its seat's frame, metres (x toward the nose from the seat's place, y over the wheels' plane): a ring is an
 * ellipse at height `y`, centred `x` along, `w` across the car and `d` along it. The hips sit on the cushion, the back leans against
 * the seat's back (about 0.4 m behind the seat's place in the sedan), the shoulders come under the window's top and the head under the
 * roof's lining (1.31 m inside; the head's top is at 1.22 m).
 */
export const FIGURE = {
  torso: [
    { y: 0.44, x: -0.04, w: 0.3, d: 0.26 },
    { y: 0.58, x: -0.1, w: 0.34, d: 0.25 },
    { y: 0.78, x: -0.16, w: 0.38, d: 0.23 },
    { y: 0.92, x: -0.2, w: 0.42, d: 0.22 },
    { y: 0.99, x: -0.21, w: 0.36, d: 0.19 },
    { y: 1.02, x: -0.2, w: 0.16, d: 0.13 },
    { y: 1.05, x: -0.19, w: 0.1, d: 0.1 },
  ],
  /** The thighs, as one block along the cushion: from the hips to the knees, `w` across both legs, `h` thick. */
  lap: { x0: -0.06, x1: 0.36, y: 0.5, w: 0.34, h: 0.15 },
  head: { x: -0.17, y: 1.11, rx: 0.1, ry: 0.115, rz: 0.08 },
} as const;

/** Sides of a ring; rings of the head. */
const SIDES = 12;
const HEAD_RINGS = 8;

/**
 * The figure's colours, linear: a mid-toned shirt and a face lighter than the cabin's dark seats, and dark trousers and hair, so the soft
 * shape the glass gives it reads by its tones against the seat and the far window, as a dark figure on a dark seat does not.
 */
export const CLOTHES: readonly [number, number, number] = [0.2, 0.19, 0.18];
export const TROUSERS: readonly [number, number, number] = [0.05, 0.05, 0.06];
export const FACE: readonly [number, number, number] = [0.42, 0.29, 0.22];
export const HAIR: readonly [number, number, number] = [0.03, 0.025, 0.022];
/** The light a car's dash throws on whoever sits in it while its lights are on: a faint warm glow, added as the figure's own (linear). */
export const DASH_GLOW: readonly [number, number, number] = [0.05, 0.04, 0.03];

export type FigureGeometry = { positions: Float32Array; normals: Float32Array; colors: Float32Array; indices: Uint32Array };

/** The figure as one mesh in its seat's frame: the torso lofted through its rings, the lap as a rounded block, and the head as an ellipsoid. */
export function figureGeometry(): FigureGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const vertex = (p: readonly [number, number, number], n: readonly [number, number, number], c: readonly [number, number, number]): number => {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    pos.push(p[0], p[1], p[2]);
    nor.push(n[0] / l, n[1] / l, n[2] / l);
    col.push(c[0], c[1], c[2], 1);
    return pos.length / 3 - 1;
  };
  // Rings joined side to side; each ring is `SIDES` vertices, the first of each ring at `starts`.
  const join = (starts: readonly number[]): void => {
    for (let r = 0; r + 1 < starts.length; r++) {
      const a = starts[r] as number;
      const b = starts[r + 1] as number;
      for (let s = 0; s < SIDES; s++) {
        const t = (s + 1) % SIDES;
        idx.push(a + s, b + s, b + t, a + s, b + t, a + t);
      }
    }
  };
  const cap = (centre: number, ring: number, up: boolean): void => {
    for (let s = 0; s < SIDES; s++) {
      const t = (s + 1) % SIDES;
      if (up) idx.push(centre, ring + t, ring + s);
      else idx.push(centre, ring + s, ring + t);
    }
  };
  // The torso. A ring's angle runs from the nose (+x) toward the left (+z); its normal is the ellipse's own, tilted by the lean between rings.
  const torso = FIGURE.torso;
  const starts: number[] = [];
  for (const [i, r] of torso.entries()) {
    const lo = torso[Math.max(0, i - 1)] as (typeof torso)[number];
    const hi = torso[Math.min(torso.length - 1, i + 1)] as (typeof torso)[number];
    const lean = (hi.x - lo.x) / Math.max(1e-6, hi.y - lo.y);
    starts.push(pos.length / 3);
    for (let s = 0; s < SIDES; s++) {
      const a = (s / SIDES) * Math.PI * 2;
      const cx = Math.cos(a);
      const sz = Math.sin(a);
      const nx = cx / (r.d / 2);
      const nz = sz / (r.w / 2);
      vertex([r.x + (cx * r.d) / 2, r.y, (sz * r.w) / 2], [nx, -lean * nx * (r.d / 2), nz], CLOTHES);
    }
  }
  join(starts);
  const first = torso[0] as (typeof torso)[number];
  cap(vertex([first.x, first.y, 0], [0, -1, 0], CLOTHES), starts[0] as number, false);
  // The lap: a box along the cushion, its corners' normals pointed out of both faces so it shades round.
  const lap = FIGURE.lap;
  const box: [number, number, number][] = [];
  for (const x of [lap.x0, lap.x1]) for (const y of [lap.y - lap.h / 2, lap.y + lap.h / 2]) for (const z of [-lap.w / 2, lap.w / 2]) box.push([x, y, z]);
  const lapStart = pos.length / 3;
  const mx = (lap.x0 + lap.x1) / 2;
  for (const p of box) vertex(p, [(p[0] - mx) / (lap.x1 - lap.x0), (p[1] - lap.y) / lap.h, (p[2] / lap.w) * 2], TROUSERS);
  // The box's corners are numbered x * 4 + y * 2 + z; each face is a quad of four of them, wound outward.
  const faces: [number, number, number, number][] = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  for (const [a, b, c, d] of faces) idx.push(lapStart + a, lapStart + b, lapStart + c, lapStart + a, lapStart + c, lapStart + d);
  // The head: an ellipsoid of `HEAD_RINGS` rings between its poles.
  const h = FIGURE.head;
  const top = vertex([h.x, h.y + h.ry, 0], [0, 1, 0], HAIR);
  const rings: number[] = [];
  for (let k = 1; k < HEAD_RINGS; k++) {
    const phi = (k / HEAD_RINGS) * Math.PI;
    const sp = Math.sin(phi);
    const cp = Math.cos(phi);
    rings.push(pos.length / 3);
    for (let s = 0; s < SIDES; s++) {
      const a = (s / SIDES) * Math.PI * 2;
      const ex = Math.cos(a) * sp;
      const ez = Math.sin(a) * sp;
      // The face is the front of the head under the brow; the rest is hair.
      vertex([h.x + ex * h.rx, h.y + cp * h.ry, ez * h.rz], [ex / h.rx, cp / h.ry, ez / h.rz], ex > 0.3 && cp < 0.55 ? FACE : HAIR);
    }
  }
  const bottom = vertex([h.x, h.y - h.ry, 0], [0, -1, 0], FACE);
  cap(top, rings[0] as number, true);
  join(rings);
  cap(bottom, rings[rings.length - 1] as number, false);
  return { positions: new Float32Array(pos), normals: new Float32Array(nor), colors: new Float32Array(col), indices: new Uint32Array(idx) };
}
