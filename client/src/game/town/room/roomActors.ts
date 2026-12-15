// A grocery's shoppers and second staff member, stepped as a small deterministic simulation: at most four shoppers and one rounds-staff, a fixed 0.1 s step, run only for the room the local player is in.
// Pure state stepping: no Babylon, no people machinery. `roomLife.ts` writes what this says into the slot people's minds; nothing here is on the wire.
//
// Time. The room's clock is whole steps since midnight (an integer), so two machines that step to the same time stand in the same place whatever their frame rates. The schedule is `visits.ts`'s: arrival slot `k`
// of the day may bring a visit; the day repeats, as the shared hour does. On entering, or after any jump of the hour, the room is "warmed": reset and stepped from `WARM_S + MEMORY_S` before the time asked, with no
// player in it, so a visit under way is found mid-script. (`MEMORY_S` more than the plan's 210 s: which slot a visit takes depends on which slots have rested, and a visit is cut off after `LIFE_S`, so the extra
// time is what makes a room found by warming the same as a room stepped without a break.)
//
// Where a body goes. Every walk is a route of the room's `Nav` (node to node, kept clear of the furniture), and a body is always ON its route (plus a sidestep offset): corners are never cut, only turned (the
// heading is turned at most `TURN` rad/s), so a body never touches furniture. Speed varies and eases: it starts and stops gently, is slower in the doorway and as it comes to a shelf, a little faster toward the till.
//
// The local player is an overlay: `local` makes bodies brake, wait and step aside, and never moves the schedule's own clock. With `local === null` a sim is the headless reference.
import type { InsideRoom } from "../../../sim/inside/rooms.js";
import { HULL_RADIUS } from "../../../sim/town/hull.js";
import { HOUR_S } from "../../dayClock.js";
import { hashN } from "../groundNoise.js";
import type { Activity } from "../people.js";
import type { Job } from "./roomClips.js";
import { navOf, type Nav, type NavNode, type Route } from "./roomNav.js";
import { PLAYER, join, leave, lengthOf, newQueue, outcomeOf, placeOf, playerIn, served, step as stepQueue, type Queue } from "./roomQueue.js";
import { RELEASE_AT, roundsOf, staffMustReturn, staffNext, type Block } from "./roomStaff.js";
import { ARRIVAL_SLOT, MATE_ID, MAX_SHOPPERS, WARM_S, arrivalAt, keyOf, scriptOf, shopOf, type Shop, type Stop, type VisitSpec } from "./visits.js";

export const STEP = 0.1;
/** How far beyond the door's plane (the room's front, `d` = 0) a body is first seen coming in, and last seen going out, when the door is open (m). */
export const OUTSIDE_M = 1.2;
/** More than the plan's warm-up: the time a slot's rest and a visit's life reach back (see the header). */
export const MEMORY_S = 350;
/** The longest a visit lasts before it is sent out (s). */
export const LIFE_S = 180;
/** A slot's rest between two visits (s). */
export const REST_S = 40;

/** Each slot's one standing clip (the people's API plays one for a body that stands): slots 0 to 2 browse and look, 3 waits (reads the board, stands at the coffee table, leans at the counter), 4 is the staff member. */
export const SLOT_ACTIVITY: readonly Activity[] = ["browse", "browse", "look", "wait", "till"];
export const STAFF_SLOT = 4;
const WAIT_SLOT = 3;

export type ActorState = "parked" | "landing" | "look" | "walk" | "dwell" | "aside" | "queue" | "served" | "leaving" | "chat";
type Leg = "none" | "stop" | "queue" | "exit" | "post" | "away" | "back" | "home" | "in" | "out";
type AStop = { node: NavNode; job: Job; dwell: number };

export type LocalFeed = {
  x: number; z: number; vx: number; vz: number; onFoot: boolean;
  /** Where the player faces (a unit vector in plan), if known: arrivals and departures at the door wait for it to be turned away. */
  fx?: number; fz?: number;
};

export type Actor = {
  slot: number;
  visit: number;
  /** One number per visit made in this sim, never reused. */
  serial: number;
  state: ActorState;
  x: number; z: number; px: number; pz: number; yaw: number;
  /** The heading at the step before (for the drawn heading, which is `alpha` of the way from it), the yaw the body is asked to face over its errand (not a number: none, as when the detective talks to it), and the seconds more it is held where it stands to talk. */
  pyaw: number; faceTo: number; hold: number;
  /** The yaw a body that is about to go sideways or back (a step aside, a backing off) turns to first, not a number: none. */
  turnWant: number;
  speed: number;
  job: Job;
  moving: boolean;
  parked: boolean;
  stateT: number;
  standT: number;
  /** Held up by a body in the way or by the player this step. */
  blocked: boolean;
  age: number;
  stopsLeft: number;
  // ---- what the stepping keeps
  spec: VisitSpec | null;
  stops: AStop[];
  idx: number;
  at: NavNode | null;
  to: NavNode | null;
  route: Route | null;
  prog: number;
  leg: Leg;
  bx: number; bz: number;
  ox: number; oz: number; tox: number; toz: number;
  /** 0 none; 1 stepping out; 2 holding; 3 stepping back; 4 backing along the route; 5 walking to a place out of the way; 6 walking back from it. */
  aside: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  home: NavNode | null;
  /** What a body that was made to give way in the middle of a leg goes on with when it is back. */
  homeTo: NavNode | null;
  homeLeg: Leg;
  resume: ActorState;
  asideT: number;
  clearT: number;
  blockT: number;
  gateT: number;
  abandon: boolean;
  vmul: number;
  hx: number; hz: number;
  sx: number; sz: number;
  paid: boolean;
  drop: boolean;
  /** On a route made round bodies, which does not begin at a node: no backing along it. */
  rerouted: boolean;
  replanT: number;
  replans: number;
  retT: number;
  /** After a step aside that could not be made, how long before this body is asked to make way again. */
  noWayT: number;
  noLatT: number;
  /** The furthest along its route it has been, and how long since it got further. */
  bestProg: number;
  noProgT: number;
  legs: number;
  block: string;
  /** The visit has been given up (nothing moved for the failsafe time): it goes for the door by any free way, and is taken away only if it cannot get there for a further `VANISH_S` while no one sees it. */
  gaveUp: boolean;
  failT: number;
};

type Pending = { spec: VisitSpec; at: number; born: number; mateOf: number; /** A debug visit: not stopped by `hold`. */ forced?: boolean };

export type RoomSim = {
  readonly room: InsideRoom;
  readonly nav: Nav;
  readonly shop: Shop;
  readonly queue: Queue;
  readonly actors: Actor[];
  readonly door: NavNode;
  /** Where bodies come in from and go out to when the street door is drawn propped open (`Design.doorPropped`): `OUTSIDE_M` beyond the door's plane, in view; null when the door is drawn shut (arrivals and departures then wait for the player to look away). */
  readonly out: { x: number; z: number } | null;
  readonly counter: NavNode;
  readonly marks: NavNode[];
  readonly blocks: Block[];
  readonly keyed: number;
  /** The step of the day (wraps), and steps taken since the last reset (monotone). */
  step: number;
  abs: number;
  /** How many times the room has been warmed (reset and stepped from before the time asked): on entering, and after a jump of the hour. */
  warms: number;
  /** A warm-up is in hand: begun and not at the time asked yet (`advanceSliced`). */
  warming: boolean;
  ready: boolean;
  /** The fraction of a step the last `advanceTo` time was past its step, for interpolation. */
  alpha: number;
  pending: Pending[];
  reserved: Int32Array;
  lastEnd: number[];
  lastSlot: number;
  serial: number;
  started: number;
  ended: number;
  forced: number;
  /** Of those, the visits ended because the bodies were stuck (not by the closing time). */
  jams: number;
  skipped: number;
  /** Why arrivals were skipped: closing or held, waited too long, the cap, no slot, no stop that suits, no free stop. */
  skipWhy: number[];
  /** Debug: stop new arrivals; the most shoppers allowed. */
  hold: boolean;
  cap: number;
  player: boolean;
  playerAtCounter: boolean;
  /** The player of the step being stepped, for `park` to say who saw a body taken away. */
  seenBy: LocalFeed | null;
  /** The room's people were placed without the player (a warm-up is done with none, and a room kept warm is stepped with none): the next step with the player in it clears the bodies from round them (`clearAround`). */
  guard: boolean;
  /** Each body taken away (not walked out of the door) while the player was there: its distance from them and the cosine of its angle from their facing (2 if their facing is not known). */
  vanishes: number[];
  /** Debug and test: every visit's first start and last end, as (serial, step) pairs, when `log` is on. */
  log: { serial: number; visit: number; slot: number; kind: "start" | "end"; abs: number }[] | null;
};

// ---- numbers
const DAY_STEPS = Math.round((24 * HOUR_S) / STEP);
const SLOT_STEPS = Math.round(ARRIVAL_SLOT / STEP);
const WARM_STEPS = Math.round((WARM_S + MEMORY_S) / STEP);
const REST_STEPS = Math.round(REST_S / STEP);
/** The least between two bodies, in a line, and from the player's hull; and how near the player a body begins to step away. */
const GAP = 0.75;
const LINE_GAP = 0.95;
/** The nearest two browsers may stand at the same shelf (m): a stop is not taken while another browser stands or is bound for one nearer than this. */
export const BROWSE_GAP = 0.9;
const PLAYER_GAP = HULL_RADIUS + 0.3;
const PLAYER_SOFT = HULL_RADIUS + 0.5;
/** How near the player a body on its way out comes: held a metre short of their hull's edge's reach (a body nearer than that fills the player's view), facing the door, until there is room. */
const LEAVER_GAP = HULL_RADIUS + 0.6;
/** How near the door (m) the player is for it to be the door they hold, and the larger gap to hold: a player farther in the room (parked at the till, in a narrow way) is passed at the ordinary one. */
const LEAVER_DOOR_ZONE = 2.6;
function playerGapOf(sim: RoomSim, a: Actor, local: LocalFeed | null): number {
  const leaving = a.state === "leaving" || (a.state === "aside" && a.resume === "leaving") || a.leg === "exit" || a.leg === "out";
  return leaving && local !== null && dist(local.x, local.z, sim.door.x, sim.door.z) < LEAVER_DOOR_ZONE ? LEAVER_GAP : PLAYER_GAP;
}
/** How a body speeds up and slows down (m/s squared): from rest to a walking pace, or back, in about half a second. */
const ACC = 2.4;
const DEC = 2.4;
/** How fast a body turns (rad/s: 240 degrees a second), and fast it turns to face the detective who is talking to it (180 degrees in half a second). */
export const TURN = (240 * Math.PI) / 180;
export const TALK_TURN = Math.PI / 0.5;
/** The cruising speeds a body walks at (m/s). */
export const CRUISE_MIN = 1.1;
export const CRUISE_MAX = 1.35;
/** A body turned further than this from the way it is going (rad) stands and turns first; and the most it may go sideways or back in a step (m), which holds it to a sine of the angle at its speed. */
export const TURN_FIRST = 1.0;
export const SIDE_STEP = 0.03;
/** How far from the way it is about to step (rad) a body that steps aside or backs off is let go: a sine of this at its speed is within `SIDE_STEP`. */
const ALIGNED = 0.4;
const ASIDE_SPEED = 1.0;
const ASIDE_DIST = 0.55;
const SEEN_RANGE = 9;
/** How near the door node, or the lane from the street to it, the player must be for the doorway to be blocked (m); how near a body may be placed to the player when the room's people are put (m); how far short of the door's plane (m) an arrival waits in the street. */
const DOORWAY_R = 1.5;
const LANE_R = 1.0;
const PLACE_CLEAR = 1.5;
const IN_HOLD = OUTSIDE_M - 0.3;
const GATE_MAX = 6;
const CLOSE_DROP = 36;
const CLOSE_FORCE = 28;
/** How long a body that gave its visit up and cannot reach the door is kept before it may be taken away unseen (s), and how far and in what cone the player sees. */
const VANISH_S = 20;
const VIEW_COS = 0.3;

/** Whether the player sees a place: within `SEEN_RANGE` and, if their facing is known, in front of them (a 72 degree cone either side). A place at the player's own feet is seen. */
function seenBy(local: LocalFeed | null, x: number, z: number): boolean {
  if (local === null) return false;
  const dx = x - local.x;
  const dz = z - local.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d > SEEN_RANGE) return false;
  if (d < 1.5 || local.fx === undefined || local.fz === undefined) return true;
  return (local.fx * dx + local.fz * dz) / d > VIEW_COS;
}

