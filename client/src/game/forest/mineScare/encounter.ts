import { activeWorking } from "../../../sim/inside/mineRooms.js";
import { grade, GUARD_OFFSETS } from "../../../sim/forest/descent.js";
import { GUARDS, SNEAK } from "../mineInside/stealth.js";
import { RACE, GRAB } from "../mineInside/race.js";
import { CASE } from "../mineInside/case.js";
import { calmFailing, DIM, drawFailing, drawReturn } from "./failing.js";

type Lamps = readonly { x: number; y: number; z: number }[];
const DISTANCE = [17, 12, 10, 9, 24, 6.5];
const HOLD = [2.9, 1.05, 1.55, 1.14, 1.3, 1.22];
/**
 * The warning before an appearance, `OMEN_S` seconds long. The mine turns green as it begins (`dread`, which the air is eased to in `mineScare.ts`), and footsteps are heard part way through. A player who has
 * got low by its end (crouched or prone for `LOW_S`) and stays low for `PASS_S` more is passed by: the appearance is spent and never plays. One still standing gets it as before.
 * With no lamp in sight to stand it under, it waits `OMEN_WAIT_S` more and then strikes with no figure seen: a warning not heeded always ends in the hit.
 */
export const OMEN_S = 3.5;
export const LOW_S = 0.6;
export const PASS_S = 2.2;
const OMEN_STEPS_S = 0.8;
/** How far short of the ore car (m) the first warning begins: a step or two before the figure itself, which shows within 6. */
const FIRST_OMEN_M = 9;
/** How long the first figure, at the ore car, may be stood in front of before the player is seen. */
export const EXPOSED_S = 5;
const OMEN_WAIT_S = 3;
/** The phase of the warning (0 none, 1 and 3 the lamps failing, 2 the figure shown, 4 the lamps returning). */
const OMEN = 5;

/** Find a lamp *now*. Collinear track alone is insufficient when the player
 * has turned, gone around a corner or passed the selected lamp in the dark. */
export function sight(eye: Float64Array, lamps: Lamps, want: number, last: boolean, previous = -1): number {
  const room = activeWorking.room;
  if (!room) return -1;
  let best = -1,
    error = last ? 1.8 : 4.1;
  const old = lamps[previous];
  const limit = old ? (old.x - eye[0]!) * eye[3]! + (old.z - eye[2]!) * eye[4]! - 2.5 : Infinity;
  const track = Math.min(lamps.length, Math.floor((activeWorking.maze?.haulage.length ?? 0) / 2));
  for (let i = 0; i < track; i++) {
    const l = lamps[i]!;
    const dx = l.x - eye[0]!,
      dz = l.z - eye[2]!;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d >= limit || d < 3.4 || Math.abs(d - want) >= error) continue;
    if (dx * eye[3]! + dz * eye[4]! < d * (last ? 0.79 : 0.9)) continue;
    if (Math.min(Math.abs(dx * room.tx + dz * room.tz), Math.abs(dx * room.nx + dz * room.nz)) > 1.42) continue;
    const maze = activeWorking.maze;
    if (!maze) continue;
    let blocked = false;
    for (let t = 1; t < d; t++) {
      const x = eye[0]! + (dx * t) / d - room.ox,
        z = eye[2]! + (dz * t) / d - room.oz;
      const c = Math.floor((x * room.tx + z * room.tz) / 3),
        r = Math.floor((-x * room.nx - z * room.nz) / 3);
      if (c < 0 || c >= maze.cols || !maze.kind[c + maze.cols * r]) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    best = i;
    error = Math.abs(d - want);
  }
  return best;
}
export class Encounter {
  private seen = 0;
  private sheltered = 0;
  private phase = 0;
  private elapsed = 0;
  private step = 0;
  private until = 0;
  private rest = 0;
  private serial = 0;
  private previous = -1;
  /** Seconds the player has been low under a warning, and seconds of the pass. */
  private low = 0;
  /** Seconds the player has stood in the first figure's view at the ore car without getting behind it. */
  private exposed = 0;
  private pass = 0;
  private readonly failures = Array.from({ length: 24 }, () => new Float32Array(160));
  private readonly rises = Array.from({ length: 24 }, () => new Float32Array(160));
  private readonly falls = new Uint8Array(24);
  private readonly returns = new Uint8Array(24);
  private levels = this.failures[0]!;
  private readonly calm: boolean;

  watchX = 0;
  watchZ = 0;
  watching = false;
  private alerted = false;
  private lunged = false;

