import { EXPEDITION_GEN } from "./expedition.js";
import { frontShare, sextonCount, shadowCount } from "./threats.js";
import type { Point } from "../region.js";
import { cellDist, D, segDist } from "./geom.js";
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
import { BODY_R, SPRINT_SPEED, stepTo, type StepInput } from "./step.js";

// A shadow that rises and pulls. `area` is the site whose cell it stands in, -1 anywhere else.
export type Shadow = Point & { pace: number; area: number; solid?: boolean };

// Terrain, grip and bodies are resolved in the same order by both walkers.
// Small steps keep a long frame from tunnelling through a row. Project the
// inward component out of the step, leaving the player's tangential movement.
export function crowdStep(world: World, doors: Doors, pos: Point, input: StepInput, dt: number,
  hand?: { at: Point; exposure: number } | null, crowd: readonly Shadow[] = []): Point {
  const pieces = Math.max(1, -Math.floor(-dt * SPRINT_SPEED / 0.14)), delta = dt / pieces;
  let p = pos;
  const clearance = 0.82 - 0.19 * gripOf(hand?.exposure ?? 0);
  for (let k = 0; k < pieces; k++) {
    const from = hand ? constrain(world, doors, dragged(p,hand.at,hand.exposure,delta),p,BODY_R) : p;
    let q = constrain(world,doors,stepTo(from,input,delta),from,BODY_R);
    if (!inChurch(world,q)) {
      for (let pass=0;pass<3;pass++) {
        let touched=false;
        for (const s of crowd) {
          if (s.solid === false || Math.abs(q.x-s.x)>=clearance || Math.abs(q.z-s.z)>=clearance) continue;
          const d=dist(q,s);
          if (d>=clearance || blocked(world,doors,p,s)) continue;
          const radial = d < 1e-6 ? p : q, length = dist(radial,s) || 1;
          const target = {x:s.x+(radial.x-s.x)*clearance/length, z:s.z+(radial.z-s.z)*clearance/length};
          q=constrain(world,doors,target,p,BODY_R);
          touched=true;
        }
        if(!touched) break;
      }
    }
    p=q;
  }
  return p;
}
// A Sexton walks after the player. `waiting`: no way leads to the player, or the church wall holds it.
export type Sexton = Point & { age: number; waiting: boolean; rising?: boolean };

// Where this departs from the live hunt (`hunt.ts`). The values here are tuned by play later.
//
// The three calibrations that are chosen on purpose:
//  - The pull (PULL, GRIP_DEATH): the live pull drags the player toward the shadow, and so does this one, but `tick` is
//    given the player to read, not to move: whoever moves the body (`Run.move`, the shell's walking rule) takes the drag
//    from `dragged`, before the body's own step. From first reach to death is TAKES_HOLD + GRIP_DEATH = 0.42 + 3.15 =
//    3.57 s, and the drag begins as the hand takes hold (the live game's begins 0.48 s after first reach).
//  - The hold (TAKES_HOLD, LET_GO_HAND): the live hand pulls the moment a shadow has a clear line. Here it takes hold
//    only of a player it has had within reach 0.42 s (corridors are narrow and a runner meets a shadow every few
//    metres), and lets go at twice the rate.
//  - The way home (HOME_STRETCH, HOME_CLEAR): the live hunt put the first hunter on the runner's line. Here no Sexton
//    appears within 7 m of the first 80 m of the player's way home (in a corridor a runner cannot go round one), and
//    further off the further along it is (HOME_MARGIN).
//
// Departures that are not marked where they stand, live against here:
//  - Where the crowd stands: as live, in ranks, wings, lanes, packs and waves, on the paths and among the trees beside
//    them. The live rings of packs lie round the tower and cover the whole wood; this wood is far larger, so the packs
//    are laid at the same number to the square metre wherever the player comes (PACK_CELL, PACK_REACH). The ranks cross
//    the player's way home, which winds, where the live ones cross the straight line to the target.
//  - Crowd cap: `crowdLimit` 1038 against CROWD_LIMIT 1320, for the packs of a longer run.
//  - Risen shadows block the player. Banks leave a winding passage towards a reachable gate.
//  - Third Sexton: arrives with `age` -0.42 (a 0.42 s delay) against `age` 0, acting at once.
//  - Sexton separation: 6 for slot 0 and 7 otherwise against SEXTON_APART 7.
//  - Sexton retreat and respawn: a live Sexton over 12 m for 0.45 s leaves and respawns nearer; here none, and a stuck
//    or waiting Sexton holds its slot for the whole hunt.
//  - Sexton path: a straight line against a routed one, with detours and a ring round the church.
//  - Replenishing: none while `remaining` < 1.15, against no such gate: shadows rise right up to the end of the hunt.
//  - Tick order: ring, flank, replenish, drift, grasp, pursuers against drift, replenish, flank, grasp, pursuers.
// What is the same as live: SEXTON_PACE 2.06, SEXTON_REACH 1.29, FLANK_AFTER 0.85, FLANK_EVERY 2.05,
// FLANK_RETRY 0.24, the shadow's CLEAR 4.7, RISEN 0.72, the replenish gap max(1.5, 2.9 - 0.24 r), DRIFT_RANGE 28, and
// `Run`'s walk 2.85, sprint 5.6 and hold 0.83.

// Radii against walls, trunks and poles (the body's, and a shadow's).
const SEXTON_R = 0.29;
const SHADOW_R = 0.3;
// No shadow rises this near the player.
const CLEAR = 4.7;
// How near one shadow may rise to another.
const APART = 0.42;
// How long a shadow stands before it can pull.
const RISEN = 0.72;
// The reach of a pull, and how long a player is held before it is fatal.
const PULL = 1.94;
// The reach of the hand that already holds.
const PULL_HELD = 2.38;
// The drag: metres a second as the hand takes hold and what a full grip adds, and how near the shadow it stops.
const DRAG = 1.02;
const DRAG_GRIP = 1.48;
const DRAG_STOP = 0.54;

