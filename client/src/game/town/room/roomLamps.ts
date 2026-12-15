/**
 * The lights of a walk-in room as the people take them. A room's own light is baked into its surfaces' vertex colours (`designLight.ts`), so the people, whose bodies are lit by the lamp list alone
 * (`peopleLight.ts`), stood in a lit room lit by the hour's outdoor light and the street's lamps, near black on an afternoon. Here each of the design's lights becomes a lamp of the list, in the
 * world: at most `MAX_LAMPS` (a room with more lights has the nearest folded together), its colour the fixture's tone and its strength the share of the room's exposure that its power is of the strongest's, divided by what the plugin multiplies a lamp
 * by (`LAMP_GAIN`, `PEOPLE_GAIN`), so a person under a fixture is lit as the floor and walls round them are in the bake. The reach is a little over the bake's (its share is a quarter at `reach`; the
 * plugin's falloff is smooth to nothing, full to a quarter of its range, and `REACH_K` times the reach puts its half where the bake has a quarter). A room with no light gets one soft fill lamp under its ceiling.
 * Pure: no engine.
 */
import type { InsideRoom } from "../../../sim/inside/rooms.js";
import { MAX_LAMPS, emptyLampList, type LampList } from "../lampLight.js";
import { PEOPLE_GAIN } from "../peopleLight.js";
import { LAMP_FULL, LAMP_GAIN } from "../townMaterial.js";

/** The glow to give the people with a room's lamps: indoors the room's lights are on whatever the hour, so the hour's outdoor gain has no part in it. */
export const ROOM_LAMP_GAIN = 1;
/** The plugin's range as a multiple of the bake's reach. */
const REACH_K = 1.6;
/** The fill lamp of a room with no light: how high under the ceiling, its range as a share of the room's longer side, and its share of the exposure. */
/** A person's head height, where the lamps' peak is read. */
const HEAD = 1.5;
const FILL_DROP = 0.35;
const FILL_RANGE = 0.8;
const FILL_SHARE = 0.5;

const cache = new WeakMap<InsideRoom, LampList>();

type Raw = { x: number; y: number; z: number; r: number; g: number; b: number; range: number; strength: number };

/** Folds the closest two of `all` into one (at their strength-weighted middle, with both strengths and a range that reaches what both did) until `max` are left. */
function merged(all: Raw[], max: number): Raw[] {
  while (all.length > max) {
    let bi = 0;
    let bj = 1;
    let best = Infinity;
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i] as Raw;
        const c = all[j] as Raw;
        const d = (a.x - c.x) ** 2 + (a.y - c.y) ** 2 + (a.z - c.z) ** 2;
        if (d < best) {
          best = d;
          bi = i;
          bj = j;
        }
      }
    }
    const a = all[bi] as Raw;
    const c = all[bj] as Raw;
    const t = a.strength + c.strength;
    const w = (u: number, v: number): number => (u * a.strength + v * c.strength) / t;
    const out: Raw = { x: w(a.x, c.x), y: w(a.y, c.y), z: w(a.z, c.z), r: w(a.r, c.r), g: w(a.g, c.g), b: w(a.b, c.b), range: Math.max(a.range, c.range) + Math.sqrt(best) / 2, strength: t };
    all.splice(bj, 1);
    all[bi] = out;
  }
  return all;
}

/** The room's lamps in the world, strongest first: cached per room. A room with more lights than the list holds has its nearest ones folded together. */
export function roomLampsOf(room: InsideRoom): LampList {
  const got = cache.get(room);
  if (got !== undefined) return got;
  const out = emptyLampList();
  const d = room.design;
  const k = d.mood.exposure / (LAMP_GAIN * PEOPLE_GAIN);
  const at = (s: number, depth: number, y: number, tone: readonly number[], range: number, strength: number): Raw => {
    const along = room.s0 + s;
    return {
      x: room.ox + room.tx * along - room.nx * depth, y: room.floorY + y, z: room.oz + room.tz * along - room.nz * depth,
      r: tone[0] as number, g: tone[1] as number, b: tone[2] as number, range, strength,
    };
  };
  let all: Raw[];
  if (d.lights.length === 0) all = [at(d.width / 2, d.depth / 2, Math.max(0.5, d.height - FILL_DROP), [1, 0.95, 0.85], Math.max(d.width, d.depth) * FILL_RANGE, 1)];
  else {
    const top = Math.max(...d.lights.map((l) => l.power));
    all = merged(d.lights.map((l) => at(l.s, l.d, l.y, l.tone, l.reach * REACH_K, l.power / top)), MAX_LAMPS);
  }
  // The bake brings the room's brightest floor to the exposure, however many lights meet there: so the lamps are brought the same, at the head height under each.
  let peak = 0;
  for (const p of all) {
    let sum = 0;
    for (const l of all) {
      const r = Math.hypot(l.x - p.x, l.y - (room.floorY + HEAD), l.z - p.z);
      if (r >= l.range) continue;
      const q = Math.min(1, Math.max(0, (r - l.range * LAMP_FULL) / (l.range * (1 - LAMP_FULL))));
      sum += l.strength * (1 - q * q * (3 - 2 * q));
    }
    peak = Math.max(peak, sum);
  }
  if (peak > 1e-6) for (const l of all) l.strength *= (k * (d.lights.length === 0 ? FILL_SHARE : 1)) / peak;
  all.sort((a, b) => b.strength * b.range * b.range - a.strength * a.range * a.range);
  for (const l of all) {
    const i = out.count++ * 4;
    out.pos[i] = l.x;
    out.pos[i + 1] = l.y;
    out.pos[i + 2] = l.z;
    out.pos[i + 3] = l.range;
    out.col[i] = l.r;
    out.col[i + 1] = l.g;
    out.col[i + 2] = l.b;
    out.col[i + 3] = l.strength;
  }
  cache.set(room, out);
  return out;
}

/** What the people's lamps are now: the last room given them (0 the street). */
export type PeopleLampsState = { last: number };

/**
 * What to give the people this frame: the room's list on entering (once), "street" on coming out (once), nothing otherwise (including a room not yet there to ask).
 */
export function peopleLampsFor(state: PeopleLampsState, whereNow: number, roomById: (id: number) => InsideRoom | undefined): LampList | "street" | null {
  if (whereNow === state.last) return null;
  if (whereNow === 0) {
    state.last = 0;
    return "street";
  }
  const room = roomById(whereNow);
  if (room === undefined) return null;
  state.last = whereNow;
  return roomLampsOf(room);
}