  near = -1;
  event = 0;
  lamp = -1;
  /** The lamp of the post the watcher is about to go to, while it has turned to go and until it stands there; -1 otherwise. */
  next = -1;
  cue = -1;
  mill = 1000;
  quiet = false;
  visible = false;
  floor = 0;
  /** Whether the mine is to be green for what is coming: 1 from the start of a warning, while the figure is about and in a watched hall; 0 otherwise. */
  dread = 0;
  /** A warning is running and the player is low enough under it to be passed by. */
  hiding = false;
  constructor(salt: number, calm: boolean) {
    this.calm = calm;
    SNEAK.calm = calm;
    for (let i = 0; i < 24; i++) {
      const n = i % 2 === 1 ? 35 : 48 + (i % 12) * 2;
      this.falls[i] = calm ? calmFailing(n, this.failures[i]!) : drawFailing(salt + 1357 * i, n, this.failures[i]!);
      this.returns[i] = calm ? 21 : drawReturn(salt + i, this.rises[i]!, 0);
    }
  }
  reset(): void {
    this.near = -1;
    this.sheltered = 0;
    this.phase = this.seen = this.rest = this.step = this.elapsed = 0;
    this.mill = 1000;
    this.cue = this.lamp = this.next = -1;
    this.watching = this.alerted = this.lunged = false;
    this.visible = this.quiet = false;
    this.dread = this.low = this.pass = this.exposed = 0;
    this.hiding = false;
  }
  /** The hit of a player found with no lamp to show the figure under (`near`, the see-through picture), which spends the appearance. */
  private strike(): void {
    this.seen |= 1 << this.event;
    if (this.event === 0) return;
    this.near = 0;
    this.cue = 9;
  }
  private fail(phase: number): void {
    this.phase = phase;
    this.elapsed = 0;
    this.serial = (this.serial + 1) % 24;
    this.levels = this.failures[this.serial]!;
    this.until = this.falls[this.serial]! / 60;
  }
  tick(dt: number, eye: Float64Array, lamps: Lamps): void {
    this.cue = -1;
    if (!dt) return;
    const work = activeWorking.maze?.descent;
    const room = activeWorking.room;
    if (!work || !room) return;
    this.dread = 0;
    this.hiding = false;
    // The first sighting is local to each player. It teaches sight lines
    // without entering the shared hunt or punishing a player who walks past.
    if (work.opening && CASE.opened && (CASE.lesson === "hide" || CASE.lesson === "hidden")) {
      CASE.lesson = "past";
      this.visible = false;
      this.lamp = -1;
    }
    if(work.opening && !CASE.opened && CASE.lesson!=="past" && !RACE.phase){
      const {bin}=work.opening;
      const s=CASE.at[0]!, d=CASE.at[1]!;
      // How far short of the car, along the way the first level runs.
      const near=(bin.s-s)*work.opening.dir;
      // The first warning: the mine turns green as the player walks up to the car, before anything is seen.
      if(near>=-.2 && near<FIRST_OMEN_M && Math.abs(d-bin.d)<5) this.dread=1;
      // Walking on past the car without having hidden behind it is being seen: the brief close picture plays, and no more.
      if(near<-.2){
        if(CASE.lesson==="hide" || CASE.lesson==="hidden"){ this.near=0; this.cue=9; }
        CASE.lesson="past";
      }
      else if(near<6 && Math.abs(d-bin.d)<5){
        if(CASE.lesson==="approach"){
          const lamp=sight(eye,lamps,13,false);
          if(lamp<0) return;
          this.lamp=lamp;
          this.cue=7;
          const l=lamps[lamp]!;
          const x=l.x-room.ox,z=l.z-room.oz;
          this.floor=room.floorY+grade(work,x*room.tx+z*room.tz,-x*room.nx-z*room.nz);
          CASE.lesson="hide";
        }
        const covered=SNEAK.stance!==0 && near<3.8 && Math.abs(d-bin.d)<bin.hb+.1;
        CASE.lesson=covered?"hidden":"hide";
        this.sheltered=covered?this.sheltered+dt:0;
        this.visible=true;
        // So is standing in its view for `EXPOSED_S` seconds.
        this.exposed=covered?0:this.exposed+dt;
        if(this.exposed>=EXPOSED_S){ this.near=0; this.cue=9; }
        else if(this.sheltered<1.6) return;
        CASE.lesson="past";
      } else if(CASE.lesson!=="approach") CASE.lesson="past";
      if(CASE.lesson==="past"){
        this.dread=0;
        this.lamp=-1;
        this.visible=false;
        this.rest=2;
      }
      return;
    }
    if (this.near >= 0) {
      this.near += dt;
      if (this.near >= .6 || RACE.phase || SNEAK.room >= 0) this.near = -1;
    }
    if (RACE.phase) {
      this.phase = 0;
      this.lamp = -1;
      this.watching = this.visible = false;
      this.mill = Math.round(RACE.light * 1000);
      this.quiet = RACE.phase === GRAB;
      this.cue = RACE.cue;
      RACE.cue = -1;
      this.rest = 1.8;
      return;
    }
    if (this.phase === 0) {
      this.mill = 1000;
      this.quiet = false;
    }
    SNEAK.interrupted = this.phase !== 0;
    if (SNEAK.room >= 0 && !this.phase) {
      const v = work.vaults[GUARDS[SNEAK.room]!]!;
      const slot = (v.hunt?.start ?? SNEAK.room * GUARD_OFFSETS.length) + SNEAK.post;
      const index = lamps.length - work.posts.length + slot;
      const lamp = lamps[index];
      if (!lamp) return;
      SNEAK.calm = this.calm;
      this.dread = 1;
      // Render exactly the heading used by sight, independently of the eye.
      this.watching = true;
      const along = Math.cos(SNEAK.turn) * v.dir;
      const lateral = Math.sin(SNEAK.turn) * work.spurs[0]!.dir;
      this.watchX = room.tx * along + room.nx * lateral;
      this.watchZ = room.tz * along + room.nz * lateral;
      this.floor = room.floorY + work.posts[slot]!.y;
      const change = Math.abs(SNEAK.shift - 0.46);
      const lit = (SNEAK.departing ? SNEAK.fade < 0.5 : SNEAK.fade >= 0.5) && change > 0.13;
      const dim = SNEAK.caught > 0 ? Math.min(1, SNEAK.caught * 2.4) : SNEAK.shift > 0 ? Math.max(0, (change - 0.13) / 0.33) : Math.abs(2 * SNEAK.fade - 1);
      this.mill = Math.round(30 + 970 * dim);
      if (lit && this.lamp < 0) this.cue = 7;
      if (SNEAK.warning && !this.alerted) this.cue = 8;
      if (SNEAK.caught > 0 && !this.lunged) this.cue = 9;
      this.alerted = SNEAK.warning;
      this.lunged = SNEAK.caught > 0;
      this.lamp = lit ? index : -1;
      this.visible = lit;
      // Where it is going: the lamp of its next post, from the moment it turns to go until it stands there.
      this.next = (SNEAK.tell > 0 || SNEAK.shift > 0.46) && SNEAK.nextPost !== SNEAK.post ? index - SNEAK.post + SNEAK.nextPost : -1;
      return;
    }
    if (this.watching) {
      this.lamp = this.next = -1;
      this.watching = this.visible = this.alerted = this.lunged = false;
      this.mill = 1000;
      this.rest = 1.5;
    }
    this.elapsed += dt;
    this.rest -= dt;
    if (this.phase === 0) {
      const p = CASE.progress;
      const level = work.landings;
      let id = -1;
      if (this.rest <= 0) {
        if (!work.opening && CASE.visit === 1 && p > 24 && p < level[0]!.index * 3 - 13) id = 0;
        else if (CASE.opened === 1 && p > level[0]!.index * 3 + 32 && p < level[1]!.index * 3 - 24) id = 1;
        else if (CASE.visit === 1 && CASE.opened === 1 && p > level[1]!.index * 3 - 17) id = 2;
        else if (CASE.opened === 2 && p < level[1]!.index * 3 + 14 && eye[3]! * room.tx + eye[4]! * room.tz < -0.7) id = 3;
        else if (CASE.visit === 1 && CASE.opened === 3 && p > level[2]!.index * 3 + 31 && p < level[3]!.index * 3 - 12) id = 4;
      }
      if (id < 0 || this.seen & (1 << id) || sight(eye, lamps, DISTANCE[id]!, id === 5) < 0) return;
      this.event = id;
      this.phase = OMEN;
      this.elapsed = this.low = this.pass = 0;
      return;
    }
    if (this.phase === OMEN) {
      const before = this.elapsed - dt;
      this.dread = 1;
      this.low = SNEAK.stance !== 0 ? this.low + dt : 0;
      this.hiding = this.low >= LOW_S;
      if (before < OMEN_STEPS_S && this.elapsed >= OMEN_STEPS_S) this.cue = 13;
      if (this.elapsed < OMEN_S) return;
      if (this.hiding) {
        // Low when it comes: it goes by. Standing up before it has gone is being found.
        this.pass += dt;
        if (this.pass < PASS_S) return;
        this.seen |= 1 << this.event;
        this.cue = 14;
        this.phase = 0;
        this.rest = 4;
        return;
      }
      this.pass = 0;
      if (sight(eye, lamps, DISTANCE[this.event]!, this.event === 5) < 0) {
        if (this.elapsed < OMEN_S + OMEN_WAIT_S) return;
        this.strike();
        this.phase = 0;
        this.rest = 4;
        return;
      }
      this.step = 0;
      this.fail(1);
      return;
    }
    this.dread = this.phase === 4 ? 0 : 1;
    const rush = this.event === 4;
    if (this.phase === 1 || this.phase === 3) {
      const end = this.phase === 3;
      const silence = rush && this.step === 2 ? 0.45 : 0.11;
      this.quiet = !end && this.elapsed > this.until && this.step === 2;
      if (this.elapsed < this.until) {
        this.mill = Math.round(1000 * this.levels[Math.floor(this.elapsed * 60)]!);
        return;
      }
      this.mill = Math.round(DIM * 1000);
      this.lamp = -1;
      this.visible = false;
      if (this.elapsed < this.until + silence) return;
      if (!end) {
        const want = this.step === 0 ? DISTANCE[this.event]! : this.step === 1 ? 13 : 6.5;
        const pick = sight(eye, lamps, want, false, rush && this.step > 0 ? this.previous : -1);
        if (pick >= 0) {
          this.lamp = this.previous = pick;
          const l = lamps[pick]!;
          const dx = l.x - eye[0]!,
            dz = l.z - eye[2]!;
          const dist = Math.sqrt(dx * dx + dz * dz);
          const x = l.x + dx / dist - room.ox,
            z = l.z + dz / dist - room.oz;
          this.floor = room.floorY + grade(work, x * room.tx + z * room.tz, -x * room.nx - z * room.nz);
          this.seen |= 1 << this.event;
          this.cue = rush && this.step < 2 ? 6 : this.event;
          this.visible = true;
        } else if (SNEAK.room < 0 && !CASE.final) this.strike();
      }
      this.phase = this.lamp < 0 ? 4 : 2;
      this.quiet = false;
      this.elapsed = 0;
      const instant = this.step === 2 && this.phase === 2;
      this.levels = this.rises[this.serial]!;
      this.until = instant ? 0 : this.returns[this.serial]! / 60;
      if (instant) this.mill = 1000;
      return;
    }
    this.mill =
      this.elapsed >= this.until
        ? 1000
        : this.calm
          ? Math.floor(30 + (970 * this.elapsed) / this.until)
          : Math.round(this.levels[Math.floor(this.elapsed * 60)]! * 1000);
    if (this.phase === 4) {
      if (this.elapsed >= this.until) {
        this.phase = 0;
        this.rest = 1.7;
      }
      return;
    }
    const l = lamps[this.lamp]!;
    const dx = l.x - eye[0]!,
      dz = l.z - eye[2]!;
    const dist = Math.sqrt(dx * dx + dz * dz);
    this.visible = dx * eye[3]! + dz * eye[4]! > dist * 0.8;
    // The figure stands one metre beyond its lamp. End this appearance
    // immediately so lingering here cannot fire the warning twice.
    if (dist < 3.6 && SNEAK.room < 0 && !CASE.final) {
      // Its hit has played already, unless this is a figure that only stands (the first, or the rush before its last step).
      if (this.event === 0 || (rush && this.step < 2)) {
        this.near = 0;
        this.cue = 9;
      }
      this.visible = false;
      this.fail(3);
      return;
    }
    if (rush && this.step < 2) {
      if (SNEAK.room >= 0) {
        this.fail(3);
        return;
      }
      // Allow a six-metre span plus the distance walked through a failure.
      // Re-evaluate the previous lamp's position only when the dark ends.
      if (CASE.final) this.fail(3);
      else if (dist < (this.step === 0 ? 20.8 : 13.8)) {
        this.step++;
        this.fail(1);
      }
    } else if (this.elapsed >= HOLD[this.event]! || dist < 3.3) this.fail(3);
  }
}
