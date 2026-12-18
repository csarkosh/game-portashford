import type { Transport } from "@csarkosh/engine/net/transport";
import type { Hunt } from "./hunt.js";

export type Walker = { x: number; z: number; yaw: number; drop: number; visible: boolean };
export type Repairs = { read: boolean; gates: number; stages: number[]; won: boolean };

// Motion may drop or arrive out of order. Repairs use the reliable channel
// and remain available while the other player is loading, paused or caught.
export class WoodPair {
  names?: { self: string; other: string };
  closed = false;
  other?: Walker;
  private repairs?: Repairs;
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
    });
    wire.onEvent(data => {
      if (data.byteLength !== 6 || this.closed) return;
      const a = new Uint8Array(data);
      if (a[0]! > 1 || a[1]! > 3 || a[2]! > 4 || a[3]! > 3 || a[4]! > 6 || a[5]! > 1) return;
      this.repairs = { read: !!a[0], gates: a[1]!, stages: Array.from(a.slice(2,5)), won: !!a[5] };
    });
  }
  update(h: Hunt, now: number, yaw: number, drop: number) {
    if (this.closed || !this.wire.open) return;
    if (this.repairs && h.phase === "walk") {
      h.shareRepairs(this.repairs);
      delete this.repairs;
    }
    const state = [Number(h.read), h.gates, ...h.stages, Number(h.phase === "won")];
    const key = state.join();
    if (key !== this.sent) {
      this.sent = key;
      this.wire.sendEvent(new Uint8Array(state).buffer);
    }
    if (now < this.next) return;
    this.next = now + 50;
    this.wire.sendState(new Float32Array([++this.sequence,h.player.x,h.player.z,yaw,drop,Number(h.phase === "walk")]).buffer);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.wire.close();
  }
}
