import type { Point } from "../region.js";
import { D, segDist } from "./geom.js";
import { dist, KIND, stream } from "./rand.js";
import type { World } from "./types.js";
import {
  blocked,
  cellAt,
  constrain,
  inChurch,
  onGround,
  POLE_R,
  route,
  type Doors,
} from "./walk.js";

// A shadow that rises and pulls. `area` is the site whose cell it stands in, -1 anywhere else.
export type Shadow = Point & { pace: number; area: number };
// A Sexton walks after the player. `waiting`: no way leads to the player, or the church wall holds it.
export type Sexton = Point & { age: number; waiting: boolean };

// Where this departs from the live hunt (`hunt.ts`). The values here are tuned by play later.
//
// The three calibrations that are chosen on purpose:
//  - The pull (PULL, GRIP_DEATH): the live pull also drags the player toward the shadow. Here `tick` is given the player
//    to read, not to move, so the drag is missing behaviour, not a constant: a pull only counts toward the grip and
//    moves no one. From first reach to death is now TAKES_HOLD + GRIP_DEATH = 0.5 + 3.15 = 3.65 s.
//  - The hold (TAKES_HOLD, LET_GO_HAND): the live hand pulls the moment a shadow has a clear line. Here it takes hold
//    only of a player it has had within reach 0.5 s (corridors are narrow and a runner meets a shadow every few
//    metres), and lets go at twice the rate.
//  - The way home (HOME_STRETCH, HOME_CLEAR): the live hunt put the first hunter on the runner's line. Here no Sexton
//    appears within 7 m of the first 80 m of the player's way home (in a corridor a runner cannot go round one).
//
// Departures that are not marked where they stand, live against here:
//  - Crowd cap: `crowdLimit` 1038 against CROWD_LIMIT 240.
//  - Shadow spacing: 0.42 against APART 0.6.
//  - Shadow pace: ranks 0.51 +- 0.05, packs 0.41 +- 0.045, sites 0.37, against a uniform 0.4 to 0.6.
//  - Pull reach when already gripped (`escaping`): 2.38 against 1.94 only; there is no `escaping` state.
//  - Third Sexton: arrives with `age` -0.42 (a 0.42 s delay) against `age` 0, acting at once.
//  - Sexton separation: 6 for slot 0 and 7 otherwise against SEXTON_APART 7.
//  - Sexton retreat and respawn: a live Sexton over 12 m for 0.45 s leaves and respawns nearer; here none, and a stuck
//    or waiting Sexton holds its slot for the whole hunt.
//  - Sexton path: a straight line against a routed one, with detours and a ring round the church.
//  - Replenishing: none while `remaining` < 1.15 and a density check of 8 within 10 m, against no gates: shadows rise
//    right up to the end of the hunt.
//  - Tick order: ring, flank, replenish, drift, grasp, pursuers against drift, replenish, flank, grasp, pursuers.
// What is the same as live: SEXTON_PACE 2.06, SEXTON_REACH 1.29, SEXTON_LIMIT 3, FLANK_AFTER 0.85, FLANK_EVERY 2.05,
// FLANK_RETRY 0.24, the shadow's CLEAR 4.7, RISEN 0.72, the replenish gap max(1.5, 2.9 - 0.24 r), DRIFT_RANGE 28, and
// `Run`'s walk 2.85, sprint 5.6 and hold 0.83.

