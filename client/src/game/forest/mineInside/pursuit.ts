import { HALL_WIDTH, hallD, hallIndex, hallS, type Finale } from "../../../sim/forest/finale.js";
import type { StopBlock } from "../../../sim/forest/descent.js";
import type { Spot } from "../../../sim/forest/hunt.js";
import type { RACE } from "./race.js";
import { MINE_WORDS as W } from "./words.js";

type State = typeof RACE;
const neighbours = [1, -1, HALL_WIDTH, -HALL_WIDTH];
const dist2 = (s: number, d: number, p: Spot) => (s - p.s) ** 2 + (d - p.d) ** 2;
const inside = (s: number, d: number, b: StopBlock) => Math.abs(s - b.s) <= b.ha && Math.abs(d - b.d) <= b.hb;
const near = (at: Float64Array, p: Spot) => dist2(at[0]!, at[1]!, p) < 2.1 ** 2;

export function machinery(f: Finale, r: State) {
  const open = r.changed && r.time > 0.64;
  f.walkable[hallIndex(f.cart.s, f.cart.d)] = +open;
  f.walkable[hallIndex(f.shutter.s, f.shutter.d)] = +open;
  f.walkable[hallIndex(f.gate.s, f.gate.d)] = +!r.braked;
  if (f.bridge) f.walkable[hallIndex(f.bridge.s, f.bridge.d)] = +!r.fall;
  if (f.bridge) f.bridge.y1 = f.bridge.y0 + (r.fall > 0 ? 4 : 0);
  f.seal.y1 = f.seal.y0 + (r.phase ? 5 : 0);
  f.gate.y1 = f.gate.y0 + (r.braked ? 5 : 0);
  f.cart.y1 = f.cart.y0 + (open ? 0 : 1.76);
  f.shutter.y1 = f.shutter.y0 + (open ? 0 : 1.72);
}

function blocked(f: Finale, s: number, d: number, low: boolean) {
  if (!f.cells[hallIndex(s, d)] || s < 123 || s >= 192) return true;
  if (f.bridge && f.bridge.y1 > f.bridge.y0 && inside(s, d, f.bridge)) return true;
  if (inside(s, d, f.crawl) || (f.gate.y1 > f.gate.y0 && inside(s, d, f.gate))) return true;
  if (low && f.cart.y1 > f.cart.y0 && (inside(s, d, f.cart) || inside(s, d, f.shutter))) return true;
  for (const p of f.cover) if ((low || p.y1 - p.y0 > 2.65) && inside(s, d, p)) return true;
  for (const p of f.pits) if (Math.abs(s - p.s) < 1.51 && Math.abs(d - p.d) < 1.51) return true;
  return false;
}

function clear(f: Finale, r: State, at: Float64Array, low: boolean) {
  const ds = at[0]! - r.ms,
    dd = at[1]! - r.md;
  const n = Math.ceil(Math.max(Math.abs(ds), Math.abs(dd)) * 5);
  for (let i = 1; i <= n; i++) if (blocked(f, r.ms + (ds * i) / n, r.md + (dd * i) / n, low)) return false;
  return true;
}

// Search from the figure. The closest reachable node also handles targets
// beneath a crawl beam, behind a closed gate or on the edge of a cell.
function advance(f: Finale, r: State, s: number, d: number) {
  const from = hallIndex(r.ms, r.md),
    cost = f.cost,
    queue = f.queue;
  let best = from,
    error = Infinity,
    tail = 1;
  cost.fill(-1);
  cost[from] = from;
  queue[0] = from;
  for (let head = 0; head < tail; head++) {
    const v = queue[head]!;
    const delta = (hallS(v) - s) ** 2 + (hallD(v) - d) ** 2;
    if (delta < error) {
      best = v;
      error = delta;
    }
    if (delta < 0.01) break;
    for (const off of neighbours) {
      const i = v + off;
      if (cost[i] !== -1 || !f.walkable[i]) continue;
      queue[tail++] = i;
      cost[i] = v;
    }
  }
  while (cost[best] !== from) best = cost[best]!;
  r.ms = hallS(best);
  r.md = hallD(best);
}

export function toolHint(f: Finale, r: State, at: Float64Array) {
  if (!r.changed) return null;
  if (!r.rang && near(at, f.bell)) return W.bell;
  if (!r.vented && near(at, f.vent)) return W.steam;
  if (!r.braked && at[0]! > f.gate.s + 0.65 && near(at, f.brake)) return W.gate;
  return null;
}
function use(f: Finale, r: State, at: Float64Array, other?: Float64Array) {
  const hint = toolHint(f, r, at);
  if (hint === W.bell) {
    r.rang = true;
    r.bait = 2;
    r.cue = 16;
  } else if (hint === W.steam) {
    r.vented = true;
    r.steam = 6;
    r.cue = 17;
  } else if (
    hint === W.gate &&
    (!other || other[0]! > f.gate.s + 0.65) &&
    (Math.abs(r.ms - f.gate.s) > 1 || Math.abs(r.md - f.gate.d) > 1.8)
  ) {
    r.braked = true;
    if (r.ms < f.gate.s) r.delay = 2;
    r.cue = 18;
  }
}

