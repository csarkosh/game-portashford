// What the people of a room notice the detective doing and say of it: cutting the line, standing too close, blocking the way, loitering without buying, being talked to three times running, coming in soaked or drunk, and
// standing behind the counter. Pure: the glue (`roomLife.ts`) builds a `RemarkIn` each frame and says what comes out. At most one remark per call; the room's gate lets one in 8 s and one of each kind in 60 s; a remark whose
// moment came while the gate was shut is said when it opens, up to 20 s late, then dropped. The torch has no remark here: `peopleDazzle.ts` already makes a person in the light say so.
import { REMARK_KINDS, type RemarkKind } from "../talkWords.js";

export { REMARK_KINDS, type RemarkKind };

/** The least between two remarks of a room (s), and between two of a kind (s); the latest a held remark is said, after its moment (s). */
export const ANY_GAP = 8;
export const KIND_GAP = 60;
/** The least between two "block" remarks of a room (s): a shopper stuck behind a still player is remarked on rarely. */
export const BLOCK_GAP = 90;
export const HELD_MAX = 20;

/** The thresholds: waited in the line before being cut in front of (s); a browser this near (m; the room's life moves a browser aside from 0.9 m and keeps bodies 0.7 m off, so the plan's 0.5 m could never be met) for this long (s); a blocked body with no other way round, this near (m) for over this long (s); in a store this long without buying (s); in the room this long before a soaked or drunk entry is remarked (s); behind the counter this long (s). */
export const T = { waited: 1, closeM: 1.2, closeS: 3, blockM: 1.5, blockS: 6, loiterS: 180, entryS: 1.2, behindS: 2 } as const;

export type RemarkGate = { lastAny: number; last: Record<RemarkKind, number> };

export function newGate(): RemarkGate {
  const last = {} as Record<RemarkKind, number>;
  for (const k of REMARK_KINDS) last[k] = -Infinity;
  return { lastAny: -Infinity, last };
}

/** Whether a remark of `kind` may be said now. */
export const allow = (g: RemarkGate, kind: RemarkKind, now: number): boolean => now - g.lastAny >= ANY_GAP && now - g.last[kind] >= (kind === "block" ? BLOCK_GAP : KIND_GAP);

/** Records a remark said. */
export function note(g: RemarkGate, kind: RemarkKind, now: number): void {
  g.lastAny = now;
  g.last[kind] = now;
}

export type RemarkActor = { slot: number; x: number; z: number; job: string; state: string; blocked: boolean; parked: boolean;
  /** Whether the room's nav gives this body a way round the player within 3 m more than its direct one (it goes round, silently): the block remark is for one with none. Left out, there is none. */
  other?: boolean };

export type RemarkIn = {
  dt: number;
  now: number;
  /** The time the player came into the room (`now`'s clock). */
  entered: number;
  me: { x: number; z: number; soaked: boolean; drunk: 0 | 1 | 2; bought: boolean };
  /** Whether the player is in the line, and the slots behind them in it with the seconds each has waited (parallel arrays). */
  inLine: boolean;
  behindPlayer: readonly number[];
  behindWaited: readonly number[];
  actors: readonly RemarkActor[];
  /** The detective has talked to the same person three times in a row. */
  pestered: boolean;
  behindCounter: boolean;
};

type Pend = { since: number; spent: boolean };

export type RemarkState = {
  closeT: Float64Array;
  blockT: Float64Array;
  wasInLine: boolean;
  /** The slot cut in front of, while the player stays in the line (-1 none). */
  cutSlot: number;
  behindT: number;
  pend: Record<RemarkKind, Pend>;
  /** The frame's readiness of each kind (kept so a frame allocates nothing). */
  ready: Record<RemarkKind, boolean>;
};

export function newRemarkState(n: number): RemarkState {
  const pend = {} as Record<RemarkKind, Pend>;
  const ready = {} as Record<RemarkKind, boolean>;
  for (const k of REMARK_KINDS) {
    pend[k] = { since: -1, spent: false };
    ready[k] = false;
  }
  return { closeT: new Float64Array(n), blockT: new Float64Array(n), wasInLine: false, cutSlot: -1, behindT: 0, pend, ready };
}