// Radii against walls, trunks and poles (the body's, and a shadow's).
const SEXTON_R = 0.29;
const SHADOW_R = 0.3;
// No shadow rises this near the player.
const CLEAR = 4.7;
// How near one shadow may rise to another.
const APART = 0.6;
// How long a shadow stands before it can pull.
const RISEN = 0.72;
// The reach of a pull, and how long a player is held before it is fatal.
const PULL = 1.94;
const GRIP_DEATH = 3.15;
// How long a shadow's hand has the player within reach before it takes hold, and how many times faster it lets go.
const TAKES_HOLD = 0.5;
const LET_GO_HAND = 2;
const LET_GO = 3.4;
// A Sexton's pace and the reach of its hand.
const SEXTON_PACE = 2.06;
const SEXTON_REACH = 1.29;
const SEXTON_LIMIT = 3;
// Shadows farther than this from the player stand where they are.
const DRIFT_RANGE = 28;
const CROWD_LIMIT = 240;
// A pursuer held off the church wall stands this far outside it.
const HOLD = 1e-3;
// A Sexton asks for a new route when the player has moved this far from where its last one ended, after this long,
// and (with no way) at this interval at the soonest.
const REPLAN_MOVE = 6;
const REPLAN_EVERY = 4;
const WAIT_EVERY = 3;
// The soonest a route that has run out or met a blocked leg is asked for again.
const REPLAN_SOON = 0.5;
// A waypoint this near is reached.
const ARRIVED = 0.12;
// How long a Sexton that cannot step straight toward the player follows a route instead.
const DETOUR = 1.5;
// Sextons come in at these times after the toll, and no nearer one another than this.
const FLANK_AFTER = 0.85;
const FLANK_EVERY = 2.05;
const FLANK_RETRY = 0.24;
const SEXTON_APART = 7;
// A Sexton goes round the church on a ring this far outside the wall.
const RING = 1;
// No Sexton appears within HOME_CLEAR of the first HOME_STRETCH metres of the player's way home.
const HOME_STRETCH = 80;
const HOME_CLEAR = 7;
// Directions tried in this order either side of the heading.
const FAN = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8];

// Thirty-two unit directions, the table's sixteen with one between each two neighbours (their sum, made unit by sqrt).
const RING_N = 32;
const RING_DIRS: Point[] = [];
for (let j = 0; j < RING_N; j++) {
  if (j % 2 === 0) RING_DIRS.push(D(j / 2));
  else {
    const p = D((j - 1) / 2),
      q = D((j + 1) / 2);
    const x = p.x + q.x,
      z = p.z + q.z;
    const len = Math.sqrt(x * x + z * z);
    RING_DIRS.push({ x: x / len, z: z / len });
  }
}

// The ring direction that points most nearly along (dx, dz).
function nearestRing(dx: number, dz: number): number {
  let best = 0,
    bestDot = -Infinity;
  for (let j = 0; j < RING_N; j++) {
    const d = RING_DIRS[j] as Point;
    const dot = d.x * dx + d.z * dz;
    if (dot > bestDot) {
      bestDot = dot;
      best = j;
    }
  }
  return best;
}

const ramp = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// The table direction nearest an angle in radians (0 along +z, then clockwise), by exact arithmetic.
function dirOfAngle(h: number): number {
  if (!Number.isFinite(h)) return 0;
  const turn = 6.283185307179586; // a whole turn, in radians
  const a = h - Math.floor(h / turn) * turn;
  return Math.floor(a / 0.39269908169872414 + 0.5) % 16;
}

// The table direction that points most nearly along (dx, dz).
function nearestDir(dx: number, dz: number): number {
  let best = 0,
    bestDot = -Infinity;
  for (let i = 0; i < 16; i++) {
    const d = D(i);
    const dot = d.x * dx + d.z * dz;
    if (dot > bestDot) {
      bestDot = dot;
      best = i;
    }
  }
  return best;
}

type Meta = { born: number; origin: Point; dwell: number };
type Nav = {
  way: Point[];
  at: number;
  end: Point;
  asked: number;
  none: boolean;
  keys: string;
  detourUntil: number;
};

export class Pursuit {
  crowd: Shadow[] = [];
  monsters: Sexton[] = [];
  pulling: Shadow | null = null;
  exposure = 0;
  // How many routes the Sextons have asked for since the hunt began.
  asks = 0;
  private readonly rng: () => number;
  private readonly metas = new WeakMap<Shadow, Meta>();
  private readonly navs = new WeakMap<Sexton, Nav>();
  private running = false;
  private since = 0; // seconds since the hunt began
  private repairs = 0;
  private dir = 0; // the table direction the player is heading in
  private last: Point | null = null;
  private lastWave = 0;
  private nextFlank = 0;
  // The player cannot be reached from the town: nothing rises where the town could not reach it either.
  private sealed = false;
  // The way the player would take home when the hunt began.
  private home: Point[] = [];
  private homeFrom: Point = { x: 0, z: 0 };

