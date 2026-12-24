import type { Hunt } from "../../../sim/forest/hunt.js";
import { dipDepth, grade, type Descent } from "../../../sim/forest/descent.js";

// Normalised radius of the shoreline. Evaluate the same contour for
// the mesh and for a boot on the ground. The outer fifth is wet gravel.
export function shore(angle: number, s: number, d: number): number {
  const u = Math.cos(angle), v = Math.sin(angle);
  return (.92 + .038 * Math.sin(7*angle + s) + .044 * Math.cos(11*angle + d)
    + .019 * Math.sin(27*angle - d) + .012 * Math.sin(47*angle + s + d))
    / Math.pow(u*u*u*u + v*v*v*v, .25);
}

export const BANK = .19;
export const LANDING = 4.53, SPUR = 4.52;
export const LANDING_DEPTH = .074, SPUR_DEPTH = .09;
export const PUMP = .52, DROP = .5;
export const INLET = 12, SILL = 7.5;

export function coverage(u: number, v: number, x: number, z: number): number {
  const f = (1 - Math.hypot(u, v) / shore(Math.atan2(v, u), x, z)) / BANK;
  return Math.max(0, Math.min(1, f));
}

function puddle(s: number, d: number, x: number, z: number, size: number, depth: number): number {
  const u = s - x, v = d - z;
  return depth * coverage(u / size, v / size, x, z);
}

// Pass existing buffers on the frame path so V8 need not box three
// floating point arguments per sample when inlining is disabled.
export const POOL_SIZE = 1.47, POOL_DEPTH = .095;
export function huntDepth(h: Hunt, s:number, d:number) {
  for (const p of h.water) {
    if (Math.abs(p.s-s)>1.6 || Math.abs(p.d-d)>1.6) continue;
    if (p===h.bridge && Math.abs(p.d-d)<.56) return 0;
    return puddle(s,d,p.s,p.d,POOL_SIZE,POOL_DEPTH);
  }
  return 0;
}

export function waterDepthAt(work: Descent, at: Float64Array, lift: Float64Array): number {
  const s = at[0]!, d = at[1]!, drained = lift[1]!;
  if(work.finale && s>=120) for(const p of work.finale.wet) {
    if(Math.abs(s-p.s)>1.6 || Math.abs(d-p.d)>1.6) continue;
    const h=puddle(s,d,p.s,p.d,POOL_SIZE,POOL_DEPTH);
    if(h>0) return h;
  }
  // Tested here, not through `dipDepth`: a call would box both coordinates on every frame where V8 does not fold it in.
  if (work.dips) for (let i = 0; i < work.dips.length; i++) {
    const p = work.dips[i]!;
    if (s > p.s[0] && s < p.s[3] && d >= p.d0 && d <= p.d1) return dipDepth(work, s, d);
  }
  const pump = work.landings[1]!;
  const x = Math.abs(s - pump.s), z = d - pump.d;
  const basin = x < 4.54 && Math.abs(z) < 4.54;
  const inlet = s < pump.s && x < INLET && Math.abs(z) < 1.51;
  const outlet = x < 1.51 && z >= 4.54 && z < SILL;
  if (basin || inlet || outlet) {
    const bed = inlet ? grade(work, s, d) - pump.y : 0;
    const rise = outlet ? PUMP * Math.max(0, z - SILL + 1) : 0;
    return Math.max(0, PUMP - DROP * drained - bed - rise);
  }
  for (let i = 2; i <= 3; i++) {
    const q = work.landings[i]!;
    if (Math.abs(s - q.s) > LANDING * 1.05 || Math.abs(d - q.d) > LANDING * 1.05) continue;
    const depth = puddle(s, d, q.s, q.d, LANDING, LANDING_DEPTH);
    if (depth > 0) return depth;
  }
  for (const v of work.vaults) if (v.hunt && Math.abs(v.d-d)<11) {
    const value = huntDepth(v.hunt,s,d);
    if (value>0) return value;
  }
  const b = work.spurs[3]!;
  if (Math.abs(s - b.s) > SPUR * 1.05 || Math.abs(d - b.d) > SPUR * 1.05) return 0;
  if (Math.abs(s - b.s) < .9 && Math.abs(d - b.d) < 4.26) return 0;
  return puddle(s, d, b.s, b.d, SPUR, SPUR_DEPTH);
}

// Keep the sprint through the finale viable. Ankle-deep sheets
// only check a step slightly. Knee-deep water resists a full stride.
export function wadePace(depth: number): number {
  return 1 - .36 * Math.min(1, depth / PUMP);
}

// Count travelled distance, so pressing against a wall, turning on the
// spot and moving the camera in a cutscene cannot produce footsteps.
export class WetSteps {
  private s = NaN;
  private d = NaN;
  private distance = 0;
  private previous = 0;
  private since = 0;
  private carry = 0;
  speed = 0;
  side = -1;
  landed = false;
  footS = 0;
  footD = 0;

  reset(): void {
    this.landed = false;
    this.s = NaN;
    this.previous = this.distance = this.carry = this.since = this.speed = 0;
  }

  // Positive is displacement, negative is residual runoff from a boot.
  advance(s: number, d: number, depth: number, dt: number): number {
    this.landed = false;
    const ds = s - this.s, dd = d - this.d;
    const travel = Math.hypot(ds, dd);
    this.s = s;
    this.d = d;
    if (!(travel < 1.6) || dt <= 0) {
      this.distance = this.carry = this.since = this.speed = 0;
      this.previous = depth;
      return 0;
    }
    this.since += dt;
    this.carry = Math.max(0, this.carry - dt*.12);
    this.speed += (Math.min(5, travel / dt) - this.speed) * Math.min(1, dt*9);
    const entered = depth > .012 && this.previous <= .012;
    this.previous = depth;
    this.distance += travel;
    const stride = .48 + .095*Math.min(3, this.speed) - .19*depth;
    if (travel < .0001 || this.since < .175 || (!entered && this.distance < stride)) return 0;
    this.distance = 0;
    this.since = 0;
    this.side *= -1;
    this.landed = true;
    this.footS = s + .105 * this.side * dd / travel;
    this.footD = d - .105 * this.side * ds / travel;
    if (depth > .005) {
      this.carry = .24 + .54*depth;
      return depth;
    }
    const damp = this.carry;
    this.carry *= .38;
    return damp > .04 ? -damp : 0;
  }
}
