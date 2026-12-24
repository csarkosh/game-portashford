/**
 * The phone line, as pure geometry: the poles the rules stand beside each path (`world.poles`, one run a site, nearest the church first) drawn as weathered utility poles, and the cable
 * hung from the belfry along each run. Nothing here touches the GPU (`lineParts.ts` makes the meshes); the same seed gives the same arrays.
 *
 * - **A pole** is a tapered timber rod leaning a degree or so (the seed's), with a timber cross-arm square to the line, two iron braces, two porcelain insulators on the arm and two iron step pegs.
 * - **The cable** runs from the anchor on the belfry's eave to the run's first pole, then pole to pole, each span a parabola sagging by a few per cent of its length (`spanPoints`), hung from the
 *   insulator on the side of the arm nearer the path (the nearest path's centre line to the pole; where none is near, the side the run's last pole used). The last span of each run exists twice: whole
 *   (`joined`, shown once the site is mended) and broken (`broken`: the cable falls from the span's first end to the ground, 0.5 to 0.7 of the way along, and a short tail hangs from its last pole).
 * - **The clearance.** The cable's lowest point is over 4.5 m up; the pole's foot is the rules' own solid (`POLE_R`), its pegs start at 2.2 m and reach a hand's breadth from the wood, so a walker's
 *   centre (kept 0.44 m from the pole's axis) is never within the eye's clearance of anything drawn low.
 */
import type { MeshArrays, Vec3 } from "../town/meshBuilder.js";
import { KIND, stream } from "../../wood/world/rand.js";
import type { Point } from "../../wood/region.js";
import type { World } from "../../wood/world/types.js";
import type { Footprint } from "./clearance.js";
import { plinths } from "../../wood/world/church.js";
import { BELFRY_POST } from "./church.js";
import { Joinery, worldMapper } from "./joinery.js";
import { EMBER_RISE, POLE_LANTERN, PLATE, lanternCage } from "./lantern.js";
import { cellAt, wallSegments } from "../../wood/world/walk.js";
import { nightFor } from "./night.js";
import { GROUND_Y } from "./redWorld.js";

/** The pole's sizes (m): height, foot and top radius, the cross-arm (its length, its square section, its centre's height) and the cable's height at the insulator and radius. */
export const POLE = { height: 6.2, foot: 0.15, top: 0.1, arm: { length: 1.3, across: 0.11, y: 5.7 }, wire: { y: 5.82, r: 0.022 } } as const;

/** One run: a site's poles, each with the unit direction of the line through it, and the anchor on the belfry (its plan point and height). */
export type Run = { area: number; poles: { at: Point; dir: Point; side: number; lean: Point; drop: number }[]; anchor: { at: Point; y: number } };

const LEAN_SALT = 8301;
const MAX_LEAN = (1.5 * Math.PI) / 180;
/** The belfry bracket: an iron arm of `length` pointing at the run's gate from the post nearest it, at `below` under the post's top, from the post's axis (the first of it is inside the head block); its insulator is the poles'. */
const BRACKET = { length: 0.4, below: 0.75 } as const;
/** How high the wire rides over an arm (the poles': an arm at 5.7 carries the wire at 5.82). */
const WIRE_OVER = POLE.wire.y - POLE.arm.y;
const WIRE_COLOUR = 0x15171a;
const INSULATOR_COLOUR = 0xb9c8c0;
/** How far from the pole's axis the insulators and the braces' feet stand along the arm. */
const INSULATOR_OUT = 0.5;
const BRACE_OUT = 0.45;
/** The step pegs: the heights, and how far they stand clear of the wood (m). */
const PEG = { y: [2.2, 2.6], clear: 0.12 } as const;
/** A path nearer than this to a pole decides its side. */
const SIDE_REACH = 6;

/** The arm's unit direction for a line's: square to it, in the plan. */
export const armAxis = (dir: Point): Point => ({ x: -dir.z, z: dir.x });

const unit2 = (dx: number, dz: number, fallback: Point): Point => {
  const l = Math.hypot(dx, dz);
  return l > 1e-9 ? { x: dx / l, z: dz / l } : fallback;
};

/** `post`: where each run's bracket stands (a belfry post's axis) and `toward` its unit direction; `drop`: the side (+1 or -1 along each pole's arm) the broken cable hangs down the pole on. */
type Plan = { runs: Run[]; lean: Point[][]; attach: Vec3[][]; tail: number[]; post: Point[]; toward: Point[]; drop: number[][] };
const PLANS = new WeakMap<World, Plan>();