  constructor(
    private readonly world: World,
    seed: number,
    salt = 0,
  ) {
    this.rng = stream(seed, KIND.pursuit, salt);
  }

  // The hunt begins: shadows rise round the player, the church and the sites, and the first Sexton comes.
  start(player: Point, heading: number, repairs: number, doors: Doors): void {
    this.clear();
    this.running = true;
    this.since = 0;
    this.lastWave = 0;
    this.repairs = repairs;
    this.dir = dirOfAngle(heading);
    this.last = { x: player.x, z: player.z };
    this.sealed =
      !inChurch(this.world, player) &&
      !this.reaches(doors, player, this.world.tower);
    this.homeFrom = { x: player.x, z: player.z };
    this.home = inChurch(this.world, player)
      ? []
      : route(this.world, doors, player, this.world.tower);
    this.populate(player, doors);
    this.spawn(player, doors);
    this.nextFlank = FLANK_AFTER;
  }

  // The hunt is over: nobody is left.
  clear(): void {
    this.crowd = [];
    this.monsters = [];
    this.pulling = null;
    this.exposure = 0;
    this.asks = 0;
    this.running = false;
  }

  tick(player: Point, doors: Doors, dt: number): "none" | "caught" {
    this.since += dt;
    const safe = inChurch(this.world, player);
    if (this.last) {
      const dx = player.x - this.last.x,
        dz = player.z - this.last.z;
      if (dx * dx + dz * dz > 1e-4) {
        this.dir = nearestDir(dx, dz);
        this.last = { x: player.x, z: player.z };
      }
    }
    this.drift(player, doors, dt);
    if (this.running) {
      this.replenish(player, doors);
      this.flank(player, doors);
    }
    let caught = this.grasp(player, doors, dt, safe);
    for (const m of this.monsters)
      if (this.pursue(m, player, doors, dt, safe)) caught = true;
    return caught ? "caught" : "none";
  }

  // Whether a body of radius r can stand at p: on the ground, outside the church, clear of every trunk and pole by its
  // own distance, and with no wall or shut gateway within r (probed in sixteen directions). Nothing here leans on
  // `constrain`.
  private free(p: Point, r: number, doors: Doors): boolean {
    const world = this.world;
    if (inChurch(world, p) || !onGround(world, p, r)) return false;
    for (const t of world.trees) {
      const reach = t.r + r;
      if (
        Math.abs(t.x - p.x) < reach &&
        Math.abs(t.z - p.z) < reach &&
        dist(t, p) < reach
      )
        return false;
    }
    const pole = POLE_R + r;
    for (const line of world.poles)
      for (const q of line)
        if (
          Math.abs(q.x - p.x) < pole &&
          Math.abs(q.z - p.z) < pole &&
          dist(q, p) < pole
        )
          return false;
    for (let i = 0; i < 16; i++) {
      const d = D(i);
      if (
        blocked(world, doors, p, {
          x: p.x + d.x * (r + 0.02),
          z: p.z + d.z * (r + 0.02),
        })
      )
        return false;
    }
    return true;
  }

  // Whether a way leads from one point to another with every leg clear of walls and shut gates.
  private reaches(doors: Doors, from: Point, to: Point): boolean {
    return this.open(doors, from, route(this.world, doors, from, to));
  }

  // Whether a route is there and no leg of it is blocked.
  private open(doors: Doors, from: Point, way: Point[]): boolean {
    if (way.length === 0) return false;
    let at = from;
    for (const w of way) {
      if (blocked(this.world, doors, at, w)) return false;
      at = w;
    }
    return true;
  }

  // Moves `o` to (wx, wz) or the nearest it may go: never into the church, never across a wall, never off the ground.
  private move(
    o: Point,
    wx: number,
    wz: number,
    r: number,
    doors: Doors,
  ): boolean {
    return (
      this.step(o, wx, wz, r, doors) ||
      this.step(o, wx, o.z, r, doors) ||
      this.step(o, o.x, wz, r, doors)
    );
  }

