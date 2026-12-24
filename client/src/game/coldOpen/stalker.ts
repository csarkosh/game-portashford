/**
 * The rules of the Ascent's monster: it stands in the street, searches, spots the player, and closes in by jumps; it never harms the player (the stare, `gaze.ts`, is the only death it deals). Pure: no
 * drawing, no sound, no clock, no `Math.random`; `step` takes a `dt`, and the only chance is a seeded stream so two machines agree.
 *
 * It sees all round (no facing). It moves only through a flicker: the body changes at the middle of one. Calm, it jumps to a spot of
 * the ground it searches (toward a clue if it has one, never within `STALK.keep` of the player); aggressive, it closes in rung by rung.
 *
 * A ground's `manner` changes how it works. A statue sees nothing and spots nothing: it stands ahead on the road and, while it is not looked at, jumps
 * `STATUE.step` m toward the player every `STATUE.every` seconds until it stands `STATUE.stop` m off, where it simply stays; a
 * look cancels a jump before its middle. A blocker stands in the road on the centre line and only side-steps (to stand between
 * the player and the ground's far end, while the player is more than `BLOCKER.hold` m off and not looking); it is turned aggressive by a loud
 * player in earshot (`alert`), and then hunts as a searcher does.
 *
 * An aggressive one closes in rung by rung (`STALK.rungs`) down to the last (3 m) and holds there, keeping up with the player the way its rungs
 * land it, until it loses them, the hunt's limit or a safe light. Nothing it does ends the walk: it does not tell, reach or touch.
 */
import { distance, type Point } from "./hunt.js";
import { kindOf, type Ground } from "./searchGround.js";
import type { StepSurface } from "./sound/steps.js";
import { BLOCKER, hearing, PAIR, SPOT_STANCE, STALK, STATUE, stanceOf, TIERS, type Tier } from "./tiers.js";

export type StalkInput = { readonly dt: number; readonly at: Point; readonly yaw: number; readonly drop: number; readonly running: boolean; readonly speed: number; readonly floor: StepSurface; readonly safe: boolean;
  /** The monster is on the player's screen and not hidden (`seesIt`, taken before this step): a statue does nothing while it is. */
  readonly looked: boolean };

// A jump being made: where a calm one lands, or how an aggressive one will.
type Pending = { to: Point } | { rung: number; front: boolean } | { seen: false; to: Point } | { statue: true };

// One step never counts more than this, so a hitch cannot land and end a tell in the same step.
const MAX_DT = 0.1, HEARD = 0.4, CLUE_GRID = 3, FRONT = 1 / 3;
// A landing straight ahead of the player is taken only from this rung out: nearer, it lands to the side or behind. The line of sight is asked this often.
const FRONT_FROM = 8, LOOK = 0.15, OUT = 0.3;
const sameAs = (a: Point, b: Point): boolean => a.x === b.x && a.z === b.z;

export class Stalker {
  mode: "absent" | "calm" | "aggressive" = "absent";
  body: Point | null = null;
  spotted = 0;
  flicker = 0;

  private tier: Tier | null = null;
  private ground: Ground | null = null;
  private lastIndex = -1;
  private readonly deaths = new Map<number, number>();
  private readonly entries = new Map<number, number>();
  private chases = 0;
  private state: number;
  private parked = false;
  private chasing = false;
  private seen = false;
  private jumping = false;
  private pending: Pending | null = null;
  private stood = 0;
  private since = 0;
  private unseen = 0;
  private rung = 0;
  private clue: Point | null = null;
  private lastSeen: Point | null = null;
  private chaseFrom: Point | null = null;
  // The held sight answer.
  private looked = false;
  private near = false;
  private lookClock = 0;
  private lookAnswer = false;
  private kind: "searcher" | "statue" | "blocker" = "searcher";
  // A pair's creatures: whether this one is in a pair ground (its stop distance is the pair's own), whether it is the second (it comes in behind the player), and where the second stood when a light took it.
  private paired = false;
  private second = false;
  private home: Point | null = null;

  constructor(private clear: (a: Point, b: Point) => boolean, private stands: (x: number, z: number) => boolean, private seed: number,
    private lamps: readonly Point[] = [], private radius = 0) {
    this.state = seed >>> 0;
  }

