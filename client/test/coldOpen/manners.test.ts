import "../../src/terrain.js";
import { appendFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { WalkHome } from "../../src/game/coldOpen/walkHome.js";
import { emptyStage } from "../../src/game/coldOpen/director.js";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { walkGround } from "../../src/sim/car/start.js";
import { along } from "../../src/game/coldOpen/passage.js";
import { coverClear, insideCover } from "../../src/game/coldOpen/cover.js";
import { legClear, standsClear } from "../../src/game/coldOpen/home.js";
import { distance, type Point } from "../../src/game/coldOpen/hunt.js";
import { Stalker } from "../../src/game/coldOpen/stalker.js";
import { Gaze } from "../../src/game/coldOpen/gaze.js";
import { GAZE, PAIR, STATUE, tierFor } from "../../src/game/coldOpen/tiers.js";
import { LAMP_RADIUS } from "../../src/game/town/watchLights.js";
import { towns } from "../../src/ascent/night.js";
import { apartSpots, type Ground, type Manner } from "../../src/game/coldOpen/searchGround.js";

type Night = { token: string; layout: number; walk: WalkHome; seed: number; label: string };
const nights: Night[] = [];
const build = (index: number, layout: number): Night => {
  const token = towns[index]!, seed = seedFromToken(token);
  const walk = new WalkHome(seed, directorTown(seed, walkGround(seed)), emptyStage(), false, 0);
  walk.planNight(layout);
  return { token, layout, walk, seed, label: token + " " + layout };
};
beforeAll(() => {
  for (let i = 0; i < towns.length; i++) for (const layout of [i, i + 3761 * towns.length]) nights.push(build(i, layout));
}, timeLimit(600_000));

/** The figures of a run go to a file when `MANNERS_OUT` is set (the console is silent here). */
const say = (text: string): void => { if (process.env.MANNERS_OUT) appendFileSync(process.env.MANNERS_OUT, text + "\n"); };

describe("the manners over the 20 nights", () => {
  it("are dealt by the rules, from the night's seed, and all four appear", () => {
    const seen = new Set<Manner>(), first: Record<string, number> = {};
    const rows: string[] = [];
    for (const { walk, label } of nights) {
      const m = walk.grounds.map(g => g.manner!);
      rows.push(label + ": " + walk.grounds.map(g => "g" + g.index + " leg " + g.leg + " " + g.manner).join(", "));
      expect(m.every(Boolean), label).toBe(true);
      expect(["searcher", "statue"], label).toContain(m[0]);
      const middle = walk.grounds.filter(g => g.leg === 2).map(g => g.manner!);
      expect(middle.length, label).toBe(2);
      expect(middle[0], label).not.toBe(middle[1]);
      for (const k of middle) expect(["searcher", "statue", "blocker"], label).toContain(k);
      expect(["pair", "blocker"], label).toContain(m.at(-1));
      expect(new Set(m).size, label).toBeGreaterThanOrEqual(3);
      for (const k of m) seen.add(k);
      first[m[0]!] = (first[m[0]!] ?? 0) + 1;
    }
    expect([...seen].sort()).toEqual(["blocker", "pair", "searcher", "statue"]);
    for (const [k, n] of Object.entries(first)) expect(n / nights.length, "first ground " + k).toBeLessThanOrEqual(0.6);
    say("MANNERS BY NIGHT\n" + rows.join("\n") + "\nfirst grounds: " + JSON.stringify(first));
  });

  it("give a blocker its place on the road and keep the cover off it", () => {
    for (const { walk, seed, label } of nights) {
      for (const g of walk.grounds) {
        expect(g.line?.length, label).toBeGreaterThan(3);
        if (g.manner !== "blocker") { expect(g.centre, label).toBeUndefined(); continue; }
        const c = g.centre!;
        expect(standsClear(seed, c.x, c.z), label).toBe(true);
        expect(insideCover(walk.cover, c.x, c.z, 0.4), label).toBe(false);
        expect(g.spots.some(s => s.x === c.x && s.z === c.z) || g.spots.some(s => distance(s, c) <= 1), label).toBe(true);
        const mid = (g.from + g.to) / 2, at = g.line!.reduce((a, b) => (Math.abs(b.path - mid) < Math.abs(a.path - mid) ? b : a));
        expect(distance(at, c), label).toBeLessThan(1e-9);
        expect(Math.abs(at.path - mid), label).toBeLessThan(2);
      }
    }
  });
});

// ---- the scripted player --------------------------------------------------------------------------------------------------------------
const DT = 0.05, WALK = 5.25, CROUCH = 2.15, DROP = 0.5;

/** The point `lat` m to the left of the route at `path` (the side `searchGround.ts` calls +1). */
function at(walk: WalkHome, path: number, lat: number): Point {
  const p = along(walk.route, path), a = along(walk.route, path - 1), b = along(walk.route, path + 1);
  const d = distance(a, b) || 1;
  return { x: p.x + (b.z - a.z) / d * lat, z: p.z - (b.x - a.x) / d * lat };
}
const lateral = (walk: WalkHome, p: Point, path: number): number => {
  const q = at(walk, path, 0), n = at(walk, path, 1);
  return (p.x - q.x) * (n.x - q.x) + (p.z - q.z) * (n.z - q.z);
};
const open = (n: Night, g: Ground, lat: number, from: number, to: number): boolean => {
  for (let path = from; path <= to; path += 0.5) {
    const p = at(n.walk, path, lat);
    if (!standsClear(n.seed, p.x, p.z) || insideCover(n.walk.cover, p.x, p.z, 0.4)) return false;
  }
  return g.index >= 0;
};
const makeStalker = (n: Night): Stalker => new Stalker(
  (a, b) => n.walk.sightClear(a, b, true), (x, z) => standsClear(n.seed, x, z) && !insideCover(n.walk.cover, x, z, 0.3), n.layout, n.walk.refuges, LAMP_RADIUS);

/** Where to stand to pass a body 2 m off (1.6 at the least) on the side the player is already on, or on the side with room; null when there is none. */
function pass(n: Night, g: Ground, body: Point, path: number, lat: number, tangent: Point, hold = 1.11): { target: number; at: number } | null {
  const fwd = (body.x - at(n.walk, path, lat).x) * tangent.x + (body.z - at(n.walk, path, lat).z) * tangent.z;
  const bp = path + fwd, bl = lateral(n.walk, body, bp);
  const first = lat >= bl ? 1 : -1;
  // Already clear of it on this side by more than its reach: hold the lane.
  if (Math.abs(lat - bl) >= hold && open(n, g, lat, bp - 6, bp + 6)) return { target: lat, at: bp };
  for (const d of [2.2, 1.9, 1.6, 1.4]) for (const side of [first, -first]) {
    const l = bl + side * d;
    if (open(n, g, l, bp - 6, bp + 6)) return { target: l, at: bp };
  }
  return null;
}
const tangentAt = (walk: WalkHome, path: number): Point => {
  const a = along(walk.route, path), b = along(walk.route, path + 1), d = distance(a, b) || 1;
  return { x: (b.x - a.x) / d, z: (b.z - a.z) / d };
};

/** A walker looks at any creature this close (m) while passing it. */
const PASSING = 4;

type Outcome = { dead: string | null; closest: number; special?: string; seconds: number; lateral?: number };
const lit = (n: Night, p: Point) => n.walk.refuges.some(r => distance(r, p) < LAMP_RADIUS);

/** A statue: a walking player down the road's middle who goes round it, two metres off, on the side with room, looking at it whenever it is beyond 25 m and, inside 25 m, in glances of 0.3 s each second (0.9 s of every 3). */
function statueWalk(n: Night, g: Ground, glance: (gap: number, inside: number) => boolean): Outcome {
  const st = makeStalker(n), gz = new Gaze();
  // Down the middle, and round it late: the statue lands in the lane the player is in, so the lane is left only when it is near.
  let lat = 0, special: string | undefined;
  let path = g.from, t = 0, inside = -1, closest = Infinity, target = lat, key = "";
  const base = lat;
  const tier = tierFor(g.leg);
  st.enter(g, tier, at(n.walk, path, lat));
  const end = Math.min(n.walk.route.at(-1)!.path - 3, g.to + 60);
  while (path < end && t < 240) {
    const p = at(n.walk, path, lat);
    const body = st.body, gap = body ? distance(body, p) : Infinity;
    if (path > g.to && gap >= STATUE.end) break;
    if (gap <= GAZE.range) inside = inside < 0 ? 0 : inside + DT;
    // The body in the way within 6.5 m is gone round, two metres off it on the side the player is on (else the other); otherwise the player is back on the open side.
    if (body && gap < 6.5) {
      const k = body.x + "," + body.z + "," + Math.round(lat * 10);
      if (k !== key) {
        key = k;
        const w = pass(n, g, body, path, lat, tangentAt(n.walk, path));
        if (w && w.at >= path - 2) target = w.target; else if (!w) special = "no room to pass at path " + Math.round(path);
        else target = base;
      }
    } else if (gap >= 6.5) { key = ""; target = base; }
    // A step sideways is at the pace, not on top of it: the forward step is what is left.
    const side = Math.max(-4 * DT, Math.min(4 * DT, target - lat));
    lat += side;
    const forward = Math.sqrt(Math.max(0, (WALK * DT) * (WALK * DT) - side * side));
    // A person passing a statue inside its reach looks at it, whatever the glance phase: the scripted look only decides the rest of the time (the count stays the real one).
    const look = !body ? false : gap > GAZE.range || gap < PASSING ? true : glance(gap, inside);
    const shown = !!body && st.shown >= 0.5;
    st.step({ dt: DT, at: p, yaw: 0, drop: 0, running: false, speed: WALK, floor: "concrete", safe: lit(n, p), looked: look && shown });
    gz.step(DT, look && shown, body ? distance(body, p) : null, look && shown);
    if (st.body) closest = Math.min(closest, distance(st.body, p));
    if (gz.dead) return { dead: "stare", closest, special, seconds: t, lateral: lat };
    path += forward;
    t += DT;
  }
  return { dead: null, closest, special, seconds: t, lateral: lat };
}

/**
 * A pair: a walking player down the road's middle, two creatures (the second coming in behind at a third of the ground). The player looks at the nearer
 * creature only, for the glance, once it is within 25 m; a creature beyond 25 m and ahead is in view (frozen, uncounted), and one behind or the farther
 * one is not looked at. Each creature has its own count. The player goes round a creature ahead within 6.5 m, two metres off it, on the side with room.
 */
function pairWalk(n: Night, g: Ground, glance: (inside: number) => boolean): Outcome & { entry: number | null; apart: number | null; closestBy: number[] } {
  const ss = [makeStalker(n), makeStalker(n)], gz = [new Gaze(), new Gaze()];
  let special: string | undefined, entry: number | null = null, apart: number | null = null;
  let lat = 0, path = g.from, t = 0, inside = -1, target = 0, key = "";
  const closestBy = [Infinity, Infinity];
  const tier = tierFor(g.leg);
  ss[0]!.enter(g, tier, at(n.walk, path, lat));
  const end = Math.min(n.walk.route.at(-1)!.path - 3, g.to + 60);
  const back = (s: Stalker, p: Point) => (s.body!.x - p.x) * tangentAt(n.walk, path).x + (s.body!.z - p.z) * tangentAt(n.walk, path).z < 0;
  while (path < end && t < 300) {
    const p = at(n.walk, path, lat);
    if (entry === null && path >= g.from + (g.to - g.from) * PAIR.enter && ss[0]!.body) {
      if (ss[1]!.enterSecond(g, tier, p, apartSpots(n.walk.route, path, p, ss[0]!.body, g.to))) {
        entry = path;
        apart = angleAt(p, ss[0]!.body, ss[1]!.body!);
      }
    }
    const bodies = ss.map(s => s.body), gaps = bodies.map(b => (b ? distance(b, p) : Infinity));
    if (path > g.to && gaps.every(x => x >= STATUE.end)) break;
    const nearest = gaps[0]! <= gaps[1]! ? 0 : 1;
    if (gaps[nearest]! <= GAZE.range) inside = inside < 0 ? 0 : inside + DT;
    // The nearest creature ahead within 6.5 m is gone round, two metres off it on the side the player is on (else the other); otherwise the player is back on the open side.
    const ahead = ss.map((s, i) => (s.body && gaps[i]! < 6.5 && !back(s, p) ? i : -1)).filter(i => i >= 0).sort((a, b) => gaps[a]! - gaps[b]!)[0];
    if (ahead !== undefined) {
      const body = bodies[ahead]!, k = body.x + "," + body.z + "," + Math.round(lat * 10);
      if (k !== key) {
        key = k;
        const w = pass(n, g, body, path, lat, tangentAt(n.walk, path), 1.75);
        if (w && w.at >= path - 2) target = w.target; else if (!w) special = "no room to pass at path " + Math.round(path); else target = 0;
      }
    } else if (gaps.every(x => x >= 6.5)) { key = ""; target = 0; }
    const side = Math.max(-4 * DT, Math.min(4 * DT, target - lat));
    lat += side;
    const forward = Math.sqrt(Math.max(0, (WALK * DT) * (WALK * DT) - side * side));
    for (let i = 0; i < 2; i++) {
      const s = ss[i]!, b = bodies[i];
      // As the statue's walker: a creature within `PASSING` m is looked at while passing it, whatever the glance phase (a person does), and its count is the real one.
      const look = !b ? false : gaps[i]! < PASSING ? true : gaps[i]! > GAZE.range ? !back(s, p) : i === nearest && glance(inside);
      const shown = !!b && s.shown >= 0.5;
      s.step({ dt: DT, at: p, yaw: 0, drop: 0, running: false, speed: WALK, floor: "concrete", safe: lit(n, p), looked: look && shown });
      gz[i]!.step(DT, look && shown, b ? distance(b, p) : null, look && shown);
      if (s.body) closestBy[i] = Math.min(closestBy[i]!, distance(s.body, p));
      if (gz[i]!.dead) return { dead: "stare", closest: Math.min(...closestBy), special, seconds: t, lateral: lat, entry, apart, closestBy };
    }
    path += forward;
    t += DT;
  }
  return { dead: null, closest: Math.min(...closestBy), special, seconds: t, lateral: lat, entry, apart, closestBy };
}
const angleAt = (at: Point, a: Point, b: Point): number => {
  const ax = a.x - at.x, az = a.z - at.z, bx = b.x - at.x, bz = b.z - at.z;
  return Math.acos((ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz))) * 180 / Math.PI;
};

