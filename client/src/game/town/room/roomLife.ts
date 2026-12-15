// A grocery's walking shoppers and second staff member, drawn through the people the room already has. The room's life is `roomActors.ts`'s small simulation; this file is the glue that shows it:
//
// - the SLOTS: five pre-placed bodies per grocery (`grocerySlots`, put in the placed list by `insideParts.ts`), four shoppers and the rounds-staff, each with one standing clip for ever (`SLOT_ACTIVITY`),
//   standing at the door node and, when no one is in them, kept under the floor;
// - the HOOK: `stepRoomLife`, called first in `stepWaiter` every frame. It steps the sim to the shared hour and writes each slot's `Mind` as an offset from the slot's own place: the walk clip while the actor
//   moves (through `m.walk`, which plays only while a move is in hand: `m.dur` is kept huge), the slot's own clip while it stands (`roomClips.ts` is the one place that says which), the actor's heading as the turn,
//   and a place under the floor (`m.wy`) while the slot has no actor. `m.stay` is kept huge so `stepReact` never walks a slot home.
// - what the player does to them: a body a reaction holds (a dive, a knock down, standing its ground) is left to it, and, once released, comes back to where the room's life has it over half a second,
//   not in one jump; the keeper says "One moment" to a player who waits at the till while a shopper is served; a shopper standing near says one of the greetings the town already has.
//
// Screen only: nothing is on the wire and nothing is saved; every player sees the same schedule, and what the local player does to it is theirs alone.
import { HOUR_S } from "../../dayClock.js";
import { ONE_MOMENT } from "../../words.js";
import { greetingsAt } from "../../peopleWords.js";
import { arriveIn, arriveOut, type InsideRoom } from "../../../sim/inside/rooms.js";
import type { TownGround } from "../townTypes.js";
import { hashN } from "../groundNoise.js";
import { unitHours } from "../hours.js";
import { PERSON_MODELS, type PersonModel } from "../people.js";
import type { PlacedPerson } from "../peopleParts.js";
import { lineOf, mindOf, say, type ReactSet, type Seen } from "../peopleReact.js";
import { advanceSliced, needsWarm, newRoomSim, place, planProgress, SLOT_ACTIVITY, type LocalFeed, type RoomSim } from "./roomActors.js";
import { clipOf } from "./roomClips.js";
import { ROOM_FEED } from "./roomFeed.js";
import { served } from "./roomQueue.js";
import { bindRoomLife, installRoomLife, noteColdFrames, noteEnterFrame, noteFrame, noteNav, noteSaid, noteSlice, noteWarm } from "./roomLifeDebug.js";
import { navReady } from "./roomNav.js";
import { GROCERY_REMARKS, stepRemarkFrame, stepTalk } from "./talkTarget.js";
import { keyOf } from "./visits.js";

export { SLOT_ACTIVITY } from "./roomActors.js";

/** How long the room's sim is kept after the player left it before it is dropped (s of the people's clock). */
export const KEEP_S = 30;
/** The least between two of the keeper's words (s); where the keeper's word reaches is `TILL_ZONE`. */
const MOMENT_EVERY = 20;
/**
 * The keeper's zone: the strip in front of the counter's face, from the face out `out` m and `half` m to either side of the mark (the belt is 2.2 m long). `face` is how far the counter's face is from its mark (the
 * customer's place is 0.55 m from the belt, `designs/aisle.ts`). The player does not stand on the mark: a body that is served stands on it, and keeps 0.7 m or more from a player.
 */
export const TILL_ZONE = { face: 0.55, out: 1.2, half: 1.1 } as const;

