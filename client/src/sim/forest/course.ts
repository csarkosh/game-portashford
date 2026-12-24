/** How one level of the standalone descent is laid out, drawn afresh for every game.
 *
 * A level is still one grade band with its ramp along `s`, so the rock, the
 * rails and movement keep one height table. Within the band the rails leave
 * the level's own row in doglegs of two or three rows, natural openings are
 * dealt to whatever stretch has room, and an old footway may cut a dogleg
 * short or mirror it around a pillar of rock. Everything is stated in steps
 * `t` along the way of travel: step 0 is the foot of the shaft from the level
 * above and the last step is the landing.
 *
 * What must hold for the rest of the mine:
 * - the first and last two steps, every opening and every sneak hall sit on
 *   the level's own row, so their rooms stay inside the band;
 * - rails are never more than three rows off that row;
 * - the blind working opens toward `side` and the caved stub away from it, so
 *   neither leaves the band. */
import { next, type Rng } from "../town/rng.js";

export type Opening = "curtain" | "rift" | "lake" | "pillars";
/** `wide`: the room opens straight into the room beside it, toward lower columns (1), higher columns (2) or both: no passage between them. */
export type Site = { x: number; style: Opening; lift: number; wide?: number };
/** A footway that leaves the rails and joins them again: cells along `row` (an offset from the level's row) between columns `x0` and `x1`, where the rails cross. A mirror runs on the far side of the rails' own row there, `base`, and reaches it by a crosscut at either end; `room` is the column of a chamber on it, or -1. */
export type Loop = { x0: number; x1: number; row: number; base: number; mirror: boolean; room: number };
/** What a stretch of the way is like, where it is not a plain timbered drift: a tall raw fissure, or a gallery opened a row wider toward `toward`. */
export type Reach = { x0: number; x1: number; row: number; kind: "fissure" | "gallery"; lift: number; toward: number };
export type Course = {
  end: number;
  /** The rails' row at each column, as an offset from the level's own row. */
  off: Int8Array;
  /** Natural openings, the level's main one first. */
  sites: Site[];
  /** The column of the sneak hall's centre, or -1. */
  hall: number;
  branch: number;
  stop: number;
  stopSide: number;
  loops: Loop[];
  reaches: Reach[];
  /** The column of a fall of roof across the rails that must be crawled under, or -1. */
  crawl: number;
  /** The middle column of five the rails run straight through with rock either side, where the floor sags and floods, or -1. */
  dip: number;
};

const { floor, min, max, abs } = Math;
const pick = (rng: Rng, n: number): number => floor(next(rng) * n);
const LIFT: Record<Opening, number> = { curtain: 4.5, rift: 7.7, lake: 3.8, pillars: 5.6 };
/** Steps either side of an opening's centre that its room takes. */
const SPAN = 2;
/** How many columns of the first level are the way in, which keeps to its row. */
const INTRO = 17;
/** The sneak hall's reach from its centre, with the step of approach at either end. */
const HALL = 7;
/** The longest straight the watcher's first appearance needs: three lamps and the way up to them. */
export const SCARE_RUN = 9;

/** Whether an opening's room stays inside the band with the rails `o` rows off the level's row. `side` is the way the blind workings open, where the band has a row to spare. */
function seats(style: Opening, o: number, side: number): boolean {
  const q = o * side;
  // A room is cut off where it would leave the band, so each needs only the rows that make it
  // what it is: the curtain its two rows of flowstone away from `side`, the lake its water
  // toward +d, the rift both walls of its chasm. Pillars stand wherever there is floor.
  if (style === "curtain") return q >= -1;
  if (style === "lake") return o <= (side > 0 ? 2 : 1);
  if (style === "pillars") return true;
  return abs(o) <= 1;
}

/** The longest run of rails along one row, in cells. */
export function longestRun(c: Course, from: number): number {
  const dir = c.end > from ? 1 : -1;
  let best = 1,
    run = 1;
  for (let x = from + dir; x !== c.end + dir; x += dir) {
    // The rails reach a column on the row they left the last one, then turn.
    run++;
    best = max(best, run);
    if (c.off[x] !== c.off[x - dir]) run = 1;
  }
  return best;
}

/**
 * Lays out one level from the foot of its shaft at column `from` to its landing at `end`.
 * `main` is the level's own opening (level 0 always has the curtain by the mouth, level 2
 * the first sneak hall) and `spare` what else may be dealt to it, in order.
 */
