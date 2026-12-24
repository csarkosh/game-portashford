/** The four workings share one grade table with the rock, rails and movement.
 * A landing wraps the turn onto the next incline. The seams between bands
 * fall in solid rock except at that landing, where both heights agree. */
import { buildHall, HALL_END, type Finale } from "./finale.js";
import { growLevel, type Opening } from "./course.js";
import { excavate, type Hunt } from "./hunt.js";
import { CHAMBER, CAVED, DRIFT, HAULAGE, MAZE_CELL, MAZE_COLS, MAZE_ROWS, MOUTH_COL, WIDE_COLS, type MineMaze, type MineChamber } from "./mineMaze.js";
import { hashSeed, next, seededRng } from "../town/rng.js";
import type { Surface, Block } from "../inside/design.js";

export type Landing = { s: number; d: number; y: number; dir: number; index: number };
export type StopBlock = { s: number; d: number; ax: number; ad: number; ha: number; hb: number; y0: number; y1: number };
/** `reach`: how far along the rails the room's roof stands up, where it is more than a room's own: one that opens into the room beside it. */
export type Vault = { hunt?: Hunt; s: number; y: number; d: number; dir: number; style: Opening | "columns" | "teeth"; lift: number; reach?: number };
// Guard lamps and cover share the room frame with the visual mesh. The
// three stations are ordered by room, then by the index in the director.
export const GUARD_OFFSETS = [0, -2.55, 2.65] as const;
export type GuardPost = { s: number; d: number; y: number; intermediate?: boolean };
/** `truck`: a tall-sided car standing on the track, where a bin would otherwise be bolted to the floor. */
export type OreStack = { cart?: boolean; truck?: boolean; s: number; d: number; ha: number; hb: number; height: number };
/** `fall`: not a growth of the cave but a heap of roof come down, which may lie across the track. */
export type Outcrop = { s: number; d: number; radius: number; height: number; fall?: boolean };
/** What the miners left standing on the floor, against a wall: its long side runs along `(ax, ad)` for `ha` either way and it stands `hb` either way out from its middle. Each is solid. */
export type Relic = { kind: "crates" | "timber" | "bench" | "kegs" | "barrow" | "car" | "rails"; s: number; d: number; ax: number; ad: number; ha: number; hb: number; height: number };
const RELICS: readonly [Relic["kind"], number, number, number][] = [
  ["crates", 0.75, 0.45, 1.05],
  ["timber", 1.4, 0.45, 0.7],
  ["bench", 0.95, 0.4, 0.9],
  ["kegs", 0.55, 0.35, 0.75],
  ["barrow", 0.75, 0.35, 0.65],
  ["car", 0.95, 0.5, 1.15],
  ["rails", 1.6, 0.3, 0.3],
];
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
  /** The way in, which teaches the controls: a low timber, a fall of rock to crawl under and a car to hide behind; `dir` is the way the first level runs along s from the mouth (-1 or 1). */
  opening?: { timber: StopBlock; collapse: StopBlock; bin: OreStack; dir: number };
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
  /** The standalone's mine only: each cell's place along the rails, or -1. Its rails wander, so the way along them is read from here. */
  rail?: Int16Array;
  /** The standalone's mine only: stretches of raw fissure the rails thread, where the roof stands tall and no timber was ever set. */
  fissures?: Fissure[];
  /** The standalone's mine only: the falls of roof across the rails. Each is also one of `beams`, so it is crawled under as those are. */
  crawls?: StopBlock[];
  dips?: Dip[];
  /** The standalone's mine only: what the miners left in the side workings and galleries. Each has a block among `machines`. */
  relics?: Relic[];
};
export type Fissure = { s0: number; s1: number; d: number; lift: number };
/**
 * A sag in the rails that holds water. The floor sinks by `drop` between the four places along `s` (none at the first
 * and last, all of it between the middle two), across `d0` to `d1`; `level` is the still water's height, a little under
 * the lip at the downhill end.
 */
export type Dip = { s: [number, number, number, number]; d0: number; d1: number; drop: number; level: number };
/** How deep a dip's water stands over the floor at a place: 0 where it is dry. */
export function dipDepth(work: Descent, s: number, d: number): number {
  if (work.dips)
    for (let i = 0; i < work.dips.length; i++) {
      const p = work.dips[i]!;
      if (s > p.s[0] && s < p.s[3] && d >= p.d0 && d <= p.d1) return max(0, p.level - grade(work, s, d));
    }
  return 0;
}

