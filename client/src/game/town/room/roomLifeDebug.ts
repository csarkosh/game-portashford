// What a rig operator may read of a grocery's life and change in it (`globalThis.__portAshtonRoomLife`, and its members merged onto `__portAshtonRoom` when that exists): who is in the room the player is in and what each is doing,
// the line at the till, what a frame of the room's life costs and what entering it cost, a visit made up on the spot, arrivals held off, and the cap on shoppers (to compare a room full with one empty). Nothing here is read by the
// game, every answer is a copy, and the changes are the local page's alone: nothing is on the wire. The hour is the console's own `/time <hour>`; a room is entered with `goin room<id>` or `goin grocery`.
import type { RoomSim } from "./roomActors.js";
import { forceQueue, forceVisit, setCap } from "./roomActors.js";
import { lengthOf, placeOf, served } from "./roomQueue.js";
import { TALK_FEED, type TalkForce } from "./talkFeed.js";

/** One actor of the room: its slot (0 to 3 shoppers, 4 the staff member), its visit's id, its state and job, where it is (world metres), its heading, speed and whether it moves or is parked (not in the room), the seconds it has stood where it is, its place in the line (-1 if not in it; 0 the counter) and the stops it has left. */
export type ActorRow = { slot: number; visit: number; state: string; job: string; x: number; z: number; yaw: number; speed: number; moving: boolean; parked: boolean; standT: number; queueIndex: number; stopsLeft: number };
/** The line: who is in it in order (slots; -1 is the player), who is served now, and whether the player holds the till. */
export type QueueRow = { who: number[]; served: number | null; blocked: boolean };
/**
 * What the room's life costs (ms): a fixed step, a frame's whole glue (the wall time of everything the room's people do in a frame, `performance.now` around it: mean and worst of the last 300 frames), the warm-up of the
 * last warm room (all its slices together), the longest slice of one, the build of the room's walkable grid on the page (0 where the worker made it), what the page did for the room's people in the frame of entering it, and the steps taken.
 */
export type Timing = { stepMsAvg: number; frameMsAvg: number; frameMsMax: number; warmMs: number; sliceMsMax: number; navMs: number; enterMs: number; steps: number; /** The frames the last cold catch-up (a room warmed after the player was at its door) took. */ coldFrames: number };

/** One line a room's person said (the last few are kept): the game time (s since midnight), the speaker's slot (0 to 3 a shopper, 4 the rounds-staff, -1 the keeper at the till, and in a room that is not a grocery a customer by their key) and the words. */
export type SaidRow = { t: number; slot: number; text: string };

/** The talk's read-outs: who is aimed at, a press as the click makes it, a state forced in place of the real one, and the memory put back. */
export type TalkDebug = {
  target(): { key: number; who: string; venue: string; doing: string; distance: number } | null;
  /** Makes the request the click would; true if a line is offered (the person answers at the next frame of the room's people). */
  press(): boolean;
  /** Replaces the state the line tables and the remarks read (each member left out stays the real one); null puts the real state back. */
  force(o: TalkForce | null): void;
  /** Makes `n` (1 to 4) shoppers go straight to the till and wait there (the first served for 90 s, the others waiting behind), so the cut remark can be tried; answers how many were made. */
  queue(n: number): number;
  /** Forgets the lines said, the remarks' gates and the pestered mark: the first line sequence comes again. */
  reset(): void;
};

export type RoomLifeDebug = {
  talk: TalkDebug;
  /** The last few lines the room's people said (oldest first), with when and by whom; copies. */
  said(): SaidRow[];
  people(): ActorRow[];
  queue(): QueueRow;
  timing(): Timing;
  /** Makes a visit now (a pair brings two); returns its id (over 1,000,000). Not stopped by `hold`. */
  visit(kind?: "solo" | "pair" | "regular"): number;
  /** Stops (true) or lets go (false) the day's own arrivals. */
  hold(on: boolean): void;
  /** The most shoppers at once, 0 to 4; the shoppers over it, and with 0 the staff member too, leave at once (no walk). */
  cap(n: number): void;
};

const FRAMES = 300;
const ring = new Float64Array(FRAMES);
const stepRing = new Float64Array(FRAMES);
let count = 0;
let head = 0;
let warmMs = 0;
let navMs = 0;
let enterMs = 0;
let sliceMsMax = 0;
let coldFrames = 0;
let steps = 0;
let sim: RoomSim | null = null;
const SAID_KEEP = 8;
const saidRows: SaidRow[] = [];

/** Notes a line the room's people said (the read-out keeps the last `SAID_KEEP`). */
export function noteSaid(t: number, slot: number, text: string): void {
  saidRows.push({ t, slot, text });
  while (saidRows.length > SAID_KEEP) saidRows.shift();
}

/** Forgets the lines said (a test's). */
export function clearSaid(): void {
  saidRows.length = 0;
}

/** Tells the read-out which room's sim is the player's (null: none). */
export function bindRoomLife(s: RoomSim | null): void {
  sim = s;
}

