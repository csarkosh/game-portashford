import { HUNT_POSTS } from "../../../sim/forest/hunt.js";
import type { Transport } from "@csarkosh/engine/net/transport";
import { activeWorking } from "../../../sim/inside/mineRooms.js";
import type { InsideRoom } from "../../../sim/inside/rooms.js";
import { RACE, GRAB, REVEAL, TURN, RIDE } from "./race.js";
import { GUARDS, SNEAK } from "./stealth.js";

// Unordered poses are superseded at 20 Hz. A fresh snapshot also goes over
// the ordered channel at each irreversible transition. Only the host writes
// the director, machinery and lift. Camera accessibility stays local.
const guard = ["room","cleared","post","nextPost","alarm","caught","fade","departing","warning","shift","turn","recoil","seen","resting","age","cycle","tell"] as const;
const lift = ["phase","time","elapsed","pulse","distance","dawn","escape","beat","light","yaw","pitch","zoom","roll","x","y","z","camera","dark","rise","stage","monster","mx","my","mz","ms","md","step","retry","done","changed","rang","vented","braked","steam","carrierGuest","waiting","fall","gateDrop"] as const;
const HEAD = 9, EXTRA = 9;
type Progress = { opened: number; finds: number; action: number; progress: number; lift: Float64Array; at: Float64Array };
function valid(x: number, max: number, min = 0) {
  return Number.isInteger(x) && x >= min && x <= max;
}
function apply<T extends object>(target: T, keys: readonly (keyof T)[], data: Float64Array, start: number) {
  for (let j = 0; j < keys.length; j++) {
    const k = keys[j]!, n = data[start+j]!;
    target[k] = (typeof target[k] === "boolean" ? !!n : n) as T[keyof T];
  }
}

export type MineRun = { layout: number; pair?: MinePair };

