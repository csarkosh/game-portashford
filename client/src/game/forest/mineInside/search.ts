import type { Descent, GuardPost, Vault } from "../../../sim/forest/descent.js";
import { HUNT_EDGE, HUNT_POSTS, type Hunt, type Spot } from "../../../sim/forest/hunt.js";
import { MAZE_COLS, MAZE_CELL } from "../../../sim/forest/mineMaze.js";
import type { SNEAK, Partner, screened } from "./stealth.js";
import type { Footing } from "./footing.js";
import { WetSteps, huntDepth } from "./water.js";

type Guard = typeof SNEAK;
type Body = Pick<Partner, "stance" | "drop" | "under">;
export function reach(stance: number, wet: boolean, speed: number, floor: string, chain: boolean): number {
  if (chain && stance !== 2) return 32;
  if (stance === 2) return 3;
  if (stance === 1) return wet ? 10 : 6;
  if (speed > 2.1) return 25;
  if (wet || floor === "puddle") return 20;
  if (floor === "wood" || floor === "steel") return 16;
  return floor === "rock" ? 11 : 13;
}

export function inHall(v: Vault, at: Float64Array) {
  return Math.abs(at[0]! - v.s) <= HUNT_EDGE && Math.abs(at[1]! - v.d) < 11;
}

// The solid islands are unexcavated mine cells. Bins and formations
// are tested separately against the height of the player's head.
export function throughRock(h: Hunt, p: Spot, s: number, d: number): boolean {
  const dx = s - p.s,
    dz = d - p.d;
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) * 2);
  for (let i = 1; i < steps; i++) {
    const x = Math.floor((p.s + (dx * i) / steps) / MAZE_CELL),
      z = Math.floor((p.d + (dz * i) / steps) / MAZE_CELL);
    if (!h.rock[x + z * MAZE_COLS]) return true;
  }
  return false;
}

export function inSteam(h: Hunt, p: Spot, s: number, d: number): boolean {
  const dx = s - p.s,
    dz = d - p.d;
  const t = Math.min(1, Math.max(0, ((h.vent.s - p.s) * dx + (h.vent.d - p.d) * dz) / Math.max(0.01, dx * dx + dz * dz)));
  return (p.s + dx * t - h.vent.s) ** 2 + (p.d + dz * t - h.vent.d) ** 2 < 2.25;
}

export function chainAt(h: Hunt, s: number, d: number): boolean {
  for (const q of h.chains) if ((q.s - s) ** 2 + (q.d - d) ** 2 < 0.85) return true;
  return false;
}

// Shared host and solo logic. Only the senses receive player positions.
// Destination selection works on stale evidence and the generated graph.
// The safety veto happens at materialisation, never during route scoring.
function safe(q: Spot, pos: Float64Array) {
  return (pos[0]! - q.s) ** 2 + (pos[1]! - q.d) ** 2 > 10;
}

export class Search {
  footing: Footing | null = null;
  failures = [0, 0];
  private boots = [new WetSteps(), new WetSteps()];
  private elapsed = 0;
  private previous = -1;
  private chain = [false, false];
  private rate = 0;
  private pursuit = 0;
  private tension = 0;
  private best = 0;
  private flank = 0;
  private close = false;
  private last = new Int16Array(HUNT_POSTS);
  enter(g: Guard, h: Hunt) {
    for (const boot of this.boots) boot.reset();
    this.elapsed = this.rate = this.pursuit = this.tension = this.flank = 0;
    this.chain.fill(false);
    this.previous = -1;
    this.last.fill(-20);
    g.post = g.nextPost = (g.room ? 3 : 1) + (h.vent.d > h.bridge.d ? 6 : 0);
  }

  private sense(
    work: Descent,
    v: Vault,
    h: Hunt,
    g: Guard,
    p: GuardPost,
    at: Float64Array,
    body: Body,
    index: number,
    dt: number,
    cover: typeof screened,
  ) {
    const s = at[0]!,
      d = at[1]!;
    const boots = this.boots[index]!;
    const active = inHall(v, at);
    const depth = active ? huntDepth(h, s, d) : 0;
    boots.advance(s, d, depth, active ? dt : 0);
    if (!active || (s - v.s) * v.dir < -17.5) return;
    const x = s - p.s,
      z = d - p.d,
      rr = x * x + z * z;
    const touching = body.stance !== 2 && chainAt(h, s, d);
    const rattled = touching && !this.chain[index];
    this.chain[index] = touching;
    const rock = throughRock(h, p, s, d);
    const hidden = body.under || rock || cover(work, p, at, body) || inSteam(h, p, s, d);
    if (!hidden) g.hidden = false;
    if (rr < 36) this.close = true;
    const hard = g.room === 1;
    const range = body.stance === 2 ? (hard ? 8 : 5) : body.stance ? (hard ? 14 : 10) : hard ? 24 : 18;
    const projection = -x * v.dir * Math.cos(g.turn) + z * work.spurs[0]!.dir * Math.sin(g.turn);
    const detected =
      !hidden && (rr < 3.6 || (rr < range * range && projection > 0 && projection * projection > rr * (hard ? 0.36 : 0.46)));
    if (detected) {
      const urgency = rr < 3.6 ? 3 : (body.stance === 2 ? 0.34 : body.stance ? 0.61 : 0.96) * (hard ? 1.13 : 1);
      this.rate = Math.max(this.rate, urgency);
      if (urgency + 2 > this.best) {
        this.best = urgency + 2;
        g.markS = s;
        g.markD = d;
        g.interest = hard ? 25 : 16;
      }
    } else if ((boots.landed || rattled) && this.best < 2 && this.pursuit <= 0) {
      const floor = this.footing?.at(boots.footS, boots.footD) ?? "gravel";
      const loud = reach(body.stance, depth > 0.01, boots.speed, floor, rattled);
      const steam = (s - h.vent.s) ** 2 + (d - h.vent.d) ** 2 < 5;
      const radius = loud * (rock ? 0.4 : hidden ? 0.82 : 1) * (steam ? 0.28 : 1);
      const strength = 1 - rr / (radius * radius);
      if (strength > this.best) {
        this.best = strength;
        // A noise identifies a patch of ground, never an exact body.
        g.markS = Math.round(s / 3) * 3;
        g.markD = Math.round(d / 3) * 3;
        g.interest = (hard ? 12 : 8) + strength * 5;
      }
    }
  }