/** The cost of one frame of the hook and the fixed steps it took (a warm-up is not a frame's steps). */
export function noteFrame(ms: number, stepsTaken: number): void {
  ring[head] = ms;
  stepRing[head] = stepsTaken > 0 ? ms / stepsTaken : 0;
  head = (head + 1) % FRAMES;
  count = Math.min(FRAMES, count + 1);
  steps += stepsTaken;
}

/** The grid's build on the page, in ms (0 where the room's nav came from the worker). */
export function noteNav(ms: number): void {
  navMs = ms;
}

/** A slice of a warm-up took `ms`; one that `begins` the warm-up starts the total again. */
export function noteWarm(ms: number, begins: boolean): void {
  warmMs = begins ? ms : warmMs + ms;
}

/** The longest slice of warm-up work seen (a slice of any room's). */
export function noteSlice(ms: number): void {
  sliceMsMax = Math.max(sliceMsMax, ms);
}

/** How many frames the last cold catch-up of a room took (each a slice of the dark hold or of the hook's own warming). */
export function noteColdFrames(n: number): void {
  coldFrames = n;
}

/** What the page's room people cost in the frame of entering a room. */
export function noteEnterFrame(ms: number): void {
  enterMs = ms;
}

/** What entering cost: the grid's build (when it was built now) and the warm-up (when the room was warmed now). */
export function noteEnter(nav: number, warm: number): void {
  if (nav > 0) navMs = nav;
  if (warm > 0) warmMs = warm;
}

function rows(): ActorRow[] {
  if (sim === null) return [];
  const out: ActorRow[] = [];
  for (const a of sim.actors) {
    const at = placeOf(sim.queue, a.slot);
    out.push({
      slot: a.slot, visit: a.visit, state: a.state, job: a.job, x: a.x, z: a.z, yaw: a.yaw, speed: a.speed, moving: a.moving, parked: a.parked, standT: a.standT,
      queueIndex: at === null ? -1 : at.index, stopsLeft: a.stopsLeft,
    });
  }
  return out;
}

/** What the talk's own module answers, handed in when it loads (this file may not import it: it imports this one). */
let talkImpl: { target(): ReturnType<TalkDebug["target"]>; reset(): void } = { target: () => null, reset: () => undefined };
export function bindTalkDebug(impl: typeof talkImpl): void {
  talkImpl = impl;
}

const TALK_DEBUG: TalkDebug = {
  target: () => talkImpl.target(),
  press() {
    if (TALK_FEED.line === null || TALK_FEED.target < 0) return false;
    TALK_FEED.request = TALK_FEED.target;
    return true;
  },
  force(o) {
    TALK_FEED.force = o === null ? null : { ...o };
  },
  reset: () => talkImpl.reset(),
  queue: (n) => (sim === null ? 0 : forceQueue(sim, n)),
};

const DEBUG: RoomLifeDebug = {
  talk: TALK_DEBUG,
  said: () => saidRows.map((r) => ({ ...r })),
  people: rows,
  queue() {
    if (sim === null) return { who: [], served: null, blocked: false };
    return { who: sim.queue.members.map((m) => m.who), served: served(sim.queue), blocked: sim.playerAtCounter };
  },
  timing() {
    let sum = 0;
    let stepSum = 0;
    let stepN = 0;
    let max = 0;
    for (let i = 0; i < count; i++) {
      sum += ring[i] as number;
      max = Math.max(max, ring[i] as number);
      if ((stepRing[i] as number) > 0) {
        stepSum += stepRing[i] as number;
        stepN++;
      }
    }
    return { stepMsAvg: stepN === 0 ? 0 : stepSum / stepN, frameMsAvg: count === 0 ? 0 : sum / count, frameMsMax: max, warmMs, sliceMsMax, navMs, enterMs, steps, coldFrames };
  },
  visit: (kind = "solo") => (sim === null ? -1 : forceVisit(sim, kind)),
  hold(on) {
    if (sim !== null) sim.hold = on;
  },
  cap(n) {
    if (sim !== null) setCap(sim, n);
  },
};

/** Whether the read-out has been put on `globalThis` (once, on the first frame of a room's life). */
let installed = false;

/** Installs `globalThis.__portAshtonRoomLife` and merges it onto `__portAshtonRoom` where that exists (it may be made later: each call tries again for that). */
export function installRoomLife(): RoomLifeDebug {
  const g = globalThis as { __portAshtonRoomLife?: RoomLifeDebug; __portAshtonRoom?: object };
  if (!installed) {
    g.__portAshtonRoomLife = DEBUG;
    installed = true;
  }
  if (g.__portAshtonRoom !== undefined && (g.__portAshtonRoom as { roomLife?: RoomLifeDebug }).roomLife !== DEBUG) (g.__portAshtonRoom as { roomLife?: RoomLifeDebug }).roomLife = DEBUG;
  return DEBUG;
}

/** The sim the read-out is bound to, for a test. */
export const boundSim = (): RoomSim | null => sim;

/** The line's length, for a test. */
export const lineLength = (): number => (sim === null ? 0 : lengthOf(sim.queue));
