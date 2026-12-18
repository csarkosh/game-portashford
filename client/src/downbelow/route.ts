import { hallOpen, HALL_END } from "../sim/forest/finale.js";
import { isOpen, MAZE_COLS, MAZE_ROWS, type MineMaze } from "../sim/forest/mineMaze.js";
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
export class MineRoute {
  private distance = new Int16Array(width * height);
  private queue = new Int32Array(width * height);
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
    const cost = this.distance;
    cost.fill(-2);
    for (let r = 0; r < MAZE_ROWS; r++)
      for (let c = 0; c < HALL_END; c++) {
        if (!(c < MAZE_COLS ? isOpen(this.maze, c, r) : hallOpen(f, c, r))) continue;
        for (let z = 0; z < 3; z++) {
          const i = index(c * 3, r * 3 + z);
          cost.fill(-1, i, i + 3);
        }
      }
    for (const b of [...work.machines, ...work.gates.slice(opened), ...work.beams]) {
      if (
        b === work.opening?.timber ||
        b === work.opening?.collapse ||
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
        if (cost[j] !== -1 || Math.abs((j % width) - (i % width)) > 1) continue;
        cost[j] = cost[i]! + 1;
        this.queue[tail++] = j;
      }
    }
  }
  next(s: number, d: number) {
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
    let direction = 0;
    for (let n = 0; n < 14 && at !== this.goal; n++) {
      const step =
        direction && cost[at + direction] === cost[at]! - 1
          ? direction
          : directions.find((k) => cost[at + k] === cost[at]! - 1);
      if (!step || (direction && direction !== step && n >= 2)) break;
      direction = step;
      at += step;
    }
    return { ...point(at), metres, final: at === this.goal };
  }
}
