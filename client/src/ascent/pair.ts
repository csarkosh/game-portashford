import type { Transport } from "@csarkosh/engine/net/transport";

export type Pose = { x: number; y: number; z: number; yaw: number; drop: number };
type Frame = Pose & { light: number; clock: number; home: boolean; visible: boolean };

// Each player owns their movement, pursuit and recovery. Only lanterns and
// the arrival home are shared. A late join receives them in every snapshot.
export class AscentPair {
  names?: { self: string; other: string };
  closed = false;
  other?: Frame;
  private sequence = 0;
  private received = 0;
  private next = 0;
  private sent = -2;
  private ended = false;
  constructor(readonly wire: Transport, readonly host: boolean, readonly layout: number, readonly lobby: string) {
    const read = (packet: ArrayBuffer) => {
      if (this.closed || packet.byteLength !== 80) return;
      const a = new Float64Array(packet);
      if (!a.every(Number.isFinite) || !Number.isSafeInteger(a[0]) || a[0]! <= this.received ||
        Math.max(Math.abs(a[1]!),Math.abs(a[2]!),Math.abs(a[3]!)) > 10000 || Math.abs(a[4]!) > 1e5 ||
        a[5]! < 0 || a[5]! > 1.16 || !Number.isInteger(a[6]) || a[6]! < -1 || a[6]! > 2 ||
        a[7]! < 0 || a[7]! > 86400 || ![0,1].includes(a[8]!) || ![0,1].includes(a[9]!) ||
        (a[8] === 1 && a[6] !== 2)) return;
      this.received = a[0]!;
      this.other = { x:a[1]!, y:a[2]!, z:a[3]!, yaw:a[4]!, drop:a[5]!,
        light:Math.max(this.other?.light ?? -1,a[6]!), clock:a[7]!, home:!!this.other?.home || !!a[8], visible:!!a[9] };
    };
    wire.onState(read);
    wire.onEvent(read);
  }
  send(p: Pose, light: number, clock: number, home: boolean, visible: boolean, now: number) {
    const changed = light !== this.sent || home !== this.ended;
    if (this.closed || !this.wire.open || (!changed && this.next > now)) return;
    this.next = now + 50;
    this.sent = light;
    this.ended = home;
    const packet = new Float64Array([++this.sequence,p.x,p.y,p.z,p.yaw,p.drop,light,clock,+home,+visible]).buffer;
    if (changed) this.wire.sendEvent(packet);
    else this.wire.sendState(packet);
  }
  close() {
    this.closed = true;
    this.wire.close();
  }
}
