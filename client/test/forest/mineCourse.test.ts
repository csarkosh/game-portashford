import { expect, it } from "vitest";
import { descentMaze, dipDepth, grade } from "../../src/sim/forest/descent.js";
import { mineSurfaces } from "../../src/sim/inside/designs/mine.js";
import { groundAt } from "../../src/sim/inside/designWalk.js";
import type { Design } from "../../src/sim/inside/design.js";
import { waterDepthAt } from "../../src/game/forest/mineInside/water.js";
import { SCARE_RUN } from "../../src/sim/forest/course.js";
import { hallOpen } from "../../src/sim/forest/finale.js";
import { CAVED, DRIFT, MAZE_CELL, MAZE_COLS, MAZE_ROWS, WIDE_COLS, isOpen } from "../../src/sim/forest/mineMaze.js";
import { MineRoute } from "../../src/downbelow/route.js";

const RUNS = 160;
const grown = (layout: number) => descentMaze(1905, 77, layout, true);
const mid = (n: number) => (n + 0.5) * MAZE_CELL;

it("grows a different cavern for every game of the standalone, and the same one for the same game", () => {
  const seen: string[] = [];
  const turns = [new Map<number, number>(), new Map<number, number>(), new Map<number, number>()];
  const order: string[] = [];
  for (let layout = 0; layout < RUNS; layout++) {
    const m = grown(layout);
    expect(m.descent).toEqual(grown(layout).descent);
    const rails = m.haulage.join();
    if (!seen.includes(rails)) seen.push(rails);
    for (let i = 0; i < 3; i++) {
      const col = Math.floor(m.descent!.landings[i]!.s / MAZE_CELL);
      turns[i]!.set(col, (turns[i]!.get(col) ?? 0) + 1);
    }
    const styles = m.descent!.vaults.map((v) => v.style).join();
    if (!order.includes(styles)) order.push(styles);
  }
  // Nearly every game lays its rails differently.
  expect(seen.length).toBeGreaterThan(RUNS * 0.97);
  for (const t of turns) expect(t.size).toBeGreaterThanOrEqual(3);
  expect(order.length).toBeGreaterThan(12);
});

it("keeps the rooms the story counts in their places, whatever else the level holds", () => {
  for (let layout = 0; layout < RUNS; layout++) {
    const maze = grown(layout);
    const w = maze.descent!;
    const [a, b, c, d, e] = w.vaults.map((v) => v.style);
    expect(a).toBe("curtain");
    expect(["rift", "lake"]).toContain(b);
    expect(c).toBe("columns");
    expect(["rift", "lake"]).toContain(d);
    expect(d).not.toBe(b);
    expect(e).toBe("teeth");
    w.vaults.forEach((v, i) => expect(!!v.hunt).toBe(i === 2 || i === 4));
    expect(w.landings).toHaveLength(4);
    expect(w.spurs).toHaveLength(4);
    expect(w.gates).toHaveLength(3);
    // Each level's turn is one band of 27 m below the last, so the drawn chunks and the grade table agree.
    for (let i = 1; i < 4; i++) expect(w.landings[i]!.d - w.landings[i - 1]!.d).toBe(27);
    // Each room stands on the rails, at the height of the floor there.
    for (const v of w.vaults) {
      expect(w.rail![Math.floor(v.s / MAZE_CELL) + Math.floor(v.d / MAZE_CELL) * maze.cols]).toBeGreaterThanOrEqual(0);
      expect(v.y).toBe(grade(w, v.s, v.d));
    }
  }
});