/** Whether a place is in the keeper's zone (`TILL_ZONE`): `counter` is the till's node (its facing is toward the keeper). */
export function inTillZone(counter: { readonly x: number; readonly z: number; readonly fx: number; readonly fz: number }, x: number, z: number): boolean {
  const dx = x - counter.x;
  const dz = z - counter.z;
  const out = TILL_ZONE.face - (dx * counter.fx + dz * counter.fz);
  const lat = dx * -counter.fz + dz * counter.fx;
  return out >= 0 && out <= TILL_ZONE.out && Math.abs(lat) <= TILL_ZONE.half;
}
/** How near a standing shopper must be to say a greeting (m). */
const GREET_RANGE = 2;
/** How long a body that a reaction has let go of takes to come back to where the room's life has it (s). */
const REJOIN_S = 0.5;
/** How far under the floor a slot without an actor is kept (m): out of sight and with no shadow. */
const PARKED_DROP = 4;
const FOREVER = 1e9;
/** The longest the player may be away from a room (s of the people's clock) for its next frame not to be "entering". */
const ENTER_GAP_S = 1;

/** Whether a shopper may say a greeting to a player near them: one who stands in the room (stepping aside for the player counts), not one who is leaving, who waits at the door for the way to clear and says nothing. */
export function mayGreet(a: { readonly parked: boolean; readonly moving: boolean; readonly state: string; readonly resume?: string }): boolean {
  return !a.parked && !a.moving && a.state !== "leaving" && !(a.state === "aside" && a.resume === "leaving");
}

/** The unit's number a slot's `Seen.place` carries (`peopleParts.ts`: building * 64 + unit). */
const placeOf = (room: InsideRoom): number => room.building * 64 + room.unit;

/**
 * The slots of a grocery as people placed in the list: four shoppers and, in a room of the area for it, the rounds-staff, each at the door node. Their model, size and the clip they keep are their own for good; they are
 * shown while the unit is open (`hours`), and which of them has an actor in it is the sim's.
 */
export function grocerySlots(g: TownGround, room: InsideRoom): PlacedPerson[] {
  if (room.site !== undefined) return [];
  const b = g.plan.buildings[room.building];
  const unit = g.plan.uses[room.building]?.units.find((u) => u.id === room.unit);
  const hours = b === undefined || unit === undefined ? null : unitHours(b, unit);
  const at = arriveIn(room);
  const key = keyOf(room);
  const staff2 = room.design.width * room.design.depth >= 64;
  const out: PlacedPerson[] = [];
  for (let i = 0; i < (staff2 ? 5 : 4); i++) {
    const model = PERSON_MODELS[Math.floor(hashN(key, i, 1, 120) * PERSON_MODELS.length) % PERSON_MODELS.length] as PersonModel;
    out.push({
      person: {
        model, activity: SLOT_ACTIVITY[i] as (typeof SLOT_ACTIVITY)[number], seat: null, scale: 0.95 + 0.09 * hashN(key, i, 2, 120), offset: 3 + 5 * i + 11 * hashN(key, i, 3, 120), rate: 0.95 + 0.05 * hashN(key, i, 4, 120),
        role: i === 4 ? "staff" : "customer", building: room.building, unit: room.unit,
      },
      at: { x: at.x, y: room.floorY, z: at.z, yaw: 0 },
      hours,
      outdoor: false,
      held: null,
      room: room.id,
    });
  }
  return out;
}

type SlotState = { frozen: boolean; rejoin: number; fromX: number; fromZ: number; greeted: number };
type RoomState = { sim: RoomSim; seen: number; slots: SlotState[]; momentAt: number; /** The frame (the people's clock count) a slice of warming was last done in, and the real time the dark hold began waiting for it (-1 none). */ slicedAt: number; holdSince: number; /** The frames of the cold catch-up so far. */ coldFrames: number };

/** The room's own state, by the room itself (ids repeat from one world to the next). */
const STATES = new Map<InsideRoom, RoomState>();
/** The room whose life was stepped last, for a read-out. */
let CURRENT: RoomState | null = null;

/** What the debug read-out reads: the room's sim and when it was last stepped (the people's clock). */
export function currentRoomLife(): { readonly sim: RoomSim; readonly seen: number } | null {
  return CURRENT === null ? null : CURRENT;
}