  private choose(work: Descent, h: Hunt, g: Guard) {
    let goal = 0,
      best = Infinity;
    const clue = g.interest > 0 && !g.resting;
    if (clue) {
      for (let i = 0; i < HUNT_POSTS; i++) {
        const p = work.posts[h.start + i]!;
        const r = (g.markS - p.s) ** 2 + (g.markD - p.d) ** 2;
        if (r < best) {
          best = r;
          goal = i;
        }
      }
      // Search the far side after reaching a clue. In the second
      // hall sometimes cut across to the next junction first.
      if (goal === g.post || (g.room && this.pursuit <= 0 && g.cycle % 3 === 1)) {
        const exits = h.links[goal]!;
        goal = exits[(this.flank++ + g.cycle) % exits.length]!;
      }
    }
    this.last[g.post] = g.cycle;
    let choice = g.post,
      score = -Infinity;
    for (const i of h.links[g.post]!) {
      const fresh = Math.min(6, g.cycle - this.last[i]!);
      const back = i === this.previous && g.cycle % 5 !== 3 ? 2 : 0;
      const varied = Math.sin((g.cycle + 1) * 7.1 + i * 5.2 + h.vent.s);
      const value = clue
        ? -8 * h.distance[i * HUNT_POSTS + goal]! + varied - back
        : fresh - back + varied * 2 + (g.resting && i < 12 ? 3 : 0);
      if (value > score) {
        choice = i;
        score = value;
      }
    }
    g.nextPost = choice;
    g.shift = 0.92;
    g.age = 0;
    g.cycle++;
  }

  tick(
    work: Descent,
    v: Vault,
    g: Guard,
    at: Float64Array,
    dt: number,
    cover: typeof screened,
    turn: (g: Guard, p: GuardPost, target: number, dt: number) => void,
    other?: Partner,
    primary?: Partner,
  ) {
    const h = v.hunt!;
    const hard = g.room === 1;
    const grace = Math.min(3, this.failures[g.room]!);
    g.age += dt;
    g.interest = Math.max(0, g.interest - dt);
    this.pursuit = Math.max(0, this.pursuit - dt);
    g.recoil *= Math.max(0, 1 - 16 * dt);
    if (g.shift > 0) {
      const before = g.shift;
      g.shift = Math.max(0, g.shift - dt);
      if (before > 0.46 && g.shift <= 0.46) {
        const q = work.posts[h.start + g.nextPost]!;
        if (safe(q, at) && (!other || safe(q, other.at))) {
          this.previous = g.post;
          g.post = g.nextPost;
        }
      }
      g.seen = false;
      this.rate = 0;
      this.elapsed = 0;
      g.alarm = Math.max(0, g.alarm - dt * 0.28);
      return;
    }
    const p = work.posts[h.start + g.post]!;
    this.elapsed += dt;
    if (this.elapsed >= 0.1) {
      this.best = this.rate = 0;
      this.close = false;
      g.hidden = true;
      this.sense(work, v, h, g, p, at, primary ?? g, primary ? 1 : 0, this.elapsed, cover);
      if (other) this.sense(work, v, h, g, p, other.at, other, 1, this.elapsed, cover);
      this.elapsed = 0;
      g.seen = this.rate > 0;
      if (this.best > 0) g.resting = false;
    }
    const beat = g.age * (hard ? 1.1 : 0.83) + g.cycle * 2.17;
    const sweep = 1.68 * Math.sin(beat) + 0.39 * Math.sin(beat * 1.81);
    const target = g.resting
      ? 2.83
      : g.interest > 0
        ? Math.atan2((g.markD - p.d) * work.spurs[0]!.dir, -(g.markS - p.s) * v.dir) + (g.age > 2.1 ? 0.59 * Math.sin(beat) : 0)
        : sweep;
    turn(g, p, target, dt);
    if (g.fade < 1 || (g.cycle === 0 && g.age < 1.4 + grace * 0.5)) return;
    if (g.seen && g.alarm < 0.55 && g.alarm + dt * this.rate >= 0.55) this.pursuit = 3.2;
    const alarmRate = g.seen ? this.rate / (1 + grace * 0.12) : g.hidden ? -1.36 : -0.56;
    g.alarm = Math.max(0, Math.min(1, g.alarm + dt * alarmRate));
    this.tension += dt * (g.seen ? 3 : this.close ? 1.7 : 1);
    if (g.resting) {
      if (g.age > 5 + grace) {
        g.resting = false;
        this.tension = 0;
      }
    } else if (!g.seen && g.alarm < 0.1 && this.tension > (hard ? 19 : 14) - grace * 2) {
      g.resting = true;
      g.interest = this.tension = 0;
      this.choose(work, h, g);
    } else if (
      !g.seen &&
      g.age > (this.pursuit > 0 ? 1.22 : g.interest > 0 ? 2.6 : (hard ? 3.75 : 4.8) + 0.88 * Math.sin(g.cycle * 2 + h.vent.s))
    ) {
      this.choose(work, h, g);
    }
  }
}