  private step(
    o: Point,
    wx: number,
    wz: number,
    r: number,
    doors: Doors,
  ): boolean {
    if (wx === o.x && wz === o.z) return false;
    const world = this.world;
    let want: Point = { x: wx, z: wz };
    if (inChurch(world, want)) want = this.held(want);
    const p = constrain(world, doors, want, o, r);
    if (p.x === o.x && p.z === o.z) return false;
    if (inChurch(world, p) || !onGround(world, p, r)) return false;
    if (!inChurch(world, o) && segDist(world.tower, o, p) < world.wall)
      return false;
    if (blocked(world, doors, o, p)) return false;
    o.x = p.x;
    o.z = p.z;
    return true;
  }

  // The point on the church wall's outside nearest p.
  private held(p: Point): Point {
    const t = this.world.tower;
    const d = dist(p, t);
    const reach = this.world.wall + HOLD;
    if (d < 1e-6) return { x: t.x, z: t.z - reach };
    const k = reach / d;
    return { x: t.x + (p.x - t.x) * k, z: t.z + (p.z - t.z) * k };
  }

  // A shadow rises at `at` when that is ground it may stand on, outside the wall, clear of the player and of others.
  private rise(at: Point, pace: number, player: Point, doors: Doors): boolean {
    const world = this.world;
    if (this.crowd.length >= CROWD_LIMIT) return false;
    if (dist(at, player) < CLEAR || dist(at, world.tower) < world.wall + 0.6)
      return false;
    // the crowd check is cheap and `free` is not: the same candidates are accepted, in the same order
    for (const s of this.crowd) {
      const dx = at.x - s.x,
        dz = at.z - s.z;
      if (
        Math.abs(dx) < APART &&
        Math.abs(dz) < APART &&
        dx * dx + dz * dz < APART * APART
      )
        return false;
    }
    if (!this.free(at, SHADOW_R, doors)) return false;
    if (this.sealed && !this.reaches(doors, at, world.tower)) return false;
    const shadow: Shadow = {
      x: at.x,
      z: at.z,
      pace,
      area: cellAt(world, at)?.area ?? -1,
    };
    this.metas.set(shadow, {
      born: this.since,
      origin: { x: at.x, z: at.z },
      dwell: 0,
    });
    this.crowd.push(shadow);
    return true;
  }

  private populate(player: Point, doors: Doors): void {
    const world = this.world,
      rng = this.rng,
      t = world.tower;
    const tier = this.repairs;
    // Round the player, more of them ahead.
    let want = 14 + 10 * tier;
    for (let n = 0; n < want * 60 && want > 0; n++) {
      const idx =
        n % 2 === 0
          ? this.dir + Math.floor(rng() * 7) - 3
          : Math.floor(rng() * 16);
      const range = CLEAR + 0.3 + rng() * 25;
      const side = (rng() - 0.5) * 3;
      const f = D(idx),
        s = D(idx + 4);
      const at = {
        x: player.x + f.x * range + s.x * side,
        z: player.z + f.z * range + s.z * side,
      };
      if (this.rise(at, 0.4 + 0.2 * rng(), player, doors)) want--;
    }
    // In rings round the church.
    want = 10 + 6 * tier;
    for (let n = 0; n < want * 60 && want > 0; n++) {
      const f = D(Math.floor(rng() * 16));
      const range = world.wall + 2 + rng() * 34;
      const at = {
        x: t.x + f.x * range + (rng() - 0.5) * 2,
        z: t.z + f.z * range + (rng() - 0.5) * 2,
      };
      if (this.rise(at, 0.4 + 0.2 * rng(), player, doors)) want--;
    }
    // In the cells of every site.
    for (const area of world.areas) {
      const cells = area.layout.cells;
      want = 2 + tier;
      for (let n = 0; n < want * 30 && want > 0; n++) {
        const c = cells[
          Math.floor(rng() * cells.length)
        ] as (typeof cells)[number];
        const across = (c.u + (rng() - 0.5) * 0.8) * area.cell,
          along = (c.v + 0.1 + rng() * 0.8) * area.cell;
        const at = {
          x: area.origin.x + area.right.x * across + area.ahead.x * along,
          z: area.origin.z + area.right.z * across + area.ahead.z * along,
        };
        if (this.rise(at, 0.4 + 0.2 * rng(), player, doors)) want--;
      }
    }
  }