/** Whether a place is in a raw fissure, where the miners set no timber. */
export function inFissure(work: Descent, s: number, d: number): boolean {
  if (work.fissures) for (const f of work.fissures) if (s > f.s0 && s < f.s1 && Math.abs(d - f.d) < 1.6) return true;
  return false;
}
const { floor, min, max } = Math;
const mid = (n: number): number => (n + 0.5) * MAZE_CELL;

export function grade(work: Descent, s: number, d: number): number {
  let y = 0;
  for (let i = 0; i < work.floors.length; i++) {
    const f = work.floors[i]!;
    if (d <= f.d1 && s <= f.s1 && s >= f.s0) {
      y = f.kind === "floor" ? f.y : f.y0 + ((f.y1 - f.y0) * (s - f.s0)) / (f.s1 - f.s0);
      break;
    }
  }
  if (work.dips)
    for (let i = 0; i < work.dips.length; i++) {
      const p = work.dips[i]!;
      if (s > p.s[0] && s < p.s[3] && d >= p.d0 && d <= p.d1)
        y -= p.drop * (s < p.s[1] ? (s - p.s[0]) / (p.s[1] - p.s[0]) : s > p.s[2] ? (p.s[3] - s) / (p.s[3] - p.s[2]) : 1);
    }
  return y;
}

