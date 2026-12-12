/**
 * Every village the map knows of, from the start: a summary of each (`VillageRow`: a name, a place, a few counts), for the windows of the highway (8,192 m of z) within `INDEX_REACH` of the player. The rows are made in a world's worker, a
 * window at a time (`farVillages.ts`, the far channel's `villages` op), and kept here by window; the page makes none and holds no village record.
 *
 * - **One ask at a time**, the nearest unknown window first (`step`, once a frame): an ask unanswered for `ASK_TIMEOUT` seconds is made again; an answer of `villagesLater` (a village could not be made then) is asked again after
 *   `LATER_WAIT` seconds, at most `LATER_TRIES` times, and then the window is left unknown (counted).
 * - **A cache** in the page's storage (`<prefix>.villages`): `{ v: 1, stamp, seed, windows }`, read once, written `SAVE_EVERY` seconds after the last answer (at most `SAVE_LONGEST` after the first of a run), at most `MAX_WINDOWS` windows (the farthest from the player go first).
 *   What is read is untrusted: a wrong version, stamp or seed or text that does not parse is ignored (and written over), and a window with a row that is not a row is left unknown.
 * - Reads (`villagesIn`, `nearest`, `known`) allocate nothing once their lists are warm.
 *
 * Pure but for the link and the storage it is given.
 */
import { rowFrom, type VillageRow } from "./villageRow.js";

/** The window of the highway villages are made in, and how far from the player windows are asked for: five windows either way. */
export const WINDOW = 8192;
export const INDEX_REACH = 40960;
export const ASK_TIMEOUT = 15;
export const LATER_WAIT = 2;
export const LATER_TRIES = 5;
export const SAVE_EVERY = 2;
export const SAVE_LONGEST = 10;
export const MAX_WINDOWS = 256;
/**
 * The pace (`VillagePace`, given by the page): the index is a convenience and must never delay the terrain or the far keeper, which share the workers it asks. No ask before `INDEX_START_MS` after the first frame of the world, `INDEX_GAP_MS` (`INDEX_GAP_SLOW_MS` on the low tier
 * or a touch device) between an answer and the next ask, and none while the keeper has an ask out. All 11 windows of the reach are then known within about `INDEX_START_MS` + 11 x (the gap + the op): 8 s + 11 x (2 s + 0.6 s), some 37 s.
 */
export const INDEX_START_MS = 8000;
export const INDEX_GAP_MS = 2000;
export const INDEX_GAP_SLOW_MS = 4000;
/** After this many `later` answers for a window an ask tells the worker to make the home stops' table itself (a worker without it answers `later` otherwise). */
export const BUILD_AFTER = 3;
/** The player's slowness that lets the index ask the workers while the map is closed: slower than this, metres a second, for `STILL_FOR` seconds. */
export const STILL_SPEED = 1.5;
export const STILL_FOR = 3;
/** What the index is told each frame of the player: how fast they move and whether the large map (the phone) is open. The index asks the workers only while the map is open or the player has been still. */
export type Activity = { readonly speed: number; readonly mapOpen: boolean };
export type VillagePace = { slow(): boolean; busy(): boolean };

/** How long to wait before asking again when no worker could take an ask, seconds. */
const NO_CHANNEL_WAIT = 1;

export type VillageReply =
  | { readonly op: "villagesOf"; readonly seed: number; readonly w: number; readonly rows: readonly unknown[]; readonly ms: number; readonly turnMs?: readonly number[]; readonly turnKinds?: readonly string[] }
  | { readonly op: "villagesLater"; readonly seed: number; readonly w: number; readonly turnMs?: readonly number[]; readonly turnKinds?: readonly string[] };

/** The far channel as the index sees it: ask a worker for a window's villages (false where no worker could take it), and be told what comes back. */
export type VillageLink = { ask(seed: number, w: number, build?: boolean): boolean; listen(f: (m: VillageReply) => void): void };