it("lays one unbroken track from the mouth to the last landing, with a long sight line on the second level", () => {
  let bent = 0;
  for (let layout = 0; layout < RUNS; layout++) {
    const m = grown(layout),
      w = m.descent!;
    let turns = 0,
      longest = 0;
    const runs = [0, 0, 0, 0];
    let run = 1;
    for (let i = 1; i < m.haulage.length; i++) {
      const step = m.haulage[i]! - m.haulage[i - 1]!;
      expect([1, -1, m.cols]).toContain(Math.abs(step) === m.cols ? m.cols : step);
      expect(w.rail![m.haulage[i]!]).toBe(i);
      const before = i > 1 ? m.haulage[i - 1]! - m.haulage[i - 2]! : step;
      if (step !== before) {
        turns++;
        run = 1;
      }
      run++;
      const level = w.landings.findIndex((q) => i <= q.index);
      if (Math.abs(step) === 1 && level >= 0) runs[level] = Math.max(runs[level]!, run);
      longest = Math.max(longest, run);
    }
    expect(runs[1]).toBeGreaterThanOrEqual(SCARE_RUN);
    // Seven turns are the shafts and landings alone.
    if (turns > 7) bent++;
  }
  expect(bent).toBeGreaterThan(RUNS * 0.9);
});

it("joins every open cell to the mouth and never opens one level into another across a drop", () => {
  for (let layout = 0; layout < RUNS; layout++) {
    const m = grown(layout),
      w = m.descent!;
    const seen = new Uint8Array(m.kind.length);
    const queue = [m.haulage[0]!];
    seen[queue[0]!] = 1;
    for (let n = 0; n < queue.length; n++) {
      const i = queue[n]!,
        c = i % m.cols,
        r = Math.floor(i / m.cols);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = c + dc,
          z = r + dr;
        if (x < 0 || z < 0 || x >= m.cols || z >= MAZE_ROWS || !isOpen(m, x, z)) continue;
        // Two open cells side by side share a floor. A step between them would be a hole in the rock.
        expect(Math.abs(grade(w, mid(x), mid(z)) - grade(w, mid(c), mid(r))), `layout ${layout} at ${c},${r}`).toBeLessThan(1.1);
        const j = x + z * m.cols;
        if (seen[j]) continue;
        seen[j] = 1;
        queue.push(j);
      }
    }
    let open = 0;
    for (let i = 0; i < m.kind.length; i++) if (m.kind[i] !== 0 && m.kind[i] !== CAVED) open++;
    expect(queue.length, `layout ${layout}`).toBe(open);
    // Each cell's own floor is one band's: no cell straddles a seam between two heights.
    for (let i = 0; i < m.kind.length; i++) {
      if (m.kind[i] === 0 || m.kind[i] === CAVED) continue;
      const s = mid(i % m.cols),
        d = Math.floor(i / m.cols) * MAZE_CELL;
      expect(Math.abs(grade(w, s, d + 0.05) - grade(w, s, d + MAZE_CELL - 0.05)), `layout ${layout} cell ${i % m.cols},${Math.floor(i / m.cols)}`).toBeLessThan(0.01);
    }
  }
});

it("leads the guide from the mouth to every landing, under each fall of roof and past every pillar", () => {
  const missed: string[] = [];
  let falls = 0,
    forests = 0,
    fissures = 0;
  for (let layout = 0; layout < 64; layout++) {
    const maze = grown(layout),
      w = maze.descent!,
      route = new MineRoute(maze);
    let from = { s: 61.5, d: 1.1 };
    for (const [i, target] of w.landings.entries()) {
      route.plan(target, i);
      if (!route.next(from.s, from.d)) missed.push(layout + "-" + i);
      from = target;
    }
    for (const fall of w.crawls ?? []) {
      falls++;
      // Across the rails, on them, and one of the timbers a prone player passes under.
      expect(w.rail![Math.floor(fall.s / MAZE_CELL) + Math.floor(fall.d / MAZE_CELL) * maze.cols]).toBeGreaterThanOrEqual(0);
      expect(w.beams).toContain(fall);
      expect(fall.y0).toBe(grade(w, fall.s, fall.d) - 1);
    }
    for (const v of w.vaults) if (v.style === "pillars") forests++;
    fissures += w.fissures?.length ?? 0;
    // Nothing solid stands on the rails outside the two halls and the works at each landing.
    for (let i = 0; i < maze.haulage.length; i++) {
      const s = mid(maze.haulage[i]! % maze.cols),
        d = mid(Math.floor(maze.haulage[i]! / maze.cols));
      if (w.vaults.some((v) => v.hunt && Math.abs(s - v.s) < 21 && Math.abs(d - v.d) < 12)) continue;
      for (const o of w.outcrops) expect(Math.hypot(o.s - s, o.d - d), `layout ${layout}`).toBeGreaterThan(o.radius + 0.6);
    }
  }
  expect(missed).toEqual([]);
  // Most games have a fall to crawl under, a forest of pillars and a fissure or two.
  expect(falls).toBeGreaterThan(20);
  expect(forests).toBeGreaterThan(24);
  expect(fissures).toBeGreaterThan(64);
});

