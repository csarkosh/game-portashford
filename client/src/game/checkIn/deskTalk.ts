/**
 * The talk at the lodging's front desk, as the screen plays it: the lines of the exchange with their times, and where the clerk's captions stand. Pure: the
 * session's side (`checkInSide.ts`) plays a talk from the press that starts it, with the hour and the weather. The clerk's lines are captions over the clerk, the
 * detective's and the keys' closed caption are at the foot of the view. Each line is one of the catalog's own (`words.ts`), so that a voice can be recorded for it
 * by its key: the room's number is never said, only shown on the key's tag (`KEY_TAG`), so one recording serves every room.
 */
import { trf } from "../../i18n/tr.js";
import { fromRoom, type InsideRoom } from "../../sim/inside/rooms.js";
import {
  CLERK_AFTERNOON, CLERK_BACK, CLERK_DRY_DAY, CLERK_DRY_NIGHT, CLERK_EVENING, CLERK_FOG, CLERK_KEY_UPSTAIRS, CLERK_KEY_WALKWAY, CLERK_LATE, CLERK_MORNING, CLERK_RAIN,
  CLERK_STILL_RAIN, CLERK_STILL_UP, DETECTIVE_BUCKETS, DETECTIVE_CAREFUL, DETECTIVE_RESERVATION, DETECTIVE_THANKS, KEY_TAG,
} from "../words.js";

/** A line of a talk: who says it (`heard`: a closed caption of a sound), its words, and from when to when it stands (seconds from the press). */
export type DeskLine = { readonly who: "clerk" | "detective" | "heard"; readonly text: string; readonly from: number; readonly to: number };
/** A talk: its lines in order, when the keys are heard (null: never), and how long it lasts (seconds). */
export type DeskTalk = { readonly lines: readonly DeskLine[]; readonly keysAt: number | null; readonly seconds: number };
/** What the clerk's words turn on: the hour of day (0 to 24) and the weather outside (each 0 to 1, as the engine's `WeatherParams` has them). */
export type DeskMoment = { readonly hour: number; readonly rain: number; readonly mist: number };

/** How far from the desk's zone (m) a player may go before the talk is cut off. */
export const DESK_LEAVE_M = 1.5;

/** How high over the floor the clerk's head is (m), and how high over it the captions stand over the desk where nobody is drawn at the till (m). */
const HEAD_Y = 1.95, DESK_Y = 1.6;

/** The rain (as the weather's `rain`) the clerk calls raining, as the town's people do; and the mist, with less rain than that, the clerk calls fog. */
const RAIN_AT = 0.35, FOG_AT = 0.7;

/** The weather as the clerk speaks of it. */
function skyOf(m: DeskMoment): "rain" | "fog" | "dry" {
  return m.rain >= RAIN_AT ? "rain" : m.mist >= FOG_AT ? "fog" : "dry";
}

/** Whether the clerk speaks of night: 6 pm to 5 am. */
function nightAt(hour: number): boolean {
  return hour >= 18 || hour < 5;
}

/** The clerk's greeting by the hour: morning from 5, afternoon from noon, evening from 6 pm, a late one from 11 pm. */
export function greetingAt(hour: number): string {
  return hour >= 5 && hour < 12 ? CLERK_MORNING : hour >= 12 && hour < 18 ? CLERK_AFTERNOON : hour >= 18 && hour < 23 ? CLERK_EVENING : CLERK_LATE;
}

/**
 * The first time: the clerk's greeting by the hour, the detective's reservation, the key handed over (up the stairs in a hotel, along the walkway in a motel), with
 * the keys heard and their tag's number as a closed caption, then the clerk's word on the weather or the place and the detective's answer.
 */
