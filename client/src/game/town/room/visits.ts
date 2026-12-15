// When a grocery's shoppers arrive and what each does there: a pure function of the room (its id and where it stands in the world, so of the world's seed) and the clock. Nothing in
// this file reads a clock or a random number, so two machines, or one at any frame rate, get the same visits. The schedule repeats each game day: the shared clock is the wrapped hour only.
//
// A day is cut into arrival slots of `ARRIVAL_SLOT` real seconds; slot `k` may bring one visit, with a chance that follows the street's own busy curve (`walkCeilingAt`) scaled by the shop's
// own busyness, and none before the shop opens or in the last half game hour (`NO_NEW_BEFORE_CLOSE`). A visit says when it starts, who comes (alone, with a mate, or a regular who only
// talks at the counter), how fast, how it lands in the door, and the stops it makes, each a mark of the room's design (`Design.marks`, `designMarks.ts`) and what it does there.
import { HOUR_S } from "../../dayClock.js";
import type { Mark } from "../../../sim/inside/design.js";
import type { InsideRoom } from "../../../sim/inside/rooms.js";
import { groceryHoursOf } from "../../../sim/inside/storeHours.js";
import { hashN } from "../groundNoise.js";
import { REFERENCE_UNITS } from "../outdoorPeople.js";
import { walkCeilingAt } from "../walkCeiling.js";
import type { Job } from "./roomClips.js";

/** Real seconds between the chances of an arrival, and how long before closing the last may come. */
export const ARRIVAL_SLOT = 10;
export const NO_NEW_BEFORE_CLOSE = 60;
/** The most shoppers in a room at once. */
export const MAX_SHOPPERS = 4;
/** The room area (m²) from which a second staff member walks the floor. */
export const STAFF2_AREA = 64;
/** How far before "now" a room's life is stepped from when a player comes in, so that a visit under way is found mid-script (s). */
export const WARM_S = 210;
/** The id a pair's mate has beside the visit's own. */
export const MATE_ID = 1000;

export type Shop = { open: number; close: number; busy: number; area: number; staff2: boolean };
export type Stop = { node: string; job: Job; dwell: number };
export type VisitSpec = {
  id: number;
  /** Real seconds since midnight (of the game day). */
  start: number;
  kind: "solo" | "pair" | "regular";
  speed: number;
  landing: { secs: number; metres: number; pause: number };
  stops: Stop[];
  /** The length a visit is meant to take; the script drops stops from its end to keep to it. */
  budget: number;
  patience: number;
  transaction: number;
  backtrack: boolean;
  /** For a pair, the mate's id (`id + MATE_ID`). */
  mate: number | null;
};

const DAY_S = 24 * HOUR_S;
export const slotsPerDay = (): number => DAY_S / ARRIVAL_SLOT;

/** What stands for the world's seed in a room: its id and where it stands (a world seed makes another town, so another place). */
export function keyOf(room: InsideRoom): number {
  return Math.imul(room.id, 9973) ^ Math.imul(Math.round(room.ox * 100) | 0, 40503) ^ Math.imul(Math.round(room.oz * 100) | 0, 69069);
}

const SHOPS = new WeakMap<InsideRoom, Shop>();

export function shopOf(room: InsideRoom): Shop {
  let shop = SHOPS.get(room);
  if (shop === undefined) {
    const [open, close] = groceryHoursOf(room.building, room.unit);
    const area = room.design.width * room.design.depth;
    shop = { open, close, busy: 0.55 + 0.45 * hashN(keyOf(room), 1, 0, 11), area, staff2: area >= STAFF2_AREA };
    SHOPS.set(room, shop);
  }
  return shop;
}

/** The shoppers a shop may have in at `hour`, by the street's day, 0 to 4. */
function target(hour: number, busy: number): number {
  return Math.max(0, Math.min(4, Math.round((4 * busy * walkCeilingAt(hour, REFERENCE_UNITS)) / 13)));
}

const round1 = (x: number): number => Math.round(x * 10) / 10;

const PERIMETER: readonly string[] = ["chiller", "produce", "notice", "coffee", "corner"];

const jobOf = (kind: string | undefined): Job => (kind === "notice" ? "read" : kind === "coffee" ? "coffee" : "browse");

function dwellOf(job: Job, r: number): number {
  return round1(job === "read" ? 15 + 5 * r : job === "coffee" ? 8 + 6 * r : job === "chat" ? 20 + 20 * r : 4 + 8 * r);
}

/**
 * The stops of a visit: two to four places among the room's `stop` marks, the perimeter kinds first (the chiller, the bins, the board, the coffee table, the corner), at most one foray to a shelf, one visit in
 * three turning back to the side of an earlier stop, the last an impulse stop near the till half the time; the right of the room as seen from the door (a mark on that side is 1.6 times as likely) is the busier.
 * `hash` is a function of a decision's number, so the script does not depend on how many were asked before it.
 */
