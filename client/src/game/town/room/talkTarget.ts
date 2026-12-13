// Who the player can talk to: the person in the room the view's centre is on, within 2.2 m. `aimAt` is one pass over the drawn people with no allocation, into a record the caller keeps. A body that a reaction holds
// (`leave`), that is parked under the floor or that is not the room's is never chosen, so no line is offered at a hidden body.
import type { InsideRoom } from "../../../sim/inside/rooms.js";
import { hashN } from "../groundNoise.js";
import type { Seen } from "../peopleReact.js";
import { slotInfo, type SlotInfo } from "./roomLife.js";
import type { Doing, TalkWho, Venue4 } from "./talkPick.js";

/** How far a person may be to be talked to (m), the cone either side of the view's centre horizontally (rad) and vertically around the head (rad), and the height of a person's head over their feet at scale 1 and of the eye. */
export const TALK_RANGE = 2.2;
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
    if (dist >= TALK_RANGE) continue;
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
      } else if (venue === "grocery" ? s.place === -1 : s.staff === true) {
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