export function checkInTalk(room: number, upstairs: boolean, m: DeskMoment): DeskTalk {
  const sky = skyOf(m);
  const last = sky === "rain" ? CLERK_RAIN : sky === "fog" ? CLERK_FOG : nightAt(m.hour) ? CLERK_DRY_NIGHT : CLERK_DRY_DAY;
  const answer = sky === "dry" ? DETECTIVE_THANKS : DETECTIVE_CAREFUL;
  return {
    lines: [
      { who: "clerk", text: greetingAt(m.hour), from: 0, to: 1.6 },
      { who: "detective", text: DETECTIVE_RESERVATION, from: 1.6, to: 3.2 },
      { who: "clerk", text: upstairs ? CLERK_KEY_UPSTAIRS : CLERK_KEY_WALKWAY, from: 3.2, to: 5.6 },
      // Filled here, in the player's language (the HUD's own translation of it finds no entry and leaves it).
      { who: "heard", text: trf(KEY_TAG, { n: room }), from: 4.4, to: 6.6 },
      { who: "clerk", text: last, from: 5.8, to: 8.4 },
      { who: "detective", text: answer, from: 8.4, to: 9.6 },
    ],
    keysAt: 4.4,
    seconds: 9.6,
  };
}

/** Every time after: the clerk's short line (of the rain, else of the hour), the detective's answer to the rain, and no keys. */
export function againTalk(m: DeskMoment): DeskTalk {
  if (skyOf(m) === "rain") {
    return {
      lines: [
        { who: "clerk", text: CLERK_STILL_RAIN, from: 0, to: 2.0 },
        { who: "detective", text: DETECTIVE_BUCKETS, from: 2.0, to: 3.2 },
      ],
      keysAt: null,
      seconds: 3.2,
    };
  }
  return { lines: [{ who: "clerk", text: nightAt(m.hour) ? CLERK_STILL_UP : CLERK_BACK, from: 0, to: 1.8 }], keysAt: null, seconds: 1.8 };
}

/** The clerk's line, the detective's and the closed caption standing at `t` seconds into a talk (from its start, until its end), or null for each. */
export function linesAt(talk: DeskTalk, t: number): { clerk: string | null; detective: string | null; heard: string | null } {
  let clerk: string | null = null;
  let detective: string | null = null;
  let heard: string | null = null;
  for (const l of talk.lines) {
    if (!(t >= l.from && t < l.to)) continue;
    if (l.who === "clerk") clerk = l.text;
    else if (l.who === "detective") detective = l.text;
    else heard = l.text;
  }
  return { clerk, detective, heard };
}

/**
 * Where the clerk's captions stand: the head of the design's `till` person nearest the desk (floor + its y + 1.95 m), else over the reception desk's middle
 * (floor + 1.6 m), else (a motel whose street door is where its desk would stand) over the middle of the zone a guest checks in from, in the world.
 */
export function clerkPoint(room: InsideRoom): { x: number; y: number; z: number } {
  const d = room.design;
  const zone = d.desk;
  let desk: (typeof d.items)[number] | undefined;
  for (const it of d.items) if (it.kind === "reception_desk") {
    desk = it;
    break;
  }
  // What "nearest the desk" is measured from: the desk drawn, else the zone.
  const ns = desk?.s ?? (zone === undefined ? 0 : (zone.s0 + zone.s1) / 2);
  const nd = desk?.d ?? (zone === undefined ? 0 : (zone.d0 + zone.d1) / 2);
  let clerk: (typeof d.people)[number] | undefined;
  let best = Infinity;
  for (const p of d.people) {
    if (p.activity !== "till") continue;
    const sq = (p.s - ns) * (p.s - ns) + (p.d - nd) * (p.d - nd);
    if (sq < best) {
      best = sq;
      clerk = p;
    }
  }
  if (clerk !== undefined) {
    const at = fromRoom(room, room.s0 + clerk.s, clerk.d);
    return { x: at.x, y: room.floorY + (clerk.y ?? 0) + HEAD_Y, z: at.z };
  }
  if (desk !== undefined) {
    const at = fromRoom(room, room.s0 + desk.s, desk.d);
    return { x: at.x, y: room.floorY + (desk.y ?? 0) + DESK_Y, z: at.z };
  }
  const at = fromRoom(room, room.s0 + ns, nd);
  return { x: at.x, y: room.floorY + (zone?.y ?? 0) + DESK_Y, z: at.z };
}