function sense(f: Finale, r: State, at: Float64Array, stance: number, previous: number) {
  const s = at[0]!,
    d = at[1]!;
  const distance = (s - r.ms) ** 2 + (d - r.md) ** 2;
  if (r.steam > 0 && dist2(s, d, f.vent) < 64) return -1;
  const speed = Math.abs(s - previous);
  const water = (d - f.gate.d) * (f.vent.d - f.gate.d) > 0;
  const heard = !stance && speed > 1 && distance < (water ? 10 : 23) ** 2;
  const seen = distance < (stance ? 9 : 32) ** 2 && clear(f, r, at, !!stance);
  return seen || heard ? 10000 - distance + (heard ? 70 : 0) : -1;
}
function contact(f: Finale, r: State, at: Float64Array) {
  return (at[0]! - r.ms) ** 2 + (at[1]! - r.md) ** 2 < 2.45 ** 2 && clear(f, r, at, true);
}

export function pursue(
  f: Finale,
  r: State,
  at: Float64Array,
  other: Float64Array | undefined,
  dt: number,
  press: boolean,
  remote: Float64Array | null | undefined,
  stance: number,
  partnerStance: number,
  mate?: Float64Array,
) {
  const bridge = f.bridge;
  if (
    bridge &&
    r.changed &&
    !r.fall &&
    at[0]! > bridge.s + 2.4 &&
    (!mate || mate[0]! > bridge.s + 2.4) &&
    !inside(r.ms, r.md, bridge)
  ) {
    r.fall = 0.001;
    r.cue = 12;
    if (r.ms < bridge.s) r.delay = 1;
  }
  if (r.fall) r.fall = Math.min(1, r.fall + dt * 1.6);
  if (r.braked) r.gateDrop = Math.min(1, r.gateDrop + dt * 3.2);
  r.elapsed += dt;
  r.pulse += dt;
  r.steam = Math.max(0, r.steam - dt);
  if (press) use(f, r, at, mate);
  if (remote) use(f, r, remote, at);
  const period = (r.changed ? 0.87 : 1.27) + r.relief * 0.085 + (r.beat % 3 === 1 ? 0.13 : 0);
  if (r.pulse >= period) {
    r.pulse -= period;
    r.beat++;
    const local = sense(f, r, at, stance, r.lastS);
    const peer = other ? sense(f, r, other, partnerStance, r.peerS) : -1;
    const target = other && peer > local ? other : at;
    const s = target[0]!,
      d = target[1]!;
    const ds = s - (target === at ? r.lastS : r.peerS);
    r.lastS = at[0]!;
    r.peerS = other?.[0] ?? r.lastS;
    if (r.delay > 0) r.delay--;
    else if (r.bait > 0) {
      r.bait--;
      r.memory = 0;
      advance(f, r, f.bell.s, f.bell.d);
    } else {
      if (Math.max(local, peer) >= 0) {
        r.goalS = s;
        r.goalD = d;
        r.memory = 3;
        // Cut across a fork to meet a noisy runner. Never skip a cell.
        if (Math.abs(ds) > 2 && Math.abs(s - r.ms) > 8 && r.beat % 4 < 2) {
          r.goalS += Math.sign(ds) * 5;
          r.goalD = f.gate.d;
        }
      } else if (r.memory) r.memory--;
      else {
        // Sweep the crossings, then the socket. A quiet detour can
        // leave the figure investigating the wrong bank for several beats.
        r.goalS = r.changed || r.elapsed > 33 ? f.lift.s : f.vent.s;
        r.goalD = r.elapsed > 33 ? f.gate.d : f.gate.d + (r.beat % 10 < 5 ? 6 : -6);
      }
      advance(f, r, r.goalS, r.goalD);
    }
    if (r.cue < 0) r.cue = (at[0]! - r.ms) ** 2 + (at[1]! - r.md) ** 2 < 20 ? 14 : 13;
  }
  const hit = (!r.changed || r.time > 1.65) && (contact(f, r, at) || (!!other && contact(f, r, other)));
  r.exposed = hit ? r.exposed + dt : 0;
  r.gap = Math.min(r.pulse, period - r.pulse);
}