  // Fresh shadows rise across the player's way, a little more often as the line is mended.
  private replenish(player: Point, doors: Doors): void {
    const gap = Math.max(1.5, 2.9 - 0.24 * this.repairs);
    if (this.since - this.lastWave < gap || this.crowd.length >= CROWD_LIMIT)
      return;
    this.lastWave = this.since;
    const rng = this.rng;
    const side = rng() < 0.5 ? 1 : -1;
    for (const [range, width] of [
      [8.5, 7 + this.repairs],
      [7.1, 4 + Math.min(this.repairs, 2)],
    ] as const) {
      let want = width;
      for (let n = 0; n < width * 12 && want > 0; n++) {
        const idx = this.dir + (FAN[n % FAN.length] as number) * side;
        const f = D(idx),
          s = D(idx + 4);
        const across = (rng() - 0.5) * 6;
        const at = {
          x: player.x + f.x * range + s.x * across,
          z: player.z + f.z * range + s.z * across,
        };
        if (this.rise(at, 0.4 + 0.2 * rng(), player, doors)) want--;
      }
    }
  }

  // Shadows draw in toward the player, held back toward where they rose so they do not knot.
  private drift(player: Point, doors: Doors, dt: number): void {
    for (const s of this.crowd) {
      const meta = this.metas.get(s);
      const born = meta ? meta.born : -Infinity;
      const origin = meta ? meta.origin : s;
      const dx = player.x - s.x,
        dz = player.z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > DRIFT_RANGE * DRIFT_RANGE || d2 <= 1.21) continue;
      const d = Math.sqrt(d2);
      const pull =
        (s.pace * ramp(0.35, 1.15, this.since - born) * ramp(1.1, 2.25, d)) / d;
      const mx = dx * pull + 0.14 * (origin.x - s.x),
        mz = dz * pull + 0.14 * (origin.z - s.z);
      if (this.move(s, s.x + dt * mx, s.z + dt * mz, SHADOW_R, doors))
        s.area = cellAt(this.world, s)?.area ?? -1;
    }
  }

  // The nearest shadow with a clear line to the player holds them; held long enough, it is fatal.
  private grasp(
    player: Point,
    doors: Doors,
    dt: number,
    safe: boolean,
  ): boolean {
    if (safe) {
      this.pulling = null;
      this.exposure = 0;
      return false;
    }
    // A hand takes hold only of a player who stays within its reach for a moment: a sprint tears past.
    let nearest: Shadow | null = null,
      range = PULL;
    for (const s of this.crowd) {
      let meta = this.metas.get(s);
      if (!meta) {
        meta = { born: -Infinity, origin: s, dwell: 0 };
        this.metas.set(s, meta);
      }
      let near = false;
      if (
        this.since - meta.born >= RISEN &&
        Math.abs(s.x - player.x) < PULL &&
        Math.abs(s.z - player.z) < PULL
      ) {
        const d = dist(s, player);
        if (d < PULL && !blocked(this.world, doors, s, player)) {
          near = true;
          if (meta.dwell >= TAKES_HOLD && d < range) {
            range = d;
            nearest = s;
          }
        }
      }
      meta.dwell = near
        ? meta.dwell + dt
        : Math.max(0, meta.dwell - dt * LET_GO_HAND);
    }
    this.pulling = nearest;
    this.exposure = nearest
      ? Math.min(GRIP_DEATH, this.exposure + dt)
      : Math.max(0, this.exposure - dt * LET_GO);
    return nearest !== null && this.exposure >= GRIP_DEATH;
  }

  // Sextons come in after the first, one by one, from where the player is heading.
  private flank(player: Point, doors: Doors): void {
    if (this.monsters.length >= SEXTON_LIMIT || this.since < this.nextFlank)
      return;
    this.nextFlank =
      this.since + (this.spawn(player, doors) ? FLANK_EVERY : FLANK_RETRY);
  }

  // Whether a point lies on the first stretch of the player's way to the church.
  private onHomeWay(p: Point): boolean {
    let at = this.homeFrom,
      left = HOME_STRETCH;
    for (const w of this.home) {
      if (segDist(p, at, w) < HOME_CLEAR) return true;
      left -= dist(at, w);
      if (left <= 0) break;
      at = w;
    }
    return false;
  }

  // A Sexton appears 8 m or more from the player, on ground the town can reach.
  private spawn(player: Point, doors: Doors): boolean {
    const world = this.world;
    const side = this.rng() < 0.5 ? 1 : -1;
    const first = this.monsters.length === 0;
    const ranges = first
      ? [12, 9.5, 8, 14, 17, 21, 27, 34, 45]
      : [9.5, 8, 12, 15, 19, 25, 34, 45];
    // The way home is not where a Sexton appears, unless nowhere else will do. The cheap tests come before `free`, and a
    // candidate's `free` is asked once for both passes.
    const freed: (boolean | undefined)[] = [];
    for (const pass of [0, 1])
      for (let ri = 0; ri < ranges.length; ri++)
        for (let fi = 0; fi < FAN.length; fi++) {
          const range = ranges[ri] as number;
          const f = D(this.dir + (FAN[fi] as number) * side);
          const at = { x: player.x + f.x * range, z: player.z + f.z * range };
          if (dist(at, world.tower) < world.wall + 1.5) continue;
          if (this.monsters.some((m) => dist(m, at) < SEXTON_APART)) continue;
          if (pass === 0 && this.onHomeWay(at)) continue;
          const key = ri * FAN.length + fi;
          let ok = freed[key];
          if (ok === undefined) ok = freed[key] = this.free(at, 0.6, doors);
          if (!ok) continue;
          if (!this.reaches(doors, at, world.tower)) continue;
          const m: Sexton = { x: at.x, z: at.z, age: 0, waiting: false };
          this.navs.set(m, {
            way: [],
            at: 0,
            end: at,
            asked: -Infinity,
            none: false,
            keys: "",
            detourUntil: -Infinity,
          });
          this.monsters.push(m);
          return true;
        }
    return false;
  }

  // One Sexton's tick; true when it has the player.
  private pursue(
    m: Sexton,
    player: Point,
    doors: Doors,
    dt: number,
    safe: boolean,
  ): boolean {
    const world = this.world;
    m.age += dt;
    let nav = this.navs.get(m);
    if (!nav) {
      nav = {
        way: [],
        at: 0,
        end: m,
        asked: -Infinity,
        none: false,
        keys: "",
        detourUntil: -Infinity,
      };
      this.navs.set(m, nav);
    }
    // A player inside the wall is watched from the wall.
    const goal = safe ? this.held(player) : player;
    const pace = SEXTON_PACE * dt;
    m.waiting = false;
    if (safe && dist(m, goal) < 0.5) m.waiting = true;
    else if (
      !blocked(world, doors, m, goal) &&
      segDist(world.tower, m, goal) >= world.wall &&
      this.since > nav.detourUntil
    ) {
      nav.way = [];
      const d = dist(m, goal);
      if (d > 1e-6) {
        const k = Math.min(pace, d) / d;
        const moved = this.move(
          m,
          m.x + (goal.x - m.x) * k,
          m.z + (goal.z - m.z) * k,
          SEXTON_R,
          doors,
        );
        if (!moved && d > 0.3) {
          nav.detourUntil = this.since + DETOUR;
          nav.asked = -Infinity;
        }
      }
    } else this.follow(m, nav, goal, doors, pace);
    return (
      !safe &&
      dist(m, player) < SEXTON_REACH &&
      !blocked(world, doors, m, player)
    );
  }

  // The route with its churchyard stretch replaced by a walk round the outside of the wall. Everything up to the last
  // leg that would cross the wall goes: from the open ground round the church, the way round starts where the Sexton
  // stands. A route that crosses the wall from farther out has each such leg walked round the wall instead.
  private aroundChurch(from: Point, way: Point[]): Point[] {
    const t = this.world.tower,
      open = this.world.glade - 1;
    let last = -1,
      at = from;
    way.forEach((w, i) => {
      if (segDist(t, at, w) < this.world.wall) last = i;
      at = w;
    });
    if (last < 0) return way;
    const end = way[last] as Point;
    if (dist(from, t) <= open && dist(end, t) <= open) {
      const out = this.arc(from, end);
      if (dist(end, t) >= this.world.wall + RING) out.push(end);
      return out.concat(way.slice(last + 1));
    }
    const out: Point[] = [];
    at = from;
    for (const w of way) {
      if (segDist(t, at, w) < this.world.wall) out.push(...this.arc(at, w));
      if (dist(w, t) >= this.world.wall + RING) out.push(w);
      at = w;
    }
    return out;
  }

  // Points along the ring just outside the wall, the short way round (the fewer steps of the ring), from the ring
  // direction nearest `a` to the one nearest `b`. The ring's directions come from the table, with one between each
  // two neighbours, so no angle is ever computed.
  private arc(a: Point, b: Point): Point[] {
    const t = this.world.tower,
      ring = this.world.wall + RING;
    const ia = nearestRing(a.x - t.x, a.z - t.z),
      ib = nearestRing(b.x - t.x, b.z - t.z);
    const fwd = (((ib - ia) % RING_N) + RING_N) % RING_N;
    const back = RING_N - fwd;
    const step = fwd <= back ? 1 : RING_N - 1;
    const n = fwd <= back ? fwd : back;
    const out: Point[] = [];
    for (let k = 0, j = ia; k <= n; k++, j = (j + step) % RING_N) {
      const d = RING_DIRS[j] as Point;
      out.push({ x: t.x + d.x * ring, z: t.z + d.z * ring });
    }
    return out;
  }

  // Walk the route to the goal, asking for a new one only when the old has stopped serving.
  private follow(
    m: Sexton,
    nav: Nav,
    goal: Point,
    doors: Doors,
    pace: number,
  ): void {
    const world = this.world;
    const keys = doors.gates + ":" + doors.done;
    const waited = this.since - nav.asked;
    const spent = nav.at >= nav.way.length;
    let ask = nav.keys !== keys || dist(goal, nav.end) > REPLAN_MOVE;
    if (!ask) {
      if (nav.none) ask = waited > WAIT_EVERY;
      else if (spent) ask = waited > REPLAN_SOON;
      else
        ask =
          waited > REPLAN_EVERY ||
          (waited > REPLAN_SOON &&
            blocked(world, doors, m, nav.way[nav.at] as Point));
    }
    if (ask) {
      this.asks++;
      nav.way = this.aroundChurch(m, route(world, doors, m, goal));
      nav.at = 0;
      nav.end = { x: goal.x, z: goal.z };
      nav.asked = this.since;
      nav.keys = keys;
      // A route with a leg that a wall or shut gate blocks is no way at all.
      nav.none = !this.open(doors, m, nav.way);
    }
    if (nav.none) {
      // No way leads there: wait at the nearest point that can be reached, watching.
      m.waiting = true;
      const d = dist(m, goal);
      if (d > 1e-6) {
        const k = Math.min(pace, d) / d;
        this.move(
          m,
          m.x + (goal.x - m.x) * k,
          m.z + (goal.z - m.z) * k,
          SEXTON_R,
          doors,
        );
      }
      return;
    }
    let left = pace;
    while (left > 1e-9 && nav.at < nav.way.length) {
      const w = nav.way[nav.at] as Point;
      const d = dist(m, w);
      if (d <= ARRIVED || d <= left) {
        if (d > 1e-9 && !this.move(m, w.x, w.z, SEXTON_R, doors)) return;
        left -= d;
        nav.at++;
        continue;
      }
      const k = left / d;
      this.move(
        m,
        m.x + (w.x - m.x) * k,
        m.z + (w.z - m.z) * k,
        SEXTON_R,
        doors,
      );
      return;
    }
  }
}