export type VillageStats = { asked: number; answered: number; later: number; timeouts: number; gaveUp: number; rejected: number; noChannel: number; ms: number; msMost: number; windows: number; villages: number;
  /** Asks sent while the player moved with the map closed (never), while the map was open, and while the player was still; and the villages seen on the page (records at hand) that stand in the index without an ask. */
  asksMoving: number; asksMapOpen: number; asksStill: number; seenRows: number;
  /** The slowest single turn of any answer, milliseconds, and what it did (a worker's op runs in turns: the walk, the highway village, each valley's); and the last answer's turns, each with its own milliseconds and kind. */
  turnMsMost: number; turnKindMost: string; turnMs: number[]; turnKinds: string[] };

type Store = Pick<Storage, "getItem" | "setItem"> | null;

const NONE: readonly VillageRow[] = [];
/** The squared distances of `nearest`'s list, kept to be allocated once. */
const near: number[] = [];

export type VillageIndex = {
  /** Brings the index up to date for a player at z (`spare`, when given, says whether the frame has budget left for the cache's writing, which is put off to a frame that has): reads the cache on a new seed, asks for the nearest unknown window if none is asked, writes the cache when it is time. `now` in seconds. */
  step(seed: number, playerZ: number, now: number, spare?: () => boolean, activity?: Activity): void;
  /** Puts villages whose records are at hand on the page (their rows made by `rowOf`, at no worker's cost) among the known, kept apart from the windows: a window is not known by them, and one the windows have is not doubled. Reads see them. */
  see(rows: readonly VillageRow[]): void;
  /** Fills `out` with the known villages whose z lies in `z0` to `z1`, and answers how many. */
  villagesIn(z0: number, z1: number, out: VillageRow[]): number;
  /** Fills `out` with the `n` known villages nearest (x, z) by straight distance, nearest first. */
  nearest(x: number, z: number, n: number, out: VillageRow[]): number;
  /** Whether window `w` of the current seed is known (asked and answered, or cached). */
  known(w: number): boolean;
  stats(): VillageStats;
  /** The window of z. */
  windowOf(z: number): number;
};