/** A blocker: a crouched player who never looks at it, going down the middle and, six metres short of it, over to the far side by two metres. */
function blockerWalk(n: Night, g: Ground): Outcome {
  const st = makeStalker(n), gz = new Gaze();
  let path = g.from, lat = 0, target = 0, decided = false, special: string | undefined, t = 0, closest = Infinity;
  const tier = tierFor(g.leg);
  st.enter(g, tier, at(n.walk, path, 0));
  const end = Math.min(n.walk.route.at(-1)!.path - 3, g.to + 60);
  while (path < end && t < 400) {
    const p = at(n.walk, path, lat), body = st.body;
    const gap = body ? distance(body, p) : Infinity;
    if (path > g.to && gap >= STATUE.end) break;
    if (!decided && body && gap <= 6.5) {
      decided = true;
      const bp = path + 6, bl = lateral(n.walk, body, bp);
      const sides = bl > 0.3 ? [-1, 1] : bl < -0.3 ? [1, -1] : [1, -1].sort((a, b) => Number(open(n, g, b * 2.1, bp - 8, bp + 8)) - Number(open(n, g, a * 2.1, bp - 8, bp + 8)));
      target = NaN;
      for (const d of [2.1, 1.8, 1.5]) for (const side of sides) {
        const l = bl + side * d;
        if (Number.isNaN(target) && open(n, g, l, bp - 8, bp + 8)) target = l;
      }
      if (Number.isNaN(target)) { target = 0; special = "no room beside the blocker"; }
    }
    if (decided) lat += Math.max(-1.2 * DT, Math.min(1.2 * DT, target - lat));
    st.step({ dt: DT, at: p, yaw: 0, drop: DROP, running: false, speed: CROUCH, floor: "concrete", safe: lit(n, p), looked: false });
    gz.step(DT, false, body ? distance(body, p) : null, false);
    if (st.body) closest = Math.min(closest, distance(st.body, p));
    if (st.mode === "aggressive") return { dead: "woke", closest, special, seconds: t, lateral: lat };
    path += CROUCH * DT;
    t += DT;
  }
  return { dead: null, closest, special, seconds: t, lateral: lat };
}