const LOCAL: LocalFeed = { x: 0, z: 0, vx: 0, vz: 0, onFoot: false, fx: 0, fz: 0 };
const SLOT_KEYS: number[] = [];
const SLOT_SEEN: Seen[] = [];
const now = (): number => (typeof performance === "undefined" ? 0 : performance.now());

// ---------------------------------------------------------------------------------------------------------------------------------------------- warming ahead

/** The most wall time a frame spends warming rooms near the player's door (ms): the warm-up is done in slices of this, a few frames' worth, so no frame is a hitch. */
export const WARM_SLICE_MS = 2;
/** The slice in the dark hold before a room is shown (ms), and the longest the hold waits for a warm-up before the room is shown anyway (ms). */
export const HOLD_SLICE_MS = 4;
export const HOLD_MAX_MS = 3000;
/** How many rooms are kept warm at once, and how far from the room's street door the player may go before its warm room is let go (m). */
export const WARM_KEEP = 2;
export const WARM_DROP_M = 20;
/** The most rooms' states kept in all. */
const STATES_MAX = 4;

/** The rooms kept warm, the oldest first. */
const WARM: InsideRoom[] = [];

const isGrocery = (room: InsideRoom): boolean => room.name === "grocery" && room.site === undefined;

/** The room's state, made (the sim: its nav is the worker's if it has come, else built here, which is timed) if there is none. */
function stateOf(room: InsideRoom): RoomState {
  let st = STATES.get(room);
  if (st !== undefined) return st;
  const primed = navReady(room);
  const n0 = now();
  const sim = newRoomSim(room);
  noteNav(primed ? 0 : now() - n0);
  st = { sim, seen: -1, slots: [], momentAt: -1e9, slicedAt: -1, holdSince: -1, coldFrames: 0 };
  for (let i = 0; i < 5; i++) st.slots.push({ frozen: false, rejoin: 1, fromX: 0, fromZ: 0, greeted: -1 });
  STATES.set(room, st);
  while (STATES.size > STATES_MAX) {
    let oldest: InsideRoom | null = null;
    for (const [r, held] of STATES) if (r !== room && !WARM.includes(r) && held !== CURRENT && (oldest === null || held.seen < (STATES.get(oldest) as RoomState).seen)) oldest = r;
    if (oldest === null) break;
    STATES.delete(oldest);
  }
  return st;
}

/** Brings a state's sim toward the time asked, in slices of the budget while it is warming, timing the warm-up. True once the sim is at the time. */
function advance(st: RoomState, T: number, local: LocalFeed | null, budgetMs: number, clock: () => number, cold = false): boolean {
  const sim = st.sim;
  const warmsBefore = sim.warms;
  const was = sim.warming;
  const planned = planProgress(sim.room);
  const t0 = clock();
  const done = advanceSliced(sim, T, local, budgetMs, clock);
  const ms = clock() - t0;
  if (was || sim.warms !== warmsBefore || planProgress(sim.room) !== planned) {
    noteWarm(ms, !was);
    noteSlice(ms);
    st.slicedAt = ROOM_FEED.clocks;
    if (cold) {
      st.coldFrames++;
      if (done) {
        noteColdFrames(st.coldFrames);
        st.coldFrames = 0;
      }
    }
  }
  return done;
}

/**
 * The player is near a grocery's street door (the page asks as it makes the room's arrays ahead): its room is kept warm, so that entering it finds its shoppers where the schedule has them. It is warmed in slices (`stepWarm`)
 * and stepped each frame until the player enters it or goes over `WARM_DROP_M` from the door; at most `WARM_KEEP` rooms are warm at once. Only a room whose nav is at hand is warmed (the worker made it with the room's
 * arrays); one built here is built on entering, and warmed in the dark hold (`holdWarm`).
 */
