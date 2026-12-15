// Who the player can talk to: the person in the room the view's centre is on, within 2.2 m. `aimAt` is one pass over the drawn people with no allocation, into a record the caller keeps. A body that a reaction holds
// (`leave`), that is parked under the floor or that is not the room's is never chosen, so no line is offered at a hidden body.
import { footOf } from "../../../sim/inside/kinds.js";
import { inRoom, type InsideRoom } from "../../../sim/inside/rooms.js";
import { HOUR_S } from "../../dayClock.js";
import { talkReady } from "../../../i18n/talkTable.js";
import { TALK } from "../../words.js";
import { hashN } from "../groundNoise.js";
import { say, type ReactSet, type Said, type Seen } from "../peopleReact.js";
import { ROOM_FEED } from "./roomFeed.js";
import { slotInfo, type SlotInfo } from "./roomLife.js";
import { bindTalkDebug, installRoomLife, noteSaid } from "./roomLifeDebug.js";
import { behindPlayer, PLAYER, placeOf as queuePlaceOf, waitOf } from "./roomQueue.js";
import { wayRound, type RoomSim } from "./roomActors.js";
import { newGate, newRemarkState, stepRemarks, T, type RemarkActor, type RemarkGate, type RemarkIn, type RemarkState } from "./remarks.js";
import { effectiveMe, onTalkReset, TALK_FEED } from "./talkFeed.js";
import { newTalkMemory, pickLine, pickRemark, pickReply, type Doing, type TalkCtx, type TalkMemory, type TalkWho, type Venue4 } from "./talkPick.js";

/** How far a person may be to be talked to (m), the cone either side of the view's centre horizontally (rad) and vertically around the head (rad), and the height of a person's head over their feet at scale 1 and of the eye. */
export const TALK_RANGE = 2.2;
/** How far a keeper is talked to across their own counter (m). */
export const TALK_RANGE_COUNTER = 3.0;
export const AIM_YAW = (20 * Math.PI) / 180;
export const AIM_PITCH = (15 * Math.PI) / 180;
const HEAD = 1.62;
const EYE = 1.6;
/** The slot of a grocery's second staff member. */
const ROUNDS_SLOT = 4;

export type TalkAim = { key: number; who: TalkWho; venue: Venue4; doing: Doing; seated: boolean; x: number; y: number; z: number; distance: number };

export const newTalkAim = (): TalkAim => ({ key: -1, who: "shopper", venue: "grocery", doing: "browsing", seated: false, x: 0, y: 0, z: 0, distance: 0 });

/** The talkable kind of a room, or null (lodging, office, mine and village stores are not talked to in this stage). */
export function venueOf(room: InsideRoom): Venue4 | null {
  const n = room.name;
  return n === "grocery" || n === "cafe" || n === "bar" || n === "restaurant" ? n : null;
}

const placeOf = (room: InsideRoom): number => room.building * 64 + room.unit;

/** What a slot's actor is doing, as the line tables say it. */
export function doingOf(job: string, state: string): Doing {
  if (state === "queue") return "queueing";
  if (state === "served") return "served";
  if (state === "chat" || job === "chat") return "chatting";
  if (job === "read") return "reading";
  if (job === "coffee") return "coffee";
  if (job === "wait") return "waiting";
  return "browsing";
}

/**
 * Whether the line from (`ax`, `az`) to (`bx`, `bz`) crosses a counter of the room (an item whose kind names a counter: the cafe's, the bar's), in the item's own frame (`ha` along the way it faces, `hb` across it).
 */
export function acrossCounter(room: InsideRoom, ax: number, az: number, bx: number, bz: number): boolean {
  const a = inRoom(room, ax, az);
  const b = inRoom(room, bx, bz);
  for (const it of room.design.items) {
    if (!it.kind.includes("counter")) continue;
    const foot = footOf(it.kind, it.p);
    if (foot === null) continue;
    const cs = room.s0 + it.s;
    // The segment in the counter's frame: u along its facing, v across it.
    const u0 = (a.s - cs) * it.face.s + (a.d - it.d) * it.face.d;
    const v0 = -(a.s - cs) * it.face.d + (a.d - it.d) * it.face.s;
    const u1 = (b.s - cs) * it.face.s + (b.d - it.d) * it.face.d;
    const v1 = -(b.s - cs) * it.face.d + (b.d - it.d) * it.face.s;
    let lo = 0;
    let hi = 1;
    for (const [p0, p1, h] of [[u0, u1, foot.ha], [v0, v1, foot.hb]] as const) {
      const dp = p1 - p0;
      if (Math.abs(dp) < 1e-9) {
        if (Math.abs(p0) > h) {
          hi = -1;
          break;
        }
        continue;
      }
      let t0 = (-h - p0) / dp;
      let t1 = (h - p0) / dp;
      if (t0 > t1) [t0, t1] = [t1, t0];
      lo = Math.max(lo, t0);
      hi = Math.min(hi, t1);
    }
    if (lo <= hi) return true;
  }
  return false;
}

