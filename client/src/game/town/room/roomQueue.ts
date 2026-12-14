// The line at the till: who stands where, who is served and when the line shuffles up. Pure state, no clock of its own (the caller gives it the time), no Babylon.
//
// Places run 0 (the counter) to N (the last queue mark); the line holds at most N people (a line of N marks has N places used at most). Members are kept in the order of their places, which is the order they
// came in except for the player, who stands where they stand (`playerIn`) and is put in by that place: whoever is physically first is first. The line shuffles forward ONE PLACE at a time, each member after a small
// delay of their own (the one behind a leaver goes first, the next a little later), so it never moves as one block. A transaction takes `serviceFor(who)` seconds once the head is at the counter (`there`) and the
// till is not held by the player; behind a held till or a player who is not moving up, a member gives up after `patience` seconds and is gone unpaid.
import type { NavNode } from "./roomNav.js";

/** The player's id in the line. */
export const PLAYER = -1;

type Member = { who: number; place: number; wait: number; stuck: number; svc: number; patience: number; /** The queue's time when it joined. */ since: number };
type Outcome = { who: number; paid: boolean };

export type Queue = {
  readonly marks: readonly NavNode[];
  readonly counter: NavNode;
  members: Member[];
  now: number;
  servedWho: number | null;
  outcomes: Outcome[];
};

/** The delay before a member steps up after the one ahead of it, and the least between its own steps (s). */
const STAGGER = 0.45;
const BETWEEN = 0.3;

export function newQueue(marks: readonly NavNode[], counter: NavNode): Queue {
  return { marks, counter, members: [], now: 0, servedWho: null, outcomes: [] };
}

const find = (q: Queue, who: number): number => {
  for (let i = 0; i < q.members.length; i++) if ((q.members[i] as Member).who === who) return i;
  return -1;
};

/** Joins the end of the line. Returns the place, or -1 when the line is full. A member already in keeps its place. A body that walks past a player standing last in the line (`pastPlayer`) takes the place nearest the till. */
export function join(q: Queue, who: number, now: number, patience: number, pastPlayer = false): number {
  const at = find(q, who);
  if (at >= 0) return (q.members[at] as Member).place;
  if (q.members.length >= q.marks.length) return -1;
  q.now = now;
  for (let i = q.outcomes.length - 1; i >= 0; i--) if ((q.outcomes[i] as Outcome).who === who) q.outcomes.splice(i, 1);
  const last = q.members[q.members.length - 1];
  // A player who stands last in the line, with room between them and the till, is walked past: a body that comes in takes the place nearest the till, ahead of them (behind them the line would never move up).
  const ahead = last !== undefined && last.who === PLAYER ? q.members[q.members.length - 2] : undefined;
  const free = ahead === undefined ? 0 : ahead.place + 1;
  if (pastPlayer && last !== undefined && last.who === PLAYER && free < last.place) {
    q.members.splice(q.members.length - 1, 0, { who, place: free, wait: 0, stuck: 0, svc: 0, patience, since: q.now });
    return free;
  }
  const place = last === undefined ? 0 : last.place + 1;
  if (place > q.marks.length) return -1;
  q.members.push({ who, place, wait: 0, stuck: 0, svc: 0, patience, since: q.now });
  return place;
}

/** Takes someone out of the line; those behind them step up, each after a delay of its own. */
export function leave(q: Queue, who: number, stagger = true): void {
  const at = find(q, who);
  if (at < 0) return;
  q.members.splice(at, 1);
  if (!stagger) return;
  for (let k = at; k < q.members.length; k++) {
    const m = q.members[k] as Member;
    m.wait = STAGGER * (k - at + 1) + 0.1 * ((m.who * 7 + 3) & 3);
  }
}

export function placeOf(q: Queue, who: number): { node: NavNode; index: number } | null {
  const at = find(q, who);
  if (at < 0) return null;
  const place = (q.members[at] as Member).place;
  return { node: place === 0 ? q.counter : (q.marks[place - 1] as NavNode), index: place };
}

/** Who is being served now, or null; the player at the head holds the till (`PLAYER`). */
export const served = (q: Queue): number | null => q.servedWho;

export const lengthOf = (q: Queue): number => q.members.length;