it("marks a place straight down the rails and holds it there, never a sidestep to the wall or a cut through a footway", () => {
  let places = 0,
    beside = 0,
    moved = 0;
  for (let layout = 0; layout < 10; layout++) {
    const maze = grown(layout),
      w = maze.descent!,
      route = new MineRoute(maze);
    const cell = (s: number, d: number) => Math.floor(s / MAZE_CELL) + Math.floor(d / MAZE_CELL) * maze.cols;
    const open = (s: number, d: number) => isOpen(maze, Math.floor(s / MAZE_CELL), Math.floor(d / MAZE_CELL)) || hallOpen(maze.descent!.finale, Math.floor(s / MAZE_CELL), Math.floor(d / MAZE_CELL));
    let from = { s: 61.5, d: 1.1 };
    for (const [stage, target] of w.landings.entries()) {
      route.plan(target, stage);
      const before = route.next(from.s, from.d, false)?.metres ?? 0;
      // From every metre of the rails on this level, the marker stands where she can walk straight to it.
      for (let i = 0; stage > 0 && i < maze.haulage.length; i++) {
        const at = maze.haulage[i]!;
        for (let z = 0; z < 3; z++)
          for (let x = 0; x < 3; x++) {
            const s = (at % maze.cols) * MAZE_CELL + x + 0.5,
              d = Math.floor(at / maze.cols) * MAZE_CELL + z + 0.5;
            if (!route.reaches(s, d)) continue;
            const here = route.next(s, d, false);
            if (!here || here.metres < 8 || here.metres > before) continue;
            const span = Math.hypot(here.s - s, here.d - d);
            places++;
            if (span < 3) beside++;
            for (let t = 0.25; t < span; t += 0.25) {
              const ps = s + ((here.s - s) * t) / span,
                pd = d + ((here.d - d) * t) / span;
              expect(open(ps, pd), `layout ${layout} stage ${stage} from ${s},${d}`).toBe(true);
              expect(maze.kind[cell(ps, pd)], `layout ${layout} stage ${stage} from ${s},${d}`).not.toBe(DRIFT);
            }
          }
      }
      // Walked straight at, marker after marker, it brings her to the landing and never down a footway. Each marker
      // stays where it was put until she is all but standing on it: it never creeps ahead of her as she walks.
      let s = from.s,
        d = from.d,
        left = Infinity,
        stall = 0,
        held: { s: number; d: number } | undefined;
      for (let n = 0; n < 4000; n++) {
        const pin = route.next(s, d);
        if (!pin || pin.metres < 2) break;
        if (held && (held.s !== pin.s || held.d !== pin.d)) {
          moved++;
          expect(Math.hypot(held.s - s, held.d - d), `layout ${layout} stage ${stage} at ${s},${d}`).toBeLessThan(3.3);
        }
        held = pin;
        if (pin.metres < left) {
          left = pin.metres;
          stall = 0;
        } else if (++stall > 80) break;
        const span = Math.hypot(pin.s - s, pin.d - d) || 1;
        s += ((pin.s - s) / span) * 0.25;
        d += ((pin.d - d) / span) * 0.25;
        if (isOpen(maze, Math.floor(s / MAZE_CELL), Math.floor(d / MAZE_CELL))) expect(maze.kind[cell(s, d)], `layout ${layout} stage ${stage} at ${s},${d}`).not.toBe(DRIFT);
      }
      expect(route.next(s, d)?.metres, `layout ${layout} stage ${stage}`).toBeLessThan(2);
      from = target;
    }
  }
  // A marker within three metres is a corner or a pillar close ahead, and rare.
  expect(places).toBeGreaterThan(3000);
  expect(beside / places).toBeLessThan(0.04);
  // A handful of markers a level: one at each corner of the rails, then the landing.
  expect(moved / 40).toBeLessThan(15);
});

