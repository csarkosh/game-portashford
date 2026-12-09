/**
 * The few people who stand outside a village's shops, drawn. A village is thinly peopled: by day a shop may have one person at its door, and now and then two at the cafe or the general store; never more than two in a village.
 *
 * - **A pure choice.** `standersOf` is a function of the village (its seed and place) and the hour alone: every peer, and every visit in the same hour, sees the same people in the same places. It sends nothing and holds nothing,
 *   and no simulation code reads it, so no version moves. The day is in blocks of `STAND_BLOCK` hours (two); in each block each open shop has one stander with chance `STAND_ONE` (a hash of the village, the building and the block), and a
 *   cafe's or a store's one is, with chance `STAND_PAIR`, two who talk, so long as the village has room under `STAND_MAX`. Nobody stands outside a shop that is shut (its hours are the room's and the front's own, `hoursOf` of the building's
 *   plan id, as `villageHoursOf` has them), so by night only the bar's door has anyone, while it is open.
 * - **What they do** follows the town's rules for the street (`outdoorPeople.ts`): one at the general store's door just after it opens or before it shuts is its keeper, with `arms` or `idle`; any other waits (`wait`, `arms`, `phone`,
 *   `call`); a pair is one who `talk`s and one who `listen`s (over a morning coffee at the cafe the listener may hold a cup); a paper cup is the cafe's morning (before `MORNING_END`) and nowhere else. Nobody drinks, smokes, leans
 *   (a village's front has no measured stretch of wall: `leanStretches` is the town's) or sits.
 * - **Where they stand.** `STAND_OUT` (0.8 to 1.6 m) out from the front wall, beside the door: from the door's centre at least its half width and `DOOR_STEP` (0.9 m, the town's) and never under 1 m, on the side with room (at
 *   least `EDGE` from either end of the front), facing the street a few degrees off square (a pair face each other, each opened 15 to 30 degrees toward it). The place is moved in (not below 0.8 m) until it is clear of every
 *   building, parking strip and side street's gravel (a body's `BODY` margin) and every sign and lamp; where none is, nobody stands there. The ground is the village's plane, which the apron round a building is graded to.
 * - **Drawn by the town's machinery.** `createVillageStanders` is a pool of one spare person for each of the town's six models, handed to `peopleParts.ts` with the town's own people at its build as outdoor standers, so what the
 *   street's people do they do (greet in passing, step back when walked into, dive from a car, push the player out of the way: `peopleReact.ts`, `peopleTemper.ts`, `playerPush.ts`; their words are the street's). `update` poses the
 *   spares for the villages the eye is near and withdraws them with the village; a spare is never moved while it is drawn (it is let go of by its hours first and posed again only once the parts have dropped it). It does nothing at all
 *   where no village has been warmed near the eye, and nothing it does per call allocates.
 */
import { hoursOf, isOpen, wrapHour, type Hours } from "./hours.js";
import { PERSON_MODELS, type Activity, type PersonModel } from "./people.js";
import type { Body, PlacedPerson } from "./peopleParts.js";
import type { Held } from "./handHeld.js";
import { warmedNear } from "./villageWarm.js";
import { TRADE_BAR, TRADE_CAFE, TRADE_STORE } from "./villageBuildings.js";
import { buildingOf, planIdOf, recordOf, shopOpening } from "../../sim/villages/shopFrame.js";
import {
  ITEM_STRIDE, KIND_BAR, KIND_CAFE, KIND_STORE, RECT_PATH, RECT_STRIDE, villageHash, villagePlaneAt, type Village,
} from "../../sim/villages/record.js";
import type { Venue } from "../peopleWords.js";

/** The day's blocks (hours): a shop's stander is drawn once for each. */
export const STAND_BLOCK = 2;
/** The chance that an open shop has one outside in a block, and that a cafe's or a store's one is a pair, and the most in a village at once. */
export const STAND_ONE = 0.3;
export const STAND_PAIR = 0.15;
export const STAND_MAX = 2;
/** The cafe's morning: before this hour a paper cup is in a hand. */
export const MORNING_END = 10;
/** How far from the front wall they stand (m). */
export const STAND_OUT: readonly [number, number] = [0.8, 1.6];
/** How far past the door's edge a stander stands at the least (the town's `DOOR_STEP`), and from the door's centre never under `DOOR_CENTRE`; the end of the front they keep from (m). */
export const DOOR_STEP = 0.9;
export const DOOR_CENTRE = 1;
export const EDGE = 0.7;
/** Half a body's width and the room left round a sign or a lamp (m). */
export const BODY = 0.35;
export const ITEM_GAP = 0.5;
/** The clips a stander may play: no other is ever chosen. */
export const STAND_CLIPS: readonly Activity[] = ["idle", "wait", "arms", "phone", "call", "cup", "talk", "listen"];