export function descentMaze(seed: number, hash: number, layout = 0, expanded = false): MineMaze {
  const shared = hashSeed(hashSeed(seed, hash), 0x73686166);
  // The case's two visits share one mine: its rail grade, gates and evidence stay where
  // they were. The standalone is a new cavern every game, so its layout seeds everything.
  const salt = expanded ? hashSeed(shared, hashSeed(layout, 0x67726f77)) : shared;
  const rooms = seededRng(hashSeed(salt, layout));
  const grow = seededRng(hashSeed(salt, 0x636f7572));
  const draw = (n: number): number => floor(next(grow) * n);
  // The standalone's mine is wider than the case's: its upper levels may run out past the column the last hall starts at.
  const cols = expanded ? WIDE_COLS : MAZE_COLS;
  const kind = new Uint8Array(cols * MAZE_ROWS);
  const depth = new Int16Array(kind.length).fill(-1);
  const haulage: number[] = [];
  const chambers: MineChamber[] = [];
  const work: Descent = { posts: [], stacks: [], beams: [], vaults: [], outcrops: [], floors: [], landings: [], gates: [], machines: [], spurs: [] };
  const idx = (x: number, z: number): number => x + z * cols;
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
  // Where each level of the standalone ends, and so which way it runs. Three shapes, drawn per game:
  //  - switchbacks: every level doubles back under the one above, as the case's mine does;
  //  - a long gallery: the second level runs far out past the last hall's column, and the third all the way back;
  //  - the far side: the first level runs the other way from the mouth, and the second and third carry on one after the
  //    other the same way, with no turning back between them.
  // The second and third levels are never under 24 columns, for their grade and the hall, and the last starts within
  // seven columns of the wall and ends at column 37, for its own room, its hall and the last hall beyond it.
  let ends = [west, east, west, 37];
  if (expanded) {
    const shape = draw(20);
    let first: number, second: number;
    if (shape >= 13) {
      first = 52 + draw(8);
      second = 27 + draw(first - 50);
    } else {
      first = 3 + draw(5);
      second = shape >= 8 ? 44 + draw(16) : first + 24 + max(draw(17 - first), draw(17 - first));
    }
    ends = [first, second, 3 + draw(min(5, second - 26)), 37];
  } else {
    // The case's mine draws what it always drew, so that what follows in the stream is what it always was.
    const first = 3 + draw(5),
      second = first + 24 + max(draw(13 - first), draw(13 - first));
    draw(min(5, second - 26));
  }
  const wet: Opening[] = draw(2) ? ["rift", "lake"] : ["lake", "rift"];
  const mains: Opening[] = ["curtain", wet[0]!, "curtain", wet[1]!];
  const later: Vault[] = [];
  // Places against a wall where something may have been left: a point on the wall, the wall's direction and the way out from it.
  const walls: { s: number; d: number; ax: number; ad: number; os: number; od: number }[] = [];
  const width = MAZE_CELL * (expanded ? HALL_END : cols);
  for (let level = 0; level < 4; level++) {
    const row = 5 + 9 * level + ((salt >>> 4) & 1);
    const end = ends[level]!;
    const from = c;
    const dir = end > from ? 1 : -1;
    const side = (salt >>> 9) & 1 ? 1 : -1;
    // What else the level may hold: never a second of its own opening.
    const spare = (["curtain", "rift", "lake", "pillars", "pillars"] as Opening[]).filter((style) => level !== 1 && level !== 3 ? true : style !== mains[level]);
    for (let i = spare.length - 1; i > 0 && expanded; i--) {
      const j = draw(i + 1);
      const held = spare[i]!;
      spare[i] = spare[j]!;
      spare[j] = held;
    }
    const course = expanded ? growLevel(cols, level, from, end, side, grow, mains[level]!, spare) : undefined;
    // The rails' place along the way at a column.
    const rail = (x: number): number => (course ? depth[idx(x, row + course.off[x]!)]! : start + Math.abs(x - from));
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
      // A dogleg: along the level to the column, then across to the row the course asks for.
      const want = course ? row + course.off[c]! : r;
      while (r !== want) {
        r += want > r ? 1 : -1;
        lay();
      }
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
    const branch = course ? course.branch : level === 3 ? from + 11 : from + dir * (floor(Math.abs(end - from) / 2) + ((salt >>> (13 + level)) & 1));
    const at = rail(branch);
    const turn = course ? row + course.off[branch]! : r;
    for (let j = 1; j <= 3; j++) {
      kind[idx(branch, turn + side * j)] = DRIFT;
      depth[idx(branch, turn + side * j)] = at + j;
    }
    chamber(branch, turn + side * 3, at + 3);
    work.spurs.push({ s: mid(branch), d: mid(turn + side * 3), y: grade(work, mid(branch), mid(turn + side * 3)), dir: side, index: at });
    if (level === 0) {
      // A fenced winze. Its collar, and not a walkable invisible lid, stops the player.
      const b = work.spurs[0]!;
      work.machines.push({ s: b.s, d: b.d, ax: 1, ad: 0, ha: 1.62, hb: 1.62, y0: b.y - 2, y1: b.y + 2.5 });
    }
    // Stay inside the same grade band, clear of switches, spurs and gates.
    // The natural openings never replace the haulage cells used by the lamps.
    const hollow = (x: number, style: Vault["style"], lift: number, spare = false, wide = 0): void => {
      const center = mid(x);
      const local = course ? row + course.off[x]! : row;
      const d = mid(local);
      const guarded = style === "columns" || style === "teeth";
      const flank = next(rooms) < 0.5 ? 1 : -1;
      const pocket = next(rooms) < 0.5 ? -1 : 1;
      const height = guarded ? lift * (0.8 + 0.47 * next(rooms)) : lift;
      const vault: Vault = { s: center, d, y: grade(work, center, d), dir, style, lift: height };
      if (wide) vault.reach = 10.5;
      // The five rooms the story counts keep their places in the list. The rest follow them.
      (spare ? later : work.vaults).push(vault);
      if (guarded && expanded) {
        vault.hunt = excavate(cols,work,vault,rooms,kind,depth,grade);
        return;
      }
      for (let a = -2; a <= 2; a++) {
        // A room narrows to its mouths, but not to one it shares with the room beside it.
        const open = (a === -2 && (wide & 1) !== 0) || (a === 2 && (wide & 2) !== 0);
        const extent = guarded ? (a === pocket || a === 0 ? 3 : 2) : style === "rift" || style === "pillars" ? (Math.abs(a) === 2 && !open ? 1 : 2) : open ? 2 : 3 - Math.abs(a);
        for (let k = -extent; k <= extent; k++) {
          if (!k || (style === "curtain" && k * side > 0)) continue;
          // A room on a bend is cut off at the band's edge, which has one row more toward `side`.
          if ((local + k - row) * side < -3 || (local + k - row) * side > 4) continue;
          const cell = idx(x + a, local + k);
          if (kind[cell] !== 0) continue;
          kind[cell] = CHAMBER;
          depth[cell] = rail(x + a) + Math.abs(k);
        }
      }
      const block = (s: number, d: number, ha: number, hb: number): void => {
        const h = grade(work, s, d);
        work.machines.push({ s, d, ha, hb, ax: 1, ad: 0, y0: h - 2, y1: h + 3 });
      };
      const fang = (a: number, k: number, radius: number, height: number): void => {
        const s = center + dir * a,
          z = d + k * side;
        if (course && kind[idx(floor(s / MAZE_CELL), floor(z / MAZE_CELL))] === 0) return;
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
      } else if (style === "pillars") {
        // A forest of columns either side of the rails, which keep a clear way through.
        for (let a = -2; a <= 2; a++)
          for (const lane of [-1, 1]) {
            if (next(rooms) < 0.22) continue;
            const reach = Math.abs(a) === 2 ? 2.3 : 2.3 + 2.4 * next(rooms);
            fang(a * 2.6 + (next(rooms) - 0.5) * 1.3, lane * reach, 0.5 + 0.45 * next(rooms), next(rooms) < 0.6 ? 0 : 1.1 + 1.8 * next(rooms));
          }
      }
    };
    if (course) {
      if (level === 2) hollow(course.hall, "columns", 10);
      for (let i = 0; i < course.sites.length; i++) {
        const site = course.sites[i]!;
        hollow(site.x, site.style, site.lift, level === 2 || i > 0, site.wide ?? 0);
      }
      if (level === 3) hollow(course.hall, "teeth", 5.4);
      for (const reach of course.reaches) {
        if (reach.kind === "fissure") {
          (work.fissures = work.fissures ?? []).push({ s0: reach.x0 * MAZE_CELL, s1: (reach.x1 + 1) * MAZE_CELL, d: mid(row + reach.row), lift: reach.lift });
          continue;
        }
        // A gallery: the stretch worked out a row wider, with the rails along one wall.
        for (let x = reach.x0; x <= reach.x1; x++) {
          const cell = idx(x, row + reach.row + reach.toward);
          if (kind[cell] !== 0) continue;
          kind[cell] = CHAMBER;
          depth[cell] = rail(x) + 1;
          // Its far wall is where things were stood out of the way of the cars.
          if (kind[cell + reach.toward * cols] === 0) walls.push({ s: mid(x), d: mid(row + reach.row + reach.toward) + reach.toward * 1.5, ax: 1, ad: 0, os: 0, od: -reach.toward });
        }
      }
      if (course.crawl >= 0) {
        const s = mid(course.crawl),
          z = mid(row + course.off[course.crawl]!);
        const h = grade(work, s, z);
        const fall: StopBlock = { s, d: z, ax: 1, ad: 0, ha: 0.87, hb: 2.03, y0: h - 1, y1: h + 2 };
        work.beams.push(fall);
        (work.crawls = work.crawls ?? []).push(fall);
      }
      // A flooded dip: five cells of plain single track where the floor sags and the water has nowhere to go. It
      // sinks over two cells, runs with the incline for one and climbs out over one to a lip the water stands behind.
      if (course.dip >= 0) {
        const ramp = work.floors[work.floors.length - 2]!,
          r = row + course.off[course.dip]!;
        let plain = ramp.kind === "ramp";
        for (let j = -2; j <= 2; j++) {
          const cell = idx(course.dip + dir * j, r);
          if (kind[cell] !== HAULAGE || kind[cell - cols] !== 0 || kind[cell + cols] !== 0 || mid(course.dip + dir * j) < ramp.s0 + 3 || mid(course.dip + dir * j) > ramp.s1 - 3) plain = false;
        }
        if (plain && ramp.kind === "ramp") {
          const at = (j: number): number => mid(course.dip + dir * j);
          const slope = Math.abs(ramp.y1 - ramp.y0) / (ramp.s1 - ramp.s0);
          // Half a metre of water at the foot of the climb out, which is three metres long.
          const drop = 0.5 + 3 * slope;
          const lip = ramp.y0 + ((ramp.y1 - ramp.y0) * (at(2) - ramp.s0)) / (ramp.s1 - ramp.s0);
          (work.dips = work.dips ?? []).push({
            s: dir > 0 ? [at(-2), at(0), at(1), at(2)] : [at(2), at(1), at(0), at(-2)],
            d0: mid(r) - 3,
            d1: mid(r) + 3,
            drop,
            level: lip - 0.03,
          });
        }
      }
      // Old footways off the rails. Each joins them again at both ends.
      for (const l of course.loops) {
        const open = (x: number, k: number, as: number): void => {
          const cell = idx(x, row + k);
          if (kind[cell] !== 0) return;
          kind[cell] = as;
          depth[cell] = rail(x) + Math.abs(k - course.off[x]!);
        };
        if (!l.mirror) {
          for (let x = l.x0 + 1; x < l.x1; x++) open(x, l.row, DRIFT);
          continue;
        }
        const back = l.row > l.base ? -1 : 1;
        if (l.room >= 0) for (let a = -1; a <= 1; a++) for (let k = 0; k <= 1; k++) open(l.room + a, l.row + back * k, CHAMBER);
        for (let x = l.x0; x <= l.x1; x++) open(x, l.row, DRIFT);
        for (let k = l.row; k !== l.base; k += back) {
          open(l.x0, k, DRIFT);
          open(l.x1, k, DRIFT);
        }
      }
    } else {
      if (level === 0) hollow(from + dir * 4, "curtain", 4.5);
      if (level === 1) hollow(from + dir * 6, "rift", 7.7);
      if (level === 2) hollow(from + dir * 6, "columns", 10);
    }
    if (level === 3) {
      if (!course) {
        hollow(from + dir * 6, "lake", 3.8);
        hollow(end - 13, "teeth", 5.4);
      }
      if (expanded) {
        kind[idx(MAZE_COLS - 1,r)]=CHAMBER;
        depth[idx(MAZE_COLS - 1,r)]=n+2;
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
    const stop = course ? course.stop : branch + dir * (level === 3 ? 2 : 4);
    const away = course ? course.stopSide : -side;
    const stub = course ? row + course.off[stop]! : r;
    for (let j = 1; j <= 3; j++) {
      kind[idx(stop, stub + away * j)] = j === 3 ? CAVED : DRIFT;
      depth[idx(stop, stub + away * j)] = (course ? rail(stop) : at + Math.abs(stop - branch)) + j;
    }
  }
  work.vaults.push(...later);
  if (expanded) {
    const bend = work.vaults[0]!;
    const header = (s: number, d: number, ax: number): StopBlock => {
      const y = grade(work,s,d);
      return { s,d,ax,ad:1-ax,ha:.65,hb:1.62,y0:y-1,y1:y+2 };
    };
    const timber = header(mid(MOUTH_COL),12,0);
    // The fall of rock to crawl under, a little way along the first level, whichever way that runs.
    const way = work.landings[0]!.dir;
    const collapse = header(mid(MOUTH_COL)+4.5*way,bend.d,1);
    // Cover the rail on the closed side, leaving the wider cavern flank open.
    // It stands on the track, so it is a car: one left skewed over the rail.
    const bin: OreStack = { s:bend.s,d:bend.d+.67*work.spurs[0]!.dir,ha:.62,hb:.87,height:1.52,truck:expanded||undefined };
    work.stacks.push(bin);
    work.machines.push(timber,collapse,{...bin,ax:1,ad:0,y0:bend.y-1,y1:bend.y+bin.height});
    work.opening={timber,collapse,bin,dir:way};
  }
  if (expanded) {
    // What was left behind, in the side workings and along the galleries' far walls. A chamber is nine metres square
    // and entered at the middle of one side: its back wall and its two side walls take things.
    for (const b of work.spurs) {
      for (const k of [-2.7, 0, 2.7]) walls.push({ s: b.s + k, d: b.d + b.dir * 4.5, ax: 1, ad: 0, os: 0, od: -b.dir });
      for (const k of [-1, 1]) walls.push({ s: b.s + k * 4.5, d: b.d + b.dir * 1.4, ax: 0, ad: 1, os: -k, od: 0 });
    }
    const left = seededRng(hashSeed(salt, 0x72656c63));
    work.relics = [];
    for (const w of walls) {
      const take = next(left),
        which = RELICS[floor(next(left) * RELICS.length)]!;
      if (take > 0.55) continue;
      const [what, ha, hb, height] = which;
      const s = w.s + w.os * (hb + 0.35),
        d = w.d + w.od * (hb + 0.35);
      // Never two in one another: the galleries' places are a cell apart and the longest thing is longer.
      let free = true;
      for (const r of work.relics) if (Math.abs(r.s - s) < r.ha + ha + 0.4 && Math.abs(r.d - d) < r.ha + ha + 0.4) free = false;
      // All of it on floor: a long thing does not fit at a gallery's end.
      for (const i of [-1, 1])
        for (const j of [-1, 1]) {
          const cell = kind[idx(floor((s + i * (w.ax ? ha : hb)) / MAZE_CELL), floor((d + j * (w.ax ? hb : ha)) / MAZE_CELL))];
          if (cell === 0 || cell === CAVED) free = false;
        }
      if (!free) continue;
      const h = grade(work, s, d);
      work.relics.push({ kind: what, s, d, ax: w.ax, ad: w.ad, ha, hb, height });
      work.machines.push({ s, d, ax: w.ax, ad: w.ad, ha, hb, y0: h - 1, y1: h + height });
    }
    work.rail = new Int16Array(kind.length).fill(-1);
    for (let i = 0; i < haulage.length; i++) work.rail[haulage[i]!] = i;
  }
  let open = 0;
  for (let i = 0; i < kind.length; i++) if (kind[i] !== 0 && kind[i] !== CAVED) open++;
  return { cols, kind, depth, chambers, deepest: { c, r }, haulage, open, legs: 8, drifts: 8, attempt: 0, descent: work };
}
