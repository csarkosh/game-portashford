import type { Vec3 } from "../../town/meshBuilder.js";

export const MATERIALS = ["gravel", "rock", "wood", "steel"] as const;
export type Ground = typeof MATERIALS[number];

type Strip = { s: number; d: number; x: number; z: number; half: number; width: number };
type Spot = { s: number; d: number; r: number };

// Keep only floor footprints, in mine coordinates. Queried on a stride,
// never per frame. The sole can overlap narrow rails and gaps in a deck.
export class Footing {
  private rails: Strip[] = [];
  private boards: Strip[] = [];
  private rocks: Spot[] = [];
  private pools: Spot[] = [];

  rail(a: Vec3, b: Vec3): void {
    const x = b[0] - a[0], z = b[2] - a[2], length = Math.hypot(x, z);
    if (length > 0) this.rails.push({
      s: (a[0] + b[0]) / 2, d: (a[2] + b[2]) / 2,
      x: x / length, z: z / length, half: length / 2, width: .032,
    });
  }

  board(s: number, d: number, x: number, z: number, half: number, width: number): void {
    this.boards.push({ s, d, x, z, half, width });
  }

  rock(s: number, d: number, r: number): void {
    this.rocks.push({ s, d, r: r + .055 });
  }

  puddle(s: number, d: number, r: number): void {
    this.pools.push({ s, d, r });
  }

  at(s: number, d: number): Ground | "puddle" {
    if (touches(this.rails, s, d)) return "steel";
    if (touches(this.boards, s, d)) return "wood";
    for (const p of this.pools) if ((s-p.s)**2 + ((d-p.d)/.85)**2 < p.r*p.r) return "puddle";
    for (const p of this.rocks) if ((s-p.s)**2 + (d-p.d)**2 < p.r*p.r) return "rock";
    return "gravel";
  }
}

function touches(strips: Strip[], s: number, d: number): boolean {
  for (const q of strips) {
    const u = s - q.s, v = d - q.d;
    if (Math.abs(u*q.z - v*q.x) <= q.width + .055 && Math.abs(u*q.x + v*q.z) <= q.half + .055) return true;
  }
  return false;
}
