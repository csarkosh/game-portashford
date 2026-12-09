/**
 * The few people of a village's bar, cafe or general store, drawn. A village is thinly peopled, so its room is nearly empty: one server (the design's staff person: a store's clerk) while the shop is open, and 0, 1 or 2 patrons (a store's: 0 or 1, standing), by a hash of the room and the
 * hour of day (about 40, 40 and 20 percent), each on a seat the design offers its people; never more.
 *
 * - **A pure choice.** `villageVisit` is a function of the room's id, the hour and the design's people alone: every peer, and every visit in the same hour, draws the same room. It sends nothing and holds nothing. Drawn people do not
 *   hold a seat in the simulation (a player can press the seat a drawn patron sits on, as in the town's rooms: `spots.ts` reads the design's items, never its people), so nothing here is a rule.
 * - **A spare pool, not new bodies.** `peopleParts.ts` makes its bodies once, at the town's build, from a fixed list. The village rooms are entered long after, so the list holds `SPARES` spare people, hidden (in no room), and
 *   `enter` poses them (their place, clip, seat and room, in place) for the room the player is in and hides them again in the street. The set of a room is read by the part at its next step, as the set of any room is.
 *   The pool is two models of server and four of patron, so that two bars do not show one face; on the low tier the seated are not drawn at all, so a patron is not there (as in the town's rooms).
 *   Nothing is loaded or allocated per frame: `enter` runs when the room the player is in changes.
 * - **Hours.** The shop's own, from the same source as its drawn room and front: `unitHours` of the village record's building and unit (`unitDrawIn` of `insideGeometry.ts` takes them so for a village room). `villageHoursOf` makes them;
 *   a shop the plan has shut for good ("shut") has nobody at any hour, and a shut hour has nobody.
 */
import { fromRoom, roomOf, type InsideRoom } from "../../sim/inside/rooms.js";
import { isVillagePlace, villageOfRoom } from "../../sim/inside/villageRooms.js";
import type { DesignPerson } from "../../sim/inside/design.js";
import { hashN } from "./groundNoise.js";
import { isOpen, unitHours, type Hours } from "./hours.js";
import { PERSON_MODELS, type Activity, type PersonModel } from "./people.js";
import type { Body, PlacedPerson } from "./peopleParts.js";
import { villageRecords } from "./villageBuildings.js";

/** The most patrons in a village's room. */
export const VILLAGE_PATRONS_MAX = 2;
/** The share of rooms-and-hours with no patron, and with at most one. */
export const NO_PATRON = 0.4;
export const ONE_PATRON = 0.8;
/** The share of a store's hours with nobody in it but the clerk; the rest have one patron. */
export const STORE_NO_PATRON = 0.5;
/** Which models serve and which sit. */
const STAFF_MODELS: readonly PersonModel[] = [PERSON_MODELS[2], PERSON_MODELS[5]];
const PATRON_MODELS: readonly PersonModel[] = [PERSON_MODELS[0], PERSON_MODELS[1], PERSON_MODELS[3], PERSON_MODELS[4]];
/** The number of spare people the town is made with for the villages' rooms. */
export const SPARES = STAFF_MODELS.length + PATRON_MODELS.length;

/** Who is in a room: the index in the design's people of the server (-1: none) and of each patron. */
export type Visit = { readonly server: number; readonly patrons: readonly number[] };

/** The hours of a village room's shop, as its drawn room and front have them (`unitHours` of the record's building and unit): null where it keeps none (always), "shut" for a unit the plan has shut or cannot be found. */
export function villageHoursOf(seed: number, room: InsideRoom): Hours | "shut" | null {
  const at = villageOfRoom(seed, room);
  if (at === null) return "shut";
  const plan = villageRecords(seed, at.village, at.index).plan;
  const b = plan.buildings[room.building];
  const u = plan.uses[room.building]?.units.find((x) => x.id === room.unit);
  if (b === undefined || u === undefined) return "shut";
  return unitHours(b, u) ?? "shut";
}

