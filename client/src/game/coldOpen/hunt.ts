export type Point = { x: number; z: number };
export type Pursuit = "dormant" | "investigating" | "hunting" | "searching" | "caught";
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/** A trail of actual footsteps includes turns around buildings, parked cars and fences.
 * Only a sighting or sound gives the pursuer a new destination on that trail. */
export class Hunt {
  phase: Pursuit = "dormant";
  body: Point | null = null;
  noise = 0;
  exposure = 0;
  alarm = 0;
  age = 0;
  encounters = 0;
  /** While true `step` never calls `appear`: the Ascent's monster stands in the road in its place. */
  quiet = false;
  private trail: Point[] = [];
  private target = -1;
  private unseen = 0;
  private search = 0;
  private cooldown = 0;
  private sight = false;
  private check = 0;
  private warning = 0;

  constructor(private clear: (a: Point, b: Point) => boolean) {}

  reset(): void {
    this.retreat();
    this.trail.length = 0;
    this.age = this.unseen = this.search = 0;
  }

  private retreat(): void {
    this.phase = "dormant";
    this.body = null;
    this.target = -1;
    this.noise = this.exposure = this.alarm = this.warning = 0;
    this.cooldown = 6;
    this.check = 0;
    this.sight = false;
  }

  private appear(at: Point): void {
    // Walk backwards along the actual route until the first fair starting distance.
    let i = this.trail.length - 1;
    while (i >= 0 && distance(this.trail[i]!, at) < 29) i--;
    if (i < 0) return;
    this.body = { ...this.trail[i]! };
    this.trail.splice(0, i + 1);
    this.target = this.trail.length - 1;
    this.encounters++;
    this.phase = "investigating";
    this.age = this.unseen = this.search = this.check = 0;
    this.alarm = 1;
  }

  private pursue(dt: number, speed: number): void {
    const body = this.body!;
    let left = dt * speed;
    while (left > 0 && this.target >= 0) {
      const p = this.trail[0]!;
      const gap = distance(p, body);
      if (left < gap) {
        body.x += (p.x - body.x) * left / gap;
        body.z += (p.z - body.z) * left / gap;
        return;
      }
      left -= gap;
      body.x = p.x;
      body.z = p.z;
      this.trail.shift();
      this.target--;
    }
  }

  step(dt: number, at: Point, running: boolean, red: boolean, safe: boolean, final: boolean): void {
    if (dt <= 0 || this.phase === "caught") return;
    const last = this.trail.at(-1);
    if (!last || distance(last, at) >= .55) this.trail.push({ x: at.x, z: at.z });
    if (!this.body && this.trail.length > 180) this.trail.shift();
    if (safe) {
      this.retreat();
      return;
    }
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.noise = Math.max(0, Math.min(5, this.noise + (running ? dt : -dt * 1.9)));
    this.exposure = Math.max(0, Math.min(1, this.exposure + (red ? dt / .56 : -dt * 1.6)));
    this.alarm = Math.max(0, this.alarm - dt * .42);
    const heard = this.noise >= 3.6 || this.exposure >= 1;
    if (!this.body && !this.quiet && (final || (heard && !this.cooldown))) this.appear(at);
    if (!this.body) return;
    this.age += dt;
    const gap = distance(at, this.body);
    this.check -= dt;
    if (this.check <= 0) {
      this.check = .16;
      this.sight = gap < 49 && this.clear(this.body, at);
    }
    this.unseen = this.sight ? 0 : this.unseen + dt;
    if (this.sight || heard || final) {
      this.target = this.trail.length - 1;
      this.search = 0;
      this.phase = this.sight || final ? "hunting" : "investigating";
    } else if (this.unseen > .55) {
      this.phase = "searching";
      this.search += dt;
    }
    if (this.search > 5 || (!final && gap > 73) || this.trail.length > 360) {
      this.retreat();
      return;
    }
    // The final stretch is winnable at a run. Only direct contact bypasses the warning.
    // Early bursts close the gap. After a sustained sprint the player earns
    // breathing room, even on the longest stretches between two lights.
    const chaseSpeed = running && this.age > 7 ? 5.95 : 6.75;
    const speed = final ? 6.1 : this.phase === "hunting" ? chaseSpeed : 4.45;
    if (this.age > 1.25) this.pursue(dt, speed);
    this.warning = gap < 10 && this.sight ? this.warning + dt : 0;
    const contact = distance(at,this.body) < 1.1 || gap < 1.1;
    if ((contact || (gap < 2.65 && this.warning >= .72)) && this.clear(this.body, at)) this.phase = "caught";
  }
}