export class MinePair {
  readonly other = { at: new Float64Array(2), yaw: 0, y: 0, drop: 0, stance: 0, under: false, moving: false };
  names?: { self: string; other: string };
  room: InsideRoom | null = null;
  visible = false;
  // Only the first authoritative spawn gates input. Focus belongs to each
  // window independently, and an idle peer must never freeze a live one.
  waiting: boolean;
  otherActive = false;
  closed = false;
  private seq = 0;
  private received = 0;
  private next = 0;
  private last = 0;
  private engaged = false;
  private snapshot?: Float64Array;
  private transition = "";
  private action: Float64Array | null = null;
  private revision = 0;
  private checkpoint = 0;
  constructor(readonly wire: Transport, readonly host: boolean, readonly layout: number, readonly lobby: string) {
    this.waiting = !host;
    wire.onState(buf => this.read(buf));
    wire.onEvent(buf => {
      if (!this.host) this.read(buf);
      else if (buf.byteLength === 24 && this.visible && !this.waiting) {
        const a = new Float64Array(buf);
        if (a[2] === this.revision && Math.hypot(a[0]! - this.other.at[0]!, a[1]! - this.other.at[1]!) < 2)
          this.action = a.subarray(0, 2);
      }
    });
  }
  private read(buf: ArrayBuffer) {
    if (buf.byteLength !== 8 * (HEAD + (this.host ? 0 : EXTRA + guard.length + lift.length))) return;
    const a = new Float64Array(buf);
    if (!a.every(n => Number.isFinite(n) && Math.abs(n) < 1e8) || !valid(a[0]!, 1e8, this.received+1)
      || Math.abs(a[1]!) > 2000 || Math.abs(a[2]!) > 2000 || Math.abs(a[3]!) > 2000
      || a[5]! < 0 || a[5]! > 1.2 || !valid(a[6]!, 2)) return;
    if (!this.host) {
      const g = HEAD + EXTRA, r = g + guard.length;
      // In a hall the shared layout determines the exact number of
      // intermediate stops. A departing watcher may still hold its last ID.
      const work = activeWorking.maze?.descent;
      const count = a[g] === -1 ? work?.posts.length : work?.vaults[GUARDS[a[g]!]!]?.hunt?.links.length;
      const last = (count ?? HUNT_POSTS) - 1;
      if (!valid(a[HEAD]!, 3) || !valid(a[HEAD+1]!, 15) || !valid(a[HEAD+2]!, 3)
        || !valid(a[HEAD+3]!, 1e7, this.revision) || !valid(a[HEAD+4]!, 3)
        || a[HEAD+5]! < 0 || a.subarray(HEAD+6, g).some(n => n < 0 || n > 1)
        || !valid(a[g]!, 1, -1) || !valid(a[g+1]!, 3) || !valid(a[g+2]!, last)
        || !valid(a[g+3]!, last) || !valid(a[r]!, 6) || a[r+11]! < .1 || a[r+11]! > 2) return;
      this.snapshot = a;
    }
    const p = this.other;
    p.moving = this.visible && Math.hypot(p.at[0]!-a[1]!, p.at[1]!-a[2]!) > .003;
    this.visible = true;
    this.last = performance.now();
    this.received = a[0]!;
    p.at.set(a.subarray(1, 3));
    p.y = a[3]!;
    p.yaw = a[4]!;
    p.drop = a[5]!;
    p.stance = a[6]!;
    p.under = !!a[7];
    this.engaged = !!a[8];
  }
  press(at: Float64Array) {
    if (!this.host && !this.waiting) this.wire.sendEvent(new Float64Array([at[0]!, at[1]!, this.revision]).buffer);
  }
  takePress() {
    const a = this.action;
    this.action = null;
    return this.waiting ? null : a;
  }
  reset(spot: number) {
    this.revision++;
    this.checkpoint = spot;
    this.action = null;
  }
  // Called before the local simulation, including while paused. Return the
  // checkpoint once, even after packet loss or a previous out-of-order pose.
  tick(c: Progress, y: number, yaw: number, engaged: boolean): number {
    const now = performance.now();
    // The host keeps moving during signaling and asset loading. A guest
    // never sends a pose at the entrance before adopting the live snapshot.
    this.otherActive = this.engaged && now - this.last <= 1500;
    if (this.waiting && (!engaged || !this.snapshot)) return 0;
    const key = this.host ? [engaged,c.opened,c.finds,this.revision,SNEAK.room,SNEAK.caught>0,RACE.phase,RACE.done,RACE.rang,RACE.vented,RACE.braked,RACE.carrierGuest,!!RACE.fall].join("/") : String(engaged);
    if (!this.waiting && (now >= this.next || key !== this.transition)) {
      const data = [++this.seq,c.at[0]!,c.at[1]!,y,yaw,SNEAK.drop,SNEAK.stance,+SNEAK.under,+engaged];
      if (this.host) {
        data.push(c.opened,c.finds,c.action,this.revision,this.checkpoint,c.progress,...c.lift);
        for (const k of guard) data.push(+SNEAK[k]);
        for (const k of lift) data.push(+RACE[k]);
      }
      const packet = new Float64Array(data).buffer;
      if (this.host && key !== this.transition) this.wire.sendEvent(packet);
      else this.wire.sendState(packet);
      this.transition = key;
      this.next = now + 49;
    }
    const a = this.snapshot;
    if (!a) return 0;
    this.snapshot = undefined;
    c.opened = a[HEAD]!;
    c.finds = a[HEAD+1]!;
    c.action = a[HEAD+2]!;
    const reset = this.revision !== a[HEAD+3];
    this.revision = a[HEAD+3]!;
    apply(SNEAK, guard, a, HEAD+EXTRA);
    const fall=RACE.fall, rang=RACE.rang, vented=RACE.vented, braked=RACE.braked, changed=RACE.changed;
    const phase = RACE.phase, beat = RACE.beat, step = RACE.step;
    apply(RACE, lift, a, HEAD+EXTRA+guard.length);
    if (!changed && RACE.changed) RACE.cue=19;
    else if(!fall && RACE.fall) RACE.cue=12;
    else if(!rang && RACE.rang) RACE.cue=16;
    else if(!vented && RACE.vented) RACE.cue=17;
    else if(!braked && RACE.braked) RACE.cue=18;
    else if (RACE.phase !== phase) {
      RACE.cue = RACE.phase === REVEAL ? 10 : RACE.phase === TURN || RACE.phase === RIDE ? 15 : RACE.phase === GRAB ? 14 : -1;
    }
    else if (RACE.step !== step) RACE.cue = RACE.phase === GRAB ? 5 : 10;
    else if (RACE.beat !== beat) RACE.cue = RACE.distance < 4 ? 14 : 13;
    if (RACE.calm) {
      RACE.roll = 0;
      RACE.light = Math.max(.68, RACE.light);
    }
    if (this.waiting) {
      this.waiting = false;
      c.at.set(this.other.at);
      c.progress = a[HEAD+5]!;
      c.lift.set(a.subarray(HEAD+6, HEAD+EXTRA));
      return -1; // Join here, without replaying a historical checkpoint.
    }
    return reset ? a[HEAD+4]! : 0;
  }
  close() {
    this.closed = true;
    this.otherActive = false;
    this.waiting = false;
    this.wire.close();
  }
}