it("leads a player out of a footway by its nearer end, toward the landing", () => {
  let footways = 0;
  for (let layout = 0; layout < 24; layout++) {
    const maze = grown(layout),
      w = maze.descent!,
      route = new MineRoute(maze);
    // With every gate open, each side working has a way on to the lift, and one the marker can show from inside it.
    route.plan(w.landings[3]!, 3);
    for (let i = 0; i < maze.kind.length; i++) {
      if (maze.kind[i] !== DRIFT) continue;
      const s = mid(i % maze.cols),
        d = mid(Math.floor(i / maze.cols));
      const pin = route.next(s, d, false);
      expect(pin, `layout ${layout} cell ${i}`).toBeDefined();
      expect(Math.hypot(pin!.s - s, pin!.d - d), `layout ${layout} cell ${i}`).toBeGreaterThan(0.9);
      footways++;
    }
  }
  expect(footways).toBeGreaterThan(100);
});

it("floods a dip in the rails in most games, and what feet stand on there is the floor that is drawn", () => {
  let dips = 0;
  const places: string[] = [];
  for (let layout = 0; layout < 64; layout++) {
    const maze = grown(layout),
      w = maze.descent!;
    const surfaces = mineSurfaces(w);
    const ground = (s: number, d: number) => groundAt({ surfaces } as unknown as Design, s, d, grade(w, s, d) + 0.2);
    for (const p of w.dips ?? []) {
      dips++;
      const d = (p.d0 + p.d1) / 2,
        row = Math.floor(d / MAZE_CELL);
      if (!places.includes(row + ":" + p.s[0])) places.push(row + ":" + p.s[0]);
      // Five cells of single track with rock either side: nothing opens onto the water.
      for (let s = p.s[0]; s <= p.s[3]; s += MAZE_CELL) {
        const cell = Math.floor(s / MAZE_CELL) + row * maze.cols;
        expect(w.rail![cell], `layout ${layout}`).toBeGreaterThanOrEqual(0);
        expect(maze.kind[cell - maze.cols], `layout ${layout}`).toBe(0);
        expect(maze.kind[cell + maze.cols], `layout ${layout}`).toBe(0);
      }
      // The floor leaves the incline and comes back to it with no step, and holds knee-deep water at its lowest.
      let deepest = 0,
        wet = 0;
      for (let s = p.s[0] - 1; s <= p.s[3] + 1; s += 0.05) {
        expect(Math.abs(grade(w, s + 0.05, d) - grade(w, s, d)), `layout ${layout} at ${s}`).toBeLessThan(0.03);
        const depth = waterDepthAt(w, new Float64Array([s, d]), new Float64Array(2));
        expect(depth).toBe(dipDepth(w, s, d));
        if (depth > 0) wet += 0.05;
        deepest = Math.max(deepest, depth);
      }
      expect(deepest).toBeGreaterThan(0.44);
      expect(deepest).toBeLessThan(0.5);
      expect(wet).toBeGreaterThan(5);
      expect(wet).toBeLessThan(8);
      // Dry on the incline either side of it.
      expect(dipDepth(w, p.s[0] - 0.5, d)).toBe(0);
      expect(dipDepth(w, p.s[3] + 0.5, d)).toBe(0);
    }
    // Everywhere a player can stand, in a dip or out of one, the ground underfoot is the height everything is drawn at.
    if (w.dips)
      for (let i = 0; i < maze.kind.length; i++) {
        if (!isOpen(maze, i % maze.cols, Math.floor(i / maze.cols))) continue;
        for (const [x, z] of [[0.2, 0.2], [1.5, 1.5], [2.8, 0.7], [0.9, 2.6]] as const) {
          const s = (i % maze.cols) * MAZE_CELL + x,
            d = Math.floor(i / maze.cols) * MAZE_CELL + z;
          expect(ground(s, d), `layout ${layout} at ${s},${d}`).toBeCloseTo(grade(w, s, d), 9);
        }
      }
  }
  // Most games have one, and not in the same place.
  expect(dips).toBeGreaterThan(30);
  expect(places.length).toBeGreaterThan(12);
});