/** How long (s of the queue's clock) a member has been in the line, or 0 for one who is not in it. Read only. */
export function waitOf(q: Queue, who: number): number {
  const at = find(q, who);
  return at < 0 ? 0 : q.now - (q.members[at] as Member).since;
}

/** Puts into `out` (emptied first) the actors (slots, not the player) whose place is behind the player's, in the order of the line, and answers it; empty when the player is not in the line. */
export function behindPlayer(q: Queue, out: number[]): number[] {
  out.length = 0;
  const at = find(q, PLAYER);
  if (at < 0) return out;
  for (let i = at + 1; i < q.members.length; i++) {
    const m = q.members[i] as Member;
    if (m.who >= 0) out.push(m.who);
  }
  return out;
}

/** What became of someone who was in the line since they last asked: paid at the counter, or gave up; null if neither. */
export function outcomeOf(q: Queue, who: number): "paid" | "gaveUp" | null {
  for (let i = 0; i < q.outcomes.length; i++) {
    const o = q.outcomes[i] as Outcome;
    if (o.who !== who) continue;
    q.outcomes.splice(i, 1);
    return o.paid ? "paid" : "gaveUp";
  }
  return null;
}

/** The player stands at the counter (`"counter"`) or at a queue mark (`1`..N): they take that place, ahead of any actor whose place is behind it. Call `leave(q, PLAYER)` when they step away. */
export function playerIn(q: Queue, at: "counter" | number): void {
  const place = at === "counter" ? 0 : at;
  const i = find(q, PLAYER);
  if (i >= 0) {
    if ((q.members[i] as Member).place === place) return;
    leave(q, PLAYER, false);
  }
  if (q.members.length >= q.marks.length) return;
  let k = 0;
  while (k < q.members.length && (q.members[k] as Member).place < place) k++;
  // Whoever stood at or behind that place is behind the player now.
  q.members.splice(k, 0, { who: PLAYER, place, wait: 0, stuck: 0, svc: 0, patience: Infinity, since: q.now });
  for (let j = k + 1; j < q.members.length; j++) {
    const m = q.members[j] as Member;
    if (m.place <= (q.members[j - 1] as Member).place) m.place = (q.members[j - 1] as Member).place + 1;
  }
  // Whoever is pushed past the last mark has no place in the line: they go.
  for (let j = q.members.length - 1; j > k; j--) {
    const m = q.members[j] as Member;
    if (m.place <= q.marks.length) continue;
    q.outcomes.push({ who: m.who, paid: false });
    q.members.splice(j, 1);
  }
}

/**
 * One step. `tillBlocked`: the player holds the till (stands at the counter). `serviceFor(who)`: how long that transaction takes. `there(who)`: whether the head has reached the counter (every member is taken to
 * have if not given).
 */
export function step(q: Queue, now: number, dt: number, tillBlocked: boolean, serviceFor: (who: number) => number, there: (who: number) => boolean = () => true): void {
  q.now = now;
  const ms = q.members;
  // Shuffle: one place at a time toward the place right behind the one ahead.
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i] as Member;
    if (m.who === PLAYER) continue;
    const want = i === 0 ? 0 : (ms[i - 1] as Member).place + 1;
    if (m.place <= want) continue;
    if (m.wait > 0) {
      m.wait -= dt;
      continue;
    }
    m.place -= 1;
    m.wait = BETWEEN;
  }
  // Service.
  q.servedWho = null;
  const head = ms[0];
  if (head !== undefined && head.place === 0) {
    if (head.who === PLAYER) q.servedWho = PLAYER;
    else if (!tillBlocked && there(head.who)) {
      q.servedWho = head.who;
      head.svc += dt;
      if (head.svc >= serviceFor(head.who)) {
        q.outcomes.push({ who: head.who, paid: true });
        leave(q, head.who);
        q.servedWho = null;
      }
    }
  }
  // Patience: behind a held till or a player who does not move up, the wait is counted.
  for (let i = ms.length - 1; i >= 0; i--) {
    const m = ms[i] as Member;
    if (m.who === PLAYER) continue;
    let held = tillBlocked;
    if (!held) for (let k = 0; k < i; k++) if ((ms[k] as Member).who === PLAYER) held = true;
    if (!held) {
      m.stuck = 0;
      continue;
    }
    m.stuck += dt;
    if (m.stuck > m.patience) {
      q.outcomes.push({ who: m.who, paid: false });
      leave(q, m.who);
    }
  }
}
