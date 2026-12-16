// Three cross sections of two rising streams, in world axes relative to
// the feet. Sample actual shoulder orientation at emission, so a turn
// cannot rotate the smoke already in the air. No per-frame allocations.
const HZ = 30, SAMPLES = 24;
const ARC = 0.49, FORWARD = 0.24;
const DRAG = 3.6;

export class ShoulderSmoke {
  private readonly headings = new Float64Array(SAMPLES);
  private cursor = 0;
  private fraction = 0;
  private last = 0;
  private x = 0;
  private z = 0;
  private active = false;

  clear(): void {
    this.active = false;
  }

  private angle(ticks: number): number {
    const back = ticks - this.fraction;
    const n = Math.floor(back);
    const i = (this.cursor + SAMPLES - n) % SAMPLES;
    const a = this.headings[i]!;
    return a + (this.headings[(i + SAMPLES - 1) % SAMPLES]! - a) * (back - n);
  }

  private plume(out: number[], yaw: number, age: number, spin: number): void {
    const x = Math.sin(yaw), z = Math.cos(yaw);
    // Integral of an initial velocity with linear air drag. Each shoulder
    // sheds vapour outwards and inherits part of its tangential velocity.
    const flight = -Math.expm1(-DRAG * age) / DRAG;
    const radius = ARC + 1.32 * flight;
    const tangent = ARC * spin * flight;
    out[0] = z * radius + x * (FORWARD - tangent);
    out[1] = -x * radius + z * (FORWARD - tangent);
    out[2] = -z * radius + x * (FORWARD + tangent);
    out[3] = x * radius + z * (FORWARD + tangent);
  }

  step(dt: number, yaw: number, x: number, z: number, calm: boolean,
    source: number[], drift: number[], wake: number[]): void {
    // A flicker can relocate the figure several metres in one frame.
    // Don't drag a streak through the player's cover on a teleport.
    if (!this.active || (x - this.x) ** 2 + (z - this.z) ** 2 > 1) {
      this.headings.fill(yaw);
      this.fraction = 0;
      this.last = yaw;
      this.active = true;
    } else if (dt > 0) {
      const delta = Math.atan2(Math.sin(yaw - this.last), Math.cos(yaw - this.last));
      const ticks = Math.min(0.25, dt) * HZ;
      this.fraction += ticks;
      while (this.fraction >= 1) {
        this.fraction--;
        this.cursor = (this.cursor + 1) % SAMPLES;
        this.headings[this.cursor] = this.last + delta * (1 - this.fraction / ticks);
      }
      this.last += delta;
    }
    this.x = x;
    this.z = z;
    this.plume(source, this.last, 0, 0);
    this.aged(drift, 8, calm);
    this.aged(wake, 17, calm);
  }

  private aged(out: number[], ticks: number, calm: boolean): void {
    // Average over a short shutter to smooth the sentry's snap turns.
    const before = this.angle(ticks + 2);
    const after = this.angle(ticks - 2);
    const spin = Math.max(-2.6, Math.min(2.6, (after - before) * HZ / 4));
    this.plume(out, (before + this.angle(ticks) * 2 + after) * 0.25, ticks / HZ, calm ? 0 : spin * 0.65);
  }
}