export function warmNear(room: InsideRoom): void {
  if (!isGrocery(room) || !navReady(room)) return;
  const at = WARM.indexOf(room);
  if (at >= 0) WARM.splice(at, 1);
  WARM.push(room);
  stateOf(room);
  while (WARM.length > WARM_KEEP) {
    const gone = WARM.shift() as InsideRoom;
    STATES.delete(gone);
  }
}

/** What the talk reads of a grocery's slot: which slot a person is (by key order), what the actor does, where it is now (the room's life has it, not the slot's own place) and whether it is parked. */
export type SlotInfo = { slot: number; job: string; state: string; kind: "solo" | "pair" | "regular"; parked: boolean; serial: number; x: number; z: number };

/** The slot of the person with `key` in `room` as of the last frame of its hook, or null (one record, overwritten by the next call; no life for the room, or not one of its slots). */
const INFO: SlotInfo = { slot: 0, job: "", state: "", kind: "solo", parked: false, serial: 0, x: 0, z: 0 };
export function slotInfo(room: InsideRoom, key: number): SlotInfo | null {
  const st = STATES.get(room);
  if (st === undefined) return null;
  const slot = SLOT_KEYS.indexOf(key);
  const a = slot < 0 ? undefined : st.sim.actors[slot];
  if (a === undefined) return null;
  const at = place(st.sim, slot, st.sim.alpha);
  INFO.slot = slot;
  INFO.job = a.job;
  INFO.state = a.state;
  INFO.kind = a.spec?.kind ?? "solo";
  INFO.parked = a.parked;
  INFO.serial = a.serial;
  INFO.x = at.x;
  INFO.z = at.z;
  return INFO;
}

/** The sim kept for a room, for a test (undefined where there is none). */
export const warmedSim = (room: InsideRoom): RoomSim | undefined => STATES.get(room)?.sim;

/** The rooms warm now, for a test. */
export const warmRooms = (): readonly InsideRoom[] => WARM;

/** Lets go of every warm room and every state (a test's). */
export function forgetRoomLife(): void {
  WARM.length = 0;
  STATES.clear();
  CURRENT = null;
}

/**
 * One frame of the street (or of the hold at a door): the player is at (x, z); the warm rooms are let go if over `WARM_DROP_M` from their door, and the rest are warmed or stepped for at most `WARM_SLICE_MS` in all. The
 * room the player is in (`here`, its id) is the hook's own. Nothing is done before the people have had a frame (the hour is not known).
 */
export function stepWarm(x: number, z: number, here: number, clock: () => number = now): void {
  if (WARM.length === 0) return;
  for (let i = WARM.length - 1; i >= 0; i--) {
    const room = WARM[i] as InsideRoom;
    const out = arriveOut(room);
    if ((out.x - x) * (out.x - x) + (out.z - z) * (out.z - z) > WARM_DROP_M * WARM_DROP_M) {
      WARM.splice(i, 1);
      if (here !== room.id) STATES.delete(room);
    }
  }
  if (ROOM_FEED.clocks === 0 || WARM.length === 0) return;
  const t0 = clock();
  const T = ROOM_FEED.hour * HOUR_S;
  for (const room of WARM) {
    const st = STATES.get(room);
    if (st === undefined || room.id === here || st.slicedAt === ROOM_FEED.clocks) continue;
    const left = WARM_SLICE_MS - (clock() - t0);
    if (left <= 0) break;
    advance(st, T, null, left, clock);
  }
  noteFrame(clock() - t0, 0);
}

/**
 * The dark hold before a grocery is shown (the room is being entered or is the player's): its warm-up, if it was not done ahead, goes on in slices of `HOLD_SLICE_MS`, and the answer is whether the room may be shown
 * (its people are where the schedule has them). Never in one frame. After `HOLD_MAX_MS` of waiting it may be shown anyway (the hook goes on with the warm-up). Not a grocery, or no clock yet: true.
 */