/** Kinds said once a visit, and so not made ready again when their condition breaks. */
const ONCE: readonly RemarkKind[] = ["loiter", "soaked", "drunk"];
/** The order a ready remark is chosen in. */
const ORDER: readonly RemarkKind[] = ["cut", "pestered", "soaked", "drunk", "behind", "block", "close", "loiter"];
const EPS = 1e-9;

/** One frame. Answers the remark to say, with its speaker's slot (-1: the keeper; for `pestered` the person talked to, whom the glue knows), or null. */
export function stepRemarks(s: RemarkState, g: RemarkGate, i: RemarkIn): { kind: RemarkKind; slot: number } | null {
  const { dt, now, me } = i;
  // The line: the moment the player joins it with someone behind who has waited.
  if (!i.inLine) s.cutSlot = -1;
  else if (!s.wasInLine) {
    let best = -1;
    let bestD = Infinity;
    for (let k = 0; k < i.behindPlayer.length; k++) {
      if ((i.behindWaited[k] as number) < T.waited - EPS) continue;
      const slot = i.behindPlayer[k] as number;
      const a = actorOf(i.actors, slot);
      const d = a === undefined ? 0 : (a.x - me.x) * (a.x - me.x) + (a.z - me.z) * (a.z - me.z);
      if (d < bestD) {
        bestD = d;
        best = slot;
      }
    }
    s.cutSlot = best;
  }
  s.wasInLine = i.inLine;
  // The per-body timers.
  let closeSlot = -1;
  let blockSlot = -1;
  for (let k = 0; k < i.actors.length; k++) {
    const a = i.actors[k] as RemarkActor;
    if (a.slot < 0 || a.slot >= s.closeT.length) continue;
    const dx = a.x - me.x;
    const dz = a.z - me.z;
    const d2 = dx * dx + dz * dz;
    const near = !a.parked && (a.job === "browse" && (a.state === "dwell" || a.state === "look" || a.state === "aside")) && d2 < T.closeM * T.closeM;
    s.closeT[a.slot] = near ? (s.closeT[a.slot] as number) + dt : 0;
    const stuck = !a.parked && a.blocked && a.other !== true && d2 < T.blockM * T.blockM;
    s.blockT[a.slot] = stuck ? (s.blockT[a.slot] as number) + dt : 0;
    if (closeSlot < 0 && (s.closeT[a.slot] as number) >= T.closeS - EPS) closeSlot = a.slot;
    if (blockSlot < 0 && (s.blockT[a.slot] as number) > T.blockS) blockSlot = a.slot;
  }
  s.behindT = i.behindCounter ? s.behindT + dt : 0;
  const here = now - i.entered;
  const ready = s.ready;
  ready.cut = s.cutSlot >= 0;
  ready.pestered = i.pestered;
  ready.soaked = me.soaked && here >= T.entryS - EPS;
  ready.drunk = me.drunk > 0 && !me.soaked && here >= T.entryS - EPS;
  ready.behind = s.behindT >= T.behindS - EPS;
  ready.block = blockSlot >= 0;
  ready.close = closeSlot >= 0;
  ready.loiter = here > T.loiterS && !me.bought;
  let out: { kind: RemarkKind; slot: number } | null = null;
  for (const kind of ORDER) {
    const p = s.pend[kind];
    if (!ready[kind]) {
      p.since = -1;
      if (!ONCE.includes(kind)) p.spent = false;
      continue;
    }
    if (p.since < 0) p.since = now;
    if (p.spent) continue;
    if (now - p.since > HELD_MAX) {
      p.spent = true;
      continue;
    }
    if (out !== null || !allow(g, kind, now)) continue;
    p.spent = true;
    note(g, kind, now);
    out = { kind, slot: kind === "cut" ? s.cutSlot : kind === "block" ? blockSlot : kind === "close" ? closeSlot : -1 };
  }
  return out;
}

function actorOf(actors: readonly RemarkActor[], slot: number): RemarkActor | undefined {
  for (let k = 0; k < actors.length; k++) if ((actors[k] as RemarkActor).slot === slot) return actors[k];
  return undefined;
}