  /** Whether it can see the player now: a statue never does, a blocker only once it is hunting. */
  get sees(): boolean { return this.seen && (this.kind === "searcher" || this.mode === "aggressive"); }
  /** How the monster of the ground it is in works (`searcher` outside one). */
  get how(): "searcher" | "statue" | "blocker" { return this.kind; }
  /** Whether the player is within its sight range for their stance (a wall or cover may still hide them): the "Hidden" of the HUD. */
  get inRange(): boolean { return this.near; }
  get shown(): number { return !this.body ? 0 : this.jumping ? Math.abs(1 - 2 * this.flicker) : 1; }

  enter(ground: Ground, tier: Tier, at: Point): void {
    this.begin("calm", tier);
    this.ground = ground;
    this.lastIndex = ground.index;
    const times = (this.entries.get(ground.index) ?? 0) + 1;
    this.entries.set(ground.index, times);
    this.reseed(ground.index + 1, times);
    this.kind = kindOf(ground);
    this.paired = ground.manner === "pair";
    if (this.kind === "statue") this.body = this.ahead(ground, at);
    else if (this.kind === "blocker" && ground.centre) this.body = { x: ground.centre.x, z: ground.centre.z };
    else this.body = ground.spots.reduce((far, p) => (distance(p, at) > distance(far, at) ? p : far), ground.spots[0]!);
    // It comes in through a flicker, half of one left, not at full strength.
    this.jumping = true;
    this.flicker = 0.5;
  }

  /** Whether this is a pair's second creature. */
  get isSecond(): boolean { return this.second; }

  /**
   * A pair's second creature comes in, as a statue, on the first of `cands` (best first) that stands (`place`: never in a light, cover or a wall), through
   * a half flicker like the first. False, and still absent, when none stands.
   */
  enterSecond(ground: Ground, tier: Tier, at: Point, cands: readonly Point[]): boolean {
    this.begin("calm", tier);
    this.ground = ground;
    this.lastIndex = ground.index;
    const times = (this.entries.get(ground.index) ?? 0) + 1;
    this.entries.set(ground.index, times);
    this.reseed(ground.index + 1, times);
    this.kind = "statue";
    this.paired = this.second = true;
    const to = this.place(cands, at);
    if (!to) { this.leave(); return false; }
    this.body = to;
    this.jumping = true;
    this.flicker = 0.5;
    return true;
  }

  chase(tier: Tier, from: Point): void {
    this.begin("aggressive", tier);
    this.chasing = true;
    this.spotted = 1;
    this.body = this.out({ x: from.x, z: from.z });
    this.lastSeen = { x: from.x, z: from.z };
    this.chaseFrom = { x: from.x, z: from.z };
    this.reseed(0, ++this.chases);
  }

  leave(): void {
    this.begin("absent", null);
    this.ground = null;
    this.body = null;
  }

  died(): void {
    if (this.lastIndex >= 0) this.deaths.set(this.lastIndex, (this.deaths.get(this.lastIndex) ?? 0) + 1);
  }

  step(input: StalkInput): void {
    if (input.dt <= 0) return;
    const i = input.dt > MAX_DT ? { ...input, dt: MAX_DT } : input;
    if (i.safe) {
      if (this.mode !== "absent") { if (this.second && this.body) this.home = { x: this.body.x, z: this.body.z }; this.parked = true; this.rest(); }
      return;
    }
    if (this.parked) {
      this.parked = false;
      if (this.chasing && this.tier) this.chase(this.tier, this.resumeAt(i));
      else if (this.second && this.ground && this.tier && this.home) this.enterSecond(this.ground, this.tier, i.at, [this.home]);
      else if (this.ground && this.tier) this.enter(this.ground, this.tier, i.at);
    }
    if (this.mode === "absent" || !this.body || !this.tier) return;
    const tier = this.tier, stance = stanceOf(i.drop);
    if (this.kind === "statue") { this.statueStep(i, tier); return; }
    this.seen = this.chasing || this.look(i, tier.sight[stance]);
    if (this.seen) this.lastSeen = { x: i.at.x, z: i.at.z };
    if (this.mode === "calm" && this.kind === "searcher") { this.spot(i, stance, tier); this.listen(i, stance); }
    else if (this.mode === "calm") this.alert(i, stance);
    this.move(i, tier);
    if (this.mode === "aggressive" && !this.chasing) this.lose(i.dt, tier);
  }