const PX = { x: 0, z: 0, dx: 0, dz: 1 };

function posAt(r: Route, s: number): void {
  const pts = r.pts;
  const n = pts.length / 2;
  let acc = 0;
  for (let i = 0; i < n - 1; i++) {
    const x0 = pts[2 * i] as number;
    const z0 = pts[2 * i + 1] as number;
    const dx = (pts[2 * i + 2] as number) - x0;
    const dz = (pts[2 * i + 3] as number) - z0;
    const l = Math.sqrt(dx * dx + dz * dz);
    if (s <= acc + l || i === n - 2) {
      const t = l > 1e-6 ? Math.min(1, Math.max(0, (s - acc) / l)) : 0;
      PX.x = x0 + dx * t;
      PX.z = z0 + dz * t;
      if (l > 1e-6) {
        PX.dx = dx / l;
        PX.dz = dz / l;
      }
      return;
    }
    acc += l;
  }
  PX.x = pts[0] as number;
  PX.z = pts[1] as number;
}

/** How far ahead of `s` along a route its next corner of more than `MIN_CORNER` radians is (m, within `CORNER_LOOK`), and how sharp: Infinity for none. */
const CORNER = { d: Infinity, angle: 0 };
const MIN_CORNER = 0.6;
const CORNER_LOOK = 2;
/** The speed a body goes round a sharp corner at (m/s). */
const CORNER_SPEED = 0.45;
function cornerAhead(r: Route, s: number): void {
  const pts = r.pts;
  const n = pts.length / 2;
  CORNER.d = Infinity;
  CORNER.angle = 0;
  let acc = 0;
  for (let i = 0; i < n - 2; i++) {
    const x0 = pts[2 * i] as number;
    const z0 = pts[2 * i + 1] as number;
    const x1 = pts[2 * i + 2] as number;
    const z1 = pts[2 * i + 3] as number;
    const l = Math.sqrt((x1 - x0) * (x1 - x0) + (z1 - z0) * (z1 - z0));
    acc += l;
    if (acc <= s || l < 1e-6) continue;
    if (acc - s > CORNER_LOOK) return;
    const x2 = pts[2 * i + 4] as number;
    const z2 = pts[2 * i + 5] as number;
    const l2 = Math.sqrt((x2 - x1) * (x2 - x1) + (z2 - z1) * (z2 - z1));
    if (l2 < 1e-6) continue;
    const turn = Math.abs(angleTo(Math.atan2(x1 - x0, z1 - z0), Math.atan2(x2 - x1, z2 - z1)));
    if (turn >= MIN_CORNER) {
      CORNER.d = acc - s;
      CORNER.angle = turn;
      return;
    }
  }
}

/** A route that begins where the body is: the grid's first point may be a cell's centre a little way off (a body standing against the furniture), and a walk that began there would be a jump. */
function anchored(r: Route | null, x: number, z: number): Route | null {
  if (r === null) return null;
  const d = dist(r.pts[0] as number, r.pts[1] as number, x, z);
  if (d < 0.02) return r;
  const pts = new Float32Array(r.pts.length + 2);
  pts[0] = x;
  pts[1] = z;
  pts.set(r.pts, 2);
  return { pts, len: r.len + d };
}

const dist = (ax: number, az: number, bx: number, bz: number): number => Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz));
const faceYaw = (n: NavNode): number => Math.atan2(n.fx, n.fz);
const mod = (a: number, m: number): number => a - Math.floor(a / m) * m;

function newActor(slot: number): Actor {
  return {
    slot, visit: 0, serial: 0, state: "parked", x: 0, z: 0, px: 0, pz: 0, yaw: 0, pyaw: 0, faceTo: NaN, hold: 0, turnWant: NaN, speed: 0, job: "wait", moving: false, parked: true, stateT: 0, standT: 0, blocked: false, age: 0, stopsLeft: 0,
    spec: null, stops: [], idx: 0, at: null, to: null, route: null, prog: 0, leg: "none", bx: 0, bz: 0, ox: 0, oz: 0, tox: 0, toz: 0, aside: 0, home: null, homeTo: null, homeLeg: "none", resume: "walk", asideT: 0, clearT: 0, blockT: 0, gateT: 0,
    abandon: false, vmul: 1, hx: 0, hz: 1, sx: 0, sz: 0, paid: false, drop: false, rerouted: false, replanT: 0, replans: 0, retT: 0, noWayT: 0, noLatT: 0, bestProg: 0, noProgT: 0, legs: 0, block: "", gaveUp: false, failT: 0,
  };
}

export function newRoomSim(room: InsideRoom): RoomSim {
  const nav = navOf(room);
  const shop = shopOf(room);
  const door = nav.nodeAt("door") as NavNode;
  const counter = nav.nodeAt("counter") as NavNode;
  const marks: NavNode[] = [];
  for (let k = 1; ; k++) {
    const n = nav.nodeAt(`queue${k}`);
    if (n === undefined) break;
    marks.push(n);
  }
  const posts = nav.nodes.filter((n) => n.name.startsWith("staffpost:"));
  const keyed = keyOf(room);
  const actors: Actor[] = [];
  for (let s = 0; s < (shop.staff2 ? 5 : 4); s++) actors.push(newActor(s));
  const dOut = room.design.arrive.d + OUTSIDE_M;
  const out = room.design.doorPropped === true ? { x: door.x - door.fx * dOut, z: door.z - door.fz * dOut } : null;
  return {
    room, nav, shop, queue: newQueue(marks, counter), actors, door, out, counter, marks, blocks: roundsOf(shop, posts, keyed), keyed,
    step: 0, abs: 0, warms: 0, warming: false, ready: false, alpha: 0, pending: [], reserved: new Int32Array(nav.nodes.length), lastEnd: [-1e9, -1e9, -1e9, -1e9, -1e9], lastSlot: -1, serial: 0, started: 0, ended: 0, forced: 0, jams: 0, skipped: 0, skipWhy: [0, 0, 0, 0, 0, 0],
    hold: false, cap: MAX_SHOPPERS, player: false, playerAtCounter: false, seenBy: null, guard: false, vanishes: [], log: null,
  };
}

function reset(sim: RoomSim): void {
  for (let i = 0; i < sim.actors.length; i++) sim.actors[i] = newActor(i);
  sim.queue.members.length = 0;
  sim.queue.outcomes.length = 0;
  sim.queue.servedWho = null;
  sim.pending.length = 0;
  sim.reserved.fill(0);
  for (let i = 0; i < 5; i++) sim.lastEnd[i] = -1e9;
  sim.lastSlot = -1;
  sim.abs = 0;
  sim.player = false;
  sim.playerAtCounter = false;
}

/**
 * Brings the room to time `T` (s since midnight of the game day, any real; the day wraps), whole: steps of `STEP`. A gap of over 20 s, or a step back, warms the room again (reset, then stepped from `WARM_S + MEMORY_S`
 * before `T` with no local player). `local` is the player, or null. (The page uses `advanceSliced`, which does the same in pieces.)
 */
export function advanceTo(sim: RoomSim, T: number, local: LocalFeed | null): void {
  advanceSliced(sim, T, local, Infinity, zeroClock);
}

const zeroClock = (): number => 0;

/** The steps from the sim's time to the time asked, wrapped to a day's half either way. */
function gapTo(sim: RoomSim, target: number): number {
  let d = target - sim.step;
  if (d < -DAY_STEPS / 2) d += DAY_STEPS;
  if (d > DAY_STEPS / 2) d -= DAY_STEPS;
  return d;
}

const targetOf = (T: number): number => mod(Math.floor(T / STEP + 1e-6), DAY_STEPS);

/** Whether the room, to be at time `T`, must be warmed (or is being): never warmed, a step back, or a gap of over 20 s. */
export function needsWarm(sim: RoomSim, T: number): boolean {
  if (sim.warming || !sim.ready) return true;
  const d = gapTo(sim, targetOf(T));
  return d < 0 || d > 200;
}

/** The arrival slots of a plan worked between two looks at the clock while slicing. */
const PLAN_LOOK = 4;
/** The steps taken between two looks at the clock while slicing (a look costs a little: it is made every this many steps). */
const LOOK_EVERY = 4;

/**
 * As `advanceTo`, but a warm-up is done in slices: it steps at most about `budgetMs` of `clock()` (a look every `LOOK_EVERY` steps) and returns false while the room is still being warmed (the warm-up goes on at
 * the next call, toward the time then asked: the schedule is a function of the clock, so a warm-up that began earlier ends in the room a whole one made at the end would). True once the room is at `T`.
 * The ordinary steps to a time not far on are not sliced (a few at a frame).
 */
export function advanceSliced(sim: RoomSim, T: number, local: LocalFeed | null, budgetMs: number, clock: () => number): boolean {
  const exact = T / STEP;
  const target = targetOf(T);
  sim.alpha = Math.min(1, Math.max(0, exact - Math.floor(exact + 1e-6)));
  let d = gapTo(sim, target);
  if (!sim.warming && sim.ready && d >= 0 && d <= 200) {
    for (let i = 0; i < d; i++) stepOnce(sim, local);
    return true;
  }
  // The day's plan of arrivals is a one-off the first warm-up needs: it is worked first, in slices of a few arrival slots between looks at the clock, and the warm-up itself starts (its time is the time asked then) once it is made.
  const t0 = clock();
  while (planProgress(sim.room) < PLAN_SLOTS) {
    planWork(sim.room, sim.keyed, PLAN_LOOK);
    if (clock() - t0 >= budgetMs) return false;
  }
  if (!sim.warming || d < 0 || d > WARM_STEPS + 200) {
    reset(sim);
    sim.step = mod(target - WARM_STEPS, DAY_STEPS);
    sim.ready = false;
    sim.warming = true;
    sim.warms++;
    d = WARM_STEPS;
  }
  let n = 0;
  while (d > 0) {
    stepOnce(sim, null);
    d--;
    if (++n % LOOK_EVERY === 0 && clock() - t0 >= budgetMs) break;
  }
  if (d > 0) return false;
  sim.warming = false;
  sim.ready = true;
  sim.guard = true;
  return true;
}

/** Where an actor is `alpha` of the way from its last step to this one. */
export function place(sim: RoomSim, slot: number, alpha: number): { x: number; z: number; yaw: number; parked: boolean } {
  const a = sim.actors[slot];
  if (a === undefined) return { x: 0, z: 0, yaw: 0, parked: true };
  const t = Math.min(1, Math.max(0, alpha));
  // (The heading goes the short way round between the two steps' too: a turn is drawn as it is made, not in tenths of a second.)
  const dy = a.yaw - a.pyaw;
  return { x: a.px + (a.x - a.px) * t, z: a.pz + (a.z - a.pz) * t, yaw: a.pyaw + (dy - Math.PI * 2 * Math.round(dy / (Math.PI * 2))) * t, parked: a.parked };
}

// ---------------------------------------------------------------------------------------------------------------------------------------------- one step

function stepOnce(sim: RoomSim, local: LocalFeed | null): void {
  sim.step = (sim.step + 1) % DAY_STEPS;
  sim.abs++;
  sim.seenBy = local;
  const tod = sim.step * STEP;
  const openS = sim.shop.open * HOUR_S;
  const closeS = sim.shop.close * HOUR_S;
  const open = tod >= openS && tod < closeS;
  const untilClose = open ? closeS - tod : -1;
  const now = sim.abs * STEP;

  if (sim.step % SLOT_STEPS === 0 && !sim.hold) {
    const spec = arrivalAt(sim.room, sim.step / SLOT_STEPS);
    if (spec !== null) sim.pending.push({ spec, at: sim.abs + Math.round((spec.start - tod) / STEP), born: now, mateOf: 0 });
  }
  if (sim.guard && local !== null) {
    sim.guard = false;
    clearAround(sim, local);
  }
  // The player in the line.
  let tillBlocked = false;
  if (local !== null) {
    let at = -1;
    if (dist(local.x, local.z, sim.counter.x, sim.counter.z) < 0.5) {
      playerIn(sim.queue, "counter");
      tillBlocked = true;
      at = 0;
    } else {
      for (let k = 0; k < sim.marks.length; k++) {
        const m = sim.marks[k] as NavNode;
        if (dist(local.x, local.z, m.x, m.z) < 0.5) {
          playerIn(sim.queue, k + 1);
          at = k + 1;
          break;
        }
      }
    }
    if (at < 0) leave(sim.queue, PLAYER);
  } else leave(sim.queue, PLAYER);
  sim.playerAtCounter = tillBlocked;

  if (!open) {
    // At the close a body that is still in the room and that the player sees goes on out of the door (never taken away in front of them); one unseen is taken away.
    for (const a of sim.actors) {
      if (a.parked) continue;
      if (seenBy(local, a.x, a.z)) stepActor(sim, a, local, -1);
      else park(sim, a, true);
    }
    if (local !== null) pushOut(sim, local);
    sim.pending.length = 0;
  } else {
    processPending(sim, local, untilClose, now);
    if (sim.shop.staff2 && untilClose > 60) spawnStaff(sim, local);
    for (const a of sim.actors) {
      if (a.parked) continue;
      stepActor(sim, a, local, untilClose);
    }
    if (local !== null) pushOut(sim, local);
  }
  const closing = untilClose >= 0 && untilClose < CLOSE_DROP;
  stepQueue(sim.queue, now, STEP, tillBlocked, (who) => (closing ? 6 : sim.actors[who]?.spec?.transaction ?? 18), (who) => {
    const a = sim.actors[who];
    return a !== undefined && !a.parked && a.at === sim.counter && a.route === null && a.aside === 0;
  });
}

