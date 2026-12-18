/** The four workings share one grade table with the rock, rails and movement.
 * A landing wraps the turn onto the next incline. The seams between bands
 * fall in solid rock except at that landing, where both heights agree. */
import { buildHall, HALL_END, type Finale } from "./finale.js";
import { excavate, type Hunt } from "./hunt.js";
import { CHAMBER, CAVED, DRIFT, HAULAGE, MAZE_CELL, MAZE_COLS, MAZE_ROWS, MOUTH_COL, type MineMaze, type MineChamber } from "./mineMaze.js";
import { hashSeed, next, seededRng } from "../town/rng.js";
import type { Surface, Block } from "../inside/design.js";

export type Landing = { s: number; d: number; y: number; dir: number; index: number };
export type StopBlock = { s: number; d: number; ax: number; ad: number; ha: number; hb: number; y0: number; y1: number };
export type Vault = { hunt?: Hunt; s: number; y: number; d: number; dir: number; style: "curtain" | "rift" | "columns" | "lake" | "teeth"; lift: number };
// Guard lamps and cover share the room frame with the visual mesh. The
// three stations are ordered by room, then by the index in the director.
export const GUARD_OFFSETS = [0, -2.55, 2.65] as const;
export type GuardPost = { s: number; d: number; y: number };
export type OreStack = { cart?: boolean; s: number; d: number; ha: number; hb: number; height: number };
export type Outcrop = { s: number; d: number; radius: number; height: number };
export const RIFT_HALF = 4.5;
export const RIFT_END = 6;
export const DECK_HALF = 1.18;
export const LAKE_LEDGE = 1.5;

export function overWater(work: Descent, s: number, d: number): boolean {
  const bridge=work.finale?.bridge;
  if(bridge && Math.abs(s-bridge.s)<1.5 && Math.abs(d-bridge.d)<1.5) return true;
  if (work.finale && s>=120) for(const p of work.finale.pits) if(Math.abs(s-p.s)<1.5 && Math.abs(d-p.d)<1.5) return true;
  for (const v of work.vaults) {
    if (Math.abs(s - v.s) >= RIFT_HALF) continue;
    const z = d - v.d;
    if (v.hunt?.theme==="split" && Math.abs(z)<1.5 && Math.abs(s-v.s)<1.5) return true;
    if ((v.style === "rift" && Math.abs(z) < RIFT_END) || (v.style === "lake" && z > LAKE_LEDGE && z < RIFT_END)) return true;
  }
  return false;
}

export type Descent = {
  finale?: Finale;
  opening?: { timber: StopBlock; collapse: StopBlock; bin: OreStack };
  posts: GuardPost[];
  stacks: OreStack[];
  beams: StopBlock[];
  vaults: Vault[];
  outcrops: Outcrop[];
  floors: Surface[];
  landings: Landing[];
  gates: StopBlock[];
  machines: Block[];
  spurs: Landing[];
};
const { floor, min, max } = Math;
const mid = (n: number): number => (n + 0.5) * MAZE_CELL;

export function grade(work: Descent, s: number, d: number): number {
  for (let i = 0; i < work.floors.length; i++) {
    const f = work.floors[i]!;
    if (d <= f.d1 && s <= f.s1 && s >= f.s0) return f.kind === "floor" ? f.y : f.y0 + ((f.y1 - f.y0) * (s - f.s0)) / (f.s1 - f.s0);
  }
  return 0;
}

