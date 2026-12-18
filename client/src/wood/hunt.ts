import type { Repairs } from "./pair.js";
import {
  localPoint,
  sitePoint,
  distance,
  obstacles,
  radius,
  smooth,
  start,
  previewStart,
  pursuitStart,
  stations,
  tower,
  phoneRingSeconds,
  onChurchGround,
  churchGround,
  type Point,
} from "./region.js";
import { call, script } from "./story.js";
import { drawEcho, drawFalse, drawGap, drawLength, firstGapFloor, groan, ringLead, scriptCap, scriptFloor, thirdOf, type Beat, type Third } from "./director.js";
import { Lines, markers, tools, type Action, type Save } from "./lines.js";
export type { Save } from "./lines.js";

export type Demon = Point & {
  kind: "sexton";
  age: number;
  stride: number;
  facing: number;
  retreat?: number;
};
export type Cue =
  | "latch"
  | "wrong"
  | "receiver"
  | "phone"
  | "chain"
  | "toll"
  | "return"
  | "sexton"
  | "flank"
  | "shadows"
  | "rise"
  | "connect"
  | "answer"
  | "dawn";
export type Input = { forward: number; right: number; yaw: number; sprint: boolean; held: boolean };

export const initial: Save = { lit: 0, last: -1 };
export const holdTime = 0.83;
export const pickupPowerAt = 3.2;
export const pickupTurnAt = 7.05;
export const pickupDuration = 8.35;
export const finishTime = 28;
export const bearing = (a: Point, b: Point) => Math.atan2(b.x - a.x, b.z - a.z);
const offset = (p: Point, angle: number, r: number) => ({ x: p.x + Math.sin(angle) * r, z: p.z + Math.cos(angle) * r });
// Nothing hostile stands on church ground: a point inside it is held on the line, along the ray from the tower, so a pursuer pressing toward the player slides along the edge.
function heldOff(p: Point): Point {
  if (!onChurchGround(p)) return p;
  const d = distance(p, tower);
  if (d < 1e-6) return { x: tower.x, z: tower.z - churchGround - 1e-6 };
  const k = (churchGround + 1e-6) / d;
  return { x: tower.x + (p.x - tower.x) * k, z: tower.z + (p.z - tower.z) * k };
}
export const sextonLimit = 3;
const flankReturnDistance = 12;
const ranks = 3,
  abreast = 12;
// 240 in the crossing ranks, at most 390 across four rings and the tower,
// 24 inside the yards and up to 24 waves of 16 in a 35 second hunt.
export const crowdLimit = 240 + 390 + 24 + 24 * 16;
function clearOfGate(p: Point, r: number) {
  for (const m of markers) {
    if (Math.abs(m.desk.x - p.x) > 10 || Math.abs(m.desk.z - p.z) > 10) continue;
    for (const d of m.doors) if ((p.x - d.x) ** 2 + (p.z - d.z) ** 2 < r * r) return false;
  }
  return true;
}
export const gripDelay = 0.48,
  gripDeath = 3.15;