  // Where a statue first stands: on the road `STATUE.ahead` m on from the player (along the centre line), clear of a light; the farthest spot when the ground has no line.
  private ahead(g: Ground, at: Point): Point {
    const line = g.line;
    if (!line?.length) return g.spots.reduce((far, p) => (distance(p, at) > distance(far, at) ? p : far), g.spots[0]!);
    const near = line.reduce((a, b) => (distance(b, at) < distance(a, at) ? b : a));
    const want = near.path + STATUE.ahead;
    const mark = line.reduce((a, b) => (Math.abs(b.path - want) < Math.abs(a.path - want) ? b : a));
    return this.place([mark], at) ?? { x: mark.x, z: mark.z };
  }

  // The statue's step: frozen while looked at (a jump cancelled before its middle, finished after it), else a jump toward the player on a cadence until it stands at its stop.
  private statueStep(i: StalkInput, tier: Tier): void {
    this.seen = this.near = false;
    const every = STATUE.every[Math.max(0, TIERS.indexOf(tier))]!;
    if (this.jumping && i.looked && this.flicker < 0.5) { this.jumping = false; this.pending = null; this.flicker = 0; }
    const gap = distance(this.body!, i.at);
    if (!i.looked) {
      this.since += i.dt;
      // At its stop (a pair's own while the player moves) it stays: no jump is made that could not bring it nearer.
      if (gap - this.stop(i) > 0.01 && !this.jumping && this.since >= every) { this.since = 0; this.pending = { statue: true }; this.jumping = true; this.flicker = 0; }
    }
    this.fly(i);
  }

  // How near a statue lands to the player: a pair's creature stops `PAIR.stop` short of a player who moves, any other `STATUE.stop`.
  private stop(i: StalkInput): number {
    return this.paired && i.speed > PAIR.still ? PAIR.stop : STATUE.stop;
  }

  // A blocker is heard only by a standing player who runs or walks a loud surface, within the hearing radius of it: it turns aggressive.
  private alert(i: StalkInput, stance: 0 | 1 | 2): void {
    if (this.kind !== "blocker" || i.speed <= HEARD || stance !== 0) return;
    if (!(i.running || BLOCKER.loud.includes(i.floor))) return;
    if (distance(this.body!, i.at) > hearing(stance, i.running, i.floor)) return;
    this.mode = "aggressive";
    this.spotted = 1;
    this.since = this.unseen = 0;
    this.rung = 0;
    this.lastSeen = { x: i.at.x, z: i.at.z };
  }

  // A blocker's side-step: to stand on the line from the player to the ground's far end, by at most `BLOCKER.across` m, at most once in `BLOCKER.every` seconds, only while the player is farther than `BLOCKER.hold` and does not look.
  private block(i: StalkInput): void {
    this.stood += i.dt;
    const line = this.ground?.line;
    if (this.stood < BLOCKER.every || i.looked || !line?.length) return;
    const here = this.body!;
    if (distance(here, i.at) <= BLOCKER.hold) return;
    const far = line[line.length - 1]!, dx = far.x - i.at.x, dz = far.z - i.at.z, len = dx * dx + dz * dz;
    if (len < 1e-6) return;
    const t = Math.min(1, Math.max(0, ((here.x - i.at.x) * dx + (here.z - i.at.z) * dz) / len));
    const q = { x: i.at.x + dx * t, z: i.at.z + dz * t }, off = distance(q, here);
    if (off < 0.5) return;
    this.stood = 0;
    const k = Math.min(1, BLOCKER.across / off);
    const to = this.place([{ x: here.x + (q.x - here.x) * k, z: here.z + (q.z - here.z) * k }], i.at);
    if (!to) return;
    this.pending = { to };
    this.jumping = true;
    this.flicker = 0;
  }

  // Distance first; the line is asked at most every `LOOK` seconds and the answer held between, never across a place where nothing stood.
  private look(i: StalkInput, range: number): boolean {
    this.near = distance(this.body!, i.at) < range;
    if (!this.near) { this.looked = false; return false; }
    this.lookClock += i.dt;
    if (!this.looked || this.lookClock >= LOOK) {
      this.lookAnswer = this.clear(this.body!, i.at);
      this.lookClock = 0;
      this.looked = true;
    }
    return this.lookAnswer;
  }

  // Whether `p` is within a lit lantern's light.
  private lit(p: Point): boolean {
    return this.lamps.some(l => distance(l, p) < this.radius);
  }

