import { hallOpen, HALL_END } from "../sim/forest/finale.js";
import { DRIFT, isOpen, MAZE_ROWS, type MineMaze } from "../sim/forest/mineMaze.js";
import { HUNT_EDGE, type Spot } from "../sim/forest/hunt.js";
import type { Vault } from "../sim/forest/descent.js";

// Both paths rejoin the rails. Aim one half-cell beyond the crossing plane
// so the player clears the room before reaching the marker.
export function sneakExit(v: Vault) {
  return { s: v.s + v.dir * (HUNT_EDGE + 1.5), d: v.d, metres: 0, final: true };
}

// A metre grid resolves both sides of cover inside the three-metre mine cells.
// Build backwards from the objective. Only a new objective or changed machinery
// needs a new flood fill. Never borrow the monster's mutable search buffers.
const width = HALL_END * 3,
  height = MAZE_ROWS * 3;
const index = (s: number, d: number) => Math.floor(d) * width + Math.floor(s);
const point = (i: number) => ({ s: (i % width) + 0.5, d: Math.floor(i / width) + 0.5 });
const directions = [-width, width, -1, 1];
// How far along the way on the marker may stand, in metres: far enough to sit at the next corner of most passages.
const REACH = 36;
// How near she comes to a marker that is not the objective before the next one is put out.
const ARRIVED = 3;
export class MineRoute {
  private distance = new Int16Array(width * height);
  private queue = new Int32Array(width * height);
  private side = new Uint8Array(width * height);
  private mark = -1;
  private goal = -1;
  private state = "";
  constructor(private maze: MineMaze) {}
  plan(target: Spot, opened: number) {
    const work = this.maze.descent!,
      f = work.finale!;
    const goal = index(target.s, target.d);
    const state = [opened, f.seal, f.shutter, f.cart, f.gate, f.bridge]
      .map((b) => (typeof b === "number" ? b : b && b.y1 > b.y0))
      .join();
    if (goal === this.goal && state === this.state) return;
    this.goal = goal;
    this.state = state;
    this.mark = -1;
    const cost = this.distance,
      side = this.side;
    cost.fill(-2);
    for (let r = 0; r < MAZE_ROWS; r++)
      for (let c = 0; c < HALL_END; c++) {
        if (!((c < this.maze.cols && isOpen(this.maze, c, r)) || hallOpen(f, c, r))) continue;
        // An old footway beside the rails is a way through too, but never the way she is sent.
        const footway = c < this.maze.cols && this.maze.kind[r * this.maze.cols + c] === DRIFT ? 1 : 0;
        for (let z = 0; z < 3; z++) {
          const i = index(c * 3, r * 3 + z);
          cost.fill(-1, i, i + 3);
          side.fill(footway, i, i + 3);
        }
      }
    for (const b of [...work.machines, ...work.gates.slice(opened), ...work.beams]) {
      if (
        b === work.opening?.timber ||
        b === work.opening?.collapse ||
        // A fall across the rails is crawled under: the way on goes through it.
        work.crawls?.some((fall) => fall === b) ||
        (b.y1 === b.y0 && !work.beams.some((beam) => beam === b))
      )
        continue;
      const x = (b.ax ? b.ha : b.hb) + 0.32,
        z = (b.ax ? b.hb : b.ha) + 0.32;
      for (let d = Math.ceil(b.d - z - 0.5); d <= b.d + z - 0.5; d++)
        for (let s = Math.ceil(b.s - x - 0.5); s <= b.s + x - 0.5; s++) cost[index(s, d)] = -2;
    }
    if (cost[goal] !== -1) return;
    let tail = 1;
    this.queue[0] = goal;
    cost[goal] = 0;
    for (let n = 0; n < tail; n++) {
      const i = this.queue[n]!;
      for (const step of directions) {
        const j = i + step;
        if (cost[j] !== -1 || side[j] || Math.abs((j % width) - (i % width)) > 1) continue;
        cost[j] = cost[i]! + 1;
        this.queue[tail++] = j;
      }
    }
    // Whatever the rails and their rooms did not reach (a footway, a side working, a chamber off one) is measured from
    // where it meets them, so a player standing in one is led out by its shorter end.
    let rest = 0;
    for (let i = 0; i < cost.length; i++) if (cost[i] === -1) this.queue[rest++] = i;
    for (let changed = true; changed; ) {
      changed = false;
      for (let n = 0; n < rest; n++) {
        const i = this.queue[n]!;
        for (const step of directions) {
          const from = cost[i + step]!;
          if (from < 0 || (cost[i]! >= 0 && cost[i]! <= from + 1) || Math.abs(((i + step) % width) - (i % width)) > 1) continue;
          cost[i] = from + 1;
          changed = true;
        }
      }
    }
  }
  /** Whether the planned way on reaches this place: open floor, clear of machinery, this side of a shut gate. */
  reaches(s: number, d: number): boolean {
    return this.distance[index(s, d)]! >= 0;
  }
  /** Whether the straight line between two places lies on open floor the whole way: every metre square it crosses. */
  private clear(from: Spot, to: Spot): boolean {
    // From the rails the line may not cut through a footway: the marker keeps her to the rails she is told to follow.
    const strict = !this.side[index(from.s, from.d)];
    const x = to.s - from.s,
      z = to.d - from.d;
    let col = Math.floor(from.s),
      row = Math.floor(from.d);
    const lastCol = Math.floor(to.s),
      lastRow = Math.floor(to.d);
    const stepX = x > 0 ? 1 : -1,
      stepZ = z > 0 ? 1 : -1;
    // How far along the line, as a share of it, the next crossing into another column or row lies.
    let nextX = x ? (col + (x > 0 ? 1 : 0) - from.s) / x : Infinity,
      nextZ = z ? (row + (z > 0 ? 1 : 0) - from.d) / z : Infinity;
    for (let n = Math.abs(lastCol - col) + Math.abs(lastRow - row); n > 0; n--) {
      if (Math.abs(nextX - nextZ) < 1e-9 && n > 1) {
        // Through the corner where four squares meet: on to the one across it, whichever way the rounding falls.
        col += stepX;
        row += stepZ;
        nextX += 1 / Math.abs(x);
        nextZ += 1 / Math.abs(z);
        n--;
      } else if (nextX < nextZ) {
        col += stepX;
        nextX += 1 / Math.abs(x);
      } else {
        row += stepZ;
        nextZ += 1 / Math.abs(z);
      }
      const i = row * width + col;
      if (!(this.distance[i]! >= 0) || (strict && this.side[i])) return false;
    }
    return true;
  }
  /**
   * The marker for a player standing here. It is held where it was last put (`keep`) until she is nearly at it, has gone
   * past it or can no longer walk straight to it: a marker that crept ahead with every step read as noise.
   */
  next(s: number, d: number, keep = true) {
    let at = index(s, d);
    const cost = this.distance;
    if (!(cost[at]! >= 0)) {
      // The player can be against a wall or using an optional crawl shortcut.
      let best = Infinity;
      for (let z = -2; z <= 2; z++)
        for (let x = -2; x <= 2; x++) {
          const i = index(s + x, d + z);
          if (!(cost[i]! >= 0)) continue;
          const score = (x * x + z * z) * 10 + cost[i]!;
          if (score < best) {
            best = score;
            at = i;
          }
        }
      if (!Number.isFinite(best)) return;
    }
    const metres = cost[at]!;
    // Mark the place she can walk straight to that leaves the least way to go. The next step of the way alone is often a
    // sidestep toward a wall, which points a player across the passage and not along it.
    const here = index(s, d) === at ? { s, d } : point(at);
    const held = this.mark;
    // Still ahead of her, give or take the few squares a straight line gains on the squared way the plan counts.
    if (keep && held >= 0 && cost[held]! >= 0 && cost[held]! <= metres + 3) {
      const p = point(held);
      if ((held === this.goal || (p.s - here.s) ** 2 + (p.d - here.d) ** 2 > ARRIVED * ARRIVED) && this.clear(here, p))
        return { ...p, metres, final: held === this.goal };
    }
    let least = metres,
      nearest = 0;
    const row = Math.floor(at / width),
      col = at % width;
    for (let z = Math.max(0, row - REACH); z <= Math.min(height - 1, row + REACH); z++)
      for (let x = Math.max(0, col - REACH); x <= Math.min(width - 1, col + REACH); x++) {
        const i = z * width + x,
          left = cost[i]!;
        if (left < 0 || left > least) continue;
        const span = (x + 0.5 - here.s) ** 2 + (z + 0.5 - here.d) ** 2;
        if (span > REACH * REACH || (left === least && span >= nearest) || !this.clear(here, point(i))) continue;
        least = left;
        nearest = span;
        at = i;
      }
    if (keep) this.mark = at;
    return { ...point(at), metres, final: at === this.goal };
  }
}