// ---------------------------------------------------------------------------------------------------------------------------------------------- arrivals

/**
 * Which slot each arrival of the day takes, decided once for the room by a nominal reckoning of when each slot is busy (a visit's expected length, then the slot's rest), not by how the bodies happened to fare.
 * It is a pure function of the room, so every machine, and a room found again after a break, gives the same visit to the same slot; the stepping then only skips a visit whose slot is not free when it comes
 * (it ran long). A pair's mate takes one of the browsing slots.
 */
type DayPlan = { slot: Int8Array; mate: Int8Array };
const PLANS = new WeakMap<InsideRoom, DayPlan>();

const nominalLen = (v: VisitSpec): number => v.landing.secs + v.landing.pause + v.stops.reduce((x, st) => x + st.dwell + 7, 7) + v.transaction + 16;

/** A plan being made: a day's arrival slots are worked in order, a few at a time when the page makes one in slices (`planWork`). */
type PlanBuild = { plan: DayPlan; k: number; freeAt: number[]; last: number };
const BUILDS = new WeakMap<InsideRoom, PlanBuild>();
const PLAN_SLOTS = Math.round((24 * HOUR_S) / ARRIVAL_SLOT);

/** How many of the day's arrival slots the room's plan has worked (`PLAN_SLOTS` when it is made); a unit of the work, for a test. */
export function planProgress(room: InsideRoom): number {
  return PLANS.has(room) ? PLAN_SLOTS : (BUILDS.get(room)?.k ?? 0);
}

/** Works up to `count` more of the day's arrival slots of the room's plan; the plan once it is made, else null. */
function planWork(room: InsideRoom, keyed: number, count: number): DayPlan | null {
  const made = PLANS.get(room);
  if (made !== undefined) return made;
  let b = BUILDS.get(room);
  if (b === undefined) {
    b = { plan: { slot: new Int8Array(PLAN_SLOTS).fill(-1), mate: new Int8Array(PLAN_SLOTS).fill(-1) }, k: 0, freeAt: [0, 0, 0, 0], last: -1 };
    BUILDS.set(room, b);
  }
  const plan = b.plan;
  const freeAt = b.freeAt;
  for (let end = Math.min(PLAN_SLOTS, b.k + count); b.k < end; b.k++) {
    const k = b.k;
    const v = arrivalAt(room, k);
    if (v === null) continue;
    const hour = Math.floor(v.start / HOUR_S);
    const order = [0, 1, 2, 3].sort((a, c) => hashN(keyed, hour, a, 77) - hashN(keyed, hour, c, 77));
    let best = -1;
    let bestKept = 0;
    for (let pass = 0; pass < 2 && best < 0; pass++) {
      for (const s of order) {
        if ((freeAt[s] as number) > v.start || (pass === 0 && s === b.last)) continue;
        let kept = 0;
        for (const st of v.stops) if (suitsSlot(s, st.job)) kept++;
        if (kept > bestKept) {
          best = s;
          bestKept = kept;
        }
      }
    }
    if (best < 0) continue;
    plan.slot[k] = best;
    freeAt[best] = v.start + nominalLen(v) + REST_S;
    b.last = best;
    if (v.kind === "pair") {
      for (const s of order) {
        if (s === WAIT_SLOT || s === best || (freeAt[s] as number) > v.start + 2) continue;
        plan.mate[k] = s;
        freeAt[s] = v.start + 2 + nominalLen(v) + REST_S;
        break;
      }
    }
  }
  if (b.k < PLAN_SLOTS) return null;
  PLANS.set(room, plan);
  BUILDS.delete(room);
  return plan;
}

const planOf = (room: InsideRoom, keyed: number): DayPlan => planWork(room, keyed, PLAN_SLOTS) as DayPlan;

/** Whether a stop of that job suits a slot: every shopper's slot does every job (the clip is chosen for what the body is doing each frame, `roomClips.ts`, not once for the slot). */
export const suitsSlot = (slot: number, job: Job): boolean => {
  void slot;
  void job;
  return true;
};

function doorSeen(sim: RoomSim, local: LocalFeed | null): boolean {
  if (local === null || sim.out !== null) return false;
  const dx = sim.door.x - local.x;
  const dz = sim.door.z - local.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d > SEEN_RANGE) return false;
  if (d < 2.5) return true;
  if (local.fx === undefined || local.fz === undefined) return true;
  return (local.fx * dx + (local.fz as number) * dz) / d > 0.5;
}

function bodyNear(sim: RoomSim, x: number, z: number, r: number, local: LocalFeed | null, except: Actor | null): boolean {
  for (const o of sim.actors) if (o !== except && !o.parked && dist(x, z, o.x, o.z) < r) return true;
  return local !== null && dist(x, z, local.x, local.z) < r + 0.4;
}

function pickSlot(sim: RoomSim, stops: readonly Stop[], regular: boolean, avoid: number, rested = true): { slot: number; kept: number } | null {
  const hour = Math.floor((sim.step * STEP) / HOUR_S);
  const order = [0, 1, 2, 3].sort((a, b) => hashN(sim.keyed, hour, a, 77) - hashN(sim.keyed, hour, b, 77));
  let best = -1;
  let bestKept = 0;
  for (let pass = 0; pass < 2 && best < 0; pass++) {
    for (const s of order) {
      const a = sim.actors[s] as Actor;
      if (!a.parked || s === avoid) continue;
      if (rested && sim.abs - (sim.lastEnd[s] as number) < REST_STEPS) continue;
      if (pass === 0 && s === sim.lastSlot) continue;
      let kept = 0;
      for (const st of stops) if (suitsSlot(s, st.job)) kept++;
      if (kept > bestKept) {
        best = s;
        bestKept = kept;
      }
    }
  }
  return best < 0 ? null : { slot: best, kept: bestKept };
}

