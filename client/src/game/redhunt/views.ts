/**
 * The fixed camera views a look check is taken from, computed from a run's world so every seed has the same eleven: where each stands and
 * which way it faces (yaw in radians, 0 along +z, the walker's own yaw). A pure function of the world: nothing here draws or moves anything.
 *
 * - `start`: the trailhead, facing the tower.
 * - `tower-10`: 10 m from the tower on the line from the start, facing it.
 * - `glade-out`: at church gate 0, facing out along main path 0 (toward where it leaves the glade).
 * - `path-mid`: the midpoint, by length, of main path 0 from the glade to its end, facing along it away from the church.
 * - `path-deep`: 14 m back along its path from the walkable path point farthest from the tower (that path's midpoint if it is shorter), facing
 *   along the path toward the tower's side, so the view looks down a trail with the path's end behind it.
 * - `site-gate`: 4 m outside area 0's entrance, facing it.
 * - `site-in`: the centre of area 0's first cell, facing `ahead`.
 * - `church-19`, `church-10`: on the church's axis (`churchFrame`) 19 m and 10 m in front of the tower toward gate 0, facing the tower.
 * - `phone-1`: at the phone's action spot (1.5 m from the tower toward gate 0, where the rules have it), facing the tower.
 * - `gate-side`: 6 m outside church gate 1 on the tower-to-gate line, then 3 m to that line's left, facing the tower.
 * - `gate-mill`, `gate-well`, `gate-lodge`: 4 m outside each area's entrance on its `ahead` line, facing it (`site-gate` is the first of them).
 * - `pole-near`: on the centre line of run 0's main path, 7 m before (on the church's side of) the point nearest the run's pole of index 2, facing that pole.
 * - `mark-near`: 3 m from the first way mark of path 0, on the side of the path's centre line, facing it.
 * - `shortcut-out`: 5 m outside area 0's shortcut gate on its outward normal, facing it.
 * - `fence-corner`: inside area 0, 3.5 m from the outline corner farthest from the church, on the bisector pointing into the site, facing the corner (moved along the bisector, 2 to 5 m from the corner, until a body stands on ground there).
 * A church view that is not on ground is moved toward the tower in 0.5 m steps until it is; one of the way to a site, in 0.5 m steps toward the
 * place it looks at (the path's centre line, the gate, the corner).
 */
import type { Point } from "../../wood/region.js";
import { actionsFor, newProgress } from "../../wood/world/progress.js";
import { churchFrame, churchPoint } from "./churchFrame.js";
import { cellCentre } from "../../wood/world/geom.js";
import { edgeLine } from "./siteFrame.js";
import { cellAt, onGround } from "../../wood/world/walk.js";
import type { World } from "../../wood/world/types.js";

export type View = { name: string; x: number; z: number; yaw: number };

/** A body's radius on the ground the views must stand on. */
const STAND_R = 0.35;

const yawTo = (from: Point, to: Point): number => Math.atan2(to.x - from.x, to.z - from.z);

const gap = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.z - a.z);
const same = (a: Point, b: Point): boolean => a.x === b.x && a.z === b.z;

/**
 * The yaw of the way from `from` along `line`, turned about if need be so that it leads away from `tower`. `ahead` is the index of the first
 * point of the line past `from` (the points before it are behind): the nearest point of each side that differs from `from` gives that side's
 * direction, so no yaw is made of two equal points, and of the two the one that leads further from the tower is taken.
 */
export function facingAlong(tower: Point, from: Point, line: Point[], ahead: number): number {
  const forward = line.slice(ahead).find((q) => !same(q, from));
  const back = line.slice(0, Math.max(0, ahead)).reverse().find((q) => !same(q, from));
  const dirs = [forward, back].filter((q): q is Point => q !== undefined).map((q) => ({ x: q.x - from.x, z: q.z - from.z }));
  const leads = (d: { x: number; z: number }): number => d.x * (from.x - tower.x) + d.z * (from.z - tower.z);
  const best = dirs.reduce<{ x: number; z: number } | null>((m, d) => (m === null || leads(d) > leads(m) ? d : m), null);
  if (best === null) return yawTo(from, tower) + Math.PI;
  const flip = leads(best) < 0 ? -1 : 1;
  return Math.atan2(best.x * flip, best.z * flip);
}

