import type { Transport } from "@csarkosh/engine/net/transport";
import type { Hunt } from "./hunt.js";
import type { Beat } from "./director.js";

export type Walker = { x: number; z: number; yaw: number; drop: number; visible: boolean };
export type Repairs = { read: boolean; gates: number; stages: number[]; won: boolean };

const phases = ["quiet", "warn", "hunt"] as const;
export function encodeBeat(b: Beat): ArrayBuffer {
  const view = new DataView(new ArrayBuffer(8));
  view.setUint16(0, b.step);
  view.setUint8(2, phases.indexOf(b.phase));
  view.setUint8(3, (b.script ? 1 : 0) | (b.real ? 2 : 0));
  view.setFloat32(4, b.seconds);
  return view.buffer;
}
export function decodeBeat(data: ArrayBuffer): Beat | null {
  if (data.byteLength !== 8) return null;
  const view = new DataView(data);
  const phase = view.getUint8(2), flags = view.getUint8(3), seconds = view.getFloat32(4);
  if (phase > 2 || flags > 3 || !Number.isFinite(seconds) || seconds < 0 || seconds > 110) return null;
  return { step: view.getUint16(0), phase: phases[phase]!, script: !!(flags & 1), real: !!(flags & 2), seconds };
}

// Motion may drop or arrive out of order. Repairs use the reliable channel
// and remain available while the other player is loading, paused or caught.
export class WoodPair {
  names?: { self: string; other: string };
  closed = false;
  other?: Walker;
  private repairs?: Repairs;
  private beat?: Beat;
  private hunt?: Hunt;
  private fresh = false;
  private announced = false; // the snapshot for a partner who may have no beat waiting has gone
  private heardAt = -Infinity;
  private sent = "";
  private sequence = 0;
  private received = 0;
  private next = 0;
  constructor(private readonly wire: Transport, readonly host: boolean, readonly layout: number, readonly lobby: string) {
    wire.onState(data => {
      if (data.byteLength !== 24 || this.closed) return;
      const a = new Float32Array(data);
      const seq = a[0]!, x = a[1]!, z = a[2]!, yaw = a[3]!, drop = a[4]!;
      if (!a.every(Number.isFinite) || seq <= this.received || Math.hypot(x,z) > 60 || drop < 0 || drop > 1.6) return;
      this.received = seq;
      this.other = { x,z,yaw,drop, visible: a[5] === 1 };
      this.fresh = true;
    });
    wire.onEvent(data => {
      if (data.byteLength === 8) {
        const beat = this.closed ? null : decodeBeat(data);
        if (beat && (!this.beat || beat.step > this.beat.step)) this.beat = beat;
        return;
      }
      if (data.byteLength !== 6 || this.closed) return;
      const a = new Uint8Array(data);
      if (a[0]! > 1 || a[1]! > 3 || a[2]! > 4 || a[3]! > 3 || a[4]! > 6 || a[5]! > 1) return;
      this.repairs = { read: !!a[0], gates: a[1]!, stages: Array.from(a.slice(2,5)), won: !!a[5] };
    });
  }
  update(h: Hunt, now: number, yaw: number, drop: number) {
    this.hunt = h;
    if (this.closed || !this.wire.open) {
      this.announced = false;
      this.unpair();
      return;
    }
    h.paired = true;
    if (this.fresh) {
      this.heardAt = now;
      this.fresh = false;
    }
    h.partner = this.other?.visible && now - this.heardAt <= 2000 ? { x: this.other.x, z: this.other.z } : null;
    if (this.repairs && h.phase === "walk") {
      h.shareRepairs(this.repairs);
      delete this.repairs;
    }
    if (this.beat && h.phase === "walk") {
      h.adopt(this.beat);
      delete this.beat;
    }
    const state = [Number(h.read), h.gates, ...h.stages, Number(h.phase === "won")];
    const key = state.join();
    if (key !== this.sent) {
      this.sent = key;
      this.wire.sendEvent(new Uint8Array(state).buffer);
    }
    // Held beats are applied above; a restored hunt that is still on starts only now.
    h.startRestored();
    // The first update on an open wire sends where this game stands, so a partner with nothing waiting is brought in.
    // It supersedes any beat still unsent: both describe the same moment.
    const beat = h.takeBeat();
    if (!this.announced) {
      this.announced = true;
      if (h.step > 0) this.wire.sendEvent(encodeBeat(h.snapshot()));
      else if (beat) this.wire.sendEvent(encodeBeat(beat));
    } else if (beat) this.wire.sendEvent(encodeBeat(beat));
    if (now < this.next) return;
    this.next = now + 50;
    this.wire.sendState(new Float32Array([++this.sequence,h.player.x,h.player.z,yaw,drop,Number(h.phase === "walk")]).buffer);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.unpair();
    this.wire.close();
  }
  private unpair() {
    if (!this.hunt) return;
    this.hunt.paired = false;
    this.hunt.partner = null;
  }
}