/** Which side of the arm the nearest path's centre line lies, +1 or -1, 0 where none is near. */
function pathSide(world: World, at: Point, axis: Point): number {
  let best = SIDE_REACH, side = 0;
  for (const p of world.paths) {
    for (let i = 1; i < p.line.length; i++) {
      const a = p.line[i - 1] as Point, b = p.line[i] as Point;
      const ex = b.x - a.x, ez = b.z - a.z;
      const l2 = ex * ex + ez * ez;
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((at.x - a.x) * ex + (at.z - a.z) * ez) / l2)) : 0;
      const qx = a.x + ex * t - at.x, qz = a.z + ez * t - at.z;
      const d = Math.hypot(qx, qz);
      if (d < best) {
        best = d;
        side = qx * axis.x + qz * axis.z >= 0 ? 1 : -1;
      }
    }
  }
  return side;
}

/** The side (+1 or -1 along `axis`) of a pole in a site that faces the centre of the site's cells (the mean of their centres); `fallback` where the two are level. */
function siteSide(world: World, at: Point, axis: Point, fallback: number): number {
  const c = cellAt(world, at) as { area: number; cell: number };
  const area = world.areas[c.area] as World["areas"][number];
  let x = 0, z = 0;
  for (const cell of area.layout.cells) {
    x += area.origin.x + area.right.x * area.cell * cell.u + area.ahead.x * area.cell * (cell.v + 0.5);
    z += area.origin.z + area.right.z * area.cell * cell.u + area.ahead.z * area.cell * (cell.v + 0.5);
  }
  const n = area.layout.cells.length;
  const dot = (x / n - at.x) * axis.x + (z / n - at.z) * axis.z;
  return Math.abs(dot) < 1e-9 ? fallback : dot > 0 ? 1 : -1;
}

function planOf(world: World): Plan {
  const have = PLANS.get(world);
  if (have !== undefined) return have;
  const posts = plinths(world);
  const taken = new Set<number>();
  const runs: Run[] = [];
  const lean: Point[][] = [];
  const attach: Vec3[][] = [];
  const tail: number[] = [];
  const post: Point[] = [];
  const toward: Point[] = [];
  const drop: number[][] = [];
  const needed = world.poles.filter((r) => r.length > 0).length;
  if (needed > posts.length) throw new Error(`line: seed ${world.seed} has ${needed} runs with poles but ${posts.length} belfry posts to hang them from`);
  world.poles.forEach((poles, i) => {
    const g = world.gates[i]!.at;
    if (poles.length === 0) {
      // A run with no poles draws nothing and takes no post.
      runs.push({ area: i, poles: [], anchor: { at: { x: world.tower.x, z: world.tower.z }, y: BELFRY_POST.top - BRACKET.below + WIRE_OVER } });
      lean.push([]);
      attach.push([]);
      post.push(world.tower);
      toward.push({ x: 1, z: 0 });
      drop.push([]);
      tail.push(2.2);
      return;
    }
    // The post nearest this run's gate that no earlier run has taken.
    let best = -1;
    posts.forEach((q, n) => {
      if (!taken.has(n) && (best < 0 || Math.hypot(q.x - g.x, q.z - g.z) < Math.hypot(posts[best]!.x - g.x, posts[best]!.z - g.z))) best = n;
    });
    taken.add(best);
    const q = posts[best]!;
    const to = unit2(g.x - q.x, g.z - q.z, { x: 1, z: 0 });
    const reach = BRACKET.length;
    const anchor = { at: { x: q.x + to.x * reach, z: q.z + to.z * reach }, y: BELFRY_POST.top - BRACKET.below + WIRE_OVER };
    const rng = stream(world.seed, KIND.glade, LEAN_SALT + i);
    const run: Run = { area: i, poles: [], anchor };
    const lns: Point[] = [];
    const drops: number[] = [];
    const pts: Vec3[] = [[anchor.at.x, GROUND_Y + anchor.y, anchor.at.z]];
    let side = 1;
    poles.forEach((at, k) => {
      const next = poles[k + 1], prev = poles[k - 1];
      const dir =
        next !== undefined ? unit2(next.x - at.x, next.z - at.z, { x: 1, z: 0 })
        : prev !== undefined ? unit2(at.x - prev.x, at.z - prev.z, { x: 1, z: 0 })
        : unit2(at.x - anchor.at.x, at.z - anchor.at.z, { x: 1, z: 0 });
      const tilt = Math.tan(rng() * MAX_LEAN), az = rng() * Math.PI * 2;
      const ln = { x: tilt * Math.cos(az), z: tilt * Math.sin(az) };
      lns.push(ln);
      const ax = armAxis(dir);
      const found = pathSide(world, at, ax);
      // Inside a site the arm and its lantern face the site's centre (a pole in a site is the last of a run, where a path's side means nothing); elsewhere the path's side, or the last pole's.
      const inSite = cellAt(world, at) !== null;
      side = inSite ? siteSide(world, at, ax, side) : found || side;
      // Where the broken cable hangs down the pole. Outside a site: away from the path (the arm is on the path's side). Inside one: opposite the arm too, so the cable never crosses the lantern's arm and cage on the same side; the
      // pole stands at its cell's centre, the walls a half cell away on every side.
      let drop: number;
      if (inSite) drop = -side;
      else if (found !== 0) drop = -found;
      else {
        // Not near a path and not in a site: down the side toward the nearest wall (the rules' own wall pieces).
        const near = (s: number): number => {
          let m = Infinity;
          const px = at.x + ax.x * s * 1.5, pz = at.z + ax.z * s * 1.5;
          for (const w of wallSegments(world)) {
            const ex = w.bx - w.ax, ez = w.bz - w.az;
            const t = w.len2 > 0 ? Math.min(1, Math.max(0, ((px - w.ax) * ex + (pz - w.az) * ez) / w.len2)) : 0;
            m = Math.min(m, Math.hypot(w.ax + ex * t - px, w.az + ez * t - pz));
          }
          return m;
        };
        drop = near(1) <= near(-1) ? 1 : -1;
      }
      drops.push(drop);
      run.poles.push({ at, dir, side, lean: ln, drop });
      const h = POLE.arm.y;
      pts.push([at.x + ln.x * h + ax.x * side * INSULATOR_OUT, GROUND_Y + POLE.wire.y, at.z + ln.z * h + ax.z * side * INSULATOR_OUT]);
    });
    runs.push(run);
    lean.push(lns);
    attach.push(pts);
    post.push(q);
    toward.push(to);
    drop.push(drops);
    tail.push(2.2 + rng() * 0.6);
  });
  const plan = { runs, lean, attach, tail, post, toward, drop };
  PLANS.set(world, plan);
  return plan;
}