it("stands nothing on the track but cars and falls of roof, and nothing the miners left in the way", () => {
  let falls = 0,
    relics = 0;
  for (let layout = 0; layout < 64; layout++) {
    const maze = grown(layout),
      w = maze.descent!;
    const pts = maze.haulage.map((i) => ({ s: ((i % maze.cols) + 0.5) * MAZE_CELL, d: (Math.floor(i / maze.cols) + 0.5) * MAZE_CELL }));
    // Whether a box lies over the rails: each leg of the track is a strip a rail's gauge wide.
    const onTrack = (s: number, d: number, hs: number, hd: number): boolean => {
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1]!,
          b = pts[k]!;
        if (s + hs > Math.min(a.s, b.s) - 0.3 && s - hs < Math.max(a.s, b.s) + 0.3 && d + hd > Math.min(a.d, b.d) - 0.3 && d - hd < Math.max(a.d, b.d) + 0.3) return true;
      }
      return false;
    };
    for (const p of w.outcrops) {
      if (p.fall) falls++;
      else expect(onTrack(p.s, p.d, p.radius * 0.6, p.radius * 0.6), `layout ${layout}: a column on the track at ${p.s},${p.d}`).toBe(false);
    }
    for (const p of w.stacks) if (!p.cart && !p.truck) expect(onTrack(p.s, p.d, p.ha, p.hb), `layout ${layout}: a bin on the track at ${p.s},${p.d}`).toBe(false);
    for (const p of w.relics ?? []) {
      relics++;
      const hs = p.ax ? p.ha : p.hb,
        hd = p.ax ? p.hb : p.ha;
      expect(onTrack(p.s, p.d, hs + 0.6, hd + 0.6), `layout ${layout}: ${p.kind} by the track at ${p.s},${p.d}`).toBe(false);
      // It stands on floor, corner to corner, and is one of the solid things.
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const)
        expect(isOpen(maze, Math.floor((p.s + x * hs) / MAZE_CELL), Math.floor((p.d + z * hd) / MAZE_CELL)), `layout ${layout}: ${p.kind} in the rock at ${p.s},${p.d}`).toBe(true);
      expect(w.machines.some((b) => b.s === p.s && b.d === p.d && b.ha === p.ha && b.hb === p.hb)).toBe(true);
    }
  }
  expect(falls).toBeGreaterThan(64);
  expect(relics).toBeGreaterThan(64 * 4);
});

