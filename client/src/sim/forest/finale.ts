import type { Descent, StopBlock } from "./descent.js";
import type { Spot } from "./hunt.js";
import { next, seededRng } from "../town/rng.js";
import { MAZE_COLS, MAZE_ROWS } from "./mineMaze.js";

// A separate grid keeps all the case's authored rail indices stable.
export const HALL_END = MAZE_COLS + 25;
export const HALL_WIDTH = HALL_END - MAZE_COLS;
export const hallIndex = (s: number, d: number) => Math.floor(s / 3) - MAZE_COLS + HALL_WIDTH * Math.floor(d / 3);
export const hallS = (i: number) => ((i % HALL_WIDTH) + MAZE_COLS) * 3 + 1.5;
export const hallD = (i: number) => Math.floor(i / HALL_WIDTH) * 3 + 1.5;
export type Finale = {
  theme: "flood" | "trestle" | "crusher" | "cathedral" | "foundry";
  cells: Uint8Array;
  walkable: Uint8Array;
  lift: Spot;
  routes: Spot[][];
  wet: Spot[];
  pits: Spot[];
  lamps: Spot[];
  gear: Spot;
  bell: Spot;
  vent: Spot;
  brake: Spot;
  shutter: StopBlock;
  cart: StopBlock;
  gate: StopBlock;
  seal: StopBlock;
  bridge?: StopBlock;
  crawl: StopBlock;
  cover: StopBlock[];
  // Reused for breadth-first search only at the trough of a flicker.
  queue: Int16Array;
  cost: Int16Array;
};
export function hallOpen(f: Finale | undefined, c: number, r: number) {
  return !!f && c >= MAZE_COLS && c < HALL_END && f.cells[c - MAZE_COLS + HALL_WIDTH * r] === 1;
}

export function buildHall(work: Descent, seed: number): Finale {
  const rng = seededRng(seed);
  const pick = (n: number) => Math.floor(next(rng) * n);
  const theme = (["flood", "trestle", "crusher", "cathedral", "foundry"] as const)[pick(5)]!;
  const q = work.landings[3]!;
  const sign = pick(2) ? 1 : -1,
    start = 2 + pick(2),
    a = 8 + pick(2),
    b = 14 + pick(2);
  const cells = new Uint8Array(HALL_WIDTH * MAZE_ROWS);
  const point = (x: number, z: number) => ({ s: 121.5 + x * 3, d: q.d + z * 3 * sign });
  const open = (x: number, z: number) => {
    const p = point(x, z);
    cells[hallIndex(p.s, p.d)] = 1;
    return p;
  };
  const rect = (p: Spot, ha: number, hb: number, h: number): StopBlock => {
    const block = { ...p, ax: 1, ad: 0, ha, hb, y0: q.y - 1, y1: q.y + h };
    work.machines.push(block);
    return block;
  };
  const routes: Spot[][] = [],
    wet: Spot[] = [],
    pits: Spot[] = [],
    lamps: Spot[] = [],
    cover: StopBlock[] = [];
  const gear = point(start, 0);
  gear.d += 0.86 * sign;
  for (let x = 0; x <= 23; x++) {
    open(x, 0);
    if ((x >= start - 1 && x <= start + 1) || x >= 20) {
      open(x, 1);
      open(x, -1);
    }
  }
  const cuts = [start, a, b, 20];
  // Two independent, continuous banks. Each sector has a different offset
  // and bend. The crosscuts join them before and after every obstruction.
  for (const bank of [1, -1]) {
    const path: Spot[] = [];
    for (let k = 0; k < 3; k++) {
      const lo = cuts[k]!,
        hi = cuts[k + 1]!;
      const bend = lo + 2 + pick(hi - lo - 3);
      const wide = theme === "cathedral" || theme === "flood";
      const depth = theme === "trestle" ? 2 : 2 + pick(wide ? 2 : 3);
      const rise = depth === 4 ? -1 : 1;
      for (let x = lo; x <= hi; x++) {
        const z = depth + (x >= bend ? rise : 0);
        if (x === lo || x === hi) for (let j = 0; j <= z; j++) open(x, j * bank);
        if (x === bend) open(x, depth * bank);
        if (wide || x === bend + 1) open(x, (z - 1) * bank);
        if (theme === "cathedral") for (let j = 1; j < z; j++) open(x, j * bank);
        if (x === lo && k === 0) for (let j = 1; j < z; j++) path.push(point(x, j * bank));
        if (x === bend) path.push(point(x, depth * bank));
        const p = open(x, z * bank);
        path.push(p);
        if (x === hi && k === 2) for (let j = z - 1; j > 0; j--) path.push(point(x, j * bank));
        if (bank === 1 && (theme === "flood" || x === bend || x === bend + 1)) wet.push(p);
        if (x === bend || x === lo) lamps.push(p);
      }
      const island = open(lo + 2, bank);
      if (theme === "trestle") {
        pits.push(island);
        rect(island, 1.5, 1.5, 1);
      } else if (theme === "cathedral" || (bank < 0 && theme !== "foundry")) {
        work.outcrops.push({ ...island, radius: 1.24, height: 0 });
        cover.push(rect(island, 1.05, 1.05, 12));
      } else {
        const h = 1.26 + pick(3) * 0.39;
        work.stacks.push({ ...island, ha: 1.26, hb: 0.92, height: h, cart: theme === "foundry" });
        cover.push(rect(island, 1.26, 0.92, h));
      }
    }
    routes.push(path);
  }
  for (const x of [start, a, b, 20, 22]) lamps.push(point(x, 0));
  // The low car leaves a sightline to the brass pin. On pickup the car
  // rolls clear, opening the first rail shortcut under the hoist.
  const cart = rect(point(start + 3, 0), 0.91, 1.51, 0.76);
  const shutter = rect(point(a + 2, 0), 0.32, 1.51, 0.72);
  const gate = rect(point(a + 4, 0), 0.16, 1.5, 0);
  gate.y1 = gate.y0;
  const seal = rect(point(0, 0), 0.15, 1.51, 0);
  seal.y1 = seal.y0;
  const bridge = theme === "trestle" ? rect(point(a + 1, -2), 1.5, 1.5, 0) : undefined;
  if (bridge) bridge.y1 = bridge.y0;
  const crawl = { ...point(b + 3, 0), ax: 1, ad: 0, ha: 0.87, hb: 2.03, y0: q.y - 1, y1: q.y + 2 };
  work.beams.push(crawl);
  const bell = point(start + 1, -1),
    vent = point(a, 1),
    brake = point(a + 4, 0);
  brake.d -= sign * 1.13;
  brake.s += 1;
  // Cache the static graph. Swinging gates and the trestle change just
  // four entries when the machinery moves.
  const walkable = cells.slice();
  for (const p of [...pits, ...cover, crawl, seal]) walkable[hallIndex(p.s, p.d)] = 0;
  return {
    lift: q,
    walkable,
    theme,
    cells,
    gear,
    wet,
    pits,
    cover,
    routes,
    lamps,
    cart,
    shutter,
    gate,
    seal,
    ...(bridge ? { bridge } : {}),
    crawl,
    bell,
    vent,
    brake,
    queue: new Int16Array(cells.length),
    cost: new Int16Array(cells.length),
  };
}