/** The world's runs, in the rules' order (`world.poles[i]` is run `i`'s). */
export const runsOf = (world: World): Run[] => planOf(world).runs;

/** Where a pole's lantern hangs (its ember, a world point): `POLE_LANTERN.reach` from the pole's axis on the path's side, `POLE_LANTERN.y` up. */
export function lanternAt(p: Run["poles"][number]): Vec3 {
  const ax = armAxis(p.dir), h = POLE_LANTERN.y;
  return [p.at.x + p.lean.x * h + ax.x * p.side * POLE_LANTERN.reach, GROUND_Y + h, p.at.z + p.lean.z * h + ax.z * p.side * POLE_LANTERN.reach];
}

/** The unit direction (in the plan) from a pole toward the path's side: the way its lantern hangs. */
export function lanternOut(p: Run["poles"][number]): Point {
  const ax = armAxis(p.dir);
  return { x: ax.x * p.side, z: ax.z * p.side };
}

/**
 * The poles that carry a lantern, run by run in the rules' order: of the poles outside every site those of index 0, 2, 4 ... among the run's poles, and every pole that stands inside a site (`cellAt`
 * says whether a point is in one), so that a walker following a path sees the next point of light, and a site is lit in full.
 */
export function lanternPoles(world: World): { run: number; pole: number }[] {
  const out: { run: number; pole: number }[] = [];
  runsOf(world).forEach((r, run) => r.poles.forEach((p, pole) => {
    if (pole % 2 === 0 || cellAt(world, p.at) !== null) out.push({ run, pole });
  }));
  return out;
}

/** Where each run's cable is hung, in the world's points: the anchor, then the insulator each pole's cable hangs from. */
export const attachPoints = (world: World): Vec3[][] => planOf(world).attach;

/** A disc of the pole's foot at each pole, in `world.poles`' order: the rules' solid, which keeps a walker's centre `BODY_R + POLE_R` from the axis. */
export function poleFootprints(world: World): Footprint[] {
  return world.poles.flat().map((at): Footprint => ({ kind: "disc", centre: { x: at.x, z: at.z }, r: POLE.foot }));
}

/**
 * A parabola from `a` to `b` (world points) in `n + 1` points, as xyz triples: straight in the plan, and its lowest point `max(0.3, 0.03 * length)` below the lower end.
 */