const clearings = stations;
type Carry = { step: number; lastThird: Third | -1; lastFalse: boolean; lastEcho: boolean; lastLength: number; groaned: boolean };
type Shadow = Point & { kind: "shadow"; origin: Point; pace: number; yard: number; born: number };
export class Hunt extends Lines {
  player: Point;
  phase: "walk" | "caught" | "won" = "walk";
  time = 0;
  elapsed = 0;
  speed = 0;
  walk = 0;
  hold = 0;
  private holding = "";
  private rejected = false;
  private nextRing = Infinity;
  private phoneRingStarted = -Infinity;
  get phoneRingTime() {
    const age = this.time - this.phoneRingStarted;
    return this.phase === "walk" && age < phoneRingSeconds ? age : null;
  }
  private returnThought = false;
  pickupTime: number | null = null;
  beginPhonePickup() {
    if (this.active || this.warned || !this.cues.includes("receiver")) return;
    this.pickupTime = 0;
    this.until = 0;
    this.speed = 0;
  }
  private phoneReminder = 0;
  private nextReminder = 0;
  private guideFromPhone = false;
  private offTrackTime = 0;
  private offTrackDistance = 0;
  private offTrackLine = 0;
  private nextOffTrackLine = 0;
  private acquiredUntil = 0;
  active = false;
  cycle = 0;
  remaining = 36;
  kind: "roam" | "script" = "roam"; // which sort of hunt is running or pending
  step = 0; // beats recorded so far: committed warnings, tolls and clearings (a settled false groan is a clearing)
  paired = false; // a partner's wire is open; set by WoodPair
  partner: Point | null = null; // the partner's place if heard from in the last 2 s
  // The director's bookkeeping, kept together so a shared session can save and restore it.
  private armed = false; // idle until the receiver is first lifted
  private everywhere = false; // a forced change counts down on church ground too
  private pendingReal: boolean | null = null; // set by tollIn: whether the next groan is followed by a toll
  private lastThird: Third | -1 = -1;
  private lastFalse = false;
  private lastEcho = false;
  private lastLength = Infinity;
  private committed = false; // a toll is already committed for this countdown, so its groan records nothing
  private resumeHunt = false; // a restored hunt that is on starts its pursuers at the first tick
  private heading = 0;
  private moving = false;
  private outbox: Beat | null = null;
  private groaned = false; // the first groan has happened
  private realGroan = true; // the groan now sounding ends in a toll (or a clearing)
  sinceRing = 99;
  warned = false;
  monsters: Demon[] = [];
  private flankAfter = 0;
  private flankWave = 0;
  flankSpawn: Point | null = null;
  private travelHeading: number | undefined;
  crowd: Shadow[] = [];
  killer: Demon | Shadow | null = null;
  private exposure = 0;
  private pulling: Shadow | null = null;
  get grip() {
    return smooth(gripDelay, gripDeath, this.exposure);
  }
  get escaping() {
    return this.pulling !== null && this.exposure >= gripDelay;
  }
  get escapeBearing() {
    return this.pulling ? bearing(this.pulling, this.player) : 0;
  }
  private crowdPreview = false;
  previewCrowd() {
    this.previewBell();
    this.crowdPreview = true;
    this.say("If the shadows grab you, run the other way.");
  }
  cues: Cue[] = [];
  selected = -1;
  private line = "";
  private lineKind: "objective" | "filler" = "filler";
  private firstApproach: number | undefined;
  private pursuitPreview = false;
  previewPursuit() {
    if (distance(this.player, start) < 0.01) this.player = { ...pursuitStart };
    this.previewBell(true);
    this.pursuitPreview = true;
    this.say("I lost it back there. What’s ahead of me?");
  }
  private until = 0;
  // The repair whose splice started the scripted hunt now pending or running (-1 when none). A lone player caught in it wakes with that repair's last step undone.
  private spliced = -1;
  // Where the checkpoint and `last` stood right after that splice, so a death wakes the player at the undone repair's site.
  private splicedAt: { checkpoint: Point | undefined; last: number } | null = null;
  private pressedAgainst = false;
  // `carry` is a lone player's director history from the attempt before, so the next attempt does not redraw the same timeline.
  constructor(save: Save = initial, carry?: Carry) {
    super(save);
    this.player = save.checkpoint ? { ...save.checkpoint } : { ...start };
    const d = save.director;
    if (carry && !d) {
      this.step = carry.step;
      this.lastThird = carry.lastThird;
      this.lastFalse = carry.lastFalse;
      this.lastEcho = carry.lastEcho;
      this.lastLength = carry.lastLength;
      this.groaned = carry.groaned;
    }
    if (d) {
      this.paired = true;
      this.step = d.step;
      this.active = d.active;
      this.kind = d.kind;
      this.remaining = d.remaining;
      this.realGroan = d.real;
      this.lastThird = d.lastThird as Third | -1;
      this.lastFalse = d.lastFalse;
      this.lastEcho = d.lastEcho;
      this.armed = true;
      this.groaned = d.step > 0;
      this.everywhere = d.active;
      this.lastLength = d.lastLength ?? Infinity;
      this.resumeHunt = d.active;
      if (d.active) this.sinceRing = 0; // a restored hunt is as old as the respawn
    } else if (this.read) this.arm();
    this.chooseNearest();
    if (!this.read || this.lit === 7) this.nextRing = 0.65;
    this.returnThought = this.lit === 7;
    this.guideFromPhone = this.read && this.lit === 0 && !!save.checkpoint && distance(save.checkpoint, tower) < 2.55;
  }
  previewSite(i: number) {
    this.read = true;
    this.selected = i;
    this.nextRing = Infinity;
    const door = markers[i]!.doors[0]!;
    this.player = offset(door, [Math.PI * 1.5, Math.PI, Math.PI * 0.5][i]!, 2.96);
    this.checkpoint = { ...this.player };
    this.say(this.clue(i));
  }
  previewBell(behind = false) {
    this.read = true;
    if (distance(this.player, start) < 0.01) this.player = { ...previewStart };
    this.tollIn(3.8);
    this.nextRing = this.lit === 7 ? this.remaining + 2.1 : Infinity;
    this.chooseNearest();
    this.say("The church bell. Run when it sounds.");
    this.firstApproach = bearing(this.player, tower) + (behind ? Math.PI : 0);
  }
  restart() {
    if (this.paired) return new Hunt(this.save);
    const save = this.save;
    const i = this.spliced;
    if (this.phase === "caught" && i >= 0 && this.complete(i)) {
      save.lit &= ~(1 << i);
      save.stages![i] = this.end(i) - 1;
      if (this.splicedAt) {
        save.checkpoint = this.splicedAt.checkpoint && { ...this.splicedAt.checkpoint };
        save.last = this.splicedAt.last;
      }
    }
    return new Hunt(save, {
      step: this.step,
      lastThird: this.lastThird,
      lastFalse: this.lastFalse,
      lastEcho: this.lastEcho,
      lastLength: this.lastLength,
      groaned: this.groaned,
    });
  }
  override get save(): Save {
    const s = super.save;
    if (this.paired)
      s.director = {
        step: this.step,
        active: this.active,
        kind: this.kind,
        remaining: this.remaining,
        real: this.realGroan,
        lastThird: this.lastThird,
        lastFalse: this.lastFalse,
        lastEcho: this.lastEcho,
        lastLength: Number.isFinite(this.lastLength) ? this.lastLength : null,
      };
    return s;
  }
  get count() {
    return (this.lit & 1) + ((this.lit >> 1) & 1) + ((this.lit >> 2) & 1);
  }
  get target() {
    if (this.kind === "script") return tower; // from the ring on: a hunt that follows a repair ends at the church
    return this.guide(this.selected, this.player);
  }
  get goal() {
    if (!this.read) return "Find the church phone";
    if (this.lit === 7) return "Answer the phone";
    if (this.time < this.acquiredUntil && this.last >= 0) return "Found  ·  " + tools[this.last];
    return "Restore the line   ·   " + this.count + " / 3";
  }
  get near() {
    return this.escaping ? null : this.action(this.player);
  }
  get instruction() {
    if (!this.read) return this.time > 6 ? "Lift the receiver under the bell." : "";
    if (this.lit === 7) return "Follow the ringing back to the church.";
    const here = stations.findIndex((_, i) => this.inside(i, this.player) && !this.complete(i));
    if (here >= 0) return this.clue(here);
    if (this.selected < 0) return "";
    if (!this.available(this.selected)) return this.clue(this.selected);
    return distance(this.player, stations[this.selected]!) < 12 ? "Enter through a side gate." : "";
  }
  get dawn() {
    return this.phase === "won" ? smooth(1, 17, this.elapsed) : 0;
  }
  get hell() {
    return this.active ? smooth(0, 0.58, this.sinceRing) : 1 - smooth(0, 1.3, this.sinceRing);
  }
  get close() {
    let near = Infinity;
    for (const m of this.monsters) if (m.age >= 0) near = Math.min(near, distance(m, this.player));
    return near;
  }
  get objectiveThought() {
    return this.phase === "walk" && this.lineKind === "objective" && this.time < this.until ? this.line : "";
  }
  get thought() {
    if (this.phase === "won") {
      let phrase = "";
      for (const [at, line] of call) if (this.elapsed >= at) phrase = line;
      return phrase;
    }
    if (this.pickupTime !== null) {
      if (this.pickupTime >= pickupPowerAt) return this.pickupTime < pickupTurnAt ? script.phonePower.text : "";
      return this.pickupTime >= 0.55 ? script.phoneHello.text : "";
    }
    if (this.objectiveThought) return this.objectiveThought;
    if (this.active) return this.escaping ? "" : this.instruction;
    if (this.near && this.warned) return this.warning;
    if (this.time < this.until) return this.line;
    return this.instruction;
  }
  get warning() {
    if (this.escaping) return "Run away from the shadows!";
    if (this.kind === "script") {
      if (!this.active) return "Run for the church.";
      if (onChurchGround(this.player)) return "Stay at the church.";
    }
    if (this.warned) return this.active ? "The chain is lifting. Keep moving." : "The bell is about to turn the wood.";
    if (this.sinceRing < 2.8) {
      if (!this.active) return "They’re gone. For now.";
      return this.kind === "script" ? "Run for the church." : "Run. The next toll clears the wood.";
    }
    if (this.active) {
      if (this.pressedAgainst) return "Go around the shadows.";
      if (this.close < 6) return "It’s close. Keep running.";
      return this.kind === "script" ? "Run for the church." : "Keep moving until the bell sounds again.";
    }
    if (Math.hypot(this.player.x, this.player.z) > radius - 1) return "Steep ground. Turn back into the wood.";
    if (this.read && this.lit !== 7 && distance(this.player, tower) < 3) return "Follow the arrow to a repair site.";
    return "";
  }
  private say(text: string, duration = 4.8, kind: "objective" | "filler" = "filler") {
    if (kind === "filler" && (this.active || this.objectiveThought)) return;
    this.lineKind = kind;
    this.line = text;
    this.until = this.time + duration;
  }
  private checkPhoneRoute(dt: number, x: number, z: number) {
    if (!this.guideFromPhone) return;
    if (this.active || this.warned || this.selected < 0 || this.speed < 0.25) {
      this.offTrackTime = this.offTrackDistance = 0;
      return;
    }
    const target = this.target;
    const remaining = distance(this.player, target);
    if (remaining < 3.2) {
      this.guideFromPhone = false;
      return;
    }
    const moved = this.speed * dt;
    // Compare both positions against the current arrow, even if it just
    // switched between two gates.
    const progress = Math.hypot(x - target.x, z - target.z) - remaining;
    if (progress >= moved * 0.25) {
      this.offTrackTime = this.offTrackDistance = 0;
      return;
    }
    this.offTrackTime += dt;
    this.offTrackDistance += moved;
    if (this.offTrackTime < 2.75 || this.offTrackDistance < 5 || this.time < Math.max(this.until, this.nextOffTrackLine))
      return;
    const lines = [script.offTrack1, script.offTrack2, script.offTrack3];
    this.say(lines[this.offTrackLine]!.text, 3.8);
    this.offTrackLine = (this.offTrackLine + 1) % lines.length;
    this.nextOffTrackLine = this.time + 14;
    this.offTrackTime = this.offTrackDistance = 0;
  }
  private chooseNearest() {
    this.selected = -1;
    if (!this.read) return;
    for (let i = 0; i < 3; i++)
      if (this.inside(i, this.player) && !this.complete(i)) {
        this.selected = i;
        return;
      }
    let best = Infinity;
    for (const [i, s] of stations.entries()) {
      const d = distance(this.player, s);
      if (this.available(i) && !(this.lit & (1 << i)) && d < best) {
        best = d;
        this.selected = i;
      }
    }
  }
  cycleTarget() {
    if (!this.read || this.pickupTime !== null) return;
    for (let n = 1; n <= 3; n++) {
      const i = (this.selected + n) % 3;
      if (!(this.lit & (1 << i))) {
        this.selected = i;
        this.offTrackTime = this.offTrackDistance = 0;
        return;
      }
    }
  }
  private lastWave = 0;
  private wave = 0;
  private waveOrigin: Point = { ...start };
  private nextDensityCheck = 0;
  private slippedFree = false;
  private addShade(at: Point, pace: number, yard = -1, clearance = 4.7) {
    if (
      this.crowd.length >= crowdLimit ||
      at.x * at.x + at.z * at.z > (radius - 1) ** 2 ||
      onChurchGround(at) ||
      distance(at, this.player) < clearance
    )
      return false;
    if (yard === -1 && (clearings.some((a) => distance(a, at) < 4.4) || stations.some((_, i) => this.inside(i, at))))
      return false;
    if (
      !clearOfGate(at, 2.65) ||
      this.crowd.some((s) => Math.abs(at.x - s.x) < 0.42 && (at.x - s.x) ** 2 + (at.z - s.z) ** 2 < 0.42 ** 2)
    )
      return false;
    this.crowd.push({ ...at, kind: "shadow", origin: at, pace, yard, born: this.sinceRing });
    return true;
  }