/** Who is in the room of `place` at `hour` of the day, out of the design's `people`: pure. Nobody where the shop's `hours` have it shut. */
export function villageVisit(place: number, hour: number, people: readonly DesignPerson[], hours: Hours | "shut" | null, store = false): Visit {
  if (hours === "shut" || (hours !== null && !isOpen(hours, hour))) return { server: -1, patrons: [] };
  const h = Math.floor(hour);
  const server = people.findIndex((p) => p.role === "staff");
  const roll = hashN(place, h, 9101);
  // A store has no seats: its patron (none or one, never two) is one who stands browsing, and the bar's and cafe's are the seated.
  const want = store ? (roll < STORE_NO_PATRON ? 0 : 1) : roll < NO_PATRON ? 0 : roll < ONE_PATRON ? 1 : VILLAGE_PATRONS_MAX;
  const pool: number[] = [];
  people.forEach((p, i) => { if (p.role === "customer" && (p.sits !== null) !== store) pool.push(i); });
  const patrons: number[] = [];
  const at: DesignPerson[] = [];
  for (let k = 0; patrons.length < want && pool.length > 0 && k < 8; k++) {
    const j = Math.floor(hashN(place, h, 9200 + k) * pool.length);
    const i = pool[j] as number;
    pool.splice(j, 1);
    const p = people[i] as DesignPerson;
    // Not on a seat another patron has.
    if (at.some((q) => Math.abs(q.s - p.s) < 0.05 && Math.abs(q.d - p.d) < 0.05)) continue;
    at.push(p);
    patrons.push(i);
  }
  return { server, patrons };
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Spare = Omit<Mutable<PlacedPerson>, "person" | "at"> & { person: Mutable<Body>; at: Mutable<PlacedPerson["at"]> };

export type VillageSpares = {
  /** The spare people, to be made part of the town's (`peopleParts.ts`) list once: the same objects for the town's life. */
  readonly list: PlacedPerson[];
  /** The player is in the room `place` (0: the street; a town room's id: not a village's) at `hour` of day: poses the spares for it, or hides them. Does nothing while the place holds (the hour is the one of entering). */
  enter(seed: number, place: number, hour: number): void;
};

const HIDDEN = -1;

export function createVillageSpares(): VillageSpares {
  const make = (model: PersonModel, staff: boolean, i: number): Spare => ({
    // Each far from the others (a room's people are grouped by height: `pairUp`), and in no room until posed.
    person: { model, activity: staff ? "wipe" : "sit_stool", seat: staff ? null : { furnishing: 0, top: 0.46, family: "chair" }, scale: 1, offset: 7 * (i + 1), rate: 1, role: staff ? "staff" : "customer" },
    at: { x: 0, y: -5000 - 100 * i, z: 0, yaw: 0 },
    hours: null, outdoor: false, held: null, venue: "bar", room: HIDDEN,
  });
  const spares: Spare[] = [...STAFF_MODELS.map((m, i) => make(m, true, i)), ...PATRON_MODELS.map((m, i) => make(m, false, STAFF_MODELS.length + i))];
  const staff = spares.slice(0, STAFF_MODELS.length);
  const sitters = spares.slice(STAFF_MODELS.length);
  let lastPlace = 0;
  const hide = (): void => { for (const s of spares) s.room = HIDDEN; };
  const pose = (s: Spare, room: InsideRoom, p: DesignPerson, i: number): void => {
    const world = fromRoom(room, room.s0 + p.s, p.d);
    s.at.x = world.x;
    s.at.y = room.floorY + (p.y ?? 0);
    s.at.z = world.z;
    s.at.yaw = Math.atan2(room.tx * p.face.s - room.nx * p.face.d, room.tz * p.face.s - room.nz * p.face.d);
    s.person.activity = p.activity as Activity;
    s.person.seat = p.sits === null ? null : { furnishing: 0, top: p.sits, family: p.family };
    s.person.scale = 0.97 + 0.02 * (i % 3);
    s.person.rate = 0.95 + 0.05 * (i % 3);
    s.venue = room.name === "cafe" ? "cafe" : room.name === "store" ? "shop" : "bar";
    s.room = room.id;
  };
  return {
    list: spares,
    enter(seed, place, hour) {
      // Posed on entering, and kept for the visit: the hour moving on while the player sits there does not change who is in the room under them.
      if (place === lastPlace) return;
      lastPlace = place;
      hide();
      if (!isVillagePlace(place)) return;
      const room = roomOf(seed, place);
      if (room === undefined) {
        // The room cannot be made yet: ask again on the next call.
        lastPlace = 0;
        return;
      }
      const v = villageVisit(place, hour, room.design.people, villageHoursOf(seed, room), room.name === "store");
      if (v.server >= 0) pose(staff[Math.floor(hashN(place, 9300) * staff.length)] as Spare, room, room.design.people[v.server] as DesignPerson, v.server);
      const first = Math.floor(hashN(place, 9301) * sitters.length);
      v.patrons.forEach((i, k) => pose(sitters[(first + k) % sitters.length] as Spare, room, room.design.people[i] as DesignPerson, i));
    },
  };
}
