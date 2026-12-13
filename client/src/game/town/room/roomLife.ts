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
import { arriveIn, type InsideRoom } from "../../../sim/inside/rooms.js";
import type { TownGround } from "../townTypes.js";
import { hashN } from "../groundNoise.js";
import { unitHours } from "../hours.js";
import { PERSON_MODELS, type PersonModel } from "../people.js";
import type { PlacedPerson } from "../peopleParts.js";
import { lineOf, mindOf, say, type ReactSet, type Seen } from "../peopleReact.js";
import { advanceTo, newRoomSim, place, SLOT_ACTIVITY, type LocalFeed, type RoomSim } from "./roomActors.js";
import { clipOf } from "./roomClips.js";
import { ROOM_FEED } from "./roomFeed.js";
import { served } from "./roomQueue.js";
import { bindRoomLife, installRoomLife, noteEnter, noteFrame } from "./roomLifeDebug.js";
import { keyOf } from "./visits.js";

export { SLOT_ACTIVITY } from "./roomActors.js";

/** How long the room's sim is kept after the player left it before it is dropped (s of the people's clock). */
export const KEEP_S = 30;
/** How far the keeper's word reaches: the player this near the counter node, with a shopper served (m); the least between two of them (s). */
const MOMENT_RANGE = 0.8;
const MOMENT_EVERY = 20;
/** How near a standing shopper must be to say a greeting (m). */
const GREET_RANGE = 2;
/** How long a body that a reaction has let go of takes to come back to where the room's life has it (s). */
const REJOIN_S = 0.5;
/** How far under the floor a slot without an actor is kept (m): out of sight and with no shadow. */
const PARKED_DROP = 4;
const FOREVER = 1e9;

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
type RoomState = { sim: RoomSim; seen: number; slots: SlotState[]; momentAt: number };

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

/**
 * One frame, in `stepWaiter` after the reactions: does nothing but in a grocery. `people` are those drawn now; the room's slots are those with the room's place, in key order; the keeper is the fixed person with no
 * place nearest the counter. `blocked` and `leave` are the hook's own: a body `leave` says a reaction holds is left alone.
 */
export function stepRoomLife(set: ReactSet, people: readonly Seen[], room: InsideRoom | undefined, blocked: (x: number, z: number) => boolean, leave?: (key: number) => boolean): void {
  void blocked;
  if (room === undefined || room.name !== "grocery") return;
  installRoomLife();
  const t0 = now();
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
  let st = STATES.get(room);
  if (st === undefined) {
    const n0 = now();
    const sim = newRoomSim(room);
    st = { sim, seen: set.clock, slots: [], momentAt: -1e9 };
    for (let i = 0; i < 5; i++) st.slots.push({ frozen: false, rejoin: 1, fromX: 0, fromZ: 0, greeted: -1 });
    STATES.set(room, st);
    noteEnter(now() - n0, 0);
  }
  st.seen = set.clock;
  CURRENT = st;
  bindRoomLife(st.sim);
  for (const [other, held] of STATES) if (other !== room && set.clock - held.seen > KEEP_S) STATES.delete(other);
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
  const before = sim.abs;
  const warmsBefore = sim.warms;
  const w0 = now();
  advanceTo(sim, ROOM_FEED.hour * HOUR_S, local);
  const stepMs = now() - w0;
  const warmed = sim.warms !== warmsBefore;
  const steps = warmed ? 0 : sim.abs - before;
  if (warmed) noteEnter(0, stepMs);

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
    if (i < 4 && !a.parked && !a.moving && me !== null && s.greeted !== a.serial) {
      const dx = at.x - me.x;
      const dz = at.z - me.z;
      if (dx * dx + dz * dz < GREET_RANGE * GREET_RANGE) {
        s.greeted = a.serial;
        const table = greetingsAt(ROOM_FEED.hour);
        say(set, p, lineOf(table, p.key, a.serial), "greeting");
      }
    }
  }

  // The keeper asks the player at the counter for a moment while a shopper is being served.
  if (me !== null && set.clock - st.momentAt >= MOMENT_EVERY) {
    const who = served(sim.queue);
    const dx = sim.counter.x - me.x;
    const dz = sim.counter.z - me.z;
    if (who !== null && who >= 0 && dx * dx + dz * dz < MOMENT_RANGE * MOMENT_RANGE) {
      let keeper: Seen | null = null;
      let best = 9;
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
        st.momentAt = set.clock;
      }
    }
  }
  noteFrame(now() - t0, steps);
}