  private populate() {
    // The four rings cover the trail edges as well as the spaces between
    // paths. Rotate the gaps on each toll, with a separate group at the tower.
    const tier = this.count,
      turn = this.seed * 2.4 + this.cycle * 0.87;
    const pack = (center: Point, angle: number) => {
      for (let j = 0; j < 3 + tier; j++) {
        const row = offset(center, angle, Math.floor(j / 3) * 1.29);
        this.addShade(
          offset(row, angle + Math.PI / 2, ((j % 3) - 1) * 1.06 + 0.23 * Math.sin(j * 4.2)),
          0.41 + 0.045 * Math.sin(j * 1.82),
        );
      }
    };
    for (let ring = 0; ring < 4; ring++) {
      const n = 7 + ring * 6;
      for (let k = 0; k < n; k++) {
        const angle = turn + ring * 1.35 + (k * Math.PI * 2) / n;
        pack(offset(tower, angle, 14 + 12 * ring + 0.9 * Math.sin(k * 1.72)), angle + 0.38 * Math.sin(k));
      }
    }
    pack(offset(tower, bearing(this.player, tower), churchGround + 1.3), turn);

    // Put a procession at the back of every yard, even before a gate opens.
    // Lead with the side farthest from the player. Leave both gates passable.
    for (let i = 0; i < stations.length; i++) {
      const hand = localPoint(i, this.player).u > 0 ? -1 : 1;
      for (let j = 0; j < 5 + tier; j++) {
        const u = hand * (5.24 - j * 1.42);
        this.addShade(sitePoint(i, u, 5.18 + 0.36 * Math.sin(j * 3.8)), 0.37, i, 3.4);
      }
    }
  }