// How far a grip has closed, 0 to 1, from the seconds a hand has held.
export function gripOf(exposure: number): number {
  const t = Math.min(1, Math.max(0, exposure / GRIP_DEATH));
  return t * t * (3 - 2 * t);
}

// A body at `player` held by the shadow at `pulling` for `exposure` seconds, after `dt` seconds of the drag toward it.
export function dragged(player: Point, pulling: Point, exposure: number, dt: number): Point {
  const d = dist(player, pulling);
  const by = Math.min(Math.max(0, d - DRAG_STOP), dt * (DRAG + DRAG_GRIP * gripOf(exposure)));
  if (!(by > 0)) return player;
  return { x: player.x + ((pulling.x - player.x) / d) * by, z: player.z + ((pulling.z - player.z) / d) * by };
}
export const GRIP_DEATH = 3.15;
// How long a shadow's hand has the player within reach before it takes hold, and how many times faster it lets go.
const TAKES_HOLD = 0.42;
const LET_GO_HAND = 2;
const LET_GO = 3.4;
// A Sexton's pace and the reach of its hand.
export const SEXTON_PACE = 2.06;
export const SEXTON_REACH = 1.29;
export const SEXTON_LIMIT = sextonCount(3);
// Shadows farther than this from the player stand where they are.
const DRIFT_RANGE = 28;
// Shadows farther than this move on one tick in FAR_EVERY, that many ticks' way at once: a step of some 3 cm there.
const FAR = 12;
const FAR_EVERY = 4;
// 240 in the opening ranks, wings and lanes, 24 in the sites, 24 waves of 16 in a 35 second hunt, and the packs of some
// 110 cells along a run.
export const CROWD_LIMIT = 1320;
// The packs that stand all through the wood: one to a square of PACK_CELL metres (the live rings' 52 to a disc of 56 m),
// laid in the squares within PACK_REACH of the player, each once a hunt: past where a shadow is drawn, so none is seen to come.
const PACK_CELL = 13.75;
const PACK_REACH = 44;
// The opening ranks and wings: rows, and the metres between two in a row and between two rows.
const ROWS = 3;
const ABREAST = 0.86;
const ROW_GAP = 1.42;
// Fresh shadows rise at the soonest this long after the last, once the player has gone WAVE_MOVE metres, or once fewer
// than FEW stand within NEARBY metres.
const WAVE_SOONEST = 1.18;
const WAVE_MOVE = 6.4;
const FEW = 8;
const NEARBY = 10;
// How far a shadow among the trees keeps from a site's walls.
const OFF_WALLS = 0.8;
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
// No Sexton appears near the first HOME_STRETCH metres of the player's way home: not within HOME_CLEAR of it, and
// further off the further along the way the nearest point is. A player who keeps sprinting home passes that point
// before a Sexton that has just appeared can walk onto the way (with HOME_MARGIN metres to spare, and the Sexton's
// reach); one who walks or hesitates has to turn.
export const HOME_STRETCH = 80;
export const HOME_CLEAR = 7;
export const HOME_MARGIN = 2;
// Directions tried in this order either side of the heading.
const FAN = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8];
// A Sexton appears "ahead" when its direction is within AHEAD_STEPS fan steps (22.5 degrees each: 45 degrees) of the
// player's direction of travel.
const AHEAD_STEPS = 2;
// How far from the player a Sexton is tried, in order, for the first Sexton of a hunt and for the others. A Sexton that
// appears ahead is far enough away to be seen and turned from: a player sprinting at it (7.66 m/s together) has about
// 2.2 s before it is in reach for the first (18 m) and 1.9 s for the others (16 m); to the side or behind, the
// distances are the old, nearer ones.
const SPAWN_RANGES = {
  first: {
    ahead: [18, 21, 24, 28, 34, 45],
    aside: [12, 9.5, 8, 14, 17, 21, 27, 34, 45],
  },
  others: {
    ahead: [16, 19, 22, 26, 34, 45],
    aside: [9.5, 8, 12, 15, 19, 25, 34, 45],
  },
};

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

// `wild`: it rose among the trees, off the walkable ground, and may go back there.
type Meta = { born: number; origin: Point; dwell: number; wild: boolean };

// The unit direction `d` turned clockwise by the angle whose cosine and sine are given (the live game's bearings).
const turned = (d: Point, cos: number, sin: number): Point => ({ x: d.x * cos + d.z * sin, z: d.z * cos - d.x * sin });

function distanceSquared(a: Point, b: Point): number {
  const x = a.x - b.x, z = a.z - b.z;
  return x * x + z * z;
}