export function createVillageIndex(opts: { link: VillageLink; store: Store; key: string; stamp: string; pace?: VillagePace }): VillageIndex {
  const { link, store, key, stamp, pace } = opts;
  // When the world's first frame was (the start delay counts from it) and when the last answer came, seconds.
  let firstAt = NaN;
  let answeredAt = -Infinity;
  let seed = NaN;
  let windows = new Map<number, readonly VillageRow[]>();
  let outstanding: { w: number; at: number } | null = null;
  const tries = new Map<number, { n: number; notBefore: number }>();
  const gaveUp = new Set<number>();
  let waitUntil = 0;
  let now = 0;
  let lastZ = 0;
  let dirty = false;
  let dirtyAt = 0;
  let dirtyFrom = 0;
  // The villages seen on the page, by site and k; and the keys of the windows' rows (to leave a seen one out where a window has it).
  const seen = new Map<string, VillageRow>();
  let keys = new Set<string>();
  const keyOf = (r: VillageRow): string => `${r.site}|${r.k}`;
  // Since when the player has been slower than `STILL_SPEED`, seconds, or NaN while they move.
  let stillSince = NaN;
  const st: VillageStats = { asked: 0, answered: 0, later: 0, timeouts: 0, gaveUp: 0, rejected: 0, noChannel: 0, ms: 0, msMost: 0, windows: 0, villages: 0, asksMoving: 0, asksMapOpen: 0, asksStill: 0, seenRows: 0, turnMsMost: 0, turnKindMost: "", turnMs: [], turnKinds: [] };

  const count = (): void => {
    let n = 0;
    for (const rows of windows.values()) n += rows.length;
    st.windows = windows.size;
    st.villages = n;
    keys = new Set();
    for (const rows of windows.values()) for (const r of rows) keys.add(keyOf(r));
    st.seenRows = seen.size;
  };

  const trim = (): void => {
    while (windows.size > MAX_WINDOWS) {
      let far = NaN;
      let farD = -1;
      for (const w of windows.keys()) {
        const d = distanceTo(w, lastZ);
        if (d > farD) {
          farD = d;
          far = w;
        }
      }
      windows.delete(far);
    }
  };

  const load = (): void => {
    windows = new Map();
    try {
      const text = store?.getItem(key) ?? null;
      if (text === null) return;
      const raw = JSON.parse(text) as { v?: unknown; stamp?: unknown; seed?: unknown; windows?: unknown };
      if (raw.v !== 1 || raw.stamp !== stamp || raw.seed !== seed || typeof raw.windows !== "object" || raw.windows === null) return;
      let kept = 0;
      for (const [k, list] of Object.entries(raw.windows as Record<string, unknown>)) {
        const w = Number(k);
        if (!Number.isInteger(w) || Math.abs(w) > 1e6 || !Array.isArray(list) || list.length > 16 || kept >= MAX_WINDOWS) continue;
        const rows: VillageRow[] = [];
        let ok = true;
        for (const item of list) {
          const row = rowFrom(item);
          if (row === null) {
            ok = false;
            break;
          }
          rows.push(row);
        }
        if (!ok) continue;
        windows.set(w, rows);
        kept++;
      }
    } catch {
      windows = new Map();
    }
  };

  const save = (): void => {
    dirty = false;
    trim();
    try {
      const out: Record<string, readonly VillageRow[]> = {};
      for (const [w, rows] of windows) out[String(w)] = rows;
      store?.setItem(key, JSON.stringify({ v: 1, stamp, seed, windows: out }, (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? null : v)));
    } catch {
      // A full or refused storage: the index goes on without it.
    }
  };

  link.listen((m) => {
    if (m.seed !== seed) return;
    answeredAt = now;
    if (Array.isArray(m.turnMs) && Array.isArray(m.turnKinds)) {
      st.turnMs = m.turnMs.slice(0, 64);
      st.turnKinds = m.turnKinds.slice(0, 64);
      m.turnMs.forEach((t, i) => {
        if (typeof t === "number" && t > st.turnMsMost) {
          st.turnMsMost = t;
          st.turnKindMost = String(m.turnKinds?.[i] ?? "");
        }
      });
    }
    if (m.op === "villagesLater") {
      if (outstanding !== null && outstanding.w === m.w) outstanding = null;
      st.later++;
      const t = tries.get(m.w) ?? { n: 0, notBefore: 0 };
      t.n++;
      t.notBefore = now + LATER_WAIT;
      tries.set(m.w, t);
      if (t.n >= LATER_TRIES && !gaveUp.has(m.w)) {
        gaveUp.add(m.w);
        st.gaveUp++;
      }
      return;
    }
    if (windows.has(m.w) || !Array.isArray(m.rows)) return;
    const rows: VillageRow[] = [];
    for (const item of m.rows) {
      const row = rowFrom(item);
      if (row === null) {
        st.rejected++;
        if (outstanding !== null && outstanding.w === m.w) outstanding = null;
        return;
      }
      rows.push(row);
    }
    if (outstanding !== null && outstanding.w === m.w) outstanding = null;
    windows.set(m.w, rows);
    st.answered++;
    st.ms += m.ms;
    if (m.ms > st.msMost) st.msMost = m.ms;
    if (!dirty) dirtyFrom = now;
    dirty = true;
    dirtyAt = now;
    count();
  });

  return {
    windowOf: (z) => Math.floor(z / WINDOW),
    see(rows) {
      for (const r of rows) {
        const k = keyOf(r);
        if (seen.has(k)) continue;
        seen.set(k, r);
        while (seen.size > 64) seen.delete(seen.keys().next().value as string);
      }
      st.seenRows = seen.size;
    },
    step(s, z, t, spare, activity) {
      now = t;
      if (activity !== undefined) {
        if (activity.speed >= STILL_SPEED) stillSince = NaN;
        else if (Number.isNaN(stillSince)) stillSince = t;
      }
      lastZ = z;
      if (s !== seed) {
        seed = s;
        firstAt = t;
        answeredAt = -Infinity;
        outstanding = null;
        tries.clear();
        gaveUp.clear();
        seen.clear();
        stillSince = NaN;
        load();
        count();
      }
      // Written once the answers have been quiet for `SAVE_EVERY` seconds (or, for a long run of them, `SAVE_LONGEST`).
      if (dirty && (now - dirtyAt >= SAVE_EVERY || now - dirtyFrom >= SAVE_LONGEST) && (spare === undefined || spare())) save();
      if (outstanding !== null) {
        if (now - outstanding.at < ASK_TIMEOUT) return;
        st.timeouts++;
        outstanding = null;
      }
      if (now < waitUntil) return;
      // With the map open the asks go at full pace (one at a time, the keeper's rule kept); with it closed, only while the player has been still for a few seconds, at the paced gaps; never while they move.
      const open = activity?.mapOpen === true;
      const still = !Number.isNaN(stillSince) && now - stillSince >= STILL_FOR;
      if (activity !== undefined && !open && !still) return;
      if (pace !== undefined && (now - firstAt < INDEX_START_MS / 1000 || (!open && now - answeredAt < (pace.slow() ? INDEX_GAP_SLOW_MS : INDEX_GAP_MS) / 1000) || pace.busy())) return;
      // The nearest unknown window within reach.
      const here = Math.floor(z / WINDOW);
      const span = Math.ceil(INDEX_REACH / WINDOW);
      let best = NaN;
      let bestD = Infinity;
      for (let w = here - span; w <= here + span; w++) {
        if (windows.has(w) || gaveUp.has(w)) continue;
        const d = distanceTo(w, z);
        if (d > INDEX_REACH || d >= bestD) continue;
        const wait = tries.get(w);
        if (wait !== undefined && now < wait.notBefore) continue;
        bestD = d;
        best = w;
      }
      if (Number.isNaN(best)) return;
      if (!link.ask(seed, best, (tries.get(best)?.n ?? 0) >= BUILD_AFTER)) {
        st.noChannel++;
        waitUntil = now + NO_CHANNEL_WAIT;
        return;
      }
      outstanding = { w: best, at: now };
      st.asked++;
      if (activity !== undefined) {
        if (open) st.asksMapOpen++;
        else if (still) st.asksStill++;
        else st.asksMoving++;
      }
    },
    villagesIn(z0, z1, out) {
      out.length = 0;
      for (let w = Math.floor(z0 / WINDOW); w <= Math.floor(z1 / WINDOW); w++) {
        for (const r of windows.get(w) ?? NONE) if (r.z >= z0 && r.z <= z1) out.push(r);
      }
      for (const r of seen.values()) if (r.z >= z0 && r.z <= z1 && !keys.has(keyOf(r))) out.push(r);
      return out.length;
    },
    nearest(x, z, n, out) {
      out.length = 0;
      near.length = 0;
      const add = (r: VillageRow): void => {
        const d = (r.x - x) * (r.x - x) + (r.z - z) * (r.z - z);
        if (out.length >= n && d >= (near[n - 1] as number)) return;
        let i = out.length < n ? out.length : n - 1;
        while (i > 0 && (near[i - 1] as number) > d) {
          out[i] = out[i - 1] as VillageRow;
          near[i] = near[i - 1] as number;
          i--;
        }
        out[i] = r;
        near[i] = d;
      };
      for (const rows of windows.values()) for (const r of rows) add(r);
      for (const r of seen.values()) if (!keys.has(keyOf(r))) add(r);
      return out.length;
    },
    known: (w) => windows.has(w),
    stats: () => ({ ...st, seenRows: seen.size, turnMs: st.turnMs.slice(), turnKinds: st.turnKinds.slice() }),
  };
}

/** The distance along z from `z` to window `w` (0 inside it). */
function distanceTo(w: number, z: number): number {
  const lo = w * WINDOW;
  return z < lo ? lo - z : z > lo + WINDOW ? z - lo - WINDOW : 0;
}