/** Whether a drawn person of a cafe, bar or restaurant is its keeper: staff, or on their feet (a designed room's people carry no role, and its customers all sit). */
export const isKeeperOf = (s: Seen, venue: Venue4): boolean => (venue === "grocery" ? s.place === -1 : s.staff === true || !s.seated);

const wrap = (a: number): number => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};

/**
 * Finds the person aimed at into `out` and answers whether there is one. `p` is the player's feet, `yaw` and `pitch` the view's (pitch is positive looking down). The smallest angle from the centre wins, then the nearer, then the lower key.
 * `info` reads a grocery's slot (`roomLife.ts`); a test hands its own.
 */
export function aimAt(people: readonly Seen[], p: { x: number; y: number; z: number }, yaw: number, pitch: number, leave: ((key: number) => boolean) | undefined, room: InsideRoom, out: TalkAim, info: (room: InsideRoom, key: number) => SlotInfo | null = slotInfo): boolean {
  const venue = venueOf(room);
  if (venue === null) return false;
  const here = placeOf(room);
  const eyeY = p.y + EYE;
  let bestAngle = Infinity;
  let bestDist = Infinity;
  let bestKey = Infinity;
  let found = false;
  for (let i = 0; i < people.length; i++) {
    const s = people[i] as Seen;
    if (s.fixed !== true || (s.place !== here && s.place !== -1)) continue;
    if (leave !== undefined && leave(s.key)) continue;
    const slot = s.place === here && venue === "grocery" ? info(room, s.key) : null;
    if (slot !== null && slot.parked) continue;
    const x = slot === null ? s.x : slot.x;
    const z = slot === null ? s.z : slot.z;
    const dx = x - p.x;
    const dz = z - p.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    const keeperHere = venue !== "grocery" && isKeeperOf(s, venue);
    if (dist >= (keeperHere ? TALK_RANGE_COUNTER : TALK_RANGE)) continue;
    if (dist >= TALK_RANGE && !acrossCounter(room, p.x, p.z, x, z)) continue;
    const ang = Math.abs(wrap(Math.atan2(dx, dz) - yaw));
    if (ang > AIM_YAW) continue;
    // The view's elevation is minus its pitch; the head is `HEAD` over the feet.
    const elev = Math.atan2(s.y + HEAD * s.scale - eyeY, Math.max(dist, 0.05));
    if (Math.abs(elev + pitch) > AIM_PITCH) continue;
    if (ang < bestAngle - 1e-9 || (Math.abs(ang - bestAngle) <= 1e-9 && (dist < bestDist - 1e-9 || (Math.abs(dist - bestDist) <= 1e-9 && s.key < bestKey)))) {
      bestAngle = ang;
      bestDist = dist;
      bestKey = s.key;
      found = true;
      out.key = s.key;
      out.x = x;
      out.y = s.y;
      out.z = z;
      out.distance = dist;
      out.venue = venue;
      out.seated = s.seated;
      if (slot !== null) {
        out.who = slot.slot === ROUNDS_SLOT ? "rounds" : slot.kind === "regular" ? "regular" : "shopper";
        out.doing = doingOf(slot.job, slot.state);
      } else if (isKeeperOf(s, venue)) {
        out.who = "keeper";
        out.doing = "browsing";
      } else {
        out.who = venue === "grocery" ? "shopper" : hashN(s.key, 5) < 0.25 ? "regular" : "customer";
        out.doing = "browsing";
      }
    }
  }
  if (!found) out.key = -1;
  return found;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------- the frame's hook

/** Who the debug read-out says spoke: a grocery's slot (0 to 3 a shopper, 4 the rounds-staff), -1 the keeper, and in any other room a customer by their key. */
const speakerOf = (slot: SlotInfo | null, who: TalkWho, key: number): number => (slot !== null ? slot.slot : who === "keeper" ? -1 : key);
const venueSpeaker = (p: Seen, venue: Venue4): number => (isKeeperOf(p, venue) ? -1 : p.key);

const AIM: TalkAim = newTalkAim();
let MEM: TalkMemory | null = null;
/** The keys of the last three exchanges, newest last. */
const LAST: number[] = [-1, -1, -1];

/** The line memory for a world's seed: kept while the seed is the same, made new when it changes. */
export function talkMemoryFor(seed: number): TalkMemory {
  if (MEM === null || MEM.seed !== seed) {
    MEM = newTalkMemory(seed);
    LAST[0] = LAST[1] = LAST[2] = -1;
  }
  return MEM;
}

onTalkReset(() => {
  MEM = null;
  LAST[0] = LAST[1] = LAST[2] = -1;
});

/** Forgets the memory and the last three, the remarks' gates and detectors, and the pestered mark (the debug read-out's `talk.reset`). */
export function resetTalkMemory(): void {
  MEM = null;
  LAST[0] = LAST[1] = LAST[2] = -1;
  TALK_FEED.pestered = -1;
  REMARKS.clear();
}

bindTalkDebug({
  target: () => (TALK_FEED.target < 0 ? null : { key: AIM.key, who: AIM.who, venue: AIM.venue, doing: AIM.doing, distance: AIM.distance }),
  reset: resetTalkMemory,
});

/** Writes the context an exchange with `AIM` is picked from. */
function ctxOf(): TalkCtx {
  const me = effectiveMe();
  return { who: AIM.who, venue: AIM.venue, doing: AIM.doing, seated: AIM.seated, hour: ROOM_FEED.hour, rain: me.rain, soaked: me.soaked, drunk: me.drunk, torch: me.torch, key: AIM.key };
}

/**
 * One frame, called first by `stepRoomLife` for every room the player is in: finds who is aimed at, sets the talk feed's line, and takes a press waiting in the feed. A press is for the person who was aimed at when it was made; if they have
 * been shoved, have left or are no longer in reach, nothing is said and the line goes with them.
 */
export function stepTalk(set: ReactSet, people: readonly Seen[], room: InsideRoom | undefined, leave?: (key: number) => boolean): void {
  if (room !== undefined) installRoomLife();
  // The remarks of a room that is not a grocery (the grocery's own are said by its hook, which has the room's life).
  if (room !== undefined && room.name !== "grocery") stepRemarkFrame(set, people, room, leave, null);
  const me = ROOM_FEED.player;
  const fm = TALK_FEED.me;
  if (room === undefined || me === null || !me.onFoot || !fm.onFoot || fm.inRoom !== room.id || !aimAt(people, me, TALK_FEED.aimYaw, TALK_FEED.aimPitch, leave, room, AIM)) {
    TALK_FEED.line = null;
    TALK_FEED.target = -1;
    TALK_FEED.request = -1;
    return;
  }
  TALK_FEED.line = TALK;
  TALK_FEED.target = AIM.key;
  if (TALK_FEED.request < 0) return;
  const asked = TALK_FEED.request;
  TALK_FEED.request = -1;
  if (asked !== AIM.key) return;
  let who: Seen | null = null;
  for (let i = 0; i < people.length; i++) if ((people[i] as Seen).key === AIM.key) who = people[i] as Seen;
  if (who === null) return;
  // A language whose talk table has not landed yet: nothing is said (never a stall, never the English line).
  if (!talkReady()) return;
  const mem = talkMemoryFor(TALK_FEED.seed);
  const ctx = ctxOf();
  const picked = pickLine(mem, ctx);
  say(set, who, picked.text, "talk");
  const slot = slotInfo(room, AIM.key);
  noteSaid(ROOM_FEED.hour * HOUR_S, speakerOf(slot, AIM.who, AIM.key), picked.text);
  TALK_FEED.reply = pickReply(mem, ctx);
  TALK_FEED.replyKey = AIM.key;
  TALK_FEED.heard = TALK_FEED.reply === null ? -1 : AIM.key;
  TALK_FEED.replyX = AIM.x;
  TALK_FEED.replyZ = AIM.z;
  // Three in a row is being pestered (the remarks).
  LAST[0] = LAST[1] as number;
  LAST[1] = LAST[2] as number;
  LAST[2] = AIM.key;
  TALK_FEED.pestered = LAST[0] === LAST[1] && LAST[1] === LAST[2] ? AIM.key : -1;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------- the remarks

/** A room's remark state: its gate (kept across visits), this visit's detectors and when the visit began, and the people's clock at its last frame. */
type RoomRemarks = { gate: RemarkGate; state: RemarkState; entered: number; seen: number };
const REMARKS = new Map<InsideRoom, RoomRemarks>();
const REMARKS_MAX = 4;
/** A gap in the player's frames in a room over which it is a new visit (s of the people's clock). */
const VISIT_GAP_S = 1;
/** Where the keeper's side of a grocery's counter is: this far (m) behind the player's till mark along the counter's facing, across the counter's length. */
const BEHIND_FROM = 0.7;
const BEHIND_TO = 2.0;
const BEHIND_HALF = 1.1;
/** How near the player a blocked body is for its way round to be looked for (m): the remark's own distance, `T.blockM`. */
const BLOCK_LOOK = T.blockM;

const IN: RemarkIn = { dt: 0, now: 0, entered: 0, me: { x: 0, z: 0, soaked: false, drunk: 0, bought: false }, inLine: false, behindPlayer: [], behindWaited: [], actors: [], pestered: false, behindCounter: false };
const BEHIND: number[] = [];
const WAITED: number[] = [];
const ACTORS: RemarkActor[] = [];
const VIEW: RemarkActor[] = [];
for (let k = 0; k < 5; k++) ACTORS.push({ slot: k, x: 0, z: 0, job: "", state: "", blocked: false, parked: false, other: false });
/** When (the people's clock) each slot's way round the player was last looked for, and the answer: looked for no oftener than once a second, and only for a body blocked near the player. */
const OTHER_AT = [-1e9, -1e9, -1e9, -1e9, -1e9];
const OTHER_EVERY = 1;

function remarksOf(room: InsideRoom, now: number): RoomRemarks {
  let r = REMARKS.get(room);
  if (r === undefined) {
    r = { gate: newGate(), state: newRemarkState(5), entered: now, seen: now };
    REMARKS.set(room, r);
    while (REMARKS.size > REMARKS_MAX) {
      const first = REMARKS.keys().next().value as InsideRoom;
      REMARKS.delete(first);
    }
  } else if (now - r.seen > VISIT_GAP_S) {
    r.state = newRemarkState(5);
    r.entered = now;
  }
  r.seen = now;
  return r;
}

/** Forgets every room's remark state (a test's, and the debug read-out's reset). */
export function resetRemarks(): void {
  REMARKS.clear();
}

/** The grocery's own part of a remark frame: its slots' bodies (`SLOT_SEEN` order), its sim and the keeper's seen body. */
export type GroceryRemarks = { sim: RoomSim | null; slots: readonly Seen[] };
/** The record the grocery's hook fills each frame (one, so a frame allocates nothing). */
export const GROCERY_REMARKS: GroceryRemarks = { sim: null, slots: [] };

/**
 * One frame of remarks in a room the player is in on foot. The grocery gives its sim (the line, the bodies, the till); any other talkable room gives `null` and has only the soaked, drunk and pestered remarks. Says at most one
 * line through `say` as a `"talk"` kind, from the table of the remark's kind, over the one who noticed; never over a body a reaction holds or a parked slot, and never while a talk line is on the screen.
 */
export function stepRemarkFrame(set: ReactSet, people: readonly Seen[], room: InsideRoom, leave: ((key: number) => boolean) | undefined, g: GroceryRemarks | null): void {
  const me = ROOM_FEED.player;
  const fm = effectiveMe();
  if (me === null || !me.onFoot || !fm.onFoot || fm.inRoom !== room.id || venueOf(room) === null) return;
  const now = set.clock;
  const r = remarksOf(room, now);
  IN.dt = ROOM_FEED.dt;
  IN.now = now;
  IN.entered = r.entered;
  IN.me.x = me.x;
  IN.me.z = me.z;
  IN.me.soaked = fm.soaked;
  IN.me.drunk = fm.drunk;
  // Loitering is a store's remark: a cafe, bar or restaurant has none.
  IN.me.bought = g === null ? true : fm.bought;
  IN.pestered = TALK_FEED.pestered >= 0;
  IN.inLine = false;
  IN.behindCounter = false;
  VIEW.length = 0;
  IN.actors = VIEW;
  IN.behindPlayer = BEHIND;
  IN.behindWaited = WAITED;
  BEHIND.length = 0;
  WAITED.length = 0;
  const sim = g === null ? null : g.sim;
  if (g !== null && sim !== null) {
    const q = sim.queue;
    IN.inLine = queuePlaceOf(q, PLAYER) !== null;
    behindPlayer(q, BEHIND);
    for (let k = 0; k < BEHIND.length; k++) WAITED.push(waitOf(q, BEHIND[k] as number));
    const n = Math.min(sim.actors.length, 5);
    for (let k = 0; k < n; k++) {
      const a = sim.actors[k] as (typeof sim.actors)[number];
      const o = ACTORS[k] as RemarkActor;
      o.x = a.x;
      o.z = a.z;
      o.job = a.job;
      o.state = a.state;
      o.blocked = a.blocked;
      o.parked = a.parked;
      if (a.blocked && !a.parked && (a.x - me.x) * (a.x - me.x) + (a.z - me.z) * (a.z - me.z) < BLOCK_LOOK * BLOCK_LOOK) {
        if (now - (OTHER_AT[k] as number) >= OTHER_EVERY) {
          OTHER_AT[k] = now;
          o.other = wayRound(sim.nav, a.x, a.z, a.to, me.x, me.z);
        }
      } else {
        OTHER_AT[k] = -1e9;
        o.other = false;
      }
      VIEW.push(o);
    }
    const c = sim.counter;
    const dx = me.x - c.x;
    const dz = me.z - c.z;
    const back = -(dx * c.fx + dz * c.fz);
    const lat = dx * -c.fz + dz * c.fx;
    IN.behindCounter = back >= BEHIND_FROM && back <= BEHIND_TO && Math.abs(lat) <= BEHIND_HALF;
  }
  const out = stepRemarks(r.state, r.gate, IN);
  if (out === null) return;
  // A talk line already up is not stood on.
  for (let i = 0; i < set.said.length; i++) if ((set.said[i] as Said).kind === "talk") return;
  let who: Seen | null = null;
  if (out.kind === "pestered") {
    for (let i = 0; i < people.length; i++) if ((people[i] as Seen).key === TALK_FEED.pestered) who = people[i] as Seen;
  } else if (out.slot >= 0) {
    who = g !== null && sim !== null && sim.actors[out.slot]?.parked === false ? ((g.slots[out.slot] as Seen | undefined) ?? null) : null;
  } else if (sim !== null) {
    who = nearestKeeper(people, sim.counter);
  } else {
    who = nearestStaffOrCustomer(people, room, me);
  }
  if (who === null || (leave !== undefined && leave(who.key))) return;
  if (!talkReady()) return;
  const text = pickRemark(talkMemoryFor(TALK_FEED.seed), out.kind);
  say(set, who, text, "talk");
  if (out.kind === "pestered") TALK_FEED.pestered = -1;
  const slot = g === null || sim === null ? venueSpeaker(who, venueOf(room) ?? "cafe") : g.slots.indexOf(who);
  noteSaid(ROOM_FEED.hour * HOUR_S, slot, text);
}

const placeIdOf = (room: InsideRoom): number => room.building * 64 + room.unit;

/** The grocery's keeper: the fixed person with no place nearest the counter. */
function nearestKeeper(people: readonly Seen[], c: { x: number; z: number }): Seen | null {
  let best = 16;
  let keeper: Seen | null = null;
  for (let i = 0; i < people.length; i++) {
    const p = people[i] as Seen;
    if (p.place !== -1 || p.fixed !== true) continue;
    const d = (p.x - c.x) * (p.x - c.x) + (p.z - c.z) * (p.z - c.z);
    if (d < best) {
      best = d;
      keeper = p;
    }
  }
  return keeper;
}

/** In a cafe, bar or restaurant: the nearest of the room's staff to the player, or, with none drawn, the nearest of its other fixed people. */
function nearestStaffOrCustomer(people: readonly Seen[], room: InsideRoom, me: { x: number; z: number }): Seen | null {
  const here = placeIdOf(room);
  const venue = venueOf(room) ?? "cafe";
  let best: Seen | null = null;
  let bestD = Infinity;
  let bestStaff = false;
  for (let i = 0; i < people.length; i++) {
    const p = people[i] as Seen;
    if (p.fixed !== true || (p.place !== here && p.place !== -1)) continue;
    const staff = isKeeperOf(p, venue);
    if (bestStaff && !staff) continue;
    const d = (p.x - me.x) * (p.x - me.x) + (p.z - me.z) * (p.z - me.z);
    if ((staff && !bestStaff) || d < bestD) {
      best = p;
      bestD = d;
      bestStaff = staff;
    }
  }
  return best;
}