// Start at the nearest table bearing and rotate through at most 1/32 turn.
// The short sine and cosine series keep continuous headings without relying
// on platform-specific trig functions or changing the seeded draw order.
function direction(radians: number): Point {
  if (!Number.isFinite(radians)) return D(0);
  const step = 0.39269908169872414;
  const index = Math.round(radians / step);
  const a = radians - index * step;
  const q = a * a;
  const sin = a * (1 - q / 6 * (1 - q / 20 * (1 - q / 42 * (1 - q / 72))));
  const cos = 1 - q / 2 * (1 - q / 12 * (1 - q / 30 * (1 - q / 56 * (1 - q / 90))));
  return turned(D(index), cos, sin);
}
// The live wings, as [cosine, sine, range]: bearings 1.45, -1.64, 2.92 and -0.58 off the way the player goes.
const WINGS: readonly (readonly [number, number, number])[] = [
  [0.1205027694, 0.992712991, 10],
  [-0.0691484487, -0.9976063813, 8.6],
  [-0.9755486476, 0.2197836122, 12],
  [0.8364626499, -0.5480239368, 26],
];
// The live waves' bearings off the player's heading, tried in order: the wider rank's and the pack's behind a shoulder.
const AHEAD: readonly (readonly [number, number])[] = [
  [0.9872272834, 0.1593182066],
  [0.9286646356, -0.3709204694],
  [0.7451744023, 0.666869635],
  [0.5735199861, -0.8191915683],
  [0.1205027694, 0.992712991],
  [0.0307914591, -0.9995258306],
  [-0.8568887534, 0.5155013718],
];
const BEHIND: readonly (readonly [number, number])[] = [
  [-0.4161468365, -0.9092974268],
  [-0.5885011173, 0.8084964038],
  [-0.9422223407, -0.3349881502],
  [-0.1782460556, 0.9839859469],
  [0.1205027694, -0.992712991],
];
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
  private turn = 0; // which of the far shadows move this tick
  private since = 0; // seconds since the hunt began
  private repairs = 0;
  private crowdTarget = CROWD_LIMIT;
  private sextonTarget = 3;
  private nextBlock = 0;
  private frontRanks = 0;
  private ahead(p:Point, player:Point):boolean {
    const dx=p.x-player.x, dz=p.z-player.z, f=this.travelDir;
    return dx*f.x+dz*f.z > Math.abs(dx*f.z-dz*f.x);
  }
  private nextFill = 0;
  private readonly travelDir = { x: 0, z: 1 };
  private blockSide = 1;
  private recycle = 0;
  private get expanded() { return this.world.gen === EXPEDITION_GEN; }
  private nextBank = 0;
  private bankSide = 1;
  private reserve = 2.54;
  private get pressure() { return Math.max(0,this.repairs-1); }

  // A roaming hunt can become the return hunt without a second bell.
  setRepairs(count:number):void {
    this.repairs=count;
    if(this.expanded){
      this.crowdTarget=shadowCount(count);
      this.sextonTarget=sextonCount(count);
      this.nextBlock=this.since+2.2-0.55*count;
      this.nextFill=0;
    }
    this.reserve=2.65-0.065*this.pressure;
  }
  private dir = 0; // the table direction the player is heading in
  private last: Point | null = null;
  private lastWave = 0;
  private waves = 0;
  private waveFrom: Point = { x: 0, z: 0 };
  private nextCount = 0;
  // The squares whose packs are laid, by key, and the square the player was last in.
  private readonly laid = new Map<number, true>();
  private square = Number.NaN;
  private nextFlank = 0;
  private nextIntercept = 0;
  // The player cannot be reached from the town: nothing rises where the town could not reach it either.
  private sealed = false;
  // The way the player would take home when the hunt began.
  private home: Point[] = [];
  private escape: Point[] = [];
  private flight: Point[] = [];
  private lastPlan: Point = {x:0,z:0};
  private lastPlanTime = 0;
  private reachTime = 0;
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
    this.waves = 0;
    this.waveFrom = { x: player.x, z: player.z };
    this.nextCount = 0;
    this.setRepairs(repairs);
    this.bankSide=this.world.seed%2?1:-1;
    this.nextBank=0;
    this.blockSide=this.bankSide;
    this.recycle=0;
    this.frontRanks=0;
    Object.assign(this.travelDir, direction(heading));
    this.dir = dirOfAngle(heading);
    this.last = { x: player.x, z: player.z };
    this.sealed =
      !inChurch(this.world, player) &&
      !this.reaches(doors, player, this.world.tower);
    this.homeFrom = { x: player.x, z: player.z };
    this.home = inChurch(this.world, player)
      ? []
      : route(this.world, doors, player, this.world.tower);
    this.planEscape(player,doors);
    this.banks(player,doors);
    this.populate(player, doors);
    if(this.expanded) this.reinforce(player,doors);
    else this.spawn(player, doors);
    this.nextFlank = FLANK_AFTER;
    this.nextIntercept = 6-0.85*this.repairs;
  }

  // The hunt is over: nobody is left.
  clear(): void {
    this.crowd = [];
    this.monsters = [];
    this.pulling = null;
    this.exposure = 0;
    this.asks = 0;
    this.running = false;
    this.turn = 0;
    this.reachTime = 0;
    this.escape = [];
    this.flight = [];
    this.laid.clear();
    this.square = Number.NaN;
  }

  tick(player: Point, doors: Doors, dt: number): "none" | "caught" {
    this.since += dt;
    const safe = inChurch(this.world, player);
    let moving = false;
    if (this.last) {
      const dx = player.x - this.last.x,
        dz = player.z - this.last.z;
      if (dx * dx + dz * dz > 1e-4) {
        const travel = Math.sqrt(dx * dx + dz * dz);
        moving = travel > 2.3*dt && travel <= 7*dt;
        this.travelDir.x=dx/travel;
        this.travelDir.z=dz/travel;
        this.dir = nearestDir(dx, dz);
        this.last = { x: player.x, z: player.z };
      }
    }
    if (this.running && !safe && this.since-this.lastPlanTime>0.85 && (dist(this.lastPlan,player)>14 || !this.inGap(player,1.65))) {
      this.homeFrom={...player};
      this.home=route(this.world,doors,player,this.world.tower);
      this.planEscape(player,doors);
    }
    if(this.expanded && this.running && !safe && this.since>=this.nextBank){
      this.frontRanks=0;
      for(const s of this.crowd)if(this.ahead(s,player))this.frontRanks++;
    }
    this.drift(player, doors, dt);
    if (this.running) {
      if(!safe && this.since>=this.nextBank)this.banks(player,doors);
      this.packs(player, doors);
      this.replenish(player, doors);
      if(this.expanded){
        if(this.since>=this.nextFill && (this.crowd.length<this.crowdTarget || this.monsters.length<this.sextonTarget)) this.reinforce(player,doors);
        if(moving && !safe && this.since>=this.nextBlock) this.cutOff(player,doors);
      } else this.flank(player, doors);
      if (moving && !safe && this.since >= this.nextIntercept) this.intercept(player,doors);
    }
    let caught = this.grasp(player, doors, dt, safe);
    for (const m of this.monsters)
      if (this.pursue(m, player, doors, dt, safe)) caught = true;
    return caught ? "caught" : "none";
  }

  // Whether a body of radius r can stand at p: on the ground, outside the church, clear of every trunk and pole by its
  // own distance, and with no wall or shut gateway within r (probed in sixteen directions). Nothing here leans on
  // `constrain`.
  // Reserve a winding gap in the next few seconds of the route. In open
  // ground it alternates banks. At doors and tight bends it follows the
  // validated centreline. New packs and their drift respect the same gap.
  private planEscape(player: Point, doors: Doors): void {
    this.escape=[];
    this.lastPlan={...player};
    this.lastPlanTime=this.since;

    let prev=player, travelled=0;
    // Follow the same turn at a fork as the fleeing player. Re-asking
    // for the shortest route on every bend can swap gates behind them.
    let leg = -1, closest = 2;
    for (let i = 1; i < this.flight.length; i++) {
      const to = this.flight[i]!;
      const d = segDist(player, this.flight[i-1]!, to);
      if (d <= closest && !blocked(this.world, doors, player, to)) {
        leg = i;
        closest = d;
      }
    }
    let way=leg < 0 ? this.home : this.flight.slice(leg), shortest=Infinity;
    if (leg < 0) for(const gate of this.world.gates){
      const part=route(this.world,doors,player,gate.at);
      if(!part.length)continue;
      const length=part.reduce((sum,q,k)=>sum+dist(k?part[k-1]!:player,q),0);
      if(length<shortest){shortest=length;way=part}
    }
    this.flight = [{...player}, ...way];
    for (const dest of way) {
      const length=dist(prev,dest);
      if(length<0.01)continue;
      const dx=(dest.x-prev.x)/length,dz=(dest.z-prev.z)/length;
      const n=-Math.floor(-length / 0.85);
      for(let i=0;i<n;i++) {
        const along=length*i/n;
        const p={x:prev.x+along*dx,z:prev.z+along*dz};
        const offset=(0.58+this.pressure*0.03)*direction((travelled + along) * 0.24 + this.world.seed).x;
        const q={x:p.x+dz*offset,z:p.z-dx*offset};
        const before=this.escape.at(-1)??prev;
        this.escape.push(onGround(this.world,q,0.85) && !blocked(this.world,doors,p,q) && !blocked(this.world,doors,before,q) && dist(before,q)<1.9 ? q : p);
        if(travelled+along>54)return;
      }
      travelled+=length;
      prev=dest;
    }
  }

  private inGap(p: Point, radius: number): boolean {
    for(const q of this.escape){
      const dx=q.x-p.x,dz=q.z-p.z;
      if(dx*dx+dz*dz<radius*radius) return true;
    }
    return false;
  }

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

  // Whether p is among the trees where a shadow may stand: off the walkable ground, inside the wood, outside the church
  // and clear of every site's walls.
  private amongTrees(p: Point): boolean {
    const world = this.world;
    if (
      dist(p, world.tower) > world.radius ||
      dist(p, world.tower) < world.wall + 0.6 ||
      onGround(world, p)
    )
      return false;
    for (const area of world.areas) if (cellDist(area, p) < OFF_WALLS) return false;
    return true;
  }

  // Moves a shadow that rose among the trees: on the ground as any other, and through the trees with nothing in its way.
  private wade(s: Point, wx: number, wz: number, doors: Doors): boolean {
    const p = { x: wx, z: wz };
    if (!this.amongTrees(p)) return this.move(s, wx, wz, SHADOW_R, doors);
    if (blocked(this.world, doors, s, p)) return false;
    s.x = wx;
    s.z = wz;
    return true;
  }

  // A shadow rises at `at` when that is ground it may stand on or a place among the trees, outside the wall, clear of
  // the player and of others.
  private rise(at: Point, pace: number, player: Point, doors: Doors, cutoff=false): boolean {
    const world = this.world;
    if (this.crowd.length >= this.crowdTarget && (!this.expanded || this.since===0 || (!cutoff && dist(at,player)>26))) return false;
    if (dist(at, player) < CLEAR || dist(at, world.tower) < world.wall + 0.6)
      return false;
    const front=this.expanded && this.ahead(at,player);
    if(this.expanded && !cutoff){
      const quota=Math.floor(this.crowdTarget*frontShare(this.repairs));
      if(front && this.frontRanks>=quota)return false;
      if(!front && this.crowd.length<this.crowdTarget && this.crowd.length-this.frontRanks>=this.crowdTarget-quota)return false;
    }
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
    if (!cutoff && this.inGap(at, this.reserve+0.31)) return false;
    const wild = this.amongTrees(at);
    if (!wild) {
      if (!this.free(at, SHADOW_R, doors)) return false;
      if (this.sealed && !this.reaches(doors, at, world.tower)) return false;
    }
    const shadow: Shadow = {
      x: at.x,
      z: at.z,
      pace,
      solid: false,
      area: cellAt(world, at)?.area ?? -1,
    };
    this.metas.set(shadow, {
      born: this.since,
      origin: { x: at.x, z: at.z },
      dwell: 0,
      wild,
    });
    if(this.crowd.length < this.crowdTarget) {
      this.crowd.push(shadow);
      if(front)this.frontRanks++;
    }
    else {
      // Reuse an outlying slot without changing the identity or rise timer of nearby shadows.
      for(let i=0;i<this.crowd.length;i++){
        const slot=this.recycle++%this.crowd.length;
        if(dist(this.crowd[slot]!,player)>(cutoff?17:36)){
          if(this.ahead(this.crowd[slot]!,player))this.frontRanks--;
          if(front)this.frontRanks++;
          this.crowd[slot]=shadow;
          return true;
        }
      }
      return false;
    }
    return true;
  }

  // Rows of shadows facing `base` from `start` metres along `f`, `width` to a row, the row running to one `hand` from
  // `shift` places on the other side of the line: a bank that leaves one flank open.
  private rank(
    base: Point,
    f: Point,
    start: number,
    hand: number,
    width: number,
    shift: number,
    player: Point,
    doors: Doors,
  ): void {
    const rng = this.rng;
    for (let row = 0; row < ROWS; row++)
      for (let i = 0; i < width; i++) {
        const out = start + row * ROW_GAP + (rng() - 0.5) * 0.5;
        const across = (i - shift + (row % 2) * 0.5) * hand * ABREAST + (rng() - 0.5) * 0.4;
        this.rise(
          { x: base.x + f.x * out + f.z * across, z: base.z + f.z * out - f.x * across },
          0.46 + 0.1 * rng(),
          player,
          doors,
        );
      }
  }

  // The point `far` metres along the player's way home, and the way's direction there; null when it is shorter.
  private along(far: number): { at: Point; f: Point } | null {
    let at = this.homeFrom,
      left = far;
    for (const w of this.home) {
      const len = dist(at, w);
      if (len > 1e-6 && left <= len) {
        const f = { x: (w.x - at.x) / len, z: (w.z - at.z) / len };
        return { at: { x: at.x + f.x * left, z: at.z + f.z * left }, f };
      }
      left -= len;
      at = w;
    }
    return null;
  }

  // Stagger ranks along the actual return trail, including its bends.
  // Keep the opposite shoulder passable and let the next rank switch sides.
  private banks(player:Point,doors:Doors):void {
    const p=this.pressure;
    this.nextBank=this.since+2.25-p*0.55;
    if(!this.escape.length)return;
    const start=this.closestSample(player);
    const step=16-4*p;
    for(let far=10;far<=33;far+=step){
      const k=start+Math.round(far/0.82);
      const a=this.escape[k], b=this.escape[k+2];
      if(!a||!b||dist(a,player)<7||dist(a,this.world.tower)<this.world.wall+3)continue;
      const length=dist(a,b);
      if(length<0.4)continue;
      const x=(b.x-a.x)/length,z=(b.z-a.z)/length;
      const hand=this.bankSide;
      for(let row=0;row<1+p;row++)for(let lane=0;lane<3+p;lane++){
        const side=hand*(this.reserve+0.38+lane*0.82);
        const q={x:a.x+z*side+x*row*1.13,z:a.z-x*side+z*row*1.13};
        if(onGround(this.world,q,0.31)&&!blocked(this.world,doors,a,q))
          this.rise(q,0.5+0.04*p,player,doors);
      }
      this.bankSide=-hand;
    }
  }

  private closestSample(at:Point):number {
    let best=Infinity, k=0;
    for(let i=0;i<this.escape.length;i++){
      const q=this.escape[i]!,d=distanceSquared(q, at);
      if(d<best){best=d;k=i}
    }
    return k;
  }

  private populate(player: Point, doors: Doors): void {
    const world = this.world,
      rng = this.rng,
      t = world.tower;
    const side = rng() < 0.5 ? 1 : -1;
    // Two banks across the way home, each leaving the flank the other covers.
    const heading = D(this.dir);
    for (const [far, hand] of [
      [7, side],
      [16, -side],
    ] as const) {
      const way = this.along(far) ?? { at: { x: player.x + heading.x * far, z: player.z + heading.z * far }, f: heading };
      this.rank(way.at, way.f, 0, hand, 12, 2, player, doors);
    }
    // Wings round the player, near and far.
    const first = this.along(7);
    const lead = first === null ? 0 : dist(first.at, player);
    const toward = first === null || lead < 1 ? heading : { x: (first.at.x - player.x) / lead, z: (first.at.z - player.z) / lead };
    for (const [cos, sin, range] of WINGS)
      this.rank(player, turned(toward, cos, sin * side), range, side, 8, 3.5, player, doors);
    // A bank before the church on the way to each site.
    for (const area of world.areas) {
      const d = dist(area.origin, t);
      const f = { x: (area.origin.x - t.x) / d, z: (area.origin.z - t.z) / d };
      this.rank(t, f, world.wall + 5 + 2 * area.index, area.index % 2 ? side : -side, 8, 3.5, player, doors);
    }
    // In the cells of every site.
    for (const area of world.areas) {
      const cells = area.layout.cells;
      let want = 5 + this.repairs;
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
        if (this.rise(at, 0.37, player, doors)) want--;
      }
    }
    this.packs(player, doors);
  }

  // The packs of the squares the player has come near: three shadows and one for each repair, in rows of three.
  private packs(player: Point, doors: Doors): void {
    const i0 = Math.floor(player.x / PACK_CELL),
      j0 = Math.floor(player.z / PACK_CELL);
    const here = (i0 + 512) * 1024 + (j0 + 512);
    if (here === this.square) return;
    this.square = here;
    const rng = this.rng;
    const n = Math.floor(PACK_REACH / PACK_CELL) + 1;
    for (let i = i0 - n; i <= i0 + n; i++)
      for (let j = j0 - n; j <= j0 + n; j++) {
        const key = (i + 512) * 1024 + (j + 512);
        const mid = { x: (i + 0.5) * PACK_CELL, z: (j + 0.5) * PACK_CELL };
        if (this.laid.has(key) || dist(mid, player) > PACK_REACH) continue;
        this.laid.set(key, true);
        const at = { x: mid.x + (rng() - 0.5) * 9, z: mid.z + (rng() - 0.5) * 9 };
        const f = D(Math.floor(rng() * 16));
        for (let k = 0; k < 3 + this.repairs+this.pressure; k++) {
          const out = Math.floor(k / 3) * 1.29,
            across = ((k % 3) - 1) * 1.06 + (rng() - 0.5) * 0.46;
          this.rise(
            { x: at.x + f.x * out + f.z * across, z: at.z + f.z * out - f.x * across },
            0.365 + 0.09 * rng(),
            player,
            doors,
          );
        }
      }
  }

  // Fresh shadows rise across the player's way and behind a shoulder: as they run, when few are left about them, and a
  // little more often as the line is mended.
  private replenish(player: Point, doors: Doors): void {
    const waited = this.since - this.lastWave;
    if (waited < WAVE_SOONEST-0.23*this.pressure || this.crowd.length >= CROWD_LIMIT) return;
    if (
      waited < 2.9 - 0.24 * this.repairs &&
      dist(this.waveFrom, player) < WAVE_MOVE
    ) {
      if (this.since < this.nextCount) return;
      this.nextCount = this.since + 0.2;
      let nearby = 0;
      for (const s of this.crowd)
        if (dist(s, player) < NEARBY && ++nearby >= FEW) return;
    }
    const side = this.waves % 2 ? 1 : -1;
    const heading = D(this.dir);
    this.wave(AHEAD, heading, side, 8.5, 7 + this.repairs, player, doors);
    this.wave(BEHIND, heading, side, 7.1, 4 + Math.min(this.repairs, 2), player, doors);
    this.lastWave = this.since;
    this.waveFrom = { x: player.x, z: player.z };
    this.waves++;
  }

  // Two staggered rows of `width` shadows in all at `range`, at the first of the bearings where more than stragglers fit.
  private wave(
    bearings: readonly (readonly [number, number])[],
    heading: Point,
    side: number,
    range: number,
    width: number,
    player: Point,
    doors: Doors,
  ): void {
    const rng = this.rng;
    const limit = this.crowd.length + width;
    for (const [cos, sin] of bearings) {
      const before = this.crowd.length;
      const f = turned(heading, cos, sin * side);
      for (let j = 0; j < width && this.crowd.length < limit; j++) {
        const out = range + 1.08 * (j % 2);
        const across = (Math.floor(j / 2) - 0.5 * (Math.floor((width + 1) / 2) - 1)) * 1.18 + (j % 2) * 0.36;
        this.rise(
          { x: player.x + f.x * out + f.z * across, z: player.z + f.z * out - f.x * across },
          0.49 + 0.12 * rng(),
          player,
          doors,
        );
      }
      if (this.crowd.length - before >= 3 || this.crowd.length >= limit) return;
    }
  }

  // Shadows draw in toward the player, held back toward where they rose so they do not knot.
  private drift(player: Point, doors: Doors, dt: number): void {
    this.turn = (this.turn + 1) % FAR_EVERY;
    let k = 0;
    for (const s of this.crowd) {
      k++;
      const dx = player.x - s.x,
        dz = player.z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > DRIFT_RANGE * DRIFT_RANGE || d2 <= 1.21) continue;
      const far = d2 > FAR * FAR;
      if (far && k % FAR_EVERY !== this.turn) continue;
      const step = far ? dt * FAR_EVERY : dt;
      const meta = this.metas.get(s);
      const born = meta ? meta.born : -Infinity;
      const origin = meta ? meta.origin : s;
      const d = Math.sqrt(d2);
      const pull =
        (1.15 * s.pace * ramp(0.35, 1.15, this.since - born) * ramp(1.1, 2.25, d)) / d;
      let wx = s.x + step * (dx * pull + 0.14 * (origin.x - s.x)),
        wz = s.z + step * (dz * pull + 0.14 * (origin.z - s.z));
      // A bend may bring an old bank into the new line of flight. Part it
      // while it is still ahead and visible, never by moving a gripping body.
      if (s.pace === 0) continue;
      if (this.inGap({x:wx,z:wz},this.reserve) && d>2.1) {
        let best=Infinity, nearest=-1;
        for(let i=0;i<this.escape.length;i++){
          const q=this.escape[i]!, r=distanceSquared(q, s);
          if(r<best){best=r;nearest=i}
        }
        if(best>=this.reserve * this.reserve || nearest<0)continue;
        const q=this.escape[nearest]!;
        const left=this.escape[nearest-1]??q,right=this.escape[nearest+1]??q;
        const length=dist(left,right)||1;
        const ax=(right.z-left.z)/length,az=(left.x-right.x)/length;
        const side=(s.x-q.x)*ax+(s.z-q.z)*az<0?-1:1;
        wx=s.x+ax*side*step*1.65;
        wz=s.z+az*side*step*1.65;
      }
      if (
        meta?.wild
          ? this.wade(s, wx, wz, doors)
          : this.move(s, wx, wz, SHADOW_R, doors)
      )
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
      this.reachTime = 0;
      this.exposure = 0;
      return false;
    }
    // A hand takes hold only of a player who stays within its reach for a moment: a sprint tears past.
    let nearest: Shadow | null = null,
      range = PULL_HELD;
    for (const s of this.crowd) {
      let meta = this.metas.get(s);
      if (!meta) {
        meta = { born: -Infinity, origin: s, dwell: 0, wild: false };
        this.metas.set(s, meta);
      }
      let near = false;
      s.solid = this.since - meta.born >= RISEN && (!meta.wild || (Math.abs(s.x-player.x)<5 && Math.abs(s.z-player.z)<5 && onGround(this.world,s,0.1)));
      if (
        s.solid &&
        Math.abs(s.x - player.x) < PULL_HELD &&
        Math.abs(s.z - player.z) < PULL_HELD
      ) {
        const d = dist(s, player);
        // The hand that holds keeps hold a little farther out than a hand reaches.
        if (d < (s === this.pulling ? PULL_HELD : PULL) && !blocked(this.world, doors, s, player)) {
          near = true;
          if (d < range) {
            range = d;
            nearest = s;
          }
        }
      }
      meta.dwell = near
        ? meta.dwell + dt
        : Math.max(0, meta.dwell - dt * LET_GO_HAND);
    }
    this.reachTime = nearest ? Math.min(TAKES_HOLD,this.reachTime + dt) : Math.max(0,this.reachTime-dt*LET_GO_HAND);
    if (this.reachTime < TAKES_HOLD) nearest = null;
    this.pulling = nearest;
    this.exposure = nearest
      ? Math.min(GRIP_DEATH, this.exposure + dt)
      : Math.max(0, this.exposure - dt * LET_GO);
    return nearest !== null && this.exposure >= GRIP_DEATH;
  }

  // Fill the outer ranks once per repair. The near ranks and cutoffs reuse
  // distant slots as the player moves, keeping the population bounded.
  private reinforce(player:Point,doors:Doors):void {
    this.nextFill=this.since+1;
    const missing=this.crowdTarget-this.crowd.length;
    for(let i=0;i<missing*5 && this.crowd.length<this.crowdTarget;i++){
      const needFront=this.frontRanks<Math.floor(this.crowdTarget*frontShare(this.repairs));
      const offset = direction(3.141592653589793 * (needFront ? (this.rng()-0.5)*0.49 : 0.25+this.rng()*1.5));
      const facing = turned(this.travelDir, offset.z, offset.x);
      const range=9+this.rng()*44;
      this.rise({x:player.x+range*facing.x,z:player.z+range*facing.z},0.41,player,doors);
    }
    if(this.monsters.length>=this.sextonTarget)return;
    // Spread the pursuit along open trails, with the closest slots first.
    const sites:Point[]=[];
    for(const path of this.world.paths) for(const q of path.line){
      const d=dist(q,player);
      if(d>=16 && dist(q,this.world.tower)>this.world.wall+4)sites.push(q);
    }
    sites.sort((a,b)=>dist(a,player)-dist(b,player));
    let ahead=this.monsters.filter(m=>this.ahead(m,player)).length;
    const limit=Math.round(this.sextonTarget*frontShare(this.repairs));
    for(const q of sites){
      if(this.monsters.length>=this.sextonTarget)break;
      if(this.monsters.some(m=>dist(m,q)<(this.monsters.length<6?10:SEXTON_APART)))continue;
      const front=this.ahead(q,player);
      if(front && ahead>=limit)continue;
      if(this.free(q,0.65,doors)){
        this.placeSexton(q);
        if(front)ahead++;
      }
    }
  }

  // Block the runner's actual heading, including outbound travel. Test the
  // approach and the passing shoulder before committing the opposite side.
  private cutOff(player:Point,doors:Doors):void {
    this.nextBlock=this.since+0.32;
    const f=this.travelDir;
    const point=(ahead:number,across:number)=>({
      x:player.x+f.x*ahead+f.z*across,z:player.z+f.z*ahead-f.x*across,
    });
    for(const range of [15,13,11]){
      const centre=point(range,0);
      if(dist(centre,this.world.tower)<this.world.wall+5 || !this.free(centre,0.65,doors) ||
         blocked(this.world,doors,player,centre) || this.monsters.some(m=>dist(m,centre)<5))continue;
      for(const side of [this.blockSide,-this.blockSide]){
        const pass=point(range,-side*2.85);
        if(!this.free(pass,0.65,doors) || blocked(this.world,doors,player,pass) ||
           this.crowd.some(s=>dist(s,pass)<2.1))continue;
        // A distant pursuer can take the front spot. Otherwise plant a
        // short, stationary rank which the normal escape corridor cannot part.
        const lost=this.monsters.findIndex(m=>m.age>2 && dist(m,player)>25 &&
          (m.x-player.x)*f.x+(m.z-player.z)*f.z<0);
        if(lost>=0){
          this.placeSexton(centre);
          this.monsters[lost]=this.monsters.pop()!;
          this.monsters[lost]!.rising=true;
        }else if(!this.rise(centre,0,player,doors,true))continue;
        if(lost<0) this.rise(point(range,-0.72*side),0,player,doors,true);
        for(let j=1;j<=2+this.pressure;j++){
          const q=point(range+0.28*j,side*0.88*j);
          if(this.free(q,0.4,doors))this.rise(q,0,player,doors,true);
        }
        this.blockSide=-side;
        this.nextBlock=this.since+7.5-1.3*this.repairs;
        return;
      }
    }
  }

  // When the forest opens onto the courtyard, replace one distant pursuer
  // behind the runner. The new one rises in sight, across the runner's flank.
  // Never move the one the player is dodging, or shut the church entrance.
  private intercept(player:Point,doors:Doors):void {
    const w=this.world, radius=dist(player,w.tower);
    const pressure=this.pressure;
    if(radius<w.wall+9 || radius>w.glade+160+pressure*70)return;
    const f=D(this.dir);
    if((player.x-w.tower.x)*f.x+(player.z-w.tower.z)*f.z>radius*0.28)return;
    let lost=-1, far=22-2*pressure;
    for(const [i,m] of this.monsters.entries()){
      const d=dist(player,m);
      if(d<10)return;
      const lead=(m.x-player.x)*f.x+(m.z-player.z)*f.z;
      if(lead>0 && d<21)return;
      if(m.age>2 && lead<0 && d>far){lost=i;far=d}
    }
    if(lost<0)return;
    this.nextIntercept=this.since+0.42;
    const side=this.rng()<0.5?-1:1;
    // On the trail, plant the flank near the next visible bend. It spends
    // the first part of the approach materialising in the smoke.
    if(radius>w.glade+8 && this.escape.length){
      const start=this.closestSample(player);
      for(let k=start+21;k<Math.min(this.escape.length-2,start+30);k++){
        const q=this.escape[k]!, b=this.escape[k+2]!, d=dist(q,b);
        if(d<0.4)continue;
        for(const sign of [side,-side]){
          const across=sign*(5.3-pressure*0.98);
          const at={x:q.x+across*(b.z-q.z)/d,z:q.z-across*(b.x-q.x)/d};
          if(dist(at,player)<16 || dist(at,player)>21 || this.inGap(at,Math.abs(across)-0.28))continue;
          if((at.x-player.x)*f.x+(at.z-player.z)*f.z<10)continue;
          if(this.monsters.some(m=>dist(m,at)<SEXTON_APART)||!this.free(at,0.65,doors)||blocked(w,doors,player,at))continue;
          this.placeSexton(at);
          const replacement=this.monsters.pop()!;
          replacement.rising=true;
          this.monsters[lost]=replacement;
          this.nextIntercept=this.since+8.5-this.repairs*1.4;
          return;
        }
      }
    }
    if(radius>w.glade+8)return;
    for(const along of [15.5,17,13,10,7]){
      for(const offset of [6.6,8.5,10.5,12])for(const sign of [side,-side]){
        if(along>=offset && along * along + offset * offset < 256)continue;
        const at={x:player.x+f.x*along+f.z*offset*sign,z:player.z+f.z*along-f.x*offset*sign};
        if(dist(at,w.tower)<w.wall+3 || this.inGap(at,6.4) || this.monsters.some(m=>dist(m,at)<SEXTON_APART))continue;
        if(!this.free(at,0.65,doors) || blocked(w,doors,player,at) || !this.reaches(doors,at,w.tower))continue;
        this.placeSexton(at);
        this.monsters[lost]=this.monsters.pop()!;
        this.nextIntercept=this.since+8-this.repairs*1.4;
        return;
      }
    }
  }

  // Sextons come in after the first, one by one, from where the player is heading.
  private flank(player: Point, doors: Doors): void {
    if (this.monsters.length >= this.sextonTarget || this.since < this.nextFlank)
      return;
    this.nextFlank =
      this.since + (this.spawn(player, doors) ? FLANK_EVERY-0.44*this.pressure : FLANK_RETRY);
  }

  // Whether a point is too near the first stretch of the player's way to the church for a Sexton to appear there: nearer
  // than the larger of HOME_CLEAR and what a Sexton needs to walk onto the way before a sprinting player has run along
  // it to the nearest point (its reach and HOME_MARGIN spare, at its pace against the player's sprint).
  private onHomeWay(p: Point): boolean {
    let at = this.homeFrom,
      left = HOME_STRETCH,
      run = 0,
      best = Infinity,
      along = 0;
    for (const w of this.home) {
      const len = dist(at, w);
      const d = segDist(p, at, w);
      if (d < best) {
        best = d;
        const f =
          len < 1e-9
            ? 0
            : Math.max(
                0,
                Math.min(
                  1,
                  ((p.x - at.x) * (w.x - at.x) + (p.z - at.z) * (w.z - at.z)) /
                    (len * len),
                ),
              );
        along = run + f * len;
      }
      run += len;
      left -= len;
      if (left <= 0) break;
      at = w;
    }
    const clear = Math.max(
      HOME_CLEAR,
      SEXTON_REACH + HOME_MARGIN + (along * SEXTON_PACE) / SPRINT_SPEED,
    );
    return best < clear;
  }

  // A Sexton appears 8 m or more from the player, on ground the town can reach.
  private spawn(player: Point, doors: Doors): boolean {
    const world = this.world;
    const side = this.rng() < 0.5 ? 1 : -1;
    const first = this.monsters.length === 0;
    const table = first ? SPAWN_RANGES.first : SPAWN_RANGES.others;
    // Candidates in order: by rank, each fan direction at its rank's distance for ahead or aside. Then, only if nothing
    // fit anywhere, the ahead directions at the old nearer distances (the nearest of which is 8 m).
    const nearer = table.aside.filter((r) => r < (table.ahead[0] as number));
    const plan: { fi: number; range: number }[] = [];
    const rank = Math.max(table.ahead.length, table.aside.length);
    for (let ri = 0; ri < rank; ri++)
      for (let fi = 0; fi < FAN.length; fi++) {
        const ahead = Math.abs(FAN[fi] as number) <= AHEAD_STEPS;
        const range = (ahead ? table.ahead : table.aside)[ri];
        if (range !== undefined) plan.push({ fi, range });
      }
    const mainCount = plan.length;
    for (const range of nearer)
      for (let fi = 0; fi < FAN.length; fi++)
        if (Math.abs(FAN[fi] as number) <= AHEAD_STEPS) plan.push({ fi, range });
    // The way home is not where a Sexton appears, unless nowhere else will do. The cheap tests come before `free`, and a
    // candidate's `free` is asked once however often it is met.
    const freed = new Map<number, boolean>();
    for (const resort of [false, true])
      for (const pass of [0, 1])
        for (let pi = resort ? mainCount : 0; pi < (resort ? plan.length : mainCount); pi++) {
          const { fi, range } = plan[pi] as { fi: number; range: number };
          const f = D(this.dir + (FAN[fi] as number) * side);
          const at = { x: player.x + f.x * range, z: player.z + f.z * range };
          if (dist(at, world.tower) < world.wall + 1.5) continue;
          if (this.monsters.some((m) => dist(m, at) < SEXTON_APART)) continue;
          if (pass === 0 && this.onHomeWay(at)) continue;
          if (this.escape.length && (this.inGap(at, 5.8) || (Math.abs(FAN[fi]!) <= AHEAD_STEPS && range < 16))) continue;
          const key = fi * 256 + range * 2;
          let ok = freed.get(key);
          if (ok === undefined) {
            ok = this.free(at, 0.6, doors);
            freed.set(key, ok);
          }
          if (!ok) continue;
          if (!this.reaches(doors, at, world.tower)) continue;
          return this.placeSexton(at);
        }

    // At a trailhead all fan samples can land in trees or on the escape
    // lane. Find a real bend beyond it instead of sealing the only exit.
    const candidates: {at: Point; score: number}[] = [];
    const facing = D(this.dir);
    for (const path of world.paths) {
      for (const at of path.line) {
        const range = dist(at,player);
        if (range < 8 || range > 110 || dist(at,world.tower) < world.wall + 1.5) continue;
        const forward = (at.x-player.x)*facing.x + (at.z-player.z)*facing.z;
        if (forward > 0.70*range && range < table.ahead[0]!) continue;
        if (this.inGap(at,5.8) || this.monsters.some(m=>dist(m,at)<SEXTON_APART)) continue;
        candidates.push({at,score:range + (this.onHomeWay(at) ? 22 : 0)});
      }
    }
    candidates.sort((a,b)=>a.score-b.score);
    for (const {at} of candidates) {
      if (this.free(at,0.6,doors) && this.reaches(doors,at,world.tower)) return this.placeSexton(at);
    }
    return false;
  }

  private placeSexton(at: Point): true {
    const m: Sexton = {x: at.x, z: at.z, age: 0, waiting: false};
    this.navs.set(m, {
      way: [], at: 0, end: at, asked: -Infinity,
      none: false, keys: "", detourUntil: -Infinity,
    });
    this.monsters.push(m);
    return true;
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
    if(m.rising) {
      // Wait on the shoulder until the sprinting player has a chance
      // to pass. A player who stops or doubles back still gets chased.
      if(m.age<4.15 && dist(m,player)>5.1)return false;
      m.rising=false;
    }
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
    const pace = SEXTON_PACE * dt * (dist(m,player)>10 ? 1.32 : 1);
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