  // `p` moved straight away from each lantern whose light it stands in, to just outside it.
  private out(p: Point): Point {
    let q = p;
    for (const l of this.lamps) {
      const d = distance(l, q);
      if (d >= this.radius) continue;
      const [fx, fz] = d > 1e-6 ? [(q.x - l.x) / d, (q.z - l.z) / d] : [1, 0];
      q = { x: l.x + fx * (this.radius + OUT), z: l.z + fz * (this.radius + OUT) };
    }
    return q;
  }

  // Where a landing among `cands` (best first) is made: a point that stands outside every light; else one that stands, moved out of the light;
  // else one stepped toward the player (never nearer than the last rung) until one does. Null when there is none, and it stays where it was.
  private place(cands: readonly Point[], at: Point): Point | null {
    const ok = (p: Point) => this.stands(p.x, p.z) && !this.lit(p);
    const good = cands.find(ok);
    if (good) return good;
    for (const c of cands) {
      if (!this.stands(c.x, c.z)) continue;
      const m = this.out(c);
      if (ok(m)) return m;
    }
    const min = STALK.rungs[STALK.rungs.length - 1]!;
    for (const c of cands) {
      const gap = distance(c, at);
      if (gap < 1e-6) continue;
      for (let d = gap - 1; d >= min; d -= 1) {
        const p = { x: at.x + (c.x - at.x) / gap * d, z: at.z + (c.z - at.z) / gap * d };
        if (ok(p)) return p;
      }
    }
    return null;
  }

  // Where a chase held in a light picks up: where it began, but never nearer the player than its first rung.
  private resumeAt(i: StalkInput): Point {
    const from = this.chaseFrom ?? i.at, keep = STALK.rungs[0]!, gap = distance(from, i.at);
    if (gap >= keep) return from;
    const [fx, fz] = gap > 1e-6 ? [(from.x - i.at.x) / gap, (from.z - i.at.z) / gap] : [-Math.sin(i.yaw), -Math.cos(i.yaw)];
    return { x: i.at.x + fx * keep, z: i.at.z + fz * keep };
  }

  // Frees everything a step in the light would not keep.
  private rest(): void {
    this.mode = "absent";
    this.body = null;
    this.seen = this.near = false;
    this.spotted = this.flicker = 0;
    this.jumping = false;
    this.pending = null;
    this.looked = false;
    this.lookClock = 0;
  }

  private begin(mode: "calm" | "aggressive" | "absent", tier: Tier | null): void {
    this.rest();
    this.mode = mode;
    this.tier = tier;
    this.parked = false;
    this.chasing = false;
    this.kind = "searcher";
    this.paired = this.second = false;
    this.stood = this.since = this.unseen = this.rung = 0;
    this.clue = this.lastSeen = null;
  }

  private reseed(a: number, b: number): void {
    this.state = (this.seed + Math.imul(a, 2654435761) + Math.imul(b, 40503)) >>> 0;
    this.next();
  }

  private next(): number {
    return (this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0) / 4294967296;
  }

  private spot(i: StalkInput, stance: 0 | 1 | 2, tier: Tier): void {
    if (!this.seen) { this.spotted = Math.max(0, this.spotted - STALK.fade * i.dt); return; }
    const kind = 1 + STALK.kind * Math.min(this.deaths.get(this.lastIndex) ?? 0, STALK.kindMost);
    this.spotted = Math.min(1, this.spotted + i.dt / (tier.spot * SPOT_STANCE[stance] * kind));
    if (this.spotted >= 1) {
      this.mode = "aggressive";
      this.since = this.unseen = 0;
      this.rung = 0;
    }
  }

  // A moving player within earshot leaves a clue: where they were, to the nearest 3 m.
  private listen(i: StalkInput, stance: 0 | 1 | 2): void {
    if (i.speed > HEARD && distance(this.body!, i.at) <= hearing(stance, i.running, i.floor)) {
      this.clue = { x: Math.round(i.at.x / CLUE_GRID) * CLUE_GRID, z: Math.round(i.at.z / CLUE_GRID) * CLUE_GRID };
    }
  }