/**
 * A searcher: a crouched player who goes on down the road only while the step ahead is out of its sight, holds behind whatever hides them while it
 * is not, and when seen goes to the nearest place behind a piece of cover (`sightClear`, crouched) that hides them from where it stands now.
 */
function searcherWalk(n: Night, g: Ground): Outcome & { waited: number; hid: number; spotted: number } {
  const st = makeStalker(n), gz = new Gaze();
  const tier = tierFor(g.leg), reach = tier.sight[1];
  const mine = n.walk.cover.filter(c => c.ground === g.index);
  let p = at(n.walk, g.from, 0), path = g.from, t = 0, closest = Infinity, waited = 0, hid = 0, spotted = 0;
  st.enter(g, tier, p);
  const end = Math.min(n.walk.route.at(-1)!.path - 3, g.to + 4);
  const seenAt = (body: Point | null, q: Point) => !!body && distance(body, q) < reach && n.walk.sightClear(body, q, true);
  const walkable = (a: Point, b: Point) => legClear(n.seed, a.x, a.z, b.x, b.z) && coverClear(n.walk.cover, a, b, true);
  const toward = (a: Point, b: Point, d: number): Point => { const gap = distance(a, b); return gap <= d ? b : { x: a.x + (b.x - a.x) / gap * d, z: a.z + (b.z - a.z) / gap * d }; };
  // A step toward `b`, turned aside by up to 90 degrees (in 30 degree turns, the lesser first) when a piece or a wall is in the way.
  const steer = (a: Point, b: Point, d: number): Point => {
    const gap = distance(a, b) || 1, ux = (b.x - a.x) / gap, uz = (b.z - a.z) / gap;
    for (const [c, sn] of [[1, 0], [0.866, 0.5], [0.866, -0.5], [0.5, 0.866], [0.5, -0.866], [0, 1], [0, -1]] as const) {
      const q = { x: a.x + (ux * c - uz * sn) * d, z: a.z + (uz * c + ux * sn) * d };
      if (walkable(a, q) && !insideCover(n.walk.cover, q.x, q.z, 0.4) && standsClear(n.seed, q.x, q.z)) return q;
    }
    return a;
  };
  let hide: Point | null = null;
  while (path < end && t < 300) {
    const body = st.body, step = CROUCH * DT;
    const here = seenAt(body, p);
    const goal = at(n.walk, path + 3, 0);
    let move: Point = p;
    if (here) {
      // Seen: the nearest standing place behind a piece, out of its sight from where it stands now, and a clear walk to it.
      if (!hide || seenAt(body, hide)) {
        hide = null;
        let best = Infinity;
        for (const c of mine) {
          if (distance(c, p) > 14) continue;
          const vx = -c.uz, vz = c.ux;
          for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
            const q = { x: c.x + c.ux * a * (c.halfLong + 0.9) + vx * b * (c.halfWide + 0.9), z: c.z + c.uz * a * (c.halfLong + 0.9) + vz * b * (c.halfWide + 0.9) };
            if (!standsClear(n.seed, q.x, q.z) || insideCover(n.walk.cover, q.x, q.z, 0.4) || seenAt(body, q) || !walkable(p, q)) continue;
            const d = distance(p, q);
            if (d < best) { best = d; hide = q; }
          }
        }
      }
      if (hide) { move = steer(p, hide, step); hid++; } else move = steer(p, goal, step);
    } else {
      // Goes on only while the next four metres are out of its sight (sampled each metre).
      const q = steer(p, goal, step);
      let free = q !== p;
      // Not near it either, in sight or not: it may jump to where it can see (never within 6 m).
      for (let d = 1; free && d <= 4; d++) { const r = toward(q, goal, d - 1); free = !seenAt(body, r) && !(body && distance(body, r) < reach + 0.5); }
      if (free) { move = q; hide = null; } else waited += DT;
    }
    const moved = distance(p, move);
    if (moved > 0) {
      const a = along(n.walk.route, path), b = along(n.walk.route, path + 1), d = distance(a, b) || 1;
      path += ((move.x - p.x) * (b.x - a.x) + (move.z - p.z) * (b.z - a.z)) / d;
    }
    p = move;
    st.step({ dt: DT, at: p, yaw: 0, drop: DROP, running: false, speed: moved / DT, floor: "concrete", safe: lit(n, p), looked: false });
    const shown = !!st.body && st.shown >= 0.5;
    gz.step(DT, false, st.body ? distance(st.body, p) : null, shown);
    if (st.body) closest = Math.min(closest, distance(st.body, p));
    if (st.mode === "aggressive") spotted++;
    t += DT;
  }
  return { dead: path >= end ? null : "stuck", closest, seconds: t, waited, hid, spotted };
}