export function scriptOf(shop: Shop, marks: readonly Mark[], doorS: number, hash: (n: number) => number, speed = 1.2, landing = 3, transaction = 18, budget = 80): { stops: Stop[]; backtrack: boolean } {
  const stops = marks.filter((m) => m.name.startsWith("stop:"));
  const counter = marks.find((m) => m.name === "counter");
  if (stops.length === 0) return { stops: [], backtrack: false };
  let salt = 20;
  const weighted = (pool: Mark[]): Mark => {
    let total = 0;
    for (const m of pool) total += m.s > doorS ? 1.6 : 1;
    let at = hash(salt++) * total;
    for (const m of pool) {
      at -= m.s > doorS ? 1.6 : 1;
      if (at < 0) return m;
    }
    return pool[pool.length - 1] as Mark;
  };
  const n = 2 + Math.min(2, Math.floor(hash(salt++) * 3));
  // The impulse stop: the stop or coffee mark nearest the till, half the time.
  let impulse: Mark | null = null;
  if (counter !== undefined && hash(salt++) < 0.5) {
    let best = Infinity;
    for (const m of stops) {
      if (m.kind !== "stop" && m.kind !== "coffee") continue;
      const dd = (m.s - counter.s) * (m.s - counter.s) + (m.d - counter.d) * (m.d - counter.d);
      if (dd < best) {
        best = dd;
        impulse = m;
      }
    }
  }
  const per = stops.filter((m) => PERIMETER.includes(m.kind ?? "") && m !== impulse);
  const shelves = stops.filter((m) => !PERIMETER.includes(m.kind ?? "") && m !== impulse);
  const main = n - (impulse === null ? 0 : 1);
  const picks: Mark[] = [];
  // A foray to a shelf, when the perimeter has too few or a coin says so (the shelf's mark is the foray: one to two metres in).
  const foray = shelves.length > 0 && (per.length < main || hash(salt++) < 0.4);
  const want = foray ? main - 1 : main;
  const pool = [...per];
  while (picks.length < want && pool.length > 0) {
    const m = weighted(pool);
    picks.push(m);
    pool.splice(pool.indexOf(m), 1);
  }
  if (foray) picks.push(weighted(shelves));
  if (impulse !== null) picks.push(impulse);
  if (picks.length === 0) picks.push(weighted(stops));
  // One visit in three turns back to the side of an earlier stop: its third stop becomes the first one's place again.
  let backtrack = false;
  if (hash(salt++) < 1 / 3 && picks.length >= 3 && impulse === null) {
    picks[2] = picks[0] as Mark;
    backtrack = true;
  }
  const out: Stop[] = picks.map((m, i) => {
    // A turn back is a glance at the shelf's face again: a browse, short.
    if (backtrack && i === 2) return { node: m.name, job: "browse", dwell: round1(4 + 2 * hash(salt++)) };
    const job = jobOf(m.kind);
    return { node: m.name, job, dwell: dwellOf(job, hash(salt++)) };
  });
  // Stops that would not fit the visit's budget are dropped from the end, down to two.
  const spent = (): number => landing + 1 + out.reduce((a, s) => a + s.dwell + 4 / speed, 0) + transaction + 4 / speed;
  while (out.length > 2 && spent() > budget) out.pop();
  return { stops: out, backtrack };
}

/** The visit that arrival slot `slot` of the room's day brings, or null. Pure. */
export function arrivalAt(room: InsideRoom, slot: number): VisitSpec | null {
  const shop = shopOf(room);
  const key = keyOf(room);
  const h = (n: number): number => hashN(key, slot, n, 3);
  const t0 = slot * ARRIVAL_SLOT;
  const start = round1(t0 + h(1) * ARRIVAL_SLOT);
  if (start < shop.open * HOUR_S || start > shop.close * HOUR_S - NO_NEW_BEFORE_CLOSE) return null;
  if (h(2) >= target(t0 / HOUR_S, shop.busy) / 3) return null;
  const marks = room.design.marks ?? [];
  const kindR = h(3);
  const kind: VisitSpec["kind"] = kindR < 1 / 12 ? "regular" : kindR < 1 / 12 + 1 / 6 ? "pair" : "solo";
  const speed = round1(10 + 5 * h(4)) / 10;
  const landing = { secs: round1(1.5 + 1.5 * h(5)), metres: round1(1 + h(6)), pause: round1(0.5 + h(7)) };
  const budget = Math.round(40 + 80 * h(8));
  const transaction = Math.round(12 + 13 * h(9));
  let stops: Stop[];
  let backtrack = false;
  if (kind === "regular") {
    if (!marks.some((m) => m.name === "counter")) return null;
    stops = [{ node: "counter", job: "chat", dwell: dwellOf("chat", h(10)) }];
  } else {
    const s = scriptOf(shop, marks, room.design.doorS, (n) => h(100 + n), speed, landing.secs, transaction, budget);
    stops = s.stops;
    backtrack = s.backtrack;
    if (stops.length === 0) return null;
  }
  return { id: slot + 1, start, kind, speed, landing, stops, budget, patience: 30, transaction, backtrack, mate: kind === "pair" ? slot + 1 + MATE_ID : null };
}

/**
 * The doorway's events of a grocery over `[fromHour, toHour)` (game hours, each of a day's own): a shopper comes in at the visit's start and goes out its budget later (the line's wait is not counted), for the street's
 * doors to be asked to open for them. Sorted by hour. A pair's mate and a regular come and go with the visit that brings them.
 */
export function doorEvents(room: InsideRoom, fromHour: number, toHour: number): { at: number; kind: "in" | "out" }[] {
  const out: { at: number; kind: "in" | "out" }[] = [];
  const n = slotsPerDay();
  for (let k = 0; k < n; k++) {
    const v = arrivalAt(room, k);
    if (v === null) continue;
    const inAt = v.start / HOUR_S;
    const outAt = (v.start + v.budget) / HOUR_S;
    if (inAt >= fromHour && inAt < toHour) out.push({ at: inAt, kind: "in" });
    if (outAt >= fromHour && outAt < toHour) out.push({ at: outAt, kind: "out" });
  }
  out.sort((a, b) => a.at - b.at || (a.kind === b.kind ? 0 : a.kind === "in" ? -1 : 1));
  return out;
}