  private move(i: StalkInput, tier: Tier): void {
    if (!this.jumping) {
      if (this.mode === "calm" && this.kind === "blocker") this.block(i);
      else if (this.mode === "calm") {
        this.stood += i.dt;
        if (this.stood >= (this.clue ? STALK.clue : STALK.idle)) this.wander(i.at);
      }
    }
    if (this.mode === "aggressive") {
      this.since += i.dt;
      if (!this.jumping && this.since >= tier.jump) { this.since = 0; this.lunge(); }
    }
    this.fly(i);
  }

  // A jump under way: the flicker runs, the body changes at its middle, and it ends.
  private fly(i: StalkInput): void {
    if (!this.jumping) return;
    const before = this.flicker;
    this.flicker += i.dt / STALK.flicker;
    if (before < 0.5 && this.flicker >= 0.5) this.land(i);
    if (this.flicker >= 1) { this.flicker = 0; this.jumping = false; this.pending = null; this.stood = 0; }
  }

  private wander(at: Point): void {
    const open = this.ground!.spots.filter(p => distance(p, at) >= STALK.keep);
    const here = this.body!;
    let to: Point | undefined;
    if (this.clue) {
      const clue = this.clue;
      to = open.reduce<Point | undefined>((best, p) => (!best || distance(p, clue) < distance(best, clue) ? p : best), undefined);
    } else {
      const other = open.filter(p => !sameAs(p, here));
      if (other.length) to = other[Math.floor(this.next() * other.length)];
    }
    if (!to) return;
    this.clue = null;
    this.pending = { to };
    this.jumping = true;
    this.flicker = 0;
  }

  private lunge(): void {
    const last = STALK.rungs.length - 1;
    const front = this.next() < FRONT;
    if (this.seen) {
      const rung = STALK.rungs[Math.min(this.rung, last)]!;
      this.pending = { rung, front: front && rung >= FRONT_FROM };
      this.rung = Math.min(this.rung + 1, last);
    } else {
      this.pending = { seen: false, to: this.lastSeen! };
    }
    this.jumping = true;
    this.flicker = 0;
  }

  private land(i: StalkInput): void {
    const p = this.pending;
    if (!p) return;
    const last = STALK.rungs[STALK.rungs.length - 1]!;
    if ("rung" in p) {
      const from = this.body!, gap = distance(from, i.at);
      const [fx, fz] = gap > 1e-6 ? [(from.x - i.at.x) / gap, (from.z - i.at.z) / gap] : [Math.sin(i.yaw), Math.cos(i.yaw)];
      const line = { x: i.at.x + fx * p.rung, z: i.at.z + fz * p.rung };
      const ahead = { x: i.at.x + Math.sin(i.yaw) * p.rung, z: i.at.z + Math.cos(i.yaw) * p.rung };
      const to = this.place(p.front ? [ahead, line] : [line, ahead], i.at);
      if (to) this.body = to;
    } else if ("seen" in p) {
      // A landing nearer than the last rung is pulled back to it: it never stands nearer than that.
      const near = distance(p.to, i.at) < last;
      const to = this.place([near ? this.pulled(i, last) : { x: p.to.x, z: p.to.z }], i.at);
      if (to) this.body = to;
    } else if ("statue" in p) {
      const from = this.body!, gap = distance(from, i.at), d = Math.min(STATUE.step, gap - this.stop(i));
      if (d > 0.01) {
        const to = this.place([{ x: from.x + (i.at.x - from.x) / gap * d, z: from.z + (i.at.z - from.z) / gap * d }], i.at);
        if (to) this.body = to;
      }
    } else if (distance(p.to, i.at) >= STALK.keep) {
      this.body = p.to;
    }
  }

  // The point `d` from the player on the line toward where it stood (opposite `yaw` if it stood on them).
  private pulled(i: StalkInput, d: number): Point {
    const from = this.body!, gap = distance(from, i.at);
    const [fx, fz] = gap > 1e-6 ? [(from.x - i.at.x) / gap, (from.z - i.at.z) / gap] : [-Math.sin(i.yaw), -Math.cos(i.yaw)];
    return { x: i.at.x + fx * d, z: i.at.z + fz * d };
  }

  // Out of its sight long enough, it gives up the hunt and goes to where it last saw them.
  private lose(dt: number, tier: Tier): void {
    this.unseen = this.seen ? 0 : this.unseen + dt;
    if (this.unseen < tier.lost) return;
    this.mode = "calm";
    this.spotted = 0;
    this.rung = this.unseen = this.stood = 0;
    this.clue = this.lastSeen && { ...this.lastSeen };
  }
}