describe("every night can still be finished", () => {
  const glances: Record<string, (inside: number) => boolean> = {
    "one 1 s look in every 3": inside => inside % 3 < 1,
    "0.3 s glances each second": inside => inside % 1 < 0.3,
  };
  for (const [name, glance] of Object.entries(glances)) {
    it("past a statue: a walker who looks as " + name + " inside 25 m (and always beyond it) is never killed", () => {
      const report: string[] = [];
      for (const n of nights) for (const g of n.walk.grounds) {
        if (g.manner !== "statue") continue;
        const out = statueWalk(n, g, (_gap, inside) => glance(inside));
        report.push(n.label + " g" + g.index + " " + g.manner + ": " + (out.dead ?? "through") + ", closest " + out.closest.toFixed(1) + " m, " + out.seconds.toFixed(0) + " s" + (out.special ? " (" + out.special + ")" : ""));
        expect(out.special, n.label + " g" + g.index).toBeUndefined();
        expect(out.dead, n.label + " g" + g.index + " " + report.at(-1)).toBeNull();
      }
      say("STATUE WALKS, " + name + "\n" + report.join("\n"));
    }, timeLimit(300_000));
  }

  for (const [name, glance] of Object.entries(glances)) {
    it("past a pair: a walker who looks at the nearer creature as " + name + " inside 25 m gets through every pair ground, never within 1.5 m of either", () => {
      const report: string[] = [];
      let grounds = 0;
      for (const n of nights) for (const g of n.walk.grounds) {
        if (g.manner !== "pair") continue;
        grounds++;
        const out = pairWalk(n, g, glance);
        report.push(n.label + " g" + g.index + ": " + (out.dead ?? "through") + ", closest " + out.closestBy.map(x => x.toFixed(1)).join(" / ") + " m, second in at " + (out.entry === null ? "never" : (out.entry - g.from).toFixed(0) + " m") + ", apart " + (out.apart?.toFixed(0) ?? "-") + " deg, " + out.seconds.toFixed(0) + " s" + (out.special ? " (" + out.special + ")" : ""));
        expect(out.entry, n.label + " g" + g.index + " second enters: " + JSON.stringify(out)).not.toBeNull();
        expect(out.apart!, n.label + " g" + g.index + " angle").toBeGreaterThan(120);
        expect(out.special, n.label + " g" + g.index).toBeUndefined();
        expect(out.dead, n.label + " g" + g.index + " " + report.at(-1)).toBeNull();
        expect(out.closest, n.label + " g" + g.index + " " + report.at(-1)).toBeGreaterThanOrEqual(1.5);
      }
      expect(grounds).toBeGreaterThanOrEqual(10);
      say("PAIR WALKS, " + name + " (stop " + PAIR.stop + ")\n" + report.join("\n"));
    }, timeLimit(300_000));
  }

  it("past a blocker: a crouched player who never looks is never woken", () => {
    const report: string[] = [];
    for (const n of nights) for (const g of n.walk.grounds) {
      if (g.manner !== "blocker") continue;
      const out = blockerWalk(n, g);
      report.push(n.label + " g" + g.index + ": " + (out.dead ?? "through") + ", closest " + out.closest.toFixed(1) + " m, lateral " + out.lateral!.toFixed(1) + (out.special ? " (" + out.special + ")" : ""));
      expect(out.special, n.label + " g" + g.index).toBeUndefined();
      expect(out.dead, n.label + " g" + g.index + " " + report.at(-1)).toBeNull();
    }
    say("BLOCKER WALKS\n" + report.join("\n"));
  }, timeLimit(300_000));

  it("past a searcher: a crouched player who goes from cover to cover gets through all but a few grounds, and is never stared dead", () => {
    // The searcher is the earlier manner, unchanged; this walker is a simple one (it hides only from where the monster stands now), so the bar is a share, not every ground.
    const report: string[] = [];
    let through = 0, all = 0;
    for (const n of nights) for (const g of n.walk.grounds) {
      if (g.manner !== "searcher") continue;
      const out = searcherWalk(n, g);
      all++;
      if (out.dead === null) through++;
      report.push(n.label + " g" + g.index + ": " + (out.dead ?? "through") + ", closest " + out.closest.toFixed(1) + " m, " + out.seconds.toFixed(0) + " s, waited " + out.waited.toFixed(0) + " s, hid " + out.hid + " steps, hunted " + out.spotted + " steps");
      expect(out.dead === "stare", n.label + " g" + g.index).toBe(false);
    }
    say("SEARCHER WALKS: " + through + " of " + all + " grounds through\n" + report.join("\n"));
    expect(through / all).toBeGreaterThanOrEqual(0.9);
  }, timeLimit(900_000));
});