export function holdWarm(room: InsideRoom, clock: () => number = now): boolean {
  if (!isGrocery(room) || ROOM_FEED.clocks === 0) return true;
  const st = stateOf(room);
  const T = ROOM_FEED.hour * HOUR_S;
  if (!needsWarm(st.sim, T)) {
    st.holdSince = -1;
    return true;
  }
  const t0 = clock();
  if (st.holdSince < 0) st.holdSince = t0;
  if (t0 - st.holdSince > HOLD_MAX_MS) return true;
  advance(st, T, null, HOLD_SLICE_MS, clock, true);
  const done = !needsWarm(st.sim, T);
  if (done) st.holdSince = -1;
  return done;
}

/**
 * One frame, in `stepWaiter` after the reactions: does nothing but in a grocery. `people` are those drawn now; the room's slots are those with the room's place, in key order; the keeper is the fixed person with no
 * place nearest the counter. `blocked` and `leave` are the hook's own: a body `leave` says a reaction holds is left alone.
 */
export function stepRoomLife(set: ReactSet, people: readonly Seen[], room: InsideRoom | undefined, blocked: (x: number, z: number) => boolean, leave?: (key: number) => boolean): void {
  void blocked;
  stepTalk(set, people, room, leave);
  if (room === undefined || room.name !== "grocery") return;
  const t0 = now();
  installRoomLife();
  // The slots: everyone drawn with this room's place, in the order of their keys.
  const place0 = placeOf(room);
  SLOT_KEYS.length = 0;
  SLOT_SEEN.length = 0;
  for (let i = 0; i < people.length; i++) {
    const p = people[i] as Seen;
    if (p.place !== place0 || p.fixed !== true) continue;
    let at = SLOT_KEYS.length;
    while (at > 0 && (SLOT_KEYS[at - 1] as number) > p.key) at--;
    SLOT_KEYS.splice(at, 0, p.key);
    SLOT_SEEN.splice(at, 0, p);
  }
  if (SLOT_SEEN.length === 0) return;
  const st = stateOf(room);
  // Entering: the first frame of this room's life, or the first after the player was away from it.
  const entering = st.seen < 0 || set.clock - st.seen > ENTER_GAP_S;
  // (Whoever the room's catch-up put near the player who has just come in is moved from round them, `roomActors.ts`.)
  if (entering) st.sim.guard = true;
  st.seen = set.clock;
  CURRENT = st;
  bindRoomLife(st.sim);
  for (const [other, held] of STATES) if (other !== room && !WARM.includes(other) && held.seen >= 0 && set.clock - held.seen > KEEP_S) STATES.delete(other);
  const sim = st.sim;

  // The player, as the room's people see them.
  const me = ROOM_FEED.player;
  let local: LocalFeed | null = null;
  if (me !== null) {
    LOCAL.x = me.x;
    LOCAL.z = me.z;
    LOCAL.vx = me.vx;
    LOCAL.vz = me.vz;
    LOCAL.onFoot = me.onFoot;
    LOCAL.fx = ROOM_FEED.fx;
    LOCAL.fz = ROOM_FEED.fz;
    // (A facing that is not known is left out: the sim then takes the player to see the door.)
    if (ROOM_FEED.fx === 0 && ROOM_FEED.fz === 0) {
      LOCAL.fx = undefined;
      LOCAL.fz = undefined;
    }
    local = LOCAL;
  }
  // The keeper asks the player who comes up to the counter for a moment while a shopper is being served. Read before the room's step, from where the line stood a step ago: the step that finds the player at the till
  // makes the served shopper step aside (they are not served with the player at their side), and the keeper speaks first, at 0.8 m, however fast the player came.
  if (me !== null && !sim.warming && set.clock - st.momentAt >= MOMENT_EVERY) {
    const who = served(sim.queue);
    if (who !== null && who >= 0 && inTillZone(sim.counter, me.x, me.z)) {
      let keeper: Seen | null = null;
      let best = 16;
      for (let i = 0; i < people.length; i++) {
        const p = people[i] as Seen;
        if (p.place !== -1 || p.fixed !== true) continue;
        const d = (p.x - sim.counter.x) * (p.x - sim.counter.x) + (p.z - sim.counter.z) * (p.z - sim.counter.z);
        if (d < best) {
          best = d;
          keeper = p;
        }
      }
      if (keeper !== null) {
        say(set, keeper, ONE_MOMENT, "greeting");
        noteSaid(ROOM_FEED.hour * HOUR_S, -1, ONE_MOMENT);
        st.momentAt = set.clock;
      }
    }
  }
  const before = sim.abs;
  const warmsBefore = sim.warms;
  const wasWarming = sim.warming;
  const w0 = now();
  advance(st, ROOM_FEED.hour * HOUR_S, local, WARM_SLICE_MS, now, true);
  const stepMs = now() - w0;
  const warmed = wasWarming || sim.warms !== warmsBefore;
  const steps = warmed ? 0 : sim.abs - before;
  void stepMs;

  // Each slot: the actor's place as an offset from the slot's own, in the mind.
  for (let i = 0; i < SLOT_SEEN.length && i < sim.actors.length; i++) {
    const p = SLOT_SEEN[i] as Seen;
    const s = st.slots[i] as SlotState;
    const m = mindOf(set, p.key);
    if (m.dive >= 0 || (leave !== undefined && leave(p.key))) {
      // A reaction has the body: it is left to it, and comes back from where it is when it is let go.
      s.frozen = true;
      continue;
    }
    const a = sim.actors[i] as (typeof sim.actors)[number];
    const at = place(sim, i, sim.alpha);
    let tx = at.x - p.x;
    let tz = at.z - p.z;
    if (s.frozen) {
      s.frozen = false;
      s.rejoin = 0;
      s.fromX = m.ox;
      s.fromZ = m.oz;
    }
    if (s.rejoin < 1) {
      s.rejoin = Math.min(1, s.rejoin + ROOM_FEED.dt / REJOIN_S);
      const k = s.rejoin * s.rejoin * (3 - 2 * s.rejoin);
      tx = s.fromX + (tx - s.fromX) * k;
      tz = s.fromZ + (tz - s.fromZ) * k;
    }
    const clip = clipOf({ moving: a.moving && !a.parked, role: i === 4 ? "staff" : "shopper", speed: a.speed, job: a.job }, SLOT_ACTIVITY[i] as (typeof SLOT_ACTIVITY)[number]);
    m.ox = tx;
    m.oz = tz;
    m.fx = tx;
    m.fz = tz;
    m.tx = tx;
    m.tz = tz;
    m.t = 0;
    m.dur = FOREVER;
    m.hop = 0;
    m.lean = 0;
    m.stay = FOREVER;
    m.home = false;
    m.run = false;
    m.walk = clip.walkTo && !a.parked;
    m.turnTo = at.yaw;
    m.turnLeft = FOREVER;
    m.turned = 1;
    m.blend = 1;
    m.wy = a.parked ? room.floorY - PARKED_DROP : NaN;
    // A shopper who stands near the player says one of the greetings the town has, once in a visit.
    if (i < 4 && me !== null && s.greeted !== a.serial && mayGreet(a)) {
      const dx = at.x - me.x;
      const dz = at.z - me.z;
      if (dx * dx + dz * dz < GREET_RANGE * GREET_RANGE) {
        s.greeted = a.serial;
        const table = greetingsAt(ROOM_FEED.hour);
        const line = lineOf(table, p.key, a.serial);
        say(set, p, line, "greeting");
        noteSaid(ROOM_FEED.hour * HOUR_S, i, line);
      }
    }
  }

  // What the room's people notice the detective doing: the line, the browsers' elbows, the till, the time spent.
  GROCERY_REMARKS.sim = sim;
  GROCERY_REMARKS.slots = SLOT_SEEN;
  stepRemarkFrame(set, people, room, leave, GROCERY_REMARKS);

  const frameMs = now() - t0;
  noteFrame(frameMs, steps);
  if (entering) noteEnterFrame(frameMs);
}