  private replenish(heading: number) {
    const elapsed = this.sinceRing - this.lastWave;
    if (elapsed < 1.5 || this.remaining < 1.15) return;
    if (!this.slippedFree && elapsed < 2.9 - 0.24 * this.count && distance(this.waveOrigin, this.player) < 6.4) {
      if (this.sinceRing < this.nextDensityCheck) return;
      this.nextDensityCheck = this.sinceRing + 0.2;
      let nearby = 0;
      for (const shade of this.crowd) {
        if ((shade.x - this.player.x) ** 2 + (shade.z - this.player.z) ** 2 < 100 && ++nearby >= 8) return;
      }
    }

    const side = (this.wave + this.seed + this.cycle) % 2 ? 1 : -1;
    const startCount = this.crowd.length;
    const rank = (turns: readonly number[], range: number, width: number) => {
      const limit = this.crowd.length + width;
      for (const turn of turns) {
        const before = this.crowd.length;
        const angle = heading + turn * side;
        const center = offset(this.player, angle, range);
        for (let j = 0; j < width && this.crowd.length < limit; j++) {
          const row = offset(center, angle, 1.08 * (j % 2));
          const across = (Math.floor(j / 2) - 0.5 * (Math.ceil(width / 2) - 1)) * 1.18 + (j % 2) * 0.36;
          this.addShade(offset(row, angle + Math.PI / 2, across), 0.55 + 0.06 * Math.sin(this.wave + j));
        }
        // At a cliff or wall, try another angle if only stragglers fit.
        if (this.crowd.length - before >= 3 || this.crowd.length >= limit) break;
      }
    };
    // Cross the route with the wider rank. Bring a smaller pack up behind
    // one shoulder so the player still has room to cut the other way.
    rank([0.16, -0.38, 0.73, -0.96, 1.45, -1.54, 2.6], 8.5, 7 + this.count);
    rank([-2.0, 2.2, -2.8, 1.75, -1.45], 7.1, 4 + Math.min(this.count, 2));
    this.lastWave = this.sinceRing;
    this.waveOrigin = { ...this.player };
    this.slippedFree = false;
    this.wave++;
    if (this.crowd.length > startCount) this.cues.push("rise");
  }
  private clearForHunter(at: Point) {
    return (
      Math.hypot(at.x, at.z) <= radius - 1 &&
      !onChurchGround(at) &&
      this.outsideYards(at) &&
      clearOfGate(at, 3.2) &&
      !obstacles.some((o) => (o.x - at.x) ** 2 + (o.z - at.z) ** 2 < (o.r + 0.55) ** 2) &&
      !this.debris.some((o) => distance(o, at) < 1.4)
    );
  }
  private startHunt(yaw: number, moving: boolean) {
    const p = this.player;
    // Two banks leave opposite flanks open. Keep a crossing between them.
    const target = this.target;
    const toward = distance(p, target) > 13 ? bearing(p, target) : bearing(p, tower);
    const side = (this.cycle + this.seed - 1) % 2 ? 1 : -1;
    const inside = stations.findIndex((_, i) => this.inside(i, p));
    const rank = (base: Point, angle: number, start: number, hand: number, width: number, shift: number) => {
      for (let row = 0; row < ranks; row++) {
        const center = offset(base, angle, start + row * 1.42);
        for (let i = 0; i < width; i++) {
          const phase = 4.71 * i + 1.63 * row + hand * side;
          const at = offset(center, angle + Math.PI / 2, (i - shift + (row % 2) * 0.5) * hand * 0.86);
          at.z += 0.29 * Math.sin(phase);
          at.x += 0.19 * Math.cos(phase);
          this.addShade(at, 0.51 + 0.05 * Math.sin(phase), -1, this.crowdPreview ? 1.25 : 4.7);
        }
      }
    };
    rank(p, this.crowdPreview ? yaw : toward, this.crowdPreview ? 1.68 : 7, side, abreast, 2);
    rank(p, toward, 16, -side, abreast, 2);
    // Stagger the wings. Even as the front row creeps forward the player
    // can retreat diagonally between the nearer end and the next flank.
    for (const [angle, range] of [
      [1.45, 10],
      [-1.64, 8.6],
      [2.92, 12],
      [-0.58, 26],
    ] as const)
      rank(p, toward + angle * side, range, side, 8, 3.5);
    for (const [i, site] of stations.entries()) {
      const lane = bearing(tower, site);
      rank(tower, lane, 15 + ((i + this.cycle + this.seed) % 3) * 2, i % 2 ? side : -side, 8, 3.5);
    }
    this.crowdPreview = false;
    this.populate();
    this.nextDensityCheck = this.lastWave = this.wave = 0;
    this.waveOrigin = { ...p };
    this.slippedFree = false;
    const angle = this.firstApproach ?? yaw - 0.52 * side;
    this.flankAfter = 0.85;
    this.flankWave = 0;
    this.flankSpawn = null;
    let pos = offset(p, angle, this.pursuitPreview ? 21 : inside === 2 ? 10 : 12);
    if (moving && this.firstApproach === undefined) {
      // Start just off the runner's line so a straight sprint meets the hunter.
      for (const turn of [0.08, -0.08, 0.22, -0.22]) {
        const ahead = offset(p, yaw + turn * side, 12);
        if (this.clearForHunter(ahead)) {
          pos = ahead;
          break;
        }
      }
    }
    this.pursuitPreview = false;
    if (Math.hypot(pos.x, pos.z) > radius + 1) pos = offset(p, bearing(p, tower) + Math.sin(angle) * 0.83, 12);
    pos = heldOff(pos);
    this.monsters.push({ ...pos, kind: "sexton", age: 0, stride: 0, facing: bearing(pos, p) });
    this.firstApproach = undefined;
    this.cues.push("sexton", "shadows");
  }
  private arm() {
    this.armed = true;
    this.remaining = Math.max(firstGapFloor, this.nextGap(false));
  }
  private nextGap(echo: boolean) {
    const gap = drawGap(this.seed, this.step, this.count, this.lastThird, echo);
    this.lastThird = gap.third;
    this.lastEcho = echo;
    this.everywhere = false;
    return gap.seconds;
  }
  // Force the next change after `seconds`, counting everywhere. `real` false makes it a groan that settles.
  tollIn(seconds: number, real = true) {
    this.armed = true;
    if (!this.active && !this.committed) {
      this.committed = true;
      this.step++;
      this.put("warn", seconds, real);
    }
    this.remaining = seconds;
    this.everywhere = true;
    // A forced value belongs to the groan this call decides: one already sounding takes it now,
    // otherwise it waits for the next groan. It never outlives that groan.
    if (this.warned) {
      this.realGroan = real;
      this.pendingReal = null;
    } else this.pendingReal = real;
  }
  // The local player's own repair rings the phone, groans and tolls. Never called for a partner's.
  private splice(site: number) {
    this.spliced = site;
    this.splicedAt = { checkpoint: this.checkpoint && { ...this.checkpoint }, last: this.last };
    this.armed = true;
    this.kind = "script";
    this.everywhere = true;
    if (this.active) {
      // Already hunting: the same hunt becomes the scripted one, with no second toll.
      this.warned = false;
      this.remaining = this.lastLength = scriptCap;
      this.step++;
      this.put("hunt", scriptCap, true);
    } else if (this.warned) {
      // A groan already sounding, real or false, becomes real and keeps its own toll.
      this.realGroan = true;
      this.pendingReal = null;
      this.lastFalse = false;
      this.step++;
      this.put("warn", this.remaining, true);
    } else {
      this.phoneRingStarted = this.time;
      this.cues.push("phone");
      this.remaining = ringLead + groan;
      this.pendingReal = true;
      this.committed = true;
      this.step++;
      this.put("warn", this.remaining, true);
    }
  }
  private put(phase: Beat["phase"], seconds: number, real: boolean) {
    this.outbox = { step: this.step, phase, script: this.kind === "script", real, seconds };
  }
  // The newest beat not yet sent, then null until the next change.
  takeBeat(): Beat | null {
    const beat = this.outbox;
    this.outbox = null;
    return beat;
  }
  private clearHunt() {
    // A restored hunt that never started clears without a sound or a flash.
    const unseen = this.resumeHunt;
    this.resumeHunt = false;
    this.active = false;
    this.sinceRing = unseen ? 99 : 0;
    if (!unseen) this.cues.push("return");
    this.kind = "roam";
    this.spliced = -1;
    this.splicedAt = null;
    this.exposure = 0;
    this.pulling = null;
    this.crowd = [];
    this.monsters = [];
  }
  private toll(seconds: number) {
    this.active = true;
    this.warned = false;
    this.committed = false;
    this.sinceRing = 0;
    if (this.lineKind === "filler") this.until = 0;
    this.remaining = this.lastLength = seconds;
    this.everywhere = true;
    this.cues.push("toll");
    this.startHunt(this.heading, this.moving);
    this.cycle++;
  }
  // Take a partner's beat. Never sent back, and never taken twice.
  // At an equal step a scripted beat wins over a roaming state: a repair is never lost to a groan that landed in the same latency.
  adopt(beat: Beat) {
    const tie = beat.step === this.step && beat.script && this.kind !== "script";
    if ((beat.step <= this.step && !tie) || !this.read) return;
    this.step = beat.step;
    this.armed = true;
    this.groaned = true;
    // Leave every director field as the game that recorded this beat holds it.
    if (beat.phase === "warn") {
      if (this.active) this.clearHunt();
      this.kind = beat.script ? "script" : "roam";
      this.everywhere = true;
      this.committed = true;
      this.lastFalse = !beat.real;
      this.realGroan = beat.real;
      this.pendingReal = null;
      this.remaining = beat.seconds;
      if (beat.script && beat.seconds > groan) {
        this.phoneRingStarted = this.time;
        this.cues.push("phone");
      }
    } else if (beat.phase === "hunt") {
      this.kind = beat.script ? "script" : "roam";
      this.lastFalse = false;
      this.realGroan = true;
      this.pendingReal = null;
      this.everywhere = true;
      this.committed = false;
      if (this.active) {
        this.warned = false;
        this.remaining = this.lastLength = beat.seconds;
      } else this.toll(beat.seconds);
    } else {
      if (this.active) this.clearHunt();
      this.kind = "roam";
      this.warned = false;
      this.committed = false;
      this.pendingReal = null;
      this.everywhere = false;
      this.lastFalse = !beat.real; // a settled false groan sends real = false
      this.realGroan = beat.real;
      this.lastThird = thirdOf(beat.seconds);
      this.lastEcho = thirdOf(beat.seconds) === -1;
      this.remaining = beat.seconds;
    }
  }
  // Starts the pursuers of a hunt restored from a paired save, if it is still on.
  startRestored() {
    if (!this.resumeHunt) return;
    this.resumeHunt = false;
    if (!this.active) return;
    this.sinceRing = 0;
    this.startHunt(this.heading, this.moving);
  }
  // The director's present state as a beat, for a partner who has just paired. Records nothing: the step stays as it is.
  snapshot(): Beat {
    const script = this.kind === "script";
    if (this.active) return { step: this.step, phase: "hunt", script, real: true, seconds: Math.max(0, this.remaining) };
    if (this.warned || this.committed)
      return { step: this.step, phase: "warn", script, real: this.warned ? this.realGroan : (this.pendingReal ?? this.realGroan), seconds: Math.max(0, this.remaining) };
    return { step: this.step, phase: "quiet", script: false, real: !this.lastFalse, seconds: Math.max(0, this.remaining) };
  }
  private bell(dt: number, yaw: number, moving: boolean) {
    this.sinceRing += dt;
    this.heading = yaw;
    this.moving = moving;
    if (!this.armed) {
      if (!this.read) return;
      this.arm();
    }
    // On a paired game WoodPair starts a restored hunt once it has applied any beat held for it.
    if (this.resumeHunt && !this.paired) this.startRestored();
    const near = !onChurchGround(this.player) || (this.partner !== null && !onChurchGround(this.partner));
    if (this.active || this.warned || this.everywhere || near) this.remaining -= dt;
    if (!this.warned && this.remaining <= groan) {
      this.warned = true;
      if (this.active) this.realGroan = true;
      else if (this.committed) {
        this.realGroan = this.pendingReal ?? this.realGroan;
        this.lastFalse = !this.realGroan;
      } else {
        this.realGroan = !drawFalse(this.seed, this.step + 1, this.lastFalse, !this.groaned);
        this.lastFalse = !this.realGroan;
        this.committed = true;
        this.step++;
        this.put("warn", groan, this.realGroan);
      }
      this.pendingReal = null;
      this.groaned = true;
      this.cues.push("chain");
    }
    if (
      this.active &&
      this.kind === "script" &&
      this.sinceRing >= scriptFloor &&
      onChurchGround(this.player) &&
      (this.partner === null || onChurchGround(this.partner))
    )
      this.remaining = 0;
    if (this.remaining > 0) return;
    this.warned = false;
    this.committed = false;
    if (!this.active && !this.realGroan) {
      // A false groan settles without a toll.
      this.step++;
      this.remaining = this.nextGap(false);
      this.put("quiet", this.remaining, false);
      return;
    }
    if (!this.active) {
      this.step++;
      const seconds = this.kind === "script" ? scriptCap : drawLength(this.seed, this.step, this.count);
      this.put("hunt", seconds, true);
      this.toll(seconds);
    } else {
      this.step++;
      this.remaining = this.nextGap(drawEcho(this.seed, this.step, this.count, this.lastLength, this.lastEcho));
      this.put("quiet", this.remaining, true);
      this.clearHunt();
    }
  }
  private outsideYards(p: Point) {
    for (let i = 0; i < stations.length; i++) {
      const a = stations[i]!;
      if (Math.abs(a.x - p.x) < 7 && Math.abs(a.z - p.z) < 7 && this.inside(i, p)) return false;
    }
    return !onChurchGround(p);
  }
  private drift(dt: number) {
    // Tension back toward each starting spot keeps the ranks from
    // collapsing into a single knot or pursuing a runner across the map.
    for (const s of this.crowd) {
      const d2 = (this.player.x - s.x) ** 2 + (this.player.z - s.z) ** 2;
      if (d2 > 28 * 28 || d2 <= 1.21) continue;
      const d = Math.sqrt(d2);
      const pull = (s.pace * smooth(0.35, 1.15, this.sinceRing - s.born) * smooth(1.1, 2.25, d)) / d;
      const dx = (this.player.x - s.x) * pull + 0.14 * (s.origin.x - s.x);
      const dz = (this.player.z - s.z) * pull + 0.14 * (s.origin.z - s.z);
      const next = heldOff({ x: s.x + dt * dx, z: s.z + dt * dz });
      if (next.x * next.x + next.z * next.z > (radius - 1) ** 2) continue;
      if (s.yard >= 0) {
        if (!this.inside(s.yard, next)) continue;
        if (s.yard === 1) {
          const a = localPoint(1, s),
            b = localPoint(1, next);
          if ((a.v - 1.5) * (b.v - 1.5) < 0 && Math.abs(b.u) > 2.3) continue;
        }
      } else if (!this.outsideYards(next)) continue;
      if (clearOfGate(next, 2.25)) {
        s.x = next.x;
        s.z = next.z;
      }
    }
  }
  // A single clock covers the whole congregation. Switching hands
  // neither grants a fresh grace period nor stacks the forces of a rank.
  private grasp(dt: number) {
    let nearest: Shadow | null = null,
      range = this.escaping ? 2.38 : 1.94;
    // Church ground is safe: nothing pulls, grips or counts down on it, and a hold in progress lets go.
    if (this.sinceRing > 0.72 && !onChurchGround(this.player))
      for (const s of this.crowd) {
        if (this.sinceRing - s.born < 0.72 || Math.abs(s.x - this.player.x) > range || Math.abs(s.z - this.player.z) > range)
          continue;
        const d = distance(s, this.player);
        if (d >= range) continue;
        // Solid yard walls and the churchyard rail stop the pull.
        if (stations.some((_, i) => this.inside(i, s) !== this.inside(i, this.player))) continue;
        if (this.inside(1, s)) {
          const a = localPoint(1, s),
            b = localPoint(1, this.player);
          if ((a.v - 1.5) * (b.v - 1.5) < 0 && Math.abs(a.u) > 2.3) continue;
        }
        range = d;
        nearest = s;
      }
    if (this.escaping && !nearest) this.slippedFree = true;
    this.pulling = nearest;
    if (onChurchGround(this.player)) this.exposure = 0;
    else this.exposure = nearest ? Math.min(gripDeath, this.exposure + dt) : Math.max(0, this.exposure - dt * 3.4);
  }
  private catchBy(killer: Demon | Shadow) {
    this.killer = killer;
    this.phase = "caught";
    this.elapsed = this.speed = this.hold = 0;
  }
  private move(dt: number, input: Input) {
    const p = this.player,
      x = p.x,
      z = p.z;
    const { forward, right, yaw } = input;
    const scale = (dt * (input.sprint ? 5.6 : 2.85)) / Math.max(1, Math.hypot(right, forward));
    if (this.escaping && this.pulling) {
      const d = distance(p, this.pulling);
      const force = Math.min(Math.max(0, d - 0.54), dt * (1.02 + 1.48 * this.grip)) / Math.max(d, 0.001);
      p.x += (this.pulling.x - x) * force;
      p.z += (this.pulling.z - z) * force;
    }
    p.x += (right * Math.cos(yaw) + forward * Math.sin(yaw)) * scale;
    p.z += (forward * Math.cos(yaw) - right * Math.sin(yaw)) * scale;
    const push = (q: Point, r: number) => {
      const dx = p.x - q.x,
        dz = p.z - q.z,
        d2 = dx * dx + dz * dz;
      if (d2 >= r * r) return false;
      const d = Math.sqrt(d2) || 0.001;
      p.x = q.x + (dx * r) / d;
      p.z = q.z + (dz * r) / d;
      return true;
    };
    this.pressedAgainst = false;
    const clearance = 0.82 - 0.19 * this.grip;
    for (let pass = 0; pass < 2; pass++) {
      for (const t of obstacles) push(t, t.r + 0.29);
      for (const t of this.debris) push(t, 0.94);
      for (const s of this.crowd) if (this.sinceRing - s.born > 0.72 && push(s, clearance)) this.pressedAgainst = true;
      this.constrain(p, { x, z });
      const d = Math.hypot(p.x, p.z);
      if (d > radius) {
        p.x *= radius / d;
        p.z *= radius / d;
      }
    }
    const moved = Math.hypot(p.x - x, p.z - z);
    this.walk += moved;
    this.speed = moved / dt;
  }
  private flank(dt: number, heading: number, moving: boolean) {
    if (!this.monsters.length || this.warned || this.sinceRing < this.flankAfter) return;
    if (this.monsters.length === 1 && this.sinceRing < 2.6 && this.close <= 10.5) return;
    const p = this.player;
    const hand = (this.seed + this.cycle + this.flankWave) % 2 ? 1 : -1;
    let spawned = false;
    let searched = false;
    for (let i = 1; i < sextonLimit; i++) {
      const old = this.monsters[i];
      if (old) {
        const delta = distance(p, old) > flankReturnDistance ? dt : -dt;
        old.retreat = Math.min(1, Math.max(0, (old.retreat ?? 0) + delta / 0.45));
        if (old.retreat < 1) continue;
      }

      // Slot one leads the runner. Slot two approaches from the shoulder
      // and can also claim the lead if the first hunter is already nearby.
      const side = i === 1 ? hand : -hand;
      const other = this.monsters[i === 1 ? 2 : 1];
      const intercept = moving && (i === 1 || (other && distance(p, other) > 10));
      const angles = intercept ? [0.09, -0.09, 0.16, -0.16] : i === 1 ? [0.43] : [1.16, 0.78];
      const ranges = (i === 1) === moving ? [9.5, 8] : [8, 9.5];
      searched = true;
      for (let sample = 0; sample < 72; sample++) {
        const j = sample % 36;
        const turn = angles[j] ?? (j < 18 ? 1 : -1) * (0.53 + (j % 18) * 0.15);
        const range = ranges[Math.floor(sample / 36)]!;
        const at = offset(p, heading + turn * side, range);
        if (!this.clearForHunter(at)) continue;
        if (this.monsters.some((m, k) => k !== i && distance(at, m) < (k === 0 ? 6 : 7))) continue;
        this.monsters[i] = { ...at, kind: "sexton", age: i === 1 ? 0 : -0.42, stride: 0, facing: bearing(at, p) };
        if (!spawned) this.flankSpawn = at;
        spawned = true;
        break;
      }
      if (!this.monsters[i]) break;
      if (this.monsters[i] === old && old && old.retreat === 1) old.retreat = 0.75;
    }
    if (searched) this.flankAfter = this.sinceRing + (spawned ? 2.05 : 0.24);
    if (spawned) {
      this.flankWave++;
      this.cues.push("flank");
    }
  }
  private pursue(m: Demon, dt: number) {
    m.age += dt;
    if (m.age < 0 || (m.retreat ?? 0) > 0.65) return;
    m.facing = bearing(m, this.player);
    const step = 2.06 * dt;
    m.x += step * Math.sin(m.facing);
    m.z += step * Math.cos(m.facing);
    Object.assign(m, heldOff(m));
    m.stride += step;
    if (!onChurchGround(this.player) && distance(m, this.player) < 1.29) this.catchBy(m);
  }
  tick(dt: number, input: Input) {
    this.elapsed += dt;
    if (this.phase !== "walk") return;
    this.time += dt;
    const moving = this.pickupTime === null && Math.hypot(input.right, input.forward) > 0.1;
    const inputHeading = input.yaw + Math.atan2(input.right, input.forward);
    if (moving) this.travelHeading = inputHeading;
    const heading = this.travelHeading ?? input.yaw;
    this.bell(dt, heading, moving);
    if (this.pickupTime !== null) {
      this.pickupTime += dt;
      if (this.warned || this.pickupTime >= pickupDuration) this.pickupTime = null;
      if (!this.active) return;
    }
    if (this.active) {
      this.flank(dt, heading, moving);
      this.replenish(heading);
      this.drift(dt);
      this.grasp(dt);
      if (this.pulling && this.exposure >= gripDeath) return this.catchBy(this.pulling);
    }
    const { x, z } = this.player;
    this.move(dt, input);
    this.checkPhoneRoute(dt, x, z);
    for (const m of this.monsters) {
      this.pursue(m, dt);
      if (this.killer) return;
    }
    if (this.time >= this.nextRing) {
      this.phoneRingStarted = this.time;
      this.cues.push("phone");
      if (this.phoneReminder > 0 && !this.active && !this.read && this.time >= Math.max(this.until, this.nextReminder)) {
        const reminders = [script.phoneReminder1, script.phoneReminder2, script.phoneReminder3];
        const cue = reminders[(this.phoneReminder - 1) % reminders.length]!;
        this.phoneReminder++;
        this.nextReminder = this.time + 11;
        this.say(cue.text, 4.5);
      }
      if (!this.active && this.returnThought && this.time >= this.until) {
        this.say(script.return.text, 4.1);
        this.returnThought = false;
      }
      this.nextRing = this.time + 4.25;
    }
    if (
      !this.read &&
      !this.active &&
      this.phoneReminder === 0 &&
      Number.isFinite(this.phoneRingStarted) &&
      this.phoneRingTime === null
    ) {
      this.say(script.arrival.text, 4.5);
      this.phoneReminder = 1;
      this.nextReminder = this.phoneRingStarted + 11;
    }
    const action = this.near;
    const id = action ? [action.site, action.kind, action.part].join("/") : "";
    if (!input.held || this.holding !== id) {
      this.hold = 0;
      this.rejected = false;
    }
    this.holding = id;
    if (!action || !input.held || this.rejected) return;
    this.hold += dt;
    if (this.hold < holdTime) return;
    this.hold = 0;
    this.perform(action);
  }
  // Completing a repair is monotone. Two players can work in different
  // yards without rolling back each other's progress or moving checkpoints.
  shareRepairs(remote: Repairs) {
    if (this.phase !== "walk" || !remote.read) return;
    const phone: Action = { site: 3, kind: "phone", part: 0, label: "", short: "" };
    if (!this.read) {
      const checkpoint = this.checkpoint;
      this.perform(phone);
      this.checkpoint = checkpoint;
      this.guideFromPhone = false;
    }
    this.gates |= remote.gates;
    for (let i = 0; i < 3; i++) {
      const stage = remote.stages[i]!;
      if (stage <= this.stages[i]!) continue;
      this.stages[i] = stage;
      if (this.holding.startsWith(i + "/")) this.hold = 0;
      if (stage !== this.end(i)) continue;
      this.lit |= 1 << i;
      this.cues.push("connect");
      this.connected();
      if (this.selected === i || this.selected < 0) this.chooseNearest();
    }
    if (remote.won && this.lit === 7) {
      this.pickupTime = null;
      this.perform(phone);
    }
  }
  private connected() {
    this.acquiredUntil = this.time + 4.6;
    if (this.lit === 7) {
      this.nextRing = this.time + 4.35;
      const lines = [script.repairFinal1, script.repairFinal2, script.repairFinal3];
      this.say(lines[(this.seed - 1) % lines.length]!.text, 4.35, "objective");
    } else {
      const lines = [script.repairNext1, script.repairNext2, script.repairNext3];
      this.say(lines[(this.seed + this.count - 2) % lines.length]!.text, 4.35, "objective");
    }
  }
  private perform(action: Action) {
    const result = this.apply(action, this.player);
    this.cues.push(result.cue);
    this.rejected = result.cue === "wrong";
    if (result.cue === "receiver" || result.cue === "answer") {
      this.nextRing = Infinity;
      this.phoneRingStarted = -Infinity;
    }
    if (result.cue === "receiver") this.guideFromPhone = true;
    if (action.site < 3 && result.cue !== "wrong") this.guideFromPhone = false;
    if (result.cue === "answer") {
      this.phase = "won";
      this.spliced = -1;
      this.splicedAt = null;
      this.elapsed = 0;
      this.speed = 0;
      this.active = false;
      this.warned = false;
      this.sinceRing = 99;
      this.exposure = 0;
      this.pulling = null;
      this.crowd = [];
      this.monsters = [];
      this.cues.push("dawn");
      return;
    }
    if (result.cue === "connect") {
      this.connected();
      this.splice(action.site);
    }
    if (result.cue !== "wrong") {
      if (action.site < 3 && !this.complete(action.site)) this.selected = action.site;
      else this.chooseNearest();
    }
    if (result.cue !== "connect") {
      this.say(result.line, result.cue === "wrong" ? 3.3 : 4.9, result.cue === "receiver" ? "objective" : "filler");
    }
  }
}