export function growLevel(
  cols: number,
  level: number,
  from: number,
  end: number,
  side: number,
  rng: Rng,
  main: Opening,
  spare: readonly Opening[],
): Course {
  const dir = end > from ? 1 : -1;
  const len = abs(end - from);
  const col = (t: number): number => from + dir * t;
  for (let attempt = 0; attempt < 64; attempt++) {
    const off = new Int8Array(cols);
    const at = (t: number): number => off[col(t)]!;
    // 0: free. 1: kept to its row, and the rails may cross to it there. 2: a room's or a hall's own. 3: a room's mouth.
    const held = new Uint8Array(len + 1);
    const hold = (a: number, b: number, v: number): void => {
      for (let t = max(0, a); t <= min(len, b); t++) held[t] = max(held[t]!, v);
    };
    hold(0, 1, 1);
    hold(len - 3, len, 1);
    let hall = -1;
    // The way in keeps to its row for as long as it teaches (the first seventeen columns, which is all of it where the
    // first level is short); a long first level then wanders and takes rooms as any other does.
    if (level === 0) hold(0, min(len, INTRO), 1);
    else if (level === 2) {
      const t = 10 + pick(rng, max(1, len - 20));
      hall = col(t);
      hold(t - HALL - 1, t + HALL + 1, 1);
      hold(t - HALL, t + HALL, 2);
    } else if (level === 3) {
      // The second hall and the run to the lift are the last room's own approach.
      const t = len - 15;
      hall = col(t);
      hold(t - HALL - 1, len, 1);
      hold(t - HALL, len, 2);
    }
    // The openings first. Each takes five columns on a row its room fits, with the column
    // before for the rails to cross to that row.
    const sites: Site[] = [];
    const fits = (t: number, o: number): boolean => {
      if (t - SPAN < 2 || t + SPAN > len - 4) return false;
      for (let k = t - SPAN; k <= t + SPAN; k++) if (held[k] !== 0) return false;
      const before = held[t - SPAN - 1]!,
        after = held[t + SPAN + 1]!;
      if (before > 1 || (before === 1 && at(t - SPAN - 1) !== o)) return false;
      return after < 2 || at(t + SPAN + 1) === o;
    };
    const place = (t: number, style: Opening, o: number): void => {
      sites.push({ x: col(t), style, lift: LIFT[style] * (0.85 + 0.4 * next(rng)) });
      for (let k = t - SPAN - 1; k <= t + SPAN; k++) off[col(k)] = o;
      hold(t - SPAN - 1, t + SPAN, 1);
      hold(t - 1, t + 1, 2);
      held[t - SPAN] = held[t + SPAN] = 3;
    };
    const deal = (style: Opening): boolean => {
      const where: number[] = [];
      for (let o = -3; o <= 3; o++) {
        if (!seats(style, o, side)) continue;
        for (let t = 4; t <= len - 6; t++) if (fits(t, o)) where.push(t * 8 + o + 3);
      }
      if (where.length === 0) return false;
      const chosen = where[pick(rng, where.length)]!;
      place(chosen >> 3, style, (chosen & 7) - 3);
      return true;
    };
    // A room dealt hard against one already there: the two share a mouth, and one cavern opens into the next.
    const join = (style: Opening): boolean => {
      const where: number[] = [];
      for (let i = 0; i < sites.length; i++) {
        const ts = (sites[i]!.x - from) * dir,
          o = at(ts);
        if (!seats(style, o, side)) continue;
        for (const sgn of [-1, 1]) {
          const t = ts + sgn * (2 * SPAN + 1);
          if (t - SPAN < 3 || t + SPAN > len - 4) continue;
          let free = true;
          for (let k = t - SPAN; k <= t + SPAN && free; k++) free = held[k] === 0 || (held[k] === 1 && at(k) === o && sgn < 0 && k === t + SPAN);
          // The far side meets the rails as any room does: on its own row, or with a column to cross in.
          const out = held[t + sgn * (SPAN + 1)]!,
            same = at(t + sgn * (SPAN + 1)) === o;
          if (!free || (sgn < 0 ? out > 1 || (out === 1 && !same) : out >= 2 && !same)) continue;
          where.push(i * 4 + sgn + 1);
        }
      }
      if (where.length === 0) return false;
      const chosen = where[pick(rng, where.length)]!,
        other = sites[chosen >> 2]!,
        sgn = (chosen & 3) - 1;
      const ts = (other.x - from) * dir,
        o = at(ts),
        t = ts + sgn * (2 * SPAN + 1);
      // In columns, which side of each room the other is on.
      const toward = sgn * dir;
      other.wide = (other.wide ?? 0) | (toward > 0 ? 2 : 1);
      sites.push({ x: col(t), style, lift: LIFT[style] * (0.85 + 0.4 * next(rng)), wide: toward > 0 ? 1 : 2 });
      for (let k = t - SPAN - (sgn < 0 ? 1 : 0); k <= t + SPAN; k++) off[col(k)] = o;
      hold(t - SPAN - (sgn < 0 ? 1 : 0), t + SPAN, 1);
      hold(t - 1, t + 1, 2);
      held[t - SPAN] = held[t + SPAN] = 3;
      return true;
    };
    // Level 0's way in teaches the controls: its timbers, its fall of rock and the footholds
    // down the first ramp stand where they always have. Levels 1 and 3 each have an opening
    // of their own. Then whatever else there is room for.
    if (level === 0) place(4, "curtain", 0);
    else if ((level === 1 || level === 3) && !deal(main)) continue;
    // A flooded dip takes the same room as an opening and shares it with nothing: no working off it, no fall of roof.
    // It is seated before the spare openings, which take what room is left.
    let dip = -1;
    if (level > 0 && next(rng) < (level === 1 ? 0.55 : 0.45)) {
      const where: number[] = [];
      for (let o = -3; o <= 3; o++) for (let t = 4; t <= len - 6; t++) if (fits(t, o)) where.push(t * 8 + o + 3);
      if (where.length > 0) {
        const chosen = where[pick(rng, where.length)]!,
          t = chosen >> 3;
        for (let k = t - SPAN - 1; k <= t + SPAN; k++) off[col(k)] = (chosen & 7) - 3;
        hold(t - SPAN - 1, t + SPAN, 1);
        hold(t - SPAN, t + SPAN, 2);
        dip = col(t);
      }
    }
    const extra = level === 0 ? (len > INTRO + 6 ? 1 + pick(rng, 2) : 0) : level === 1 ? 1 + pick(rng, 3) : level === 2 ? pick(rng, 3) : pick(rng, 2);
    for (let k = 0, got = 0; got < extra && k < spare.length; k++) if ((next(rng) < 0.55 && join(spare[k]!)) || deal(spare[k]!)) got++;
    // Then the rails wander over every stretch nothing has claimed, a bend at a time.
    const bends: { t0: number; t1: number; o: number }[] = [];
    for (let a = 0; a <= len; a++) {
      if (held[a]) continue;
      let b = a;
      while (b < len && !held[b + 1]) b++;
      let t = a,
        was = at(a - 1);
      while (t <= b) {
        const rest = b - t + 1;
        // Never leave a stub of one or two columns on a row of its own.
        const reach = rest < 6 ? rest : 3 + pick(rng, min(level === 1 ? 8 : 5, rest - 5));
        let o = was;
        if (rest >= 3) {
          const draw = next(rng);
          const rows = draw < 0.28 ? 0 : draw < 0.4 ? 1 : draw < 0.74 ? 2 : 3;
          o = rows === 0 ? 0 : next(rng) < 0.5 ? -rows : rows;
          if (o === was) o = was === 0 ? (next(rng) < 0.5 ? -2 : 2) : -was;
          bends.push({ t0: t, t1: t + reach - 1, o });
        }
        for (let k = 0; k < reach; k++) off[col(t + k)] = o;
        was = o;
        t += reach;
      }
      a = b;
    }
    const course: Course = { end, off, sites, hall, branch: -1, stop: -1, stopSide: -side, loops: [], reaches: [], crawl: -1, dip };
    // Keep one long sight line for the figure under the lamps.
    if (level === 1 && longestRun(course, from) < SCARE_RUN) continue;
    // Side workings leave a stretch that runs straight past them, at an opening's mouth or clear of it.
    // The column before must not be where the rails cross to this row, or the two would open into each other.
    const plain = (t: number): boolean =>
      t >= 2 && t <= len - 3 && held[t] !== 2 && at(t - 1) === at(t) && at(t + 1) === at(t) && at(t - 2) === at(t);
    const spurs: number[] = [];
    // A blind working keeps to itself where it can. A stub may leave from an opening's mouth.
    for (const mouth of [1, 3]) {
      if (spurs.length > 0) break;
      for (let t = 2; t <= len - 3; t++) if (plain(t) && held[t]! <= mouth && at(t) * side <= 0) spurs.push(t);
    }
    if (spurs.length === 0) continue;
    const branch = spurs[pick(rng, spurs.length)]!;
    const stops: number[] = [];
    for (let t = 2; t <= len - 3; t++) {
      // Away from the blind working's side, unless the rails already run that far over.
      if (plain(t) && abs(t - branch) >= (at(t) * side < 0 ? 3 : 1)) stops.push(t);
    }
    if (stops.length === 0) continue;
    const stop = stops[pick(rng, stops.length)]!;
    course.branch = col(branch);
    course.stop = col(stop);
    course.stopSide = at(stop) * side < 0 ? side : -side;
    // Old footways on the bends nothing else uses. Each leaves the rails where they cross to
    // the bend and joins them where they cross back: straight on past the bend, or the bend's
    // mirror image around a pillar of rock.
    for (const bend of bends) {
      const last = bend.t1 + 1;
      if ((branch >= bend.t0 - 1 && branch <= last + 1) || (stop >= bend.t0 - 1 && stop <= last + 1)) continue;
      const before = at(bend.t0 - 1),
        after = at(last);
      const o = bend.o;
      // Both crossings must lie to the same side of the bend for one row to meet them both.
      if ((before - o) * (after - o) <= 0) continue;
      const out = before > o ? 1 : -1;
      const near = min(abs(before - o), abs(after - o));
      const way = next(rng);
      const x0 = min(col(bend.t0), col(last)),
        x1 = max(col(bend.t0), col(last));
      const far = before - out * -2;
      if (way < 0.35 && before === after && near >= 2 && bend.t1 - bend.t0 >= 3 && abs(far) <= 3) {
        course.loops.push({ x0, x1, row: far, base: before, mirror: true, room: next(rng) < 0.6 ? col((bend.t0 + last) >> 1) : -1 });
      } else if (way < 0.95 && near >= 2) course.loops.push({ x0, x1, row: o + out * near, base: o, mirror: false, room: -1 });
    }
    // What each stretch is like. Most of the mine is a timbered drift. Some of it was never
    // squared up: a tall fissure the rails thread, or a gallery worked out a row wider.
    for (let a = 2; a <= len - 3; a++) {
      if (held[a] === 2) continue;
      let b = a;
      while (b < len - 3 && held[b + 1] !== 2 && at(b + 1) === at(a)) b++;
      const o = at(a);
      const draw = next(rng);
      let clear = b - a >= 3;
      for (let t = a; t <= b && clear; t++) clear = held[t] === 0 && abs(t - branch) > 1 && abs(t - stop) > 1;
      const x0 = min(col(a), col(b)),
        x1 = max(col(a), col(b));
      for (const l of course.loops) if (l.mirror && x0 <= l.x1 && x1 >= l.x0) clear = false;
      if (draw < 0.3 && b - a >= 2) course.reaches.push({ x0, x1, row: o, kind: "fissure", lift: 2.6 + 4.2 * next(rng), toward: 0 });
      else if (draw < 0.58 && clear) course.reaches.push({ x0: x0 + 1, x1: x1 - 1, row: o, kind: "gallery", lift: 0, toward: o > 0 ? -1 : o < 0 ? 1 : next(rng) < 0.5 ? -1 : 1 });
      a = b;
    }
    // A fall of roof across a plain drift, low enough to need crawling under. Never on the way
    // in, which teaches it, nor on the last level, where the run back comes through.
    if ((level === 1 || level === 2) && next(rng) < 0.7) {
      const falls: number[] = [];
      for (let t = 3; t <= len - 4; t++) {
        let drift = held[t]! <= 1 && at(t - 1) === at(t) && at(t + 1) === at(t) && abs(t - branch) > 2 && abs(t - stop) > 2;
        // Timber fell where timber stood: not in a fissure, and a gallery is too wide for one set.
        for (const reach of course.reaches) {
          const margin = reach.kind === "gallery" ? 1 : 0;
          if (col(t) >= reach.x0 - margin && col(t) <= reach.x1 + margin) drift = false;
        }
        if (drift) falls.push(t);
      }
      if (falls.length > 0) course.crawl = col(falls[pick(rng, falls.length)]!);
    }
    return course;
  }
  // Nothing fitted: the level as it was first built, on its own row.
  const off = new Int8Array(cols);
  const hall = level === 2 ? from + dir * 9 : level === 3 ? end - 15 : -1;
  const sites: Site[] = level === 2 ? [] : [{ x: from + dir * (level === 0 ? 4 : 6), style: main, lift: LIFT[main] }];
  const branch = level === 2 ? from + dir * 18 : level === 3 ? from + 9 : from + dir * (len >> 1);
  const stop = level === 3 ? from + 3 : branch + dir * 4;
  return { end, off, sites, hall, branch, stop, stopSide: -side, loops: [], reaches: [], crawl: -1, dip: -1 };
}