export function spanPoints(a: Vec3, b: Vec3, n: number): Float32Array {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const ymin = Math.min(a[1], b[1]) - Math.max(0.3, 0.03 * length);
  const sa = Math.sqrt(a[1] - ymin), sb = Math.sqrt(b[1] - ymin);
  const t0 = sa / (sa + sb), k = (sa + sb) * (sa + sb);
  const out = new Float32Array((n + 1) * 3);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out[i * 3] = a[0] + (b[0] - a[0]) * t;
    out[i * 3 + 1] = ymin + k * (t - t0) * (t - t0);
    out[i * 3 + 2] = a[2] + (b[2] - a[2]) * t;
  }
  return out;
}

export type LineGeometry = { poles: MeshArrays; cable: MeshArrays; last: { broken: MeshArrays; joined: MeshArrays }[] };

/** The poles and cable of a world: the poles, the cable but each run's last span, and each run's last span whole and broken. */
export function lineGeometry(world: World, tier: string): LineGeometry {
  const low = tier === "low";
  const night = nightFor(tier);
  const church = night.church;
  const timberGain = night.line.timber / church.timber;
  const ironGain = night.line.iron / church.iron;
  const wireGain = night.line.wire / church.iron;
  const plan = planOf(world);
  const segs = low ? 5 : 10;
  const poleSides = low ? 6 : 8;
  const fine = low ? 3 : 4;

  const wire = (j: Joinery, p: ArrayLike<number>): void => {
    for (let i = 0; i + 3 < p.length; i += 3) {
      j.rod("iron", [p[i]!, p[i + 1]!, p[i + 2]!], [p[i + 3]!, p[i + 4]!, p[i + 5]!], POLE.wire.r, POLE.wire.r, 3, { colour: WIRE_COLOUR, gain: wireGain });
    }
  };

  /**
   * The cable of a broken span at its first end: from the insulator round the front of the pole, down its side away from the path (0.05 m off the wood), and in a flat spiral of two and a half loops about the foot.
   */
  const hangDown = (i: number, j: number, start: Vec3): Float32Array => {
    const p = plan.runs[i]!.poles[j]!, ln = plan.lean[i]![j]!, ax = armAxis(p.dir), sign = plan.drop[i]![j]!;
    const off = (h: number): number => POLE.foot + ((POLE.top - POLE.foot) * h) / POLE.height + 0.05 + POLE.wire.r;
    const down = low ? 4 : 12, round = low ? 6 : 8, floor = 0.09;
    const out: number[] = [...start];
    out.push(p.at.x + ln.x * 5.5 + p.dir.x * off(5.5), GROUND_Y + 5.55, p.at.z + ln.z * 5.5 + p.dir.z * off(5.5));
    for (let q = 0; q <= down; q++) {
      const h = 5.3 - ((5.3 - floor) * q) / down;
      out.push(p.at.x + ln.x * h + ax.x * sign * off(h), GROUND_Y + h, p.at.z + ln.z * h + ax.z * sign * off(h));
    }
    const a0 = Math.atan2(ax.z * sign, ax.x * sign), turns = 2.5, n = Math.round(round * turns), r0 = off(floor);
    for (let q = 1; q <= n; q++) {
      const u = q / n, a = a0 + u * turns * Math.PI * 2, r = r0 + (0.27 - r0) * u;
      out.push(p.at.x + Math.cos(a) * r, GROUND_Y + floor - (floor - POLE.wire.r) * u, p.at.z + Math.sin(a) * r);
    }
    return Float32Array.from(out);
  };

  const poles = new Joinery(worldMapper, tier, 0);
  plan.runs.forEach((run, i) => {
    run.poles.forEach((p, k) => {
      const ln = plan.lean[i]![k]!;
      const at = (h: number): Vec3 => [p.at.x + ln.x * h, GROUND_Y + h, p.at.z + ln.z * h];
      const ax = armAxis(p.dir);
      const A: readonly [Vec3, Vec3, Vec3] = [[ax.x, 0, ax.z], [0, 1, 0], [p.dir.x, 0, p.dir.z]];
      poles.rod("timber", at(0), at(POLE.height), POLE.foot, POLE.top, poleSides, { gain: timberGain });
      const arm = at(POLE.arm.y);
      poles.box("timber", arm, A, [POLE.arm.length, POLE.arm.across, POLE.arm.across], { gain: timberGain });
      for (const s of [-1, 1]) {
        poles.rod("iron", at(5.2), [arm[0] + ax.x * s * BRACE_OUT, arm[1], arm[2] + ax.z * s * BRACE_OUT], 0.02, 0.02, fine, { gain: ironGain });
        poles.oval("iron", [arm[0] + ax.x * s * INSULATOR_OUT, GROUND_Y + 5.78, arm[2] + ax.z * s * INSULATOR_OUT], A, [0.07, 0.09, 0.07], low ? 3 : 5, low ? 5 : 8, { colour: INSULATOR_COLOUR, gain: ironGain });
      }
      PEG.y.forEach((h, n) => {
        const s = n % 2 === 0 ? 1 : -1;
        const r = POLE.foot + ((POLE.top - POLE.foot) * h) / POLE.height;
        const c = at(h);
        poles.rod("iron", [c[0] + p.dir.x * s * r * 0.7, c[1], c[2] + p.dir.z * s * r * 0.7], [c[0] + p.dir.x * s * (r + PEG.clear), c[1], c[2] + p.dir.z * s * (r + PEG.clear)], 0.02, 0.02, fine, { gain: ironGain });
      });
    });
  });

  // The lanterns: an iron arm from the pole's axis out to above the cage, a short hanger down to its upper plate, and the cage.
  for (const { run, pole } of lanternPoles(world)) {
    const p = plan.runs[run]!.poles[pole]!, ln = plan.lean[run]![pole]!, e = lanternAt(p), ax = armAxis(p.dir);
    const y = GROUND_Y + POLE_LANTERN.armY;
    poles.rod("iron", [p.at.x + ln.x * POLE_LANTERN.armY, y, p.at.z + ln.z * POLE_LANTERN.armY], [e[0], y, e[2]], POLE_LANTERN.arm, POLE_LANTERN.arm, fine, { gain: ironGain });
    poles.rod("iron", [e[0], y, e[2]], [e[0], e[1] - EMBER_RISE + PLATE.thick + PLATE.gap, e[2]], 0.018, 0.018, 4, { gain: ironGain });
    lanternCage(poles, e, [p.dir.x, 0, p.dir.z], [ax.x, 0, ax.z], ironGain);
  }

  // The belfry's brackets: an iron arm from the post toward the run's gate, the poles' insulator at its end.
  plan.runs.forEach((run, i) => {
    if (run.poles.length === 0) return;
    const q = plan.post[i]!, g = plan.toward[i]!;
    const y = GROUND_Y + BELFRY_POST.top - BRACKET.below;
    poles.rod("iron", [q.x, y, q.z], [run.anchor.at.x, y, run.anchor.at.z], 0.025, 0.025, fine, { gain: ironGain });
    poles.oval("iron", [run.anchor.at.x, y + 0.08, run.anchor.at.z], [[-g.z, 0, g.x], [0, 1, 0], [g.x, 0, g.z]], [0.07, 0.09, 0.07], low ? 3 : 5, low ? 5 : 8, { colour: INSULATOR_COLOUR, gain: ironGain });
  });

  const cable = new Joinery(worldMapper, tier, 0);
  const last = plan.attach.map((pts, i) => {
    const broken = new Joinery(worldMapper, tier, 0);
    const joined = new Joinery(worldMapper, tier, 0);
    for (let k = 0; k + 1 < pts.length; k++) {
      const span = spanPoints(pts[k]!, pts[k + 1]!, segs);
      if (k + 2 < pts.length) wire(cable, span);
      else {
        wire(joined, span);
        const e = pts[k + 1]!;
        // The cable comes to the second-to-last pole's insulator and hangs down that pole to a loose coil at its foot.
        const j = k - 1;
        if (j >= 0) wire(broken, hangDown(i, j, pts[k]!));
        else {
          // A run of one pole: the cable hangs down the belfry post from the bracket's insulator, no lower than 2.8 m above the ground.
          const plumb = new Float32Array(5 * 3);
          for (let q = 0; q < 5; q++) {
            plumb[q * 3] = pts[k]![0];
            plumb[q * 3 + 1] = pts[k]![1] - ((pts[k]![1] - (GROUND_Y + 2.83)) * q) / 4;
            plumb[q * 3 + 2] = pts[k]![2];
          }
          wire(broken, plumb);
        }
        // The span is broken, so nothing joins the last pole's insulator on the arm's side (where its lantern hangs): the tail hangs straight down from the arm's other insulator.
        const ax = armAxis(plan.runs[i]!.poles[k]!.dir), back = -2 * INSULATOR_OUT * plan.runs[i]!.poles[k]!.side;
        const tail = new Float32Array(4 * 3);
        for (let q = 0; q < 4; q++) {
          tail[q * 3] = e[0] + ax.x * back;
          tail[q * 3 + 1] = e[1] - (plan.tail[i]! * q) / 3;
          tail[q * 3 + 2] = e[2] + ax.z * back;
        }
        wire(broken, tail);
      }
    }
    return { broken: broken.mb.finish(), joined: joined.mb.finish() };
  });
  return { poles: poles.mb.finish(), cable: cable.mb.finish(), last };
}