export function descentMaze(seed: number, hash: number, layout = 0, expanded = false): MineMaze {
  const salt = hashSeed(hashSeed(seed, hash), 0x73686166);
  // The standalone encounters use the shared run seed. Keep the mine, rail grade,
  // gates and evidence locations stable for both parts of the case.
  const rooms = seededRng(hashSeed(salt, layout));
  const kind = new Uint8Array(MAZE_COLS * MAZE_ROWS);
  const depth = new Int16Array(kind.length).fill(-1);
  const haulage: number[] = [];
  const chambers: MineChamber[] = [];
  const work: Descent = { posts: [], stacks: [], beams: [], vaults: [], outcrops: [], floors: [], landings: [], gates: [], machines: [], spurs: [] };
  const idx = (x: number, z: number): number => x + z * MAZE_COLS;
  let c = MOUTH_COL,
    r = 0;
  const lay = (): void => {
    const i = idx(c, r);
    depth[i] = haulage.length;
    kind[i] = HAULAGE;
    haulage.push(i);
  };
  const chamber = (x: number, z: number, n: number): void => {
    chambers.push({ c0: x - 1, c1: x + 1, r0: z - 1, r1: z + 1, depth: n });
    for (let j = z - 1; j <= z + 1; j++)
      for (let i = x - 1; i <= x + 1; i++) {
        kind[idx(i, j)] = CHAMBER;
        if (depth[idx(i, j)] === -1) depth[idx(i, j)] = n;
      }
  };
  lay();
  let y = 0,
    d0 = 0;
  const west = 4 + (salt & 3);
  const east = 35 - ((salt >>> 2) & 3);
  const width = MAZE_CELL * (expanded ? HALL_END : MAZE_COLS);
  for (let level = 0; level < 4; level++) {
    const row = 5 + 9 * level + ((salt >>> 4) & 1);
    const dir = level % 2 === 0 ? -1 : 1;
    const end = level === 3 ? 37 : dir < 0 ? west : east;
    const from = c;
    const d1 = level === 3 ? MAZE_ROWS * MAZE_CELL : mid(row) + ((salt >>> 9) & 1 ? 14 : 13);
    const bottom = y - (level === 0 ? 6 : 10);
    const left = mid(min(from, end)) + 6,
      right = mid(max(from, end)) - 6;
    const y0 = dir < 0 ? bottom : y,
      y1 = dir < 0 ? y : bottom;
    work.floors.push(
      { kind: "floor", s0: 0, s1: left, d0, d1, y: y0 },
      { kind: "ramp", along: "s", s0: left, s1: right, d0, d1, y0, y1 },
      { kind: "floor", s0: right, s1: width, d0, d1, y: y1 },
    );
    d0 = d1;
    y = bottom;
    while (r < row) {
      r++;
      lay();
    }
    const start = haulage.length - 1;
    while (c !== end) {
      c += dir;
      lay();
    }
    const n = haulage.length - 1;
    chamber(c, r, n);
    const s = mid(c),
      d = mid(r);
    work.landings.push({ s, d, y, dir, index: n });
    if (level < 3) work.gates.push({ s, d: d + 6, ax: 1, ad: 0, ha: 1.51, hb: 0.19, y0: y - 0.5, y1: y + 3 });
    // The winch, pump, breaker and cage flank the end of the track.
    work.machines.push({ s: s + dir * 2.7 + (expanded && level===3 ? 72 : 0), d, ax: 1, ad: 0, ha: 0.86, hb: level === 3 ? 1.52 : 1.1, y0: y - 0.3, y1: y + 2.8 });
    // Side workings vary with the seed. A short blind drift ends in loose rock.
    const side = (salt >>> 9) & 1 ? 1 : -1;
    const branch = expanded && level === 2 ? from-18 : expanded && level === 3 ? from+9 : level === 3 ? from + 11 : from + dir * (floor(Math.abs(end - from) / 2) + ((salt >>> (13 + level)) & 1));
    const at = start + Math.abs(branch - from);
    for (let j = 1; j <= 3; j++) {
      kind[idx(branch, r + side * j)] = DRIFT;
      depth[idx(branch, r + side * j)] = at + j;
    }
    chamber(branch, r + side * 3, at + 3);
    work.spurs.push({ s: mid(branch), d: mid(r + side * 3), y: grade(work, mid(branch), mid(r + side * 3)), dir: side, index: at });
    if (level === 0) {
      // A fenced winze. Its collar, and not a walkable invisible lid, stops the player.
      const b = work.spurs[0]!;
      work.machines.push({ s: b.s, d: b.d, ax: 1, ad: 0, ha: 1.62, hb: 1.62, y0: b.y - 2, y1: b.y + 2.5 });
    }
    // Stay inside the same grade band, clear of switches, spurs and gates.
    // The natural openings never replace the haulage cells used by the lamps.
    const hollow = (x: number, style: Vault["style"], lift: number): void => {
      const center = mid(x);
      const guarded = style === "columns" || style === "teeth";
      const flank = next(rooms) < 0.5 ? 1 : -1;
      const pocket = next(rooms) < 0.5 ? -1 : 1;
      const height = guarded ? lift * (0.8 + 0.47 * next(rooms)) : lift;
      work.vaults.push({ s: center, d, y: grade(work, center, d), dir, style, lift: height });
      if (guarded && expanded) {
        const vault = work.vaults[work.vaults.length-1]!;
        vault.hunt = excavate(work,vault,rooms,kind,depth,grade);
        return;
      }
      for (let a = -2; a <= 2; a++) {
        const extent = guarded ? (a === pocket || a === 0 ? 3 : 2) : style === "rift" ? (Math.abs(a) === 2 ? 1 : 2) : 3 - Math.abs(a);
        for (let k = -extent; k <= extent; k++) {
          if (!k || (style === "curtain" && k * side > 0)) continue;
          const cell = idx(x + a, row + k);
          if (kind[cell] !== 0) continue;
          kind[cell] = CHAMBER;
          depth[cell] = start + Math.abs(x + a - from) + Math.abs(k);
        }
      }
      const block = (s: number, d: number, ha: number, hb: number): void => {
        const h = grade(work, s, d);
        work.machines.push({ s, d, ha, hb, ax: 1, ad: 0, y0: h - 2, y1: h + 3 });
      };
      const fang = (a: number, k: number, radius: number, height: number): void => {
        const s = center + dir * a,
          z = d + k * side;
        work.outcrops.push({ s, d: z, radius, height });
        block(s, z, radius * 0.86, radius * 0.86);
      };
      if (guarded) {
        // A clear spine for the rails and all three real lamp anchors.
        // Each half of each flank has its own cover and sight line.
        for (const offset of GUARD_OFFSETS) {
          const s = center + dir * (offset + (next(rooms) - 0.5) * 1.22);
          const z = d + (next(rooms) - 0.5) * 0.92;
          work.posts.push({ s, d: z, y: grade(work, s, z) });
        }
        const high = next(rooms) < 0.5 ? -1 : 1;
        // Some abandoned bays have collapsed. Replace the tall stack on
        // that side with a rock buttress, retaining a low bin at each end.
        const caveIn = hashSeed(layout, level + salt) & 3;
        for (const end of [-1, 1]) {
          for (const lane of [-1, 1]) {
            const s = center + dir * end * (4.44 + next(rooms) * 0.68);
            const z = d + lane * flank * (1.97 + next(rooms) * 0.58);
            const ha = 0.41 + next(rooms) * 0.14;
            const hb = 0.77 + next(rooms) * 0.24;
            const height = (lane * end === high ? 2.14 : 1.55) + next(rooms) * 0.11;
            if (height > 2 && (caveIn & (end < 0 ? 1 : 2))) {
              fang(end * 4.91, lane * flank * side * 2.35, 0.99, style === "columns" ? 0 : 3.8);
              continue;
            }
            work.stacks.push({ s, d: z, ha, hb, height });
            block(s, z, ha, hb);
          }
        }
        // The collapsed roof can lie on either side and in either half.
        // Its uprights, header and the mesh all use the very same origins.
        const beam = center + dir * (next(rooms) * 2.7 - 1.35);
        const z = d + flank * (4.33 + next(rooms) * 0.38);
        const h = grade(work, beam, z);
        work.beams.push({ s: beam, d: z, ax: 1, ad: 0, ha: 0.87, hb: 2.03, y0: h - 1, y1: h + 2 });
        for (const sign of [-1, 1]) block(beam, z + sign * 1.93, 0.91, 0.11);

        // The other path bends inward around a rockfall, then back behind
        // cover. Choose the pinch independently of the roof collapse.
        const pinch = (next(rooms) * 3 | 0) - 1;
        const column = (): number => next(rooms) < (style === "columns" ? 0.78 : 0.24) ? 0 : 2.65 + 1.92 * next(rooms);
        for (let j = -1; j <= 1; j++) {
          const a = j * 2.8 + (next(rooms) - 0.5) * 0.24;
          const outer = j === pinch;
          const k = outer ? 6.06 : 2.74 + 0.8 * next(rooms);
          fang(a, -flank * side * k, 0.78 + next(rooms) * 0.36, column());
          // A split column shelters the narrowest part of the dogleg.
          if (outer) fang(a, -flank * side * 2.57, 1.09, 0);
        }
        // Leave extra clearance beside the crawl entrance and its exit.
        for (const end of [-1, 1]) {
          const a = end * 2.86;
          if (Math.abs(center + dir * a - beam) < 2.12) continue;
          fang(a, flank * side * (2.57 + 0.86 * next(rooms)), 0.74 + next(rooms) * 0.29, column());
        }
      } else if (style === "rift" || style === "lake") {
        for (const sign of [-1, 1]) {
          if (style === "lake" && sign < 0) continue;
          const edge = style === "rift" ? DECK_HALF : LAKE_LEDGE;
          block(center, d + (sign * (RIFT_END + edge)) / 2, RIFT_HALF, (RIFT_END - edge) / 2);
        }
      } else if (style === "curtain") {
        fang(-1.6, -3.5, 1.07, 2.2);
        fang(1.1, -5.1, 0.83, 3.7);
      }
    };
    if (level === 0) hollow(from + dir * 4, "curtain", 4.5);
    if (level === 1) hollow(from + dir * 6, "rift", 7.7);
    if (level === 2) hollow(from + dir * (expanded ? 9 : 6), "columns", 10);
    if (level === 3) {
      hollow(from + dir * 6, "lake", 3.8);
      hollow(end - (expanded ? 15 : 13), "teeth", 5.4);
      if (expanded) {
        kind[idx(39,r)]=CHAMBER;
        depth[idx(39,r)]=n+2;
        work.landings[3]!.s+=72;
        work.landings[3]!.index+=24;
        work.finale=buildHall(work,hashSeed(salt^0x4173656e,layout));
      } else {
      // A flared ore hall beyond the second watch. Both routes flank
      // the rails. The narrow throat stops the hall bypassing the guard.
      for (let back = -1; back <= 9; back++) {
        const span = back < 1 || back > 7 ? 1 : back === 1 || back === 7 ? 2 : 3;
        for (let across = -span; across <= span; across++) {
          const cell = idx(end - back, r + across);
          kind[cell] = CHAMBER;
          depth[cell] = n - max(0, back);
        }
      }
      // Surviving piers along either edge of the high span.
      for (const back of [8, 16, 21]) {
        for (const sign of [-1, 1]) {
          const x = s - back, z = d + sign * (back === 21 ? 4.9 : 6.4);
          const radius = back === 16 ? 1.23 : 0.86;
          const h = grade(work, x, z);
          work.outcrops.push({ s: x, d: z, radius, height: 0 });
          work.machines.push({ s: x, d: z, ax: 1, ad: 0, ha: radius * .86, hb: radius * .86, y0: h - 1, y1: h + 10 });
        }
      }
      }
    }
    const stop = expanded && level === 3 ? from + 3 : branch + dir * (level === 3 ? 2 : 4);
    for (let j = 1; j <= 3; j++) {
      kind[idx(stop, r - side * j)] = j === 3 ? CAVED : DRIFT;
      depth[idx(stop, r - side * j)] = at + Math.abs(stop - branch) + j;
    }
  }
  if (expanded) {
    const bend = work.vaults[0]!;
    const header = (s: number, d: number, ax: number): StopBlock => {
      const y = grade(work,s,d);
      return { s,d,ax,ad:1-ax,ha:.65,hb:1.62,y0:y-1,y1:y+2 };
    };
    const timber = header(mid(MOUTH_COL),12,0);
    const collapse = header(mid(MOUTH_COL)-4.5,bend.d,1);
    // Cover the rail on the closed side, leaving the wider cavern flank open.
    const bin = { s:bend.s,d:bend.d+.67*work.spurs[0]!.dir,ha:.62,hb:.87,height:1.52 };
    work.stacks.push(bin);
    work.machines.push(timber,collapse,{...bin,ax:1,ad:0,y0:bend.y-1,y1:bend.y+bin.height});
    work.opening={timber,collapse,bin};
  }
  let open = 0;
  for (let i = 0; i < kind.length; i++) if (kind[i] !== 0 && kind[i] !== CAVED) open++;
  return { kind, depth, chambers, deepest: { c, r }, haulage, open, legs: 8, drifts: 8, attempt: 0, descent: work };
}