/** One person standing outside a shop. `partner` is the index in the same list of the one they talk with (-1: none). */
export type Stander = {
  readonly key: number;
  readonly village: Village;
  readonly building: number;
  readonly kind: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly activity: Activity;
  /** The model's place among the town's six (`PERSON_MODELS`), by a hash: the model a spare of the pool would be asked for. */
  readonly model: number;
  readonly scale: number;
  readonly rate: number;
  readonly partner: number;
};

type Shop = {
  readonly index: number;
  readonly kind: number;
  readonly hours: Hours;
  readonly ox: number;
  readonly oz: number;
  readonly tx: number;
  readonly tz: number;
  readonly nx: number;
  readonly nz: number;
  readonly width: number;
  readonly doorS: number;
  readonly doorW: number;
};

const SHOPS = new WeakMap<Village, Shop[]>();
const SALT = 0x57a4d001;

const tradeOf = (kind: number): "hardware" | "cafe" | "tavern" => (kind === KIND_STORE ? TRADE_STORE : kind === KIND_CAFE ? TRADE_CAFE : TRADE_BAR) as "hardware" | "cafe" | "tavern";

/** The shops of a village (the store, the cafe and the bar), their hours as the room and the front keep them and the door of each: made once. */
export function shopsOf(v: Village): readonly Shop[] {
  let made = SHOPS.get(v);
  if (made === undefined) {
    made = [];
    for (let i = 0; i < v.buildingCount; i++) {
      const r = recordOf(v, i);
      if (r.kind !== KIND_STORE && r.kind !== KIND_CAFE && r.kind !== KIND_BAR) continue;
      const id = planIdOf(r);
      const b = buildingOf(r, id);
      const hours = hoursOf(tradeOf(r.kind), b.kind, id * 31);
      if (hours === null) continue;
      const { frame: fr, geo } = shopOpening(b, r.seed);
      made.push({ index: i, kind: r.kind, hours, ox: fr.origin.x, oz: fr.origin.z, tx: fr.t.x, tz: fr.t.z, nx: fr.n.x, nz: fr.n.z, width: fr.width, doorS: geo.door.s, doorW: geo.door.width });
    }
    SHOPS.set(v, made);
  }
  return made;
}

const rnd = (v: Village, n: number): number => villageHash(v.seed, v.k, SALT, n) / 4294967296;

function pick<T>(table: readonly (readonly [T, number])[], r: number): T {
  let t = 0;
  for (const [, w] of table) t += w;
  let at = r * t;
  for (const [a, w] of table) {
    at -= w;
    if (at < 0) return a;
  }
  return (table[table.length - 1] as readonly [T, number])[0];
}

const WAITING: readonly (readonly [Activity, number])[] = [["wait", 0.45], ["arms", 0.2], ["phone", 0.2], ["call", 0.15]];
const KEEPER: readonly (readonly [Activity, number])[] = [["arms", 0.55], ["idle", 0.45]];
const MORNING: readonly (readonly [Activity, number])[] = [["cup", 0.4], ["wait", 0.25], ["arms", 0.15], ["phone", 0.2]];

/** What one stander does at `hour` at a shop of this kind. */
function activityOf(shop: Shop, hour: number, r: number): Activity {
  if (shop.kind === KIND_CAFE && hour < MORNING_END) return pick(MORNING, r);
  if (shop.kind === KIND_STORE) {
    const open = (shop.hours as { open: number; close: number }).open;
    const close = (shop.hours as { open: number; close: number }).close;
    if (hour >= open && hour < open + 2) return pick(KEEPER, r);
    if (hour >= close - 1.5 && hour < close) return pick(KEEPER, r);
  }
  return pick(WAITING, r);
}