it("opens some caverns straight into the next, and turns its levels back in different places", () => {
  let games = 0;
  const turns: string[] = [];
  for (let layout = 0; layout < 64; layout++) {
    const maze = grown(layout),
      w = maze.descent!;
    const joined = w.vaults.filter((v) => v.reach);
    if (joined.length > 0) games++;
    for (const v of joined) {
      const other = joined.find((o) => o !== v && o.d === v.d && Math.abs(o.s - v.s) === 5 * MAZE_CELL);
      expect(other, `layout ${layout}: a room at ${v.s},${v.d} opens into nothing`).toBeDefined();
      // The mouth they share is wider than a passage: floor a row either side of the rails, on both sides of the seam.
      const seam = (v.s + other!.s) / 2,
        row = Math.floor(v.d / MAZE_CELL);
      let wide = 0;
      for (const x of [seam - 1.5, seam + 1.5]) for (const k of [-1, 1]) if (isOpen(maze, Math.floor(x / MAZE_CELL), row + k)) wide++;
      expect(wide, `layout ${layout}: the mouth at ${seam},${v.d}`).toBeGreaterThanOrEqual(2);
    }
    const key = w.landings.slice(0, 3).map((q) => Math.floor(q.s / MAZE_CELL)).join();
    if (!turns.includes(key)) turns.push(key);
  }
  expect(games).toBeGreaterThan(28);
  expect(turns.length).toBeGreaterThan(30);
});

it("leaves the case's own mine exactly as it was: only the standalone grows", () => {
  // Proven equal to the generator before the standalone's course existed, over 300 seeds, when this was pinned.
  let digest = 2166136261;
  const mix = (text: string): void => {
    for (let i = 0; i < text.length; i++) digest = Math.imul(digest ^ text.charCodeAt(i), 16777619) >>> 0;
  };
  for (let seed = 0; seed < 24; seed++) {
    const m = descentMaze(seed, seed * 31 + 7, seed % 5);
    mix(Array.from(m.kind).join(""));
    mix(m.haulage.join());
    mix(JSON.stringify(m.descent));
    expect(m.descent!.rail).toBeUndefined();
  }
  expect(digest).toBe(1765665803);
});

it("runs its levels in three shapes over a wider mine, and never into the last hall's ground", () => {
  const shapes = { switchbacks: 0, long: 0, far: 0 };
  for (let layout = 0; layout < 160; layout++) {
    const maze = grown(layout),
      w = maze.descent!;
    expect(maze.cols).toBe(WIDE_COLS);
    const ends = w.landings.map((l) => Math.floor((l.s - (l === w.landings[3] ? 72 : 0)) / MAZE_CELL));
    const dirs = w.landings.map((l) => l.dir).join();
    // The first level runs either way from the mouth, and the way in follows it; the last always runs to the last hall.
    expect(["-1,1,-1,1", "1,-1,-1,1"]).toContain(dirs);
    expect(w.opening!.dir).toBe(w.landings[0]!.dir);
    expect((w.opening!.collapse.s - 61.5) * w.opening!.dir).toBeGreaterThan(0);
    expect(ends[3]).toBe(37);
    // The second and third levels keep their length, for the grade and the hall.
    expect(Math.abs(ends[1]! - ends[0]!)).toBeGreaterThanOrEqual(24);
    expect(Math.abs(ends[2]! - ends[1]!)).toBeGreaterThanOrEqual(24);
    if (dirs[0] === "1") shapes.far++;
    else if (ends[1]! >= 44) shapes.long++;
    else shapes.switchbacks++;
    // Past the column the last hall starts at, the mine's own cells and the hall's are never the same cell.
    for (let r = 0; r < MAZE_ROWS; r++)
      for (let c = MAZE_COLS; c < maze.cols; c++) if (isOpen(maze, c, r)) expect(hallOpen(w.finale, c, r), `layout ${layout} cell ${c},${r}`).toBe(false);
    // And everything open there stands a level above the hall: on the first three levels' ground.
    const top = w.floors[9]!.d0;
    for (let r = Math.ceil(top / MAZE_CELL); r < MAZE_ROWS; r++) for (let c = MAZE_COLS; c < maze.cols; c++) expect(isOpen(maze, c, r), `layout ${layout} cell ${c},${r}`).toBe(false);
  }
  expect(shapes.switchbacks).toBeGreaterThan(40);
  expect(shapes.long).toBeGreaterThan(25);
  expect(shapes.far).toBeGreaterThan(30);
});