/** The point half way along a line by length (repeated points ignored), with the yaw along the segment it is on, away from `tower`. */
export function chainMid(tower: Point, chain: Point[]): { x: number; z: number; yaw: number } {
  const line = chain.filter((q, i) => i === 0 || !same(chain[i - 1] as Point, q));
  let left = 0;
  for (let i = 1; i < line.length; i++) left += gap(line[i - 1] as Point, line[i] as Point);
  left /= 2;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1] as Point;
    const b = line[i] as Point;
    const step = gap(a, b);
    if (left <= step) {
      const mid = { x: a.x + (b.x - a.x) * (left / step), z: a.z + (b.z - a.z) * (left / step) };
      return { ...mid, yaw: facingAlong(tower, mid, line, i) };
    }
    left -= step;
  }
  const only = line[0] ?? tower;
  return { x: only.x, z: only.z, yaw: facingAlong(tower, only, line, 0) };
}

/**
 * `sexton-near`, the one view that is not the world's alone (it needs a Sexton, so a hunt): the walker stands `away` metres (4) from `at`, the Sexton, on the line toward `from`, the walker's own place now, facing it. If that
 * is not ground for a body, the bearing is turned in steps of PI/8, alternately each way, until it is; null if no bearing is. Pure.
 */
export function nearSexton(world: World, at: Point, from: Point, away = 4): View | null {
  const base = Math.atan2(from.x - at.x, from.z - at.z);
  for (let k = 0; k < 16; k++) {
    const turn = (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
    const p = { x: at.x + Math.sin(base + turn) * away, z: at.z + Math.cos(base + turn) * away };
    if (onGround(world, p, STAND_R)) return { name: "sexton-near", x: p.x, z: p.z, yaw: yawTo(p, at) };
  }
  return null;
}

export function viewsOf(world: World): View[] {
  const { tower, start } = world;
  const view = (name: string, at: Point, yaw: number): View => ({ name, x: at.x, z: at.z, yaw });
  const out: View[] = [view("start", start, yawTo(start, tower))];

  const far = Math.hypot(start.x - tower.x, start.z - tower.z) || 1;
  const t10 = { x: tower.x + ((start.x - tower.x) / far) * 10, z: tower.z + ((start.z - tower.z) / far) * 10 };
  out.push(view("tower-10", t10, yawTo(t10, tower)));

  // Main path 0 as one line: its pieces in order, from the glade out to its end, repeated points left out.
  const chain: Point[] = [];
  for (const path of world.paths) {
    if (path.kind !== "main" || path.site !== 0) continue;
    for (const q of path.line) {
      const last = chain[chain.length - 1];
      if (last === undefined || !same(last, q)) chain.push(q);
    }
  }
  const gate = world.gates[0].at;
  // At the church gate, facing out along the path: toward its first point that is not the gate itself.
  out.push(view("glade-out", gate, facingAlong(tower, gate, [gate, ...chain], 1)));
  const mid = chainMid(tower, chain);
  out.push(view("path-mid", mid, mid.yaw));

  const at = (list: Point[], i: number): Point => list[Math.max(0, Math.min(list.length - 1, i))] ?? start;
  // The walkable path point farthest from the tower, and the path it is on.
  let deepest: { line: Point[]; i: number; d: number } | null = null;
  for (const path of world.paths) {
    for (let i = 0; i < path.line.length; i++) {
      const d = gap(tower, at(path.line, i));
      if (deepest !== null && d <= deepest.d) continue;
      if (onGround(world, at(path.line, i), STAND_R)) deepest = { line: path.line, i, d };
    }
  }
  if (deepest === null) {
    out.push(view("path-deep", start, yawTo(start, tower)));
  } else {
    // 14 m back along that path from the farthest point (its midpoint when the path is shorter), looking down the path toward the tower's side:
    // the trail through the wood, with the end of the path behind the camera.
    const line = deepest.line;
    let before = 0;
    for (let j = 1; j <= deepest.i; j++) before += gap(at(line, j - 1), at(line, j));
    let whole = 0;
    for (let j = 1; j < line.length; j++) whole += gap(at(line, j - 1), at(line, j));
    let left = before >= 14 ? before - 14 : whole / 2;
    let stand = at(line, 0);
    let ahead = 1;
    for (let j = 1; j < line.length; j++) {
      const a = at(line, j - 1);
      const b = at(line, j);
      const step = gap(a, b);
      if (left <= step) {
        const f = step === 0 ? 0 : left / step;
        stand = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
        ahead = j;
        break;
      }
      left -= step;
    }
    out.push(view("path-deep", stand, facingAlong(tower, stand, line, ahead) + Math.PI));
  }

  const area = world.areas[0];
  const aheadYaw = Math.atan2(area.ahead.x, area.ahead.z);
  out.push(view("site-gate", { x: area.origin.x - area.ahead.x * 4, z: area.origin.z - area.ahead.z * 4 }, aheadYaw));
  out.push(view("site-in", cellCentre(area, area.layout.main[0] ?? 0), aheadYaw));

  // The church's views: the frame's axis, the phone's spot, and the side of gate 1.
  const frame = churchFrame(world);
  const grounded = (want: Point): Point => {
    const d = gap(want, tower);
    for (let k = 0; k * 0.5 < d; k++) {
      const f = (k * 0.5) / d;
      const p = { x: want.x + (tower.x - want.x) * f, z: want.z + (tower.z - want.z) * f };
      if (onGround(world, p, STAND_R)) return p;
    }
    return want;
  };
  const facing = (name: string, at: Point): void => void out.push(view(name, at, yawTo(at, tower)));
  facing("church-19", grounded(churchPoint(frame, 0, 19)));
  facing("church-10", grounded(churchPoint(frame, 0, 10)));
  const phone = actionsFor(world, newProgress()).find((a) => a.kind === "phone");
  if (phone === undefined) throw new Error("the world has no phone action");
  facing("phone-1", phone.at);
  const g1 = world.gates[1].at;
  const dg = gap(tower, g1) || 1;
  const ux = (g1.x - tower.x) / dg;
  const uz = (g1.z - tower.z) / dg;
  // Left of a viewer facing the tower (facing -u; +x is on the right when facing +z): (uz, -ux).
  facing("gate-side", grounded({ x: g1.x + ux * 6 + uz * 3, z: g1.z + uz * 6 - ux * 3 }));

  // The views of the way to a site. A place that is not on ground is moved toward `anchor` in 0.5 m steps until it is.
  const groundedToward = (want: Point, anchor: Point): Point => {
    const d = gap(want, anchor);
    for (let k = 0; k * 0.5 < d - 1e-9; k++) {
      const f = (k * 0.5) / d;
      const p = { x: want.x + (anchor.x - want.x) * f, z: want.z + (anchor.z - want.z) * f };
      if (onGround(world, p, STAND_R)) return p;
    }
    return want;
  };
  const looking = (name: string, want: Point, anchor: Point, target: Point): void => {
    // It faces along the way it was asked from: from `want` to `target`, whether or not the 0.5 m steps took it nearer.
    out.push(view(name, groundedToward(want, anchor), yawTo(want, target)));
  };
  ["mill", "well", "lodge"].forEach((theme, i) => {
    const a = world.areas[i] as World["areas"][number];
    looking("gate-" + theme, { x: a.origin.x - a.ahead.x * 4, z: a.origin.z - a.ahead.z * 4 }, a.origin, a.origin);
  });

  // pole-near: the point of main path 0's line nearest run 0's pole 2, then 7 m back along the line toward the church.
  const pole = world.poles[0]?.[2] ?? world.poles[0]?.[world.poles[0].length - 1];
  if (pole === undefined) throw new Error("the world has no poles in run 0 (seed " + world.seed + ")");
  let nearest = 0;
  let nearestD = Infinity;
  const arcs: number[] = [0];
  for (let i = 0; i < chain.length; i++) {
    if (i > 0) arcs.push((arcs[i - 1] as number) + gap(chain[i - 1] as Point, chain[i] as Point));
    const d = gap(chain[i] as Point, pole);
    if (d < nearestD) {
      nearestD = d;
      nearest = i;
    }
  }
  const want = Math.max(0, (arcs[nearest] as number) - 7);
  let standAt: Point = chain[0] ?? gate;
  for (let i = 1; i < chain.length; i++) {
    const s0 = arcs[i - 1] as number;
    const s1 = arcs[i] as number;
    if (want <= s1) {
      const f = s1 === s0 ? 0 : (want - s0) / (s1 - s0);
      const a = chain[i - 1] as Point;
      const b = chain[i] as Point;
      standAt = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
      break;
    }
  }
  looking("pole-near", standAt, chain[nearest] ?? standAt, pole);

  // mark-near: 3 m from path 0's first mark toward the path's centre line (and past it, when the mark is nearer than that).
  const mark = world.marks.find((m) => m.path === 0) ?? world.marks[0];
  if (mark === undefined) throw new Error("the world has no way marks (seed " + world.seed + ")");
  const line0 = world.paths[0]?.line ?? [];
  let centre: Point = line0[0] ?? mark.at;
  let centreD = Infinity;
  for (let i = 0; i + 1 < line0.length; i++) {
    const a = line0[i] as Point;
    const b = line0[i + 1] as Point;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((mark.at.x - a.x) * dx + (mark.at.z - a.z) * dz) / l2));
    const q = { x: a.x + dx * t, z: a.z + dz * t };
    const d = gap(q, mark.at);
    if (d < centreD) {
      centreD = d;
      centre = q;
    }
  }
  const toCentre = centreD > 1e-9 ? { x: (centre.x - mark.at.x) / centreD, z: (centre.z - mark.at.z) / centreD } : { x: (tower.x - mark.at.x) / (gap(tower, mark.at) || 1), z: (tower.z - mark.at.z) / (gap(tower, mark.at) || 1) };
  looking("mark-near", { x: mark.at.x + toCentre.x * 3, z: mark.at.z + toCentre.z * 3 }, centre, mark.at);

  // shortcut-out: 5 m outside area 0's shortcut gate (the middle of its edge) on the edge's outward normal.
  const sc = area.layout.shortcut;
  const edge = edgeLine(area, sc.cell, sc.side);
  const gateMid = { x: (edge.a.x + edge.b.x) / 2, z: (edge.a.z + edge.b.z) / 2 };
  looking("shortcut-out", { x: gateMid.x + edge.out.x * 5, z: gateMid.z + edge.out.z * 5 }, gateMid, gateMid);

  // fence-corner: the corner of area 0's cells farthest from the church (a corner of its outline); the bisector points into the site, toward the middle of the cells that meet at it.
  const cornersOf = (ci: number): Point[] => {
    const mid = cellCentre(area, ci);
    return [-0.5, 0.5].flatMap((du) => [-0.5, 0.5].map((dv) => ({ x: mid.x + area.right.x * du * area.cell + area.ahead.x * dv * area.cell, z: mid.z + area.right.z * du * area.cell + area.ahead.z * dv * area.cell })));
  };
  let corner: Point = area.origin;
  let cornerD = -1;
  for (let ci = 0; ci < area.layout.cells.length; ci++) {
    for (const p of cornersOf(ci)) {
      const d = gap(p, tower);
      if (d > cornerD + 1e-9) {
        cornerD = d;
        corner = p;
      }
    }
  }
  const meet: Point[] = [];
  for (let ci = 0; ci < area.layout.cells.length; ci++) if (cornersOf(ci).some((p) => gap(p, corner) < 1e-6)) meet.push(cellCentre(area, ci));
  const mx = meet.reduce((n, q) => n + q.x, 0) / (meet.length || 1);
  const mz = meet.reduce((n, q) => n + q.z, 0) / (meet.length || 1);
  const outLen = gap(corner, { x: mx, z: mz }) || 1;
  // The view stands inside the site on the bisector, 3.5 m from the corner; if that is not on ground for a body, nearer the corner in 0.25 m steps to 2 m, then farther from it to 5 m.
  const inward = { x: (mx - corner.x) / outLen, z: (mz - corner.z) / outLen };
  const offsets: number[] = [];
  for (let d = 3.5; d >= 2 - 1e-9; d -= 0.25) offsets.push(d);
  for (let d = 3.75; d <= 5 + 1e-9; d += 0.25) offsets.push(d);
  const cornerStand = offsets.map((d) => ({ x: corner.x + inward.x * d, z: corner.z + inward.z * d })).find((p) => onGround(world, p, 0.29) && cellAt(world, p)?.area === 0);
  if (cornerStand === undefined) throw new Error("no place for fence-corner on the ground in area 0 (seed " + world.seed + ")");
  out.push(view("fence-corner", cornerStand, yawTo(cornerStand, corner)));
  return out;
}