/** The stops a mate takes: for each of the leader's, the nearest other stop of the room that is still free. */
function mateStops(sim: RoomSim, stops: readonly Stop[]): Stop[] {
  const out: Stop[] = [];
  const taken: string[] = stops.map((s) => s.node);
  for (const st of stops) {
    const from = sim.nav.nodeAt(st.node) as NavNode;
    let best: NavNode | null = null;
    let bd = 1e9;
    for (const n of sim.nav.nodes) {
      if (!n.name.startsWith("stop:") || taken.includes(n.name)) continue;
      const d = dist(n.x, n.z, from.x, from.z);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    if (best === null) continue;
    taken.push(best.name);
    const job: Job = best.kind === "notice" ? "read" : best.kind === "coffee" ? "coffee" : "browse";
    out.push({ node: best.name, job, dwell: Math.round(Math.min(job === "browse" ? 11.5 : 99, st.dwell * 0.8 + (job === "read" ? 14 : job === "coffee" ? 6 : 3)) * 10) / 10 });
  }
  return out;
}

function processPending(sim: RoomSim, local: LocalFeed | null, untilClose: number, now: number): void {
  for (let i = 0; i < sim.pending.length; ) {
    const p = sim.pending[i] as Pending;
    if (p.at > sim.abs) {
      i++;
      continue;
    }
    const r = trySpawn(sim, p, local, untilClose, now);
    if (r === "wait") {
      i++;
      continue;
    }
    sim.pending.splice(i, 1);
    if (r === "skip") sim.skipped++;
  }
}

function trySpawn(sim: RoomSim, p: Pending, local: LocalFeed | null, untilClose: number, now: number): "done" | "wait" | "skip" {
  const spec = p.spec;
  const no = (why: number): "skip" => {
    sim.skipWhy[why] = (sim.skipWhy[why] as number) + 1;
    return "skip";
  };
  if (untilClose < 60 || (sim.hold && p.forced !== true)) return no(0);
  // (A visit a rig operator made up waits as long as the doorway needs: it is theirs to see.)
  if (now - p.born > 12 && p.forced !== true) return no(1);
  let present = 0;
  for (let s = 0; s < 4; s++) if (!(sim.actors[s] as Actor).parked) present++;
  if (present >= Math.min(MAX_SHOPPERS, sim.cap)) return no(2);
  let stops: Stop[] = spec.stops;
  if (spec.kind === "regular") stops = [{ node: "staffpost:till", job: "chat", dwell: (spec.stops[0] as Stop).dwell }];
  if (p.mateOf !== 0) stops = mateStops(sim, spec.stops);
  // The slot the day's plan gives this arrival (a visit made up on the spot, a debug one, has none: the first slot that fits).
  const k = (spec.id - 1) % 1000;
  const plan = planOf(sim.room, sim.keyed);
  let picked: { slot: number; kept: number } | null;
  if (spec.id >= 1 && spec.id <= plan.slot.length + 1000 && k < plan.slot.length && spec.id < 100000) {
    const slot = p.mateOf !== 0 ? (plan.mate[k] as number) : (plan.slot[k] as number);
    picked = slot < 0 ? null : { slot, kept: 1 };
    const a0 = picked === null ? null : (sim.actors[picked.slot] as Actor);
    if (a0 === null || !a0.parked || sim.abs - (sim.lastEnd[a0.slot] as number) < REST_STEPS) return no(3);
  } else picked = pickSlot(sim, stops, spec.kind === "regular", -1, p.forced !== true);
  if (picked === null) return no(3);
  // Never the slot of the visit before when another that suits is free (the plan decides by the nominal day; the bodies may have run early).
  if (picked.slot === sim.lastSlot) {
    const hour = Math.floor((sim.step * STEP) / HOUR_S);
    const order = [0, 1, 2, 3].sort((x, y) => hashN(sim.keyed, hour, x, 77) - hashN(sim.keyed, hour, y, 77));
    for (const j of order) {
      const o = sim.actors[j] as Actor;
      if (j === picked.slot || !o.parked || sim.abs - (sim.lastEnd[j] as number) < REST_STEPS) continue;
      if (!stops.some((st) => suitsSlot(j, st.job))) continue;
      picked = { slot: j, kept: 1 };
      break;
    }
  }
  const kept: AStop[] = [];
  for (const st of stops) {
    const node = sim.nav.nodeAt(st.node);
    if (node !== undefined && suitsSlot(picked.slot, st.job)) kept.push({ node, job: st.job, dwell: st.dwell });
  }
  if (kept.length === 0) return no(4);
  // The doorway must be clear of bodies and of the player, and out of the player's sight (for up to GATE_MAX s).
  // (A visit a rig operator made up comes whoever stands at the door, as the room's `goin` puts the player on its node: the body that lands on them is pushed out; the day's own wait for the player to step away.)
  // (A body comes in from the street whoever stands in the doorway: it waits out there, `stepWalk`.)
  const watcher = p.forced === true || sim.out !== null ? null : local;
  if (bodyNear(sim, sim.door.x, sim.door.z, 1.0, watcher, null) || (sim.out !== null && (bodyNear(sim, sim.out.x, sim.out.z, 0.9, null, null) || laneInUse(sim)))) return "wait";
  if (watcher !== null && now - p.born < GATE_MAX && doorSeen(sim, watcher)) return "wait";
  // The first stop that is free is where it lands toward.
  let first = -1;
  for (let k = 0; k < kept.length; k++) {
    const st = kept[k] as AStop;
    if (stopFree(sim, st, null, p.forced === true) && sim.nav.route(sim.door, st.node) !== null) {
      first = k;
      break;
    }
  }
  if (first < 0) return no(5);
  const a = sim.actors[picked.slot] as Actor;
  const serial = ++sim.serial;
  Object.assign(a, newActor(a.slot));
  a.serial = serial;
  a.visit = spec.id;
  a.spec = spec;
  a.stops = kept.slice(first);
  a.idx = 0;
  a.parked = false;
  a.at = sim.door;
  const from = sim.out ?? sim.door;
  a.x = a.px = a.bx = from.x;
  a.z = a.pz = a.bz = from.z;
  a.yaw = a.pyaw = faceYaw(sim.door);
  a.vmul = 0.94 + 0.12 * hashN(sim.keyed, a.visit, 1, 90);
  a.sx = a.x;
  a.sz = a.z;
  sim.reserved[(a.stops[0] as AStop).node.id] = serial;
  sim.lastSlot = a.slot;
  sim.started++;
  sim.log?.push({ serial, visit: a.visit, slot: a.slot, kind: "start", abs: sim.abs });
  // Landing: the first route, a short way in at half speed.
  const first0 = a.stops[0] as AStop;
  a.route = sim.nav.route(sim.door, first0.node);
  a.to = first0.node;
  a.leg = "stop";
  a.prog = 0;
  a.state = "landing";
  a.job = "wait";
  if (sim.out !== null) comeIn(sim, a);
  if (spec.kind === "pair" && p.mateOf === 0 && spec.mate !== null) {
    const delay = p.forced === true ? 5 : 12 + Math.round(10 * hashN(sim.keyed, a.visit, 2, 90));
    const mate: VisitSpec = { ...spec, id: spec.mate, kind: "solo", speed: Math.round((spec.speed * (0.93 + 0.14 * hashN(sim.keyed, a.visit, 3, 90))) * 10) / 10, mate: null, landing: { ...spec.landing, pause: spec.landing.pause + 0.3 } };
    sim.pending.push({ spec: mate, at: sim.abs + delay, born: now, mateOf: serial, ...(p.forced === true ? { forced: true } : {}) });
  }
  return "done";
}

/** Whether the player stands in the doorway: within `DOORWAY_R` of the door node or `LANE_R` of the lane from the street to it. Only a room whose door is drawn propped open has a lane. */
function doorwayBlocked(sim: RoomSim, local: LocalFeed | null): boolean {
  if (local === null || sim.out === null) return false;
  if (dist(local.x, local.z, sim.door.x, sim.door.z) < DOORWAY_R) return true;
  return nearLane(sim, local.x, local.z, LANE_R);
}

/** Whether a place is within `r` of the lane from `out` to the door node. */
function nearLane(sim: RoomSim, x: number, z: number, r: number): boolean {
  const o = sim.out as { x: number; z: number };
  const lx = sim.door.x - o.x;
  const lz = sim.door.z - o.z;
  const l2 = lx * lx + lz * lz || 1;
  const t = Math.min(1, Math.max(0, ((x - o.x) * lx + (z - o.z) * lz) / l2));
  return dist(x, z, o.x + lx * t, o.z + lz * t) < r;
}

/**
 * The room's people were placed with no player in it (the warm-up, or a room kept warm): on the first step with the player there, nobody is left within `PLACE_CLEAR` of them, nor in the doorway lane while they stand
 * in the doorway. A body that is leaving is taken away; one on a visit is held outside the door (where the street side's blur hides it) and walks in, to the stops it has left, once the way is clear. In a room whose
 * door is drawn shut there is no outside to hold it in: it is taken away.
 */
function clearAround(sim: RoomSim, local: LocalFeed): void {
  const blocked = doorwayBlocked(sim, local);
  for (const a of sim.actors) {
    if (a.parked) continue;
    if (dist(a.x, a.z, local.x, local.z) >= PLACE_CLEAR && !(blocked && (dist(a.x, a.z, sim.door.x, sim.door.z) < DOORWAY_R || nearLane(sim, a.x, a.z, LANE_R)))) continue;
    const left = a.stops.length - a.idx;
    const first = a.stops[a.idx];
    if (sim.out === null || a.state === "leaving" || a.leg === "exit" || a.leg === "out" || (a.slot !== STAFF_SLOT && (left <= 0 || first === undefined))) {
      park(sim, a, false);
      continue;
    }
    if (a.slot !== STAFF_SLOT && first !== undefined) {
      releaseStop(sim, a);
      if ((sim.reserved[first.node.id] as number) !== 0 && (sim.reserved[first.node.id] as number) !== a.serial) {
        park(sim, a, false);
        continue;
      }
      sim.reserved[first.node.id] = a.serial;
    }
    leave(sim.queue, a.slot);
    a.stops = a.stops.slice(a.idx);
    a.idx = 0;
    a.aside = 0;
    a.home = null;
    a.homeTo = null;
    a.gaveUp = false;
    a.abandon = false;
    a.blockT = 0;
    a.noProgT = 0;
    a.bestProg = 0;
    a.speed = 0;
    a.moving = false;
    a.drop = false;
    a.at = sim.door;
    const out = sim.out;
    a.x = a.px = a.bx = out.x;
    a.z = a.pz = a.bz = out.z;
    a.ox = a.oz = 0;
    a.sx = a.x;
    a.sz = a.z;
    comeIn(sim, a);
  }
}

/** Whether a body is on its way in or out along the lane beyond the door, or is about to be (a new arrival waits, so two do not meet head on in it, or crowd the doorway). */
function laneInUse(sim: RoomSim): boolean {
  for (const o of sim.actors) if (!o.parked && (o.leg === "in" || o.leg === "out" || ((o.state === "leaving" || o.leg === "exit") && dist(o.x, o.z, sim.door.x, sim.door.z) < 3.5))) return true;
  return false;
}

/** Whether a body is on its way in along the lane (a body at the door does not go out into it). */
function inbound(sim: RoomSim): boolean {
  for (const o of sim.actors) if (!o.parked && o.leg === "in") return true;
  return false;
}

/** A body that is outside the open door walks to the door node first (its own walk, at its speed), and goes on from there as a body that came in at the door. */
function comeIn(sim: RoomSim, a: Actor): void {
  const out = sim.out as { x: number; z: number };
  a.route = { pts: new Float32Array([out.x, out.z, sim.door.x, sim.door.z]), len: dist(out.x, out.z, sim.door.x, sim.door.z) };
  a.prog = 0;
  a.to = sim.door;
  a.leg = "in";
  a.state = "walk";
  a.stateT = 0;
  a.rerouted = true;
  a.hx = (sim.door.x - out.x) / (a.route.len || 1);
  a.hz = (sim.door.z - out.z) / (a.route.len || 1);
}

/** A body at the open door goes out to `OUTSIDE_M` beyond its plane, and is taken away there. */
function goOut(sim: RoomSim, a: Actor): void {
  const out = sim.out as { x: number; z: number };
  a.route = { pts: new Float32Array([a.x, a.z, out.x, out.z]), len: dist(a.x, a.z, out.x, out.z) };
  a.prog = 0;
  a.to = sim.door;
  a.leg = "out";
  a.state = "leaving";
  a.stateT = 0;
  a.bx = a.x;
  a.bz = a.z;
  a.ox = a.oz = 0;
  a.rerouted = true;
}

function spawnStaff(sim: RoomSim, local: LocalFeed | null): void {
  const a = sim.actors[STAFF_SLOT] as Actor;
  if (!a.parked || sim.blocks.length === 0 || sim.cap === 0) return;
  if (bodyNear(sim, sim.door.x, sim.door.z, 1.0, sim.out !== null ? null : local, null) || (sim.out !== null && (bodyNear(sim, sim.out.x, sim.out.z, 0.9, null, null) || laneInUse(sim)))) return;
  if (local !== null && doorSeen(sim, local)) {
    a.gateT += STEP;
    if (a.gateT < GATE_MAX) return;
  }
  Object.assign(a, newActor(STAFF_SLOT));
  a.serial = ++sim.serial;
  a.visit = 5000;
  a.parked = false;
  a.at = sim.door;
  const from = sim.out ?? sim.door;
  a.x = a.px = a.bx = from.x;
  a.z = a.pz = a.bz = from.z;
  a.yaw = a.pyaw = faceYaw(sim.door);
  a.vmul = 1.0 + 0.3 * hashN(sim.keyed, 5000, 1, 91);
  a.sx = a.x;
  a.sz = a.z;
  a.state = "walk";
  a.job = "round";
  if (sim.out !== null) comeIn(sim, a);
  sim.started++;
  sim.log?.push({ serial: a.serial, visit: a.visit, slot: a.slot, kind: "start", abs: sim.abs });
}

function park(sim: RoomSim, a: Actor, forced: boolean): void {
  if (a.parked) return;
  if (forced && sim.seenBy !== null) {
    const l = sim.seenBy;
    const d = dist(a.x, a.z, l.x, l.z);
    sim.vanishes.push(d, l.fx === undefined || l.fz === undefined || d < 1e-6 ? 2 : (l.fx * (a.x - l.x) + l.fz * (a.z - l.z)) / d);
  }
  leave(sim.queue, a.slot);
  if (a.stops.length > 0 && a.stops[a.idx] !== undefined && (sim.reserved[(a.stops[a.idx] as AStop).node.id] as number) === a.serial) sim.reserved[(a.stops[a.idx] as AStop).node.id] = 0;
  a.parked = true;
  a.state = "parked";
  a.moving = false;
  a.speed = 0;
  a.route = null;
  a.aside = 0;
  sim.lastEnd[a.slot] = sim.abs;
  sim.ended++;
  if (forced) sim.forced++;
  sim.log?.push({ serial: a.serial, visit: a.visit, slot: a.slot, kind: "end", abs: sim.abs });
}

// ---------------------------------------------------------------------------------------------------------------------------------------------- bodies

const inLine = (a: Actor): boolean => a.state === "queue" || a.state === "served" || (a.state === "aside" && (a.resume === "queue" || a.resume === "served"));

/** The body that a move to (nx, nz) would bring too near, or null; the player is `PLAYER_BODY`. A move is held only if it brings the two nearer than they are. */
const PLAYER_BODY = newActor(-1);
function blockerOf(sim: RoomSim, a: Actor, nx: number, nz: number, local: LocalFeed | null): Actor | null {
  for (const o of sim.actors) {
    if (o === a || o.parked) continue;
    const thr = inLine(a) && inLine(o) ? LINE_GAP : GAP;
    const d2 = (nx - o.x) * (nx - o.x) + (nz - o.z) * (nz - o.z);
    if (d2 >= thr * thr) continue;
    const c2 = (a.x - o.x) * (a.x - o.x) + (a.z - o.z) * (a.z - o.z);
    if (d2 < c2 - 1e-9) return o;
  }
  if (local !== null) {
    const d2 = (nx - local.x) * (nx - local.x) + (nz - local.z) * (nz - local.z);
    const pg = playerGapOf(sim, a, local);
    if (d2 < pg * pg) {
      const c2 = (a.x - local.x) * (a.x - local.x) + (a.z - local.z) * (a.z - local.z);
      if (d2 < c2 - 1e-9) return PLAYER_BODY;
    }
  }
  return null;
}

/** The speed the bodies ahead allow: a gap of a metre or more allows anything; a hand's breadth allows a crawl. */
let BRAKE_BY: Actor | null = null;
function brakeSpeed(sim: RoomSim, a: Actor, local: LocalFeed | null): number {
  let v = 9;
  BRAKE_BY = null;
  const look = (ox: number, oz: number, thr: number, by: Actor): void => {
    const rx = ox - a.x;
    const rz = oz - a.z;
    const along = rx * a.hx + rz * a.hz;
    if (along <= 0 || along > 1.8) return;
    const lat = Math.abs(rx * a.hz - rz * a.hx);
    if (lat > 0.55) return;
    // In the line the way in to a mark is slanted to the body ahead: its nearness is the straight distance, as the hold on a move is (the way ahead alone would stop it short of its mark).
    const g = ((thr === LINE_GAP ? Math.hypot(rx, rz) : along) - thr) * 1.3;
    if (g < v) {
      v = Math.max(0, g);
      BRAKE_BY = by;
    }
  };
  for (const o of sim.actors) if (o !== a && !o.parked) look(o.x, o.z, inLine(a) && inLine(o) ? LINE_GAP : GAP, o);
  if (local !== null) look(local.x, local.z, playerGapOf(sim, a, local), PLAYER_BODY);
  return v;
}

/** The rings (m) and the number of directions a body that cannot be pushed straight out is looked for a free place in. */
const PUSH_RINGS = [0.2, 0.35, 0.5, 0.7, 0.9];
const PUSH_DIRS = 16;

/** When the player is on top of a body (they came in, or ran): the body is moved out, quickly, to a free place no nearer another body. */
function pushOut(sim: RoomSim, local: LocalFeed): void {
  for (const a of sim.actors) {
    if (a.parked) continue;
    const d = dist(a.x, a.z, local.x, local.z);
    if (d >= PLAYER_GAP) continue;
    const ux = d > 1e-6 ? (a.x - local.x) / d : a.hx;
    const uz = d > 1e-6 ? (a.z - local.z) / d : a.hz;
    const need = Math.min(0.45, PLAYER_GAP - d + 0.05);
    // Straight away from the player first, then slanting, then along: the direction that frees the most.
    const k = Math.SQRT1_2;
    const tries: [number, number][] = [[ux, uz], [k * (ux - uz), k * (uz + ux)], [k * (ux + uz), k * (uz - ux)], [-uz, ux], [uz, -ux], [k * (-ux - uz), k * (-uz + ux)], [k * (-ux + uz), k * (-uz - ux)]];
    // Where none of those is free (a body against the furniture, with the player and another body on its other sides): the nearest free places all round it, a little further each ring.
    const ring: [number, number, number][] = [];
    for (const r of PUSH_RINGS) for (let i = 0; i < PUSH_DIRS; i++) ring.push([Math.cos((i * 2 * Math.PI) / PUSH_DIRS), Math.sin((i * 2 * Math.PI) / PUSH_DIRS), r]);
    const all: [number, number, number][] = [...tries.map(([tx, tz]): [number, number, number] => [tx, tz, need]), ...ring];
    // The first place that puts the body out of the player's reach (their hull and the gap); where none does (a walker bearing down on a body in a narrow lane, the furniture on one side and another body on the other), the place that
    // frees the most, so the body keeps ahead of the player a step at a time rather than only just clear of where they are (which a walker at a pace gains on every step).
    let nx = NaN;
    let nz = NaN;
    let bestD = d + 0.02 - 1e-9;
    for (const [tx, tz, len] of all) {
      const cx = a.x + tx * len;
      const cz = a.z + tz * len;
      const dp = dist(cx, cz, local.x, local.z);
      if (dp <= bestD || !sim.nav.free(cx, cz)) continue;
      let ok = true;
      for (const o of sim.actors) if (o !== a && !o.parked && dist(cx, cz, o.x, o.z) < dist(a.x, a.z, o.x, o.z) && dist(cx, cz, o.x, o.z) < GAP) ok = false;
      if (!ok) continue;
      bestD = dp;
      nx = cx;
      nz = cz;
      if (dp >= PLAYER_GAP) break;
    }
    if (Number.isNaN(nx)) continue;
    a.x = nx;
    a.z = nz;
    if (a.route !== null && (a.aside === 0 || a.aside >= 5) && a.to !== null) {
      // Walking: the new place is where the walk goes on from.
      a.bx = nx;
      a.bz = nz;
      a.ox = a.oz = 0;
      const r = anchored(sim.nav.detour(nx, nz, a.to, []), nx, nz);
      if (r !== null) {
        a.route = r;
        a.prog = 0;
        a.bestProg = 0;
        a.rerouted = true;
        if (a.state === "landing") a.state = "look";
      }
      continue;
    }
    a.ox = a.x - a.bx;
    a.oz = a.z - a.bz;
    if (a.aside === 0) {
      a.resume = a.state;
      a.state = "aside";
      a.aside = 2;
      a.asideT = 0;
      a.clearT = 0;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------- one actor

function stepActor(sim: RoomSim, a: Actor, local: LocalFeed | null, untilClose: number): void {
  a.px = a.x;
  a.pz = a.z;
  a.pyaw = a.yaw;
  a.turnWant = NaN;
  if (a.hold > 0) a.hold = Math.max(0, a.hold - STEP);
  a.age += STEP;
  if (a.replanT > 0) a.replanT -= STEP;
  if (a.noWayT > 0) a.noWayT -= STEP;
  if (a.noLatT > 0) a.noLatT -= STEP;
  a.blocked = false;
  // The day's end and a visit's life.
  if (untilClose < CLOSE_FORCE || (a.age > LIFE_S && a.slot !== STAFF_SLOT)) a.abandon = true;
  if (untilClose < CLOSE_DROP && a.slot !== STAFF_SLOT && a.stops.length > a.idx + 1) a.stops.length = a.idx + 1;
  // A visit that has run its life, or that the close has called off, does not go on to its next stop or the line: it goes for the door from where it is.
  if (a.abandon && !a.gaveUp && a.slot !== STAFF_SLOT && a.aside < 5 && a.state !== "leaving" && (a.leg === "stop" || a.leg === "queue" || a.state === "aside")) giveUp(sim, a);
  if (a.aside !== 0 && a.aside < 5) stepAside(sim, a, local);
  else if (a.state === "look") stepLook(sim, a, local);
  else if (a.route !== null) stepWalk(sim, a, local, untilClose);
  else stepStanding(sim, a, local, untilClose);
  // Whether anyone is near enough that a body steps away.
  if (a.aside === 0 && local !== null && !a.parked && a.state !== "landing") maybeYieldToPlayer(sim, a, local);
  // A walker that has got nowhere for very long (two on one narrow way, each giving way and trying again) gives its visit up and goes for the door by any free way. It is taken away only if it cannot get there either,
  // for a further `VANISH_S`, and no one is looking at it: a body is never seen to vanish.
  if (a.route !== null) {
    if (a.leg === "in" && a.prog <= IN_HOLD + 1e-6 && doorwayBlocked(sim, local)) a.noProgT = 0;
    else if (a.prog > a.bestProg + 0.3) {
      a.bestProg = a.prog;
      a.noProgT = 0;
    } else a.noProgT += STEP;
  } else a.noProgT = 0;
  const lane = a.leg === "in" || a.leg === "out";
  if (!a.parked && !a.gaveUp && a.noProgT > 25 && !lane) giveUp(sim, a);
  // Held in the lane to the street for long: kept where it is while anyone sees it, taken away when no one does.
  if (!a.parked && lane && a.noProgT > 25 && !seenBy(local, a.x, a.z)) {
    sim.jams++;
    park(sim, a, true);
    return;
  }
  if (a.gaveUp && !a.parked) {
    let waited = 0;
    if (a.route !== null) {
      a.failT = 0;
      waited = a.noProgT;
    } else if (!(a.state === "leaving" && a.at === sim.door)) {
      a.failT += STEP;
      waited = a.failT;
      if (waited > 2 && Math.floor(waited / 5) !== Math.floor((waited - STEP) / 5)) giveUpRoute(sim, a);
    }
    if (waited > VANISH_S && !seenBy(local, a.x, a.z)) {
      sim.jams++;
      park(sim, a, true);
      return;
    }
    if (waited > VANISH_S && a.route !== null && Math.floor(waited / 5) !== Math.floor((waited - STEP) / 5)) giveUpRoute(sim, a);
  }
  // Heading and bookkeeping.
  turnToward(a, desiredYaw(sim, a));
  a.moving = a.speed > 0.08 || (a.aside !== 0 && a.aside !== 2);
  if (dist(a.x, a.z, a.sx, a.sz) > 0.3) {
    a.sx = a.x;
    a.sz = a.z;
    a.standT = 0;
  a.bestProg = 0;
  a.noProgT = 0;
  } else a.standT += STEP;
  a.stopsLeft = Math.max(0, a.stops.length - a.idx);
}

/** Gives the visit up: no more stops, out of the line, and a way to the door round whatever stands in the way (the bodies are not in the way's reckoning: they are asked to give way as the walk meets them). */
function giveUp(sim: RoomSim, a: Actor): void {
  a.gaveUp = true;
  a.abandon = true;
  a.failT = 0;
  releaseStop(sim, a);
  leave(sim.queue, a.slot);
  a.idx = a.stops.length;
  a.job = "wait";
  a.drop = false;
  a.homeTo = null;
  a.home = null;
  a.aside = 0;
  a.ox = a.oz = 0;
  a.bx = a.x;
  a.bz = a.z;
  a.state = "leaving";
  a.stateT = 0;
  a.leg = "exit";
  a.to = sim.door;
  giveUpRoute(sim, a);
  a.noProgT = 0;
  a.bestProg = 0;
  a.blockT = 0;
}

/** A way for a body that stands off its node (and whose grid search finds none): straight back to the node if that is clear, then the node's own route. */
function viaNode(sim: RoomSim, a: Actor, from: NavNode, to: NavNode): Route | null {
  const r0 = from === to ? { pts: new Float32Array([from.x, from.z, to.x, to.z]), len: 0 } : sim.nav.route(from, to);
  if (r0 === null || !sim.nav.clearAlong(a.x, a.z, from.x, from.z)) return null;
  const pts = new Float32Array(r0.pts.length + 2);
  pts[0] = a.x;
  pts[1] = a.z;
  pts.set(r0.pts, 2);
  return { pts, len: r0.len + dist(a.x, a.z, from.x, from.z) };
}

/** For a body in a pocket the grid does not reach from (pushed there, with margin nowhere near): a short straight step to a place the grid does reach from, then that way. */
function escape(sim: RoomSim, a: Actor, to: NavNode): Route | null {
  for (const rad of [0.3, 0.6, 0.9, 1.3, 1.8]) {
    for (let k = 0; k < 16; k++) {
      const ang = (k * Math.PI) / 8;
      const px = a.x + Math.cos(ang) * rad;
      const pz = a.z + Math.sin(ang) * rad;
      if (!sim.nav.free(px, pz) || !sim.nav.clearAlong(a.x, a.z, px, pz)) continue;
      const r = sim.nav.detour(px, pz, to, []);
      if (r === null) continue;
      const pts = new Float32Array(r.pts.length + 2);
      pts[0] = a.x;
      pts[1] = a.z;
      pts.set(r.pts, 2);
      return { pts, len: r.len + rad };
    }
  }
  return null;
}

/** No way to the door from where the body is: it keeps its place, its visit is over, and `stepActor` takes it away only if it stays so for `VANISH_S` and is not seen. */
function stuck(sim: RoomSim, a: Actor): void {
  a.gaveUp = true;
  a.abandon = true;
  a.aside = 0;
  a.route = null;
  a.leg = "none";
  a.state = "leaving";
  void sim;
}

/** A way from where the body stands to the door, by the grid and round nothing but the furniture; if there is none the body keeps where it is (and is counted as unable to leave). */
function giveUpRoute(sim: RoomSim, a: Actor): void {
  if (dist(a.x, a.z, sim.door.x, sim.door.z) < 0.05) {
    a.at = sim.door;
    a.route = null;
    return;
  }
  const r = anchored(sim.nav.detour(a.x, a.z, sim.door, []), a.x, a.z) ?? (a.at === null ? null : viaNode(sim, a, a.at, sim.door)) ?? escape(sim, a, sim.door);
  if (r === null) {
    a.route = null;
    return;
  }
  a.route = r;
  a.prog = 0;
  a.bestProg = 0;
  a.noProgT = 0;
  a.bx = a.x;
  a.bz = a.z;
  a.ox = a.oz = 0;
  a.rerouted = true;
  a.to = sim.door;
  a.leg = "exit";
  a.state = "leaving";
}

/** The angle from `from` to `to`, the short way round (-pi to pi). */
const angleTo = (from: number, to: number): number => {
  const d = to - from;
  return d - Math.PI * 2 * Math.round(d / (Math.PI * 2));
};

/** Turns a body toward `want` by at most its turn rate in a step: that of a person walking, or, toward the detective who talks to it, the faster one. */
function turnToward(a: Actor, want: number): void {
  const dy = angleTo(a.yaw, want);
  const lim = (Number.isNaN(a.faceTo) ? TURN : TALK_TURN) * STEP;
  a.yaw += Math.abs(dy) <= lim ? dy : dy > 0 ? lim : -lim;
}

/** The heading a body at `yaw` will have after this step if it is asked to turn toward `want`. */
const turnedBy = (a: Actor, want: number): number => {
  const dy = angleTo(a.yaw, want);
  const lim = (Number.isNaN(a.faceTo) ? TURN : TALK_TURN) * STEP;
  return a.yaw + (Math.abs(dy) <= lim ? dy : dy > 0 ? lim : -lim);
};

function desiredYaw(sim: RoomSim, a: Actor): number {
  // Asked to face the detective who talks to it (once it has slowed to a stop).
  if (!Number.isNaN(a.faceTo) && a.speed < 0.3) return a.faceTo;
  // Turned where it is, before it goes (or sidesteps, or backs): the way it is about to go.
  if (!Number.isNaN(a.turnWant)) return a.turnWant;
  // One leaving who waits (for the player in the doorway, or stepped aside for them) faces the door.
  const waitsToLeave = !a.moving && (a.state === "leaving" || (a.state === "aside" && a.resume === "leaving")) && (a.aside !== 0 || a.blocked || a.route === null || a.speed < 0.05 && a.blockT > 0);
  // (Not while the way it goes leads from the door at first, as an escape route does: turned to the door it would stand to turn first and never go.)
  const toDoor = Math.atan2(sim.door.x - a.x, sim.door.z - a.z);
  if (waitsToLeave && dist(a.x, a.z, sim.door.x, sim.door.z) > 0.3 && (a.route === null || a.aside !== 0 && a.aside < 5 || !a.gaveUp || Math.abs(angleTo(toDoor, Math.atan2(a.hx, a.hz))) < TURN_FIRST)) return toDoor;
  // On a route, a body faces the way it goes (standing to turn at a corner or before its first step, it turns to it all the same).
  if ((a.aside === 0 || a.aside >= 5) && a.route !== null) return Math.atan2(a.hx, a.hz);

  if (a.aside !== 0) return a.yaw;
  switch (a.state) {
    case "look": return a.stateT < (a.spec === null ? 0.5 : a.spec.landing.pause / 2) ? Math.atan2(-sim.door.fx, -sim.door.fz) : Math.atan2(sim.counter.x - a.x, sim.counter.z - a.z);
    case "leaving": return a.at === sim.door ? Math.atan2(-sim.door.fx, -sim.door.fz) : a.yaw;
    case "served": case "queue": case "dwell": case "chat": return a.at === null ? a.yaw : faceYaw(a.at);
    default: return a.yaw;
  }
}

function setPos(a: Actor): void {
  a.x = a.bx + a.ox;
  a.z = a.bz + a.oz;
}

// ---- the walk
function startLeg(sim: RoomSim, a: Actor, to: NavNode, leg: Leg): boolean {
  const from = a.at as NavNode;
  // A body that is not at its node (it stepped aside and stayed) starts from where it stands.
  const displaced = dist(a.x, a.z, from.x, from.z) > 0.05;
  const r = displaced ? anchored(sim.nav.detour(a.x, a.z, to, []), a.x, a.z) ?? viaNode(sim, a, from, to) ?? escape(sim, a, to) : from === to ? { pts: new Float32Array([from.x, from.z, to.x, to.z]), len: 0 } : sim.nav.route(from, to);
  if (r === null) return false;
  if (displaced) {
    a.bx = a.x;
    a.bz = a.z;
    a.ox = a.oz = 0;
  }
  a.route = r;
  a.prog = 0;
  a.to = to;
  a.leg = leg;
  a.legs++;
  a.rerouted = displaced;
  a.replans = 0;
  a.vmul = (a.slot === STAFF_SLOT ? a.vmul : 0.9 + 0.2 * hashN(sim.keyed, a.visit, a.legs, 92)) * 1;
  if (leg === "home") return true;
  a.standT = 0;
  a.state = leg === "queue" ? "queue" : leg === "exit" ? "leaving" : "walk";
  a.stateT = 0;
  return true;
}

function stepWalk(sim: RoomSim, a: Actor, local: LocalFeed | null, untilClose: number): void {
  const r = a.route as Route;
  const spec = a.spec;
  a.stateT += STEP;
  const total = r.len;
  posAt(r, a.prog);
  a.hx = PX.dx;
  a.hz = PX.dz;
  let newProg: number;
  if (a.state === "landing" && spec !== null) {
    // Half speed over the first metre or two, eased: the distance along the route follows a smooth curve in the landing's time.
    const m = Math.min(spec.landing.metres, spec.landing.secs * 0.7, total * 0.8);
    const t = Math.min(1, a.stateT / spec.landing.secs);
    newProg = m * (t * t * (3 - 2 * t));
    a.speed = Math.max(0, (newProg - a.prog) / STEP);
  } else {
    const remaining = total - a.prog;
    let vmax = Math.min(CRUISE_MAX, Math.max(CRUISE_MIN, a.slot === STAFF_SLOT ? a.vmul : (spec === null ? 1.2 : spec.speed) * a.vmul));
    if (dist(a.x, a.z, sim.door.x, sim.door.z) < 1.5) vmax *= 0.65;
    const to = a.to as NavNode;
    const dTo = dist(a.x, a.z, to.x, to.z);
    if (a.leg === "stop" || a.leg === "post") vmax *= dTo < 1.5 ? 0.5 + 0.5 * (dTo / 1.5) : 1;
    else if (a.leg === "queue") vmax *= 1.1;
    const vstop = Math.sqrt(2 * DEC * Math.max(0, remaining)) + 0.12;
    // Slows for a sharp corner ahead, and goes round it slowly.
    cornerAhead(r, a.prog);
    const vcorner = CORNER.d < Infinity ? CORNER_SPEED + Math.sqrt(2 * DEC * CORNER.d) : 9;
    const free = Math.min(vmax, vstop, vcorner);
    const braked = brakeSpeed(sim, a, local);
    // Held where it stands to talk to the detective: it brakes to a stop and waits. Turned away from the way it goes (a corner, a start from standing, a talk): it slows to the speed at which what it still goes sideways in a step is small,
    // and stands to turn when it is turned far (so a body is never seen walking sideways or backwards).
    const aim = Math.atan2(a.hx, a.hz);
    const off = Math.abs(angleTo(turnedBy(a, desiredYaw(sim, a)), aim));
    const side = off > TURN_FIRST ? 0 : off < 1e-3 ? 9 : SIDE_STEP / (STEP * Math.sin(off));
    const vt = a.hold > 0 ? 0 : Math.min(free, braked, side);
    if (braked < 0.12 && free > 0.25 && remaining > 0.35 && BRAKE_BY !== null && BRAKE_BY.speed < 0.3) {
      // Stopped short of a body in the way: that is being held up as much as a hard stop is.
      a.blocked = true;
      a.blockT += STEP;
      const was = a.aside;
      onBlocked(sim, a, BRAKE_BY, local);
      // (A new route taken in the call is the one to walk on from the next step: this step's numbers are the old route's.)
      if (a.aside !== was || a.parked || a.route !== r) return;
    }
    a.speed = a.speed < vt ? Math.min(vt, a.speed + ACC * STEP) : Math.max(vt, a.speed - DEC * STEP);
    // (No faster than the sideways limit: that is the one thing not brought down by a gentle brake.)
    if (side < a.speed) a.speed = side;
    newProg = Math.min(total, a.prog + a.speed * STEP);
    // A body coming in from the street waits short of the door's plane (out where the street side's blur hides it) while the player stands in the doorway, and walks in once the way is clear.
    if (a.leg === "in" && a.prog <= IN_HOLD + 1e-6 && doorwayBlocked(sim, local)) {
      newProg = Math.min(newProg, IN_HOLD);
      a.speed = Math.max(0, Math.min(a.speed, (newProg - a.prog) / STEP));
      a.blocked = true;
    }
  }
  posAt(r, newProg);
  const nx = PX.x;
  const nz = PX.z;
  const hit = blockerOf(sim, a, nx, nz, local);
  if (hit !== null) {
    a.blocked = true;
    a.speed = 0;
    a.blockT += STEP;
    if (a.state === "landing") {
      a.stateT -= STEP;
      // A landing held up for long is over: it walks on, round whatever is in the way.
      if (a.blockT > 1) {
        a.state = "walk";
        a.stateT = 0;
      }
    }
    onBlocked(sim, a, hit, local);
    return;
  }
  // Held up counts until the body really gets on again (a crawl a hand's breadth at a time is still held up).
  if (!a.blocked && newProg - a.prog > 0.05) a.blockT = 0;
  a.prog = newProg;
  a.bx = nx;
  a.bz = nz;
  setPos(a);
  if (a.state === "landing" && spec !== null && a.stateT >= spec.landing.secs) {
    a.state = "look";
    a.stateT = 0;
    a.speed = 0;
    return;
  }
  if (a.prog >= total - 1e-4 && a.state !== "landing") arrive(sim, a, untilClose);
}

function stepLook(sim: RoomSim, a: Actor, local: LocalFeed | null): void {
  a.speed = Math.max(0, a.speed - DEC * STEP);
  if (a.hold > 0) return;
  a.stateT += STEP;
  void sim;
  void local;
  const spec = a.spec as VisitSpec;
  if (a.stateT >= spec.landing.pause) {
    a.state = "walk";
    a.stateT = 0;
  }
}

function arrive(sim: RoomSim, a: Actor, untilClose: number): void {
  if (a.leg === "out") {
    park(sim, a, false);
    return;
  }
  if (a.leg === "in") {
    // At the door: the landing, from here, to the first stop (or, for the staff member, its rounds).
    a.at = sim.door;
    a.speed = 0;
    a.stateT = 0;
    a.bx = sim.door.x;
    a.bz = sim.door.z;
    a.ox = a.oz = 0;
    setPos(a);
    if (a.slot === STAFF_SLOT) {
      a.route = null;
      a.leg = "none";
      a.rerouted = false;
      a.state = "walk";
      return;
    }
    const first = a.stops[0] as AStop;
    a.route = sim.nav.route(sim.door, first.node);
    a.to = first.node;
    a.leg = "stop";
    a.prog = 0;
    a.rerouted = false;
    a.state = "landing";
    return;
  }
  const to = a.to as NavNode;
  a.at = to;
  a.rerouted = false;
  a.route = null;
  a.speed = 0;
  a.bx = to.x;
  a.bz = to.z;
  setPos(a);
  if (a.leg === "home") {
    a.leg = "none";
    return;
  }
  if (a.leg === "away") {
    a.leg = "none";
    a.aside = 2;
    a.clearT = 0;
    return;
  }
  if (a.leg === "back") {
    a.leg = "none";
    a.aside = 0;
    a.state = a.resume;
    a.home = null;
    // Made to give way on the way somewhere: it goes on there.
    if (a.homeTo !== null && startLeg(sim, a, a.homeTo, a.homeLeg)) {
      a.homeTo = null;
      return;
    }
    a.homeTo = null;
    return;
  }
  a.stateT = 0;
  a.blockT = 0;
  switch (a.leg) {
    case "stop": {
      const st = a.stops[a.idx] as AStop;
      a.state = st.job === "chat" ? "chat" : "dwell";
      a.job = st.job;
      break;
    }
    case "queue":
      a.state = "queue";
      a.job = "queue";
      break;
    case "exit":
      a.state = "leaving";
      a.gateT = 0;
      break;
    case "post":
      a.state = "dwell";
      break;
    default:
      break;
  }
  a.leg = "none";
  void untilClose;
}

// ---- standing
function releaseStop(sim: RoomSim, a: Actor): void {
  const st = a.stops[a.idx];
  if (st !== undefined && (sim.reserved[st.node.id] as number) === a.serial) sim.reserved[st.node.id] = 0;
}

function toExit(sim: RoomSim, a: Actor): void {
  releaseStop(sim, a);
  leave(sim.queue, a.slot);
  a.idx = a.stops.length;
  a.job = "wait";
  if (a.at === sim.door) {
    a.state = "leaving";
    a.leg = "none";
    return;
  }
  if (!startLeg(sim, a, sim.door, "exit")) stuck(sim, a);
}

/**
 * Whether a body may take a stop: no other holds it, and, for a browser, no other browser stands at or is bound for a stop nearer than `BROWSE_GAP` to it (two at one shelf stand a body's breadth and more apart).
 * `self` is the body asking, if it is one of the room's (its own stop is not in its way).
 */
function stopFree(sim: RoomSim, st: AStop, self: Actor | null, forced = false): boolean {
  if ((sim.reserved[st.node.id] as number) !== 0) return false;
  // Not where the rounds-staff stands or is bound for (a post is also a place at the stock): two bodies there would be a body's breadth and no more apart.
  const staff = sim.actors[STAFF_SLOT];
  if (staff !== undefined && staff !== self && !staff.parked) {
    const at = staff.to ?? staff.at;
    if (at !== null && dist(at.x, at.z, st.node.x, st.node.z) < 0.6) return false;
  }
  if (st.job !== "browse" || forced) return true;
  for (const o of sim.actors) {
    if (o === self || o.parked) continue;
    const held = o.stops[o.idx];
    if (held === undefined || held.job !== "browse" || (sim.reserved[held.node.id] as number) !== o.serial) continue;
    if (dist(held.node.x, held.node.z, st.node.x, st.node.z) < BROWSE_GAP) return false;
  }
  return true;
}

/** Moves on to the next stop that is free, or to the line. */
function nextStop(sim: RoomSim, a: Actor): void {
  releaseStop(sim, a);
  for (let k = a.idx + 1; k < a.stops.length; k++) {
    const st = a.stops[k] as AStop;
    if (!stopFree(sim, st, a) || sim.nav.route(a.at as NavNode, st.node) === null) continue;
    a.idx = k;
    sim.reserved[st.node.id] = a.serial;
    if (startLeg(sim, a, st.node, "stop")) return;
  }
  a.idx = a.stops.length;
  if (a.spec !== null && a.spec.kind === "regular") return void toExit(sim, a);
  const p = join(sim.queue, a.slot, sim.abs * STEP, a.spec === null ? 30 : a.spec.patience, true);
  if (p < 0) return void toExit(sim, a);
  const pl = placeOf(sim.queue, a.slot) as { node: NavNode; index: number };
  if (!startLeg(sim, a, pl.node, "queue")) toExit(sim, a);
}

function stepStanding(sim: RoomSim, a: Actor, local: LocalFeed | null, untilClose: number): void {
  a.speed = 0;
  // Held where it stands to talk to the detective: its errand waits (the line goes on without it: it is paid for where it stands).
  if (a.hold > 0 && a.state !== "leaving") return;
  if (a.slot === STAFF_SLOT) return stepStaff(sim, a, local, untilClose);
  if (a.abandon && a.state !== "leaving") return void toExit(sim, a);
  if ((a.state === "dwell" || a.state === "chat" || a.state === "queue" || a.state === "served") && a.at !== null && dist(a.x, a.z, a.at.x, a.at.z) > 0.12) {
    if (startLeg(sim, a, a.at, "home")) return;
  }
  switch (a.state) {
    case "dwell":
    case "chat": {
      a.stateT += STEP;
      const st = a.stops[a.idx];
      if (st === undefined || a.stateT >= st.dwell) nextStop(sim, a);
      break;
    }
    case "queue":
    case "served": {
      const pl = placeOf(sim.queue, a.slot);
      if (pl === null) {
        const o = outcomeOf(sim.queue, a.slot);
        if (o === "paid") a.paid = true;
        toExit(sim, a);
        break;
      }
      a.stateT += STEP;
      if (pl.node !== a.at) {
        if (!startLeg(sim, a, pl.node, "queue")) toExit(sim, a);
        break;
      }
      a.state = served(sim.queue) === a.slot ? "served" : "queue";
      a.job = a.state === "served" ? "queue" : "queue";
      break;
    }
    case "leaving": {
      if (a.at !== sim.door) {
        if (!startLeg(sim, a, sim.door, "exit")) stuck(sim, a);
        break;
      }
      // At the door: with it propped open, out to beyond its plane in view; else out once the player is not looking that way (up to GATE_MAX s), but never in the last moments.
      if (sim.out !== null) {
        if (!inbound(sim) && !doorwayBlocked(sim, local)) goOut(sim, a);
        break;
      }
      a.gateT += STEP;
      if (local !== null && doorSeen(sim, local) && a.gateT < GATE_MAX && untilClose > 8) break;
      park(sim, a, false);
      break;
    }
    case "walk":
      // On its feet with nowhere it is going (a way aside ended there): on to its next stop, or the line.
      nextStop(sim, a);
      break;
    default:
      break;
  }
  void local;
}

function stepStaff(sim: RoomSim, a: Actor, local: LocalFeed | null, untilClose: number): void {
  if (a.abandon || untilClose < CLOSE_FORCE) {
    if (a.state !== "leaving") toExit(sim, a);
    else if (a.at !== sim.door) {
      if (!startLeg(sim, a, sim.door, "exit")) stuck(sim, a);
    } else if (sim.out !== null) {
      if (!inbound(sim) && !doorwayBlocked(sim, local)) goOut(sim, a);
    }
    else {
      a.gateT += STEP;
      if (a.gateT >= GATE_MAX || untilClose <= 8 || !doorSeen(sim, local)) park(sim, a, false);
    }
    return;
  }
  const tod = sim.step * STEP;
  const line = lengthOf(sim.queue);
  const wasReturning = a.block === "staffpost:till*";
  const mustReturn = staffMustReturn(line) || (wasReturning && line > RELEASE_AT);
  const nextBlock = staffNext(sim.blocks, tod).block;
  const wantName = mustReturn ? "staffpost:till" : nextBlock.node;
  a.block = mustReturn ? "staffpost:till*" : wantName;
  const want = sim.nav.nodeAt(wantName);
  if (want === undefined) return;
  a.job = mustReturn ? "serve" : "round";
  if (a.at !== want) {
    // Not into a place that shoppers are crowding (they would be in each other's way): it waits where it is until the way is clear, unless the line calls it.
    if (!mustReturn) for (const o of sim.actors) if (o !== a && !o.parked && o.slot !== STAFF_SLOT && dist(want.x, want.z, o.x, o.z) < 1.6) return;
    if (a.state === "walk" && a.route === null) startLeg(sim, a, want, "post");
    else if (a.state === "dwell" || a.state === "walk") startLeg(sim, a, want, "post");
  } else a.state = "dwell";
}

// ---- yielding
function maybeYieldToPlayer(sim: RoomSim, a: Actor, local: LocalFeed): void {
  const d = dist(a.x, a.z, local.x, local.z);
  // Walkers brake and go round the player on their own; a body steps away only when the player is on it.
  if (d >= PLAYER_SOFT + 0.8 * Math.hypot(local.vx, local.vz)) return;
  if (a.route !== null && a.speed > 0.08) {
    // A body walking away from the player has no need to.
    if ((local.x - a.x) * a.hx + (local.z - a.z) * a.hz <= 0) return;
  }
  if (a.state === "served" || a.state === "landing") return;
  // One who is leaving and is not under the player waits where it stands, turned to the door (a step aside would turn it from the door and back again).
  if (a.state === "leaving" && d >= PLAYER_GAP - 0.1) return;
  const ux = d > 1e-6 ? (a.x - local.x) / d : -a.hx;
  const uz = d > 1e-6 ? (a.z - local.z) / d : -a.hz;
  startAside(sim, a, ux, uz, local, null);
}

/** Tries for a place to step to, a pace away along `(ux, uz)` or to either side of it, that is free, clear of other bodies and of the player; true if one was found. */
function startAside(sim: RoomSim, a: Actor, ux: number, uz: number, local: LocalFeed | null, except: Actor | null): boolean {
  const tries: [number, number, number][] = [[ux, uz, ASIDE_DIST], [-uz, ux, ASIDE_DIST], [uz, -ux, ASIDE_DIST], [ux, uz, 0.35], [-uz, ux, 0.35], [uz, -ux, 0.35]];
  for (const [tx, tz, len] of tries) {
    const nx = a.bx + a.ox + tx * len;
    const nz = a.bz + a.oz + tz * len;
    if (!sim.nav.free(nx, nz) || !sim.nav.clearAlong(a.x, a.z, nx, nz)) continue;
    let ok = true;
    for (const o of sim.actors) if (o !== a && o !== except && !o.parked && dist(nx, nz, o.x, o.z) < (inLine(a) && inLine(o) ? LINE_GAP + 0.05 : GAP + 0.08)) ok = false;
    if (local !== null && dist(nx, nz, local.x, local.z) < PLAYER_GAP + 0.15) ok = false;
    if (!ok) continue;
    if (a.state !== "aside") a.resume = a.state;
    a.state = "aside";
    a.aside = 1;
    a.tox = nx - a.bx;
    a.toz = nz - a.bz;
    a.asideT = 0;
    a.clearT = 0;
    return true;
  }
  return false;
}

function onBlocked(sim: RoomSim, a: Actor, hit: Actor, local: LocalFeed | null): void {
  // Held for very long by bodies that will not give way (two on one narrow way with no room to pass): the visit is ended, out of the player's sight if there is a player, rather than hold the room for ever.
  const lane = a.leg === "in" || a.leg === "out";
  if (a.blockT > 25 && !a.gaveUp && !lane) {
    giveUp(sim, a);
    return;
  }
  if (!lane && a.blockT > 0.6 && a.replanT <= 0 && a.route !== null && a.state !== "landing" && a.replans < 8) {
    a.replanT = 1.2;
    if (replan(sim, a, local)) return;
  }
  if (a.aside >= 5) return;
  // A body that is leaving and is held up by the player waits where it is, facing the door: it does not step aside or look for another way (the player is in the way of the door, not of its stops).
  if (hit === PLAYER_BODY && a.state === "leaving") return;
  if (hit !== PLAYER_BODY && (hit.route === null || hit.prog < 0.05) && hit.aside === 0 && hit.speed < 0.1 && hit.state !== "landing" && hit.state !== "queue" && hit.state !== "served" && a.blockT > 0.6 && (hit.visit > a.visit || a.blockT > 4)) {
    // Someone standing in the way who has less right to the place: they make way.
    makeWay(sim, hit, a, local);
    return;
  }
  // Held for long by a body that has stepped aside and holds there (the room is small, and bodies keep their distance): it is asked to make way further, on whichever side has room.
  if (hit !== PLAYER_BODY && hit.aside === 2 && hit.noWayT <= 0 && a.blockT > 3 && !lane) {
    makeWay(sim, hit, a, local);
    hit.noWayT = 6;
    return;
  }
  // Two bodies each held up by the other, one of them on its way to a place out of the way: that one stands off to the side while the other goes by.
  if (hit !== PLAYER_BODY && hit.aside >= 5 && hit.speed < 0.1 && hit.noWayT <= 0 && a.blockT > 4 && !lane) {
    hit.noWayT = 6;
    if (startAside(sim, hit, -a.hz, a.hx, local, a) || startAside(sim, hit, a.hz, -a.hx, local, a)) return;
  }
  // (On the lane to the street a body waits: a lane has no room to back along or to go round.)
  if (lane) return;
  // Held out of a stop for long by someone who stands at it or by the player: the stop is given up (the body backs along its way and goes on to the next). Never pushed through.
  if (a.leg === "stop" && a.aside === 0 && a.blockT > (hit === PLAYER_BODY ? 12 : 7) && (hit === PLAYER_BODY || (hit.route === null && hit.speed < 0.1))) {
    a.resume = a.state;
    a.state = "aside";
    a.aside = 4;
    a.asideT = 0;
    a.drop = true;
    return;
  }
  if (hit === PLAYER_BODY) {
    if (local !== null && a.blockT > 1.2 && a.aside === 0) startAside(sim, a, a.x - local.x, a.z - local.z, local, null);
    // Held out of a stop by the player for long: the stop is dropped, and the line or the door is next. Never pushed through.
    return;
  }
  // Two bodies on the same way: the later of the two backs along its own route until the other is by, the earlier waits (and, held up for long, backs off as well).
  const later = a.visit > hit.visit;
  if (a.aside === 0 && a.prog > 0 && a.state !== "landing" && ((later && a.blockT > 1.5) || a.blockT > 6)) {
    a.resume = a.state;
    a.state = "aside";
    a.aside = 4;
    a.asideT = 0;
    a.clearT = 0;
    a.tox = a.toz = 0;
    return;
  }
  // At the start of its way, nowhere to back to, and the other not moving either: the later of the two steps directly away.
  if (a.aside === 0 && later && a.blockT > 3 && a.noLatT <= 0) startAside(sim, a, a.x - hit.x, a.z - hit.z, local, hit);
}

/** How much longer than its direct way (m) a way round the player may be for the body to be said to have one. */
export const WAY_ROUND_EXTRA = 3;

/**
 * Whether a body at (`x`, `z`) bound for `to` has a way round the player at (`px`, `pz`) no more than `extra` m longer than its direct one (it goes round, and nothing is said of it); false with no destination or no way round.
 */
export function wayRound(nav: Pick<Nav, "detour">, x: number, z: number, to: NavNode | null, px: number, pz: number, extra: number = WAY_ROUND_EXTRA): boolean {
  if (to === null) return false;
  const direct = nav.detour(x, z, to, []);
  const around = nav.detour(x, z, to, [px, pz, PLAYER_GAP + 0.1]);
  return direct !== null && around !== null && around.len <= direct.len + extra;
}

/** A route round the bodies near, from where the body stands to where it is going; true if there is one (the old route is dropped for it). */
function replan(sim: RoomSim, a: Actor, local: LocalFeed | null): boolean {
  const avoid: number[] = [];
  for (const o of sim.actors) if (o !== a && !o.parked && dist(o.x, o.z, a.x, a.z) < 6) avoid.push(o.x, o.z, GAP);
  if (local !== null && dist(local.x, local.z, a.x, a.z) < 6) avoid.push(local.x, local.z, PLAYER_GAP + 0.1);
  const r = anchored(sim.nav.detour(a.x, a.z, a.to as NavNode, avoid), a.x, a.z);
  if (r === null) return false;
  a.route = r;
  a.prog = 0;
  // (The new route begins where the body is, offset and all: its base is the body's place, so the offset is not laid on a second time.)
  a.bx = a.x;
  a.bz = a.z;
  a.ox = a.oz = 0;
  a.rerouted = true;
  a.replans++;
  a.blockT = 0;
  return true;
}

/** `b`, standing, steps out of `a`'s way: sideways if there is room, else along a route to one of the room's places for it, and back when the way is clear. */
function makeWay(sim: RoomSim, b: Actor, a: Actor, local: LocalFeed | null): void {
  if (b.noWayT > 0) return;
  if (b.noLatT <= 0 && (startAside(sim, b, -a.hz, a.hx, local, a) || startAside(sim, b, a.hz, -a.hx, local, a))) return;
  const from = b.at;
  if (from === null) return;
  let best: NavNode | null = null;
  let bd = 1e9;
  for (const n of sim.nav.nodes) {
    if (!n.name.startsWith("aside:")) continue;
    if (dist(n.x, n.z, a.x, a.z) < 1.2 || bodyNear(sim, n.x, n.z, 1.1, local, b)) continue;
    const d = dist(n.x, n.z, b.x, b.z);
    if (d < bd && sim.nav.route(from, n) !== null) {
      bd = d;
      best = n;
    }
  }
  if (best === null) return;
  const resume = b.state === "aside" ? b.resume : b.state;
  b.home = from;
  const backTo = b.route !== null ? b.to : null;
  const backLeg = b.route !== null ? b.leg : "none";
  if (!startLeg(sim, b, best, "away")) return;
  b.homeTo = backTo;
  b.homeLeg = backLeg;
  b.resume = resume;
  b.state = "aside";
  b.aside = 5;
  b.asideT = 0;
  b.clearT = 0;
}

function stepAside(sim: RoomSim, a: Actor, local: LocalFeed | null): void {
  a.asideT += STEP;
  // The dwell's clock waits while a body gives way, but not for long: after a few seconds it runs on, so a body that is kept moving about still finishes.
  if (a.asideT > 3 && (a.resume === "dwell" || a.resume === "chat")) a.stateT += STEP;
  const move = (tx: number, tz: number): boolean => {
    const dx = tx - a.ox;
    const dz = tz - a.oz;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < 1e-6) return true;
    // Goes the way it faces: turned first, to the way it is about to step (a body is not seen to step sideways).
    const aim = Math.atan2(dx, dz);
    a.turnWant = aim;
    // (Not where the player is on top of it: that one gets out of their way at once.)
    const pressed = local !== null && dist(a.x, a.z, local.x, local.z) < PLAYER_GAP + 0.25;
    if (!pressed && Math.abs(angleTo(turnedBy(a, aim), aim)) > ALIGNED) return false;
    const s = Math.min(d, ASIDE_SPEED * STEP);
    const nx = a.bx + a.ox + (dx / d) * s;
    const nz = a.bz + a.oz + (dz / d) * s;
    if (blockerOf(sim, a, nx, nz, local) !== null || !sim.nav.free(nx, nz)) {
      a.blocked = true;
      return false;
    }
    a.ox += (dx / d) * s;
    a.oz += (dz / d) * s;
    setPos(a);
    a.speed = s / STEP;
    return s >= d - 1e-9;
  };
  a.speed = 0;
  if (a.aside === 1) {
    if (move(a.tox, a.toz)) a.aside = 2;
    else if (a.asideT > 2.5) {
      a.aside = 3;
      a.noLatT = 12;
    }
  } else if (a.aside === 4) {
    // Backing along the route, away from whoever is in the way, until clear of them.
    const r = a.route;
    let near = 9;
    for (const o of sim.actors) if (o !== a && !o.parked) near = Math.min(near, dist(a.x, a.z, o.x, o.z));
    if (r !== null && a.prog > 0 && (near < 1.6 || a.drop)) {
      const np = Math.max(0, a.prog - 0.8 * STEP);
      // It backs by turning to go the way it came, and walking that way.
      posAt(r, a.prog);
      const back = Math.atan2(-PX.dx, -PX.dz);
      a.turnWant = back;
      const turned = Math.abs(angleTo(turnedBy(a, back), back)) <= ALIGNED;
      posAt(r, np);
      if (turned && blockerOf(sim, a, PX.x + a.ox, PX.z + a.oz, local) === null && sim.nav.free(PX.x + a.ox, PX.z + a.oz)) {
        a.prog = np;
        a.bx = PX.x;
        a.bz = PX.z;
        setPos(a);
        a.speed = 0.8;
      }
    } else if (a.drop && r !== null && a.prog > 0) {
      // Held back by the player and not backing: wait here.
    } else if (a.drop) {
      // Back at the node it left: the stop is given up.
      a.drop = false;
      a.aside = 0;
      a.route = null;
      a.leg = "none";
      a.state = "dwell";
      a.stateT = 0;
      a.ox = a.oz = 0;
      nextStop(sim, a);
      return;
    } else a.aside = 2;
    if (a.asideT > 8 && !a.drop) a.aside = 2;
  } else if (a.aside === 2) {
    let clear = true;
    for (const o of sim.actors) if (o !== a && !o.parked && dist(a.bx, a.bz, o.x, o.z) < 1.25) clear = false;
    if (local !== null && dist(a.bx, a.bz, local.x, local.z) < 1.25) clear = false;
    a.clearT = clear ? a.clearT + STEP : 0;
    a.blocked = !clear;
    if (a.home !== null && (a.clearT >= 1.0 || a.asideT > 10)) {
      const home = a.home;
      if (startLeg(sim, a, home, "back")) {
        a.state = "aside";
        a.aside = 6;
        return;
      }
    }
    if (a.home === null && (a.clearT >= 1.0 || a.asideT > 10)) {
      a.aside = 3;
      // Held aside by the player for long: the visit is given up.
      if (a.asideT > 25) a.abandon = true;
    }
    if (a.asideT > 25) a.abandon = true;
  } else if (move(0, 0)) {
    a.ox = a.oz = 0;
    a.aside = 0;
    a.state = a.resume;
    a.retT = 0;
    setPos(a);
  } else {
    // Coming back is held up (the player, or someone, now stands at the place): after a moment it stays where it is and goes on from there.
    a.retT += STEP;
    if (a.retT > 2) {
      a.retT = 0;
      a.bx = a.x;
      a.bz = a.z;
      a.ox = a.oz = 0;
      a.aside = 0;
      a.state = a.resume === "landing" ? "look" : a.resume;
      if (a.resume === "landing") a.stateT = 0;
      if (a.route !== null && a.to !== null && !replan(sim, a, local)) {
        const r = anchored(sim.nav.detour(a.x, a.z, a.to, []), a.x, a.z);
        if (r === null) stuck(sim, a);
        else {
          a.route = r;
          a.prog = 0;
          a.rerouted = true;
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------- for a rig operator

let FORCED = 0;

/**
 * A visit made up now and put in the room's arrivals (debug only, local, nothing on the wire): its id is over 1,000,000, so it takes the first slot that fits; `hold` does not stop it. Returns its id.
 * A visit has the shape of the day's own (`arrivalAt`): its stops by `scriptOf` from the room's marks, a regular's by the counter.
 */
export function forceVisit(sim: RoomSim, kind: "solo" | "pair" | "regular"): number {
  const n = ++FORCED;
  const id = 1_000_000 + n * 2 * MATE_ID;
  const h = (k: number): number => hashN(sim.keyed, id, k, 3);
  const speed = Math.round(10 + 5 * h(4)) / 10;
  const landing = { secs: Math.round((1.5 + 1.5 * h(5)) * 10) / 10, metres: Math.round((1 + h(6)) * 10) / 10, pause: Math.round((0.5 + h(7)) * 10) / 10 };
  const budget = Math.round(40 + 80 * h(8));
  const transaction = Math.round(12 + 13 * h(9));
  const marks = sim.room.design.marks ?? [];
  let stops: Stop[];
  let backtrack = false;
  if (kind === "regular") stops = [{ node: "counter", job: "chat", dwell: 20 + Math.round(20 * h(10)) }];
  else {
    const s = scriptOf(sim.shop, marks, sim.room.design.doorS, (k) => h(100 + k), speed, landing.secs, transaction, budget);
    stops = s.stops;
    backtrack = s.backtrack;
  }
  const spec: VisitSpec = { id, start: sim.step * STEP, kind, speed, landing, stops, budget, patience: 30, transaction, backtrack, mate: kind === "pair" ? id + MATE_ID : null };
  sim.pending.push({ spec, at: sim.abs, born: sim.abs * STEP, mateOf: 0, forced: true });
  return id;
}

/**
 * `n` visits (1 to 4) made up now whose whole errand is the till (debug only, local, nothing on the wire): each stops one half second at a shelf near it, then joins the line, and is served for a minute and a half, so a rig can find
 * the first served and the next waiting (the cut remark's setting). Their patience is three minutes. Not stopped by `hold`. Returns how many were made.
 */
export function forceQueue(sim: RoomSim, n: number): number {
  const marks = sim.room.design.marks ?? [];
  const counter = marks.find((m) => m.name === "counter");
  // (Stops that stand in the line's way are left out: a browser there and a body in the line would be less than a body's breadth and a half apart, and neither could move.)
  const all = marks.filter((m) => m.name.startsWith("stop:"));
  const queued = marks.filter((m) => m.name.startsWith("queue"));
  const clear = all.filter((m) => !queued.some((q) => Math.hypot(q.s - m.s, q.d - m.d) < LINE_GAP + 0.2));
  const stops = clear.length >= 2 ? clear : all;
  if (stops.length === 0) return 0;
  if (counter !== undefined) stops.sort((a, b) => (a.s - counter.s) ** 2 + (a.d - counter.d) ** 2 - ((b.s - counter.s) ** 2 + (b.d - counter.d) ** 2));
  const count = Math.max(0, Math.min(4, Math.floor(n), stops.length));
  for (let k = 0; k < count; k++) {
    const id = 1_000_000 + ++FORCED * 2 * MATE_ID;
    const spec: VisitSpec = {
      id, start: sim.step * STEP, kind: "solo", speed: 1.2, landing: { secs: 1.5, metres: 1, pause: 0.5 }, stops: [{ node: (stops[k] as { name: string }).name, job: "browse", dwell: 0.5 }], budget: 400, patience: 180, transaction: 90, backtrack: false, mate: null,
    };
    // One after another a few seconds apart, so the doorway is clear of each.
    sim.pending.push({ spec, at: sim.abs + Math.round((k * 4) / STEP), born: sim.abs * STEP, mateOf: 0, forced: true });
  }
  return count;
}

/** Lowers (or raises) the most shoppers the room takes, and sends away at once, with no walk out (a measuring tool's, so a room can be compared empty and full), the shoppers over it, the last slot first; 0 sends the staff away too and keeps them off. */
export function setCap(sim: RoomSim, n: number): void {
  sim.cap = Math.max(0, Math.min(MAX_SHOPPERS, Math.round(n)));
  let present = 0;
  for (let s = 0; s < 4; s++) if (!(sim.actors[s] as Actor).parked) present++;
  for (let s = 3; s >= 0 && present > sim.cap; s--) {
    const a = sim.actors[s] as Actor;
    if (a.parked) continue;
    park(sim, a, false);
    present--;
  }
  if (sim.cap === 0 && sim.actors.length > STAFF_SLOT) {
    const a = sim.actors[STAFF_SLOT] as Actor;
    if (!a.parked) park(sim, a, false);
  }
}