/** Whether a body at (x, z) is clear of the village's buildings, strips of gravel, side street and signs and lamps. */
export function standClear(v: Village, x: number, z: number): boolean {
  for (let i = 0; i < v.rectCount; i++) {
    const o = i * RECT_STRIDE;
    if (v.rects[o + 6] === RECT_PATH) continue;
    const dx = x - (v.rects[o] as number);
    const dz = z - (v.rects[o + 1] as number);
    const ux = v.rects[o + 2] as number;
    const uz = v.rects[o + 3] as number;
    const lu = dx * ux + dz * uz;
    const lv = dx * uz - dz * ux;
    if (Math.abs(lu) <= (v.rects[o + 4] as number) + BODY && Math.abs(lv) <= (v.rects[o + 5] as number) + BODY) return false;
  }
  for (let i = 0; i < v.itemCount; i++) {
    const o = i * ITEM_STRIDE;
    const dx = x - (v.items[o + 2] as number);
    const dz = z - (v.items[o + 3] as number);
    const r = Math.max(v.items[o + 8] as number, v.items[o + 9] as number) + ITEM_GAP;
    if (dx * dx + dz * dz < r * r) return false;
  }
  return true;
}

/** The world x and z of the point `s` along the shop's front and `out` metres out from it. */
const worldX = (shop: Shop, s: number, out: number): number => shop.ox + shop.tx * s + shop.nx * out;
const worldZ = (shop: Shop, s: number, out: number): number => shop.oz + shop.tz * s + shop.nz * out;

/** The least distance out, at `s`, that is clear (from the wanted one in to the least), or -1. */
function outAt(v: Village, shop: Shop, s: number, want: number): number {
  for (let out = want; out >= STAND_OUT[0] - 1e-9; out -= 0.2) {
    const o = Math.max(STAND_OUT[0], out);
    if (standClear(v, worldX(shop, s, o), worldZ(shop, s, o))) return o;
  }
  return -1;
}

const CACHE = new WeakMap<Village, { quarter: number; list: Stander[] }>();

/**
 * The standers of a village at `hour` of the day (pure: the same village and hour give the same list). The list is kept for the quarter hour, so a call in that quarter allocates nothing; do not change it.
 */
export function standersOf(v: Village, hour: number): readonly Stander[] {
  const t = wrapHour(hour);
  const quarter = Math.floor(t * 4);
  const kept = CACHE.get(v);
  if (kept !== undefined && kept.quarter === quarter) return kept.list;
  const list: Stander[] = [];
  const shops = shopsOf(v);
  const block = Math.floor(t / STAND_BLOCK);
  if (shops.length > 0) {
    const first = Math.floor(rnd(v, block * 1024) * shops.length);
    for (let j = 0; j < shops.length && list.length < STAND_MAX; j++) {
      const shop = shops[(first + j) % shops.length] as Shop;
      if (!isOpen(shop.hours, t)) continue;
      const base = block * 1024 + (shop.index + 1) * 16;
      if (rnd(v, base) >= STAND_ONE) continue;
      const pair = shop.kind !== KIND_BAR && list.length + 2 <= STAND_MAX && rnd(v, base + 1) < STAND_PAIR;
      // Beside the door, on the side with room.
      const reach = Math.max(DOOR_CENTRE, shop.doorW / 2 + DOOR_STEP) + rnd(v, base + 2) * 0.6;
      const side0 = rnd(v, base + 3) < 0.5 ? -1 : 1;
      const want = STAND_OUT[0] + rnd(v, base + 4) * (STAND_OUT[1] - STAND_OUT[0]);
      const gap = 0.9 + rnd(v, base + 5) * 0.2;
      let done = false;
      for (let k = 0; k < 2 && !done; k++) {
        const side = k === 0 ? side0 : -side0;
        const s = shop.doorS + side * reach;
        const s2 = s + side * gap;
        const last = pair ? s2 : s;
        if (s < EDGE || s > shop.width - EDGE || last < EDGE || last > shop.width - EDGE) continue;
        const out = outAt(v, shop, s, want);
        if (out < 0) continue;
        const out2 = pair ? outAt(v, shop, s2, Math.min(STAND_OUT[1], out + 0.1)) : out;
        if (out2 < 0) continue;
        const model = Math.floor(rnd(v, base + 6) * PERSON_MODELS.length);
        const act = activityOf(shop, t, rnd(v, base + 7));
        const key = villageHash(v.seed, v.k, SALT + 1, base);
        const put = (ss: number, oo: number, fx: number, fz: number, activity: Activity, m: number, partner: number, n: number): void => {
          const x = worldX(shop, ss, oo);
          const z = worldZ(shop, ss, oo);
          list.push({
            key: (key + n) | 0, village: v, building: shop.index, kind: shop.kind, x, y: villagePlaneAt(v, x, z), z, yaw: Math.atan2(fx, fz), activity, model: m % PERSON_MODELS.length,
            scale: 0.97 + 0.02 * Math.floor(rnd(v, base + 8 + n) * 3), rate: 0.95 + 0.05 * Math.floor(rnd(v, base + 10 + n) * 3), partner,
          });
        };
        if (!pair) {
          // A few degrees off square: 3 to 14 degrees either way.
          const a = (0.05 + rnd(v, base + 12) * 0.2) * (rnd(v, base + 13) < 0.5 ? -1 : 1);
          put(s, out, shop.nx * Math.cos(a) + shop.tx * Math.sin(a), shop.nz * Math.cos(a) + shop.tz * Math.sin(a), act, model, -1, 0);
        } else {
          // One talks and one listens (over a morning coffee the listener may hold a cup), each turned to the other and opened 15 to 30 degrees toward the street.
          const open = 0.26 + rnd(v, base + 14) * 0.26;
          const first0 = list.length;
          const talkerFirst = rnd(v, base + 15) < 0.5;
          const second: Activity = shop.kind === KIND_CAFE && t < MORNING_END && rnd(v, base + 16) < 0.5 ? "cup" : "listen";
          const along = side;
          put(s, out, along * shop.tx * Math.cos(open) + shop.nx * Math.sin(open), along * shop.tz * Math.cos(open) + shop.nz * Math.sin(open), talkerFirst ? "talk" : second, model, first0 + 1, 0);
          put(s2, out2, -along * shop.tx * Math.cos(open) + shop.nx * Math.sin(open), -along * shop.tz * Math.cos(open) + shop.nz * Math.sin(open), talkerFirst ? second : "talk", model + 1, first0, 1);
        }
        done = true;
      }
    }
  }
  CACHE.set(v, { quarter, list });
  return list;
}

/** What the people of a venue talk of: the shop's trade. */
const venueOf = (kind: number): Venue => (kind === KIND_CAFE ? "cafe" : kind === KIND_STORE ? "shop" : "bar");

/** The cup a morning coffee is, the phone of a call, and nothing in the other hands. */
const heldOf = (a: Activity): Held => (a === "cup" ? "cup" : a === "phone" || a === "call" ? "phone" : null);

/** Standers are asked for within this of the eye (m): past the street's own reach (110 m; 60 on the low tier), so that nobody is posed in sight; and kept until `KEEP` past it. */
export const WANT_REACH = 140;
export const WANT_REACH_LOW = 90;
export const KEEP_MORE = 30;
/** How often (in calls) a stander still waiting for a free spare is asked for again. */
const RETRY = 15;
/** Hours at which nobody is shown: `isOpen` is false for every hour of the day. */
const NEVER: Hours = { open: 25, close: 26 };

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Spare = Omit<Mutable<PlacedPerson>, "person" | "at" | "hours"> & { person: Mutable<Body>; at: Mutable<PlacedPerson["at"]>; hours: Hours | null };

export type VillageStanders = {
  /** The spare people, one for each model, to be made part of the town's list once, as outdoor people: the same objects for the town's life. */
  readonly list: PlacedPerson[];
  /** The key (a stander's) each spare is posed as, 0 where it is let go of: a test's view. */
  readonly posed: () => readonly number[];
  /**
   * Poses the spares for the villages near the eye (`x`, `z`) at `hour`, and lets go of those no longer wanted. `seen` is the people drawn at the last step (their `key` the place in the town's list) and `base` the place of `list[0]` there:
   * a spare that is drawn is not moved. Does nothing where no village has been warmed near the eye and none is posed.
   */
  update(seed: number, x: number, z: number, hour: number, low: boolean, seen: readonly { readonly key: number }[], base: number): void;
};

const NEAR: Village[] = [];

export function createVillageStanders(): VillageStanders {
  const spares: Spare[] = PERSON_MODELS.map((model: PersonModel, i: number): Spare => ({
    person: { model, activity: "wait", seat: null, scale: 1, offset: 5 * (i + 1), rate: 1 },
    at: { x: 0, y: -5000, z: 1e7 + 1000 * i, yaw: 0 },
    hours: NEVER, outdoor: true, held: null, venue: "street" as Venue,
  }));
  const keys: number[] = spares.map(() => 0);
  const drawn = new Uint8Array(spares.length);
  const wanted: Stander[] = [];
  let lastQuarter = -1;
  let lastCell = Number.NaN;
  let lastSeed = Number.NaN;
  let lastVersion = -1;
  let calls = 0;
  let pending = 0;
  let posedCount = 0;

  const unpose = (i: number): void => {
    (spares[i] as Spare).hours = NEVER;
    keys[i] = 0;
    posedCount--;
  };
  const pose = (i: number, s: Stander, partnerIndex: number, base: number): void => {
    const p = spares[i] as Spare;
    p.at.x = s.x;
    p.at.y = s.y;
    p.at.z = s.z;
    p.at.yaw = s.yaw;
    p.person.activity = s.activity;
    p.person.scale = s.scale;
    p.person.rate = s.rate;
    p.held = heldOf(s.activity);
    p.venue = venueOf(s.kind);
    (p as { partner?: number }).partner = partnerIndex < 0 ? -1 : base + partnerIndex;
    p.hours = null;
    keys[i] = s.key;
    posedCount++;
  };
  /** A free spare, the model asked for or the next free one. */
  const free = (want: number, taken: number): number => {
    for (let k = 0; k < spares.length; k++) {
      const i = (want + k) % spares.length;
      if (keys[i] === 0 && drawn[i] === 0 && ((taken >> i) & 1) === 0) return i;
    }
    return -1;
  };

  return {
    list: spares as PlacedPerson[],
    posed: () => keys,
    update(seed, x, z, hour, low, seen, base) {
      calls++;
      const near = warmedNear(seed, x, z, (low ? WANT_REACH_LOW : WANT_REACH) + KEEP_MORE + 400, NEAR);
      if (near === 0 && posedCount === 0) return;
      const quarter = Math.floor(wrapHour(hour) * 4);
      const cell = Math.floor(x / 32) * 4096 + Math.floor(z / 32);
      let version = near;
      for (let i = 0; i < near; i++) version = Math.imul(version, 31) + (NEAR[i] as Village).k;
      const same = quarter === lastQuarter && cell === lastCell && seed === lastSeed && version === lastVersion;
      if (same && (pending === 0 || calls % RETRY !== 0)) return;
      lastQuarter = quarter;
      lastCell = cell;
      lastSeed = seed;
      lastVersion = version;
      // Which spares are drawn now (by the key in the town's list).
      drawn.fill(0);
      for (let i = 0; i < seen.length; i++) {
        const k = (seen[i] as { key: number }).key - base;
        if (k >= 0 && k < spares.length) drawn[k] = 1;
      }
      const want = low ? WANT_REACH_LOW : WANT_REACH;
      wanted.length = 0;
      for (let i = 0; i < near; i++) {
        const list = standersOf(NEAR[i] as Village, hour);
        for (let j = 0; j < list.length; j++) {
          const s = list[j] as Stander;
          const dx = s.x - x;
          const dz = s.z - z;
          const posed = keys.indexOf(s.key) >= 0;
          const reach = posed ? want + KEEP_MORE : want;
          if (dx * dx + dz * dz <= reach * reach) wanted.push(s);
        }
      }
      // Those posed that are wanted keep their place; the rest are let go of.
      for (let i = 0; i < spares.length; i++) {
        if (keys[i] === 0) continue;
        let still = false;
        for (let j = 0; j < wanted.length; j++) if ((wanted[j] as Stander).key === keys[i]) still = true;
        if (!still) unpose(i);
      }
      pending = 0;
      let taken = 0;
      for (let i = 0; i < spares.length; i++) if (keys[i] !== 0) taken |= 1 << i;
      for (let j = 0; j < wanted.length; j++) {
        const s = wanted[j] as Stander;
        if (keys.indexOf(s.key) >= 0) continue;
        const list = standersOf(s.village, hour);
        const at = list.indexOf(s);
        const mate = s.partner >= 0 ? (list[s.partner] as Stander) : null;
        const a = free(s.model, taken);
        if (a < 0) {
          pending++;
          continue;
        }
        if (mate === null) {
          pose(a, s, -1, base);
          taken |= 1 << a;
          continue;
        }
        // A pair is posed together or not at all, the first of the two asking for both.
        if (keys.indexOf(mate.key) >= 0 || s.partner < at) continue;
        taken |= 1 << a;
        const b = free(mate.model, taken);
        if (b < 0) {
          taken &= ~(1 << a);
          pending++;
          continue;
        }
        pose(a, s, b, base);
        pose(b, mate, a, base);
        taken |= 1 << b;
      }
    },
  };
}
