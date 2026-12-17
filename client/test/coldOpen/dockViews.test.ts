import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { PLAYER_EYE_OFFSET, PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { SEA_LEVEL } from "@csarkosh/engine/sim/olympic";
import { BODY_OVER, DOCK_END_IN, EASED, SEA_OPEN, TOWN_CLEAR, TREE_BODY, VIEW_HALF, dockFor, dockStage } from "../../src/game/coldOpen/dock.js";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { openingFor, redWindows } from "../../src/game/coldOpen/coldWorld.js";
import { aimAt } from "../../src/game/coldOpen/lookSteer.js";
import { DOCK_RED_FAR, lookedAsAPerson } from "../../src/game/coldOpen/redLook.js";
import { dockEyeY } from "../../src/game/coldOpen/wake.js";
import { walkGround } from "../../src/sim/car/start.js";
import { bearingU } from "../../src/sim/town/bearings.js";
import { baseGround, deckTopAt } from "../../src/sim/town/decks.js";
import { footGround } from "../../src/sim/footGround.js";
import { townConstrain } from "../../src/sim/town/solid.js";
import { constrainSteps, stepGround } from "../../src/sim/town/steps/field.js";
import { buildingLevels, roofHeights } from "../../src/sim/town/steps/levels.js";
import { treesInRect } from "@csarkosh/engine/sim/vegetation";
import { ALL_SEEDS } from "../inside/seeds.js";

/**
 * What she sees from where she wakes, over the 26 worlds the tests name: out to sea at 0 s, open water and no building near; and her look
 * into town, a clear line to the red window it lands on and no building's wall filling the frame beside it. Every building of the plan is a
 * box here (the pier's sheds, the ice houses, the harbour offices, the port's sheds among them; a pier itself is a deck and no box), from
 * below the ground to its roof's top as the town draws it (`buildingLevels`, `roofHeights`): stricter than the director's skyline, which
 * stops at the eaves.
 */

type Box = { id: number; kind: string; cx: number; cz: number; ux: number; uz: number; hu: number; hv: number; top: number };

const BOXES = new Map<number, Box[]>();
function boxesOf(seed: number): Box[] {
  let made = BOXES.get(seed);
  if (made === undefined) {
    const g = stepGround(seed);
    made = g.plan.buildings.filter((b) => b.kind !== "pier").map((b) => {
      const u = bearingU(b.bearing);
      return { id: b.id, kind: b.kind, cx: g.anchor.x + b.centre.x, cz: g.anchor.z + b.centre.z, ux: u.x, uz: u.z, hu: b.halfAlong, hv: b.halfAcross, top: roofHeights(b, buildingLevels(g, b)).H };
    });
    BOXES.set(seed, made);
  }
  return made;
}

/**
 * Everything else with a body at the dock, as a box to its top, built here from what the plan places (not from the chooser's list):
 * - every box of `plan.props.solids` (what a walker may not pass: vehicles, trailers, fence runs, poles, bins, mailboxes, the heavy gear, the
 *   street's and the park's solid furniture), to the top its own record is drawn to where one stands at its middle (a fence's on its run),
 *   and to no top at all where none does, so a kind the list does not know counts as tall;
 * - the gear that is no solid (buoys, a coil, a net), to its drawn top;
 * - the harbour's records (lifts, boats, the ship and barge, yard items and tanks, the burner, piles, dolphins and the log pond's boom, logs
 *   and jack ladder, the fuel float's tank and pump, the jetties' caps), to their drawn tops;
 * - the trees the forest draws within reach of the start, a metre about the trunk, with no top.
 * A harbour lamp's post is no body: thinner than a hand, it frames nothing.
 */
const BODIES = new Map<number, Box[]>();
function bodiesOf(seed: number): Box[] {
  let made = BODIES.get(seed);
  if (made === undefined) {
    const g = stepGround(seed);
    const plan = g.plan;
    const h = plan.harbour;
    const ax = g.anchor.x;
    const az = g.anchor.z;
    const base = baseGround(seed);
    const under = (x: number, z: number): number => deckTopAt(seed, ax + x, az + z) ?? base.heightAt(ax + x, az + z);
    const out: Box[] = [];
    const put = (kind: string, id: number, x: number, z: number, ux: number, uz: number, hu: number, hv: number, top: number): void => {
      out.push({ id, kind, cx: ax + x, cz: az + z, ux, uz, hu, hv, top });
    };
    const p = plan.props;
    const gearTall = (kind: string, n: number): number =>
      kind === "pots" ? n * 0.32 + 0.52 : kind === "buoys" ? 0.24 : kind === "totes" ? n * 0.36 : kind === "coil" ? 0.2 : kind === "net" ? 0.45 : kind === "firewood" ? 0.97 : kind === "propane" ? 0.75 : n * 0.15;
    const vehicleTall: Record<string, number> = { sedan: 1.5, suv: 1.9, pickup: 2.0, van: 2.2, "work truck": 2.6, camper: 3.2 };
    const binTall: Record<string, number> = { dumpster: 1.25, cart: 1.05, "cart tipped": 0.62, drum: 0.88, pallets: 0.6 };
    // What stands at a point (the town's frame), by its record: its kind and how tall it is drawn.
    const at: { x: number; z: number; kind: string; tall: number }[] = [
      ...p.gear.map((o) => ({ x: o.x, z: o.z, kind: `gear ${o.kind}`, tall: gearTall(o.kind, o.n) })),
      ...p.vehicles.map((v) => ({ x: v.x, z: v.z, kind: v.kind, tall: (vehicleTall[v.kind] ?? Infinity) + (v.load === "none" ? 0 : 0.5) })),
      ...p.trailers.map((t) => ({ x: t.x, z: t.z, kind: "trailer", tall: t.boat === "skiff" ? 1.5 : t.boat === "runabout" ? 2 : 0.6 })),
      ...p.bins.map((o) => ({ x: o.x, z: o.z, kind: o.kind, tall: binTall[o.kind] ?? Infinity })),
      ...p.poles.map((o) => ({ x: o.x, z: o.z, kind: "pole", tall: o.height })),
      ...p.mailboxes.map((o) => ({ x: o.x, z: o.z, kind: "mailbox", tall: o.kind === "cluster" ? 1.7 : 1.3 })),
      ...p.furniture.map((o) => ({ x: o.x, z: o.z, kind: o.kind, tall: o.kind === "sign post" ? 2.5 : 1.2 })),
      ...p.parks.flatMap((k) => [...k.tables, ...k.benches]).map((o) => ({ x: o.x, z: o.z, kind: "park seat", tall: 0.9 })),
    ];
    p.solids.forEach((s0, i) => {
      const x = s0.cx;
      const z = s0.cz;
      let what = at.find((r) => Math.abs(r.x - x) < 0.05 && Math.abs(r.z - z) < 0.05);
      if (what === undefined) {
        // A fence's panels: boxes along its run.
        const f = p.fences.find((f0) => {
          const dx = f0.bx - f0.ax;
          const dz = f0.bz - f0.az;
          const len2 = dx * dx + dz * dz;
          if (len2 < 1e-12) return false;
          const t = ((x - f0.ax) * dx + (z - f0.az) * dz) / len2;
          return t >= -0.01 && t <= 1.01 && Math.abs((x - f0.ax) * dz - (z - f0.az) * dx) / Math.sqrt(len2) < 0.05;
        });
        if (f !== undefined) what = { x, z, kind: "fence", tall: 1.8 };
      }
      out.push({ id: i, kind: `solid (${what?.kind ?? "unknown"})`, cx: ax + x, cz: az + z, ux: s0.ux, uz: s0.uz, hu: s0.hu, hv: s0.hv, top: what === undefined ? Infinity : under(x, z) + what.tall });
    });
    p.gear.forEach((o, i) => {
      if (o.kind === "buoys" || o.kind === "coil" || o.kind === "net") put(`gear ${o.kind}`, i, o.x, o.z, o.hx, o.hz, 0.5, 0.5, under(o.x, o.z) + gearTall(o.kind, o.n));
    });
    h.travelLifts.forEach((l, i) => put("travel lift", i, l.x, l.z, l.axis.x, l.axis.z, l.length / 2, l.span / 2, l.height));
    h.boats.forEach((b) => put("boat", b.id, b.x, b.z, b.heading.x, b.heading.z, b.length / 2, b.beam / 2, SEA_LEVEL + (b.state === "sunk" ? 1.5 : Math.max(2.5, 0.3 * b.length))));
    const t = h.terminal;
    if (t?.ship) put("ship", 0, t.ship.x, t.ship.z, t.ship.heading.x, t.ship.heading.z, t.ship.length / 2, t.ship.beam / 2, SEA_LEVEL + 12);
    if (t?.barge) put("barge", 0, t.barge.x, t.barge.z, t.barge.heading.x, t.barge.heading.z, t.barge.length / 2, t.barge.beam / 2, SEA_LEVEL + 3);
    [...(t?.yard ?? []), ...h.tanks].forEach((y, i) => put(y.kind, i, y.x, y.z, 1, 0, y.halfX, y.halfZ, under(y.x, y.z) + y.height));
    if (h.burner !== null) put("burner", 0, h.burner.x, h.burner.z, 1, 0, h.burner.radius, h.burner.radius, under(h.burner.x, h.burner.z) + h.burner.height);
    const pond = h.logPond;
    [...h.pilings.flatMap((f) => f.piles), ...h.dolphins, ...(pond?.piles ?? [])].forEach((o, i) => put(`${o.kind} pile`, i, o.x, o.z, 1, 0, o.radius, o.radius, o.top));
    (pond?.logs ?? []).forEach((l, i) => put("log", i, l.x, l.z, l.heading.x, l.heading.z, l.length / 2, l.radius, SEA_LEVEL + 2 * l.radius));
    if (pond?.jackLadder) {
      const jl = pond.jackLadder;
      const len = Math.hypot(jl.b.x - jl.a.x, jl.b.z - jl.a.z);
      put("jack ladder", 0, (jl.a.x + jl.b.x) / 2, (jl.a.z + jl.b.z) / 2, (jl.b.x - jl.a.x) / len, (jl.b.z - jl.a.z) / len, len / 2, jl.width / 2, jl.top + 3);
    }
    const ff = h.fuelFloat;
    const float = ff === null ? undefined : plan.decks[ff.float];
    if (ff !== null && float !== undefined) {
      put("fuel tank", 0, ff.tank.x, ff.tank.z, 1, 0, 1.1, 1.1, float.top + 1.9);
      put("fuel pump", 0, ff.tank.x, ff.tank.z - 3.2, 1, 0, 0.18, 0.15, float.top + 1.8);
    }
    h.jetties.forEach((j, i) => {
      const len = Math.hypot(j.tip.x - j.root.x, j.tip.z - j.root.z);
      if (len > 1e-6) put("jetty", i, (j.root.x + j.tip.x) / 2, (j.root.z + j.tip.z) / 2, (j.tip.x - j.root.x) / len, (j.tip.z - j.root.z) / len, len / 2, j.halfCap, j.top);
    });
    const d = dockFor(seed);
    const r = TOWN_CLEAR + 2;
    treesInRect(seed, d.x - r, d.z - r, d.x + r, d.z + r).forEach((tr, i) => out.push({ id: i, kind: "tree", cx: tr.x, cz: tr.z, ux: 1, uz: 0, hu: TREE_BODY, hv: TREE_BODY, top: Infinity }));
    made = out;
    BODIES.set(seed, made);
  }
  return made;
}

/** The part of the ground track from (x0, z0) along (dx, dz), from 0 to 1, over a box's footprint, or null. */
function clip(b: Box, x0: number, z0: number, dx: number, dz: number): [number, number] | null {
  const ox = x0 - b.cx;
  const oz = z0 - b.cz;
  let t0 = 0;
  let t1 = 1;
  for (const [p, d, h] of [[ox * b.ux + oz * b.uz, dx * b.ux + dz * b.uz, b.hu], [ox * b.uz - oz * b.ux, dx * b.uz - dz * b.ux, b.hv]] as const) {
    if (Math.abs(d) < 1e-12) {
      if (Math.abs(p) > h) return null;
      continue;
    }
    let a = (-h - p) / d;
    let c = (h - p) / d;
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, c);
    if (t0 > t1) return null;
  }
  return [t0, t1];
}

/** Which of `boxes` the line from the eye to a point passes through under their tops. */
function lineThrough(boxes: readonly Box[], e: { x: number; y: number; z: number }, p: { x: number; y: number; z: number }): string[] {
  const out: string[] = [];
  for (const b of boxes) {
    const span = clip(b, e.x, e.z, p.x - e.x, p.z - e.z);
    if (span === null) continue;
    const low = Math.min(e.y + (p.y - e.y) * span[0], e.y + (p.y - e.y) * span[1]);
    if (low < b.top) out.push(`${b.kind} #${b.id} at ${(span[0] * Math.hypot(p.x - e.x, p.z - e.z)).toFixed(1)} m`);
  }
  return out;
}

/** The nearest of `boxes` whose footprint lies within `reach` metres of (x, z) and within `half` radians of `yaw`, as rays a degree apart: its distance, or null. */
function nearestInFrame(boxes: readonly Box[], x: number, z: number, yaw: number, half: number, reach: number): { d: number; what: string } | null {
  let best: { d: number; what: string } | null = null;
  const step = Math.PI / 180;
  for (let a = -half; a <= half + 1e-9; a += step) {
    const dx = Math.sin(yaw + a) * reach;
    const dz = Math.cos(yaw + a) * reach;
    for (const b of boxes) {
      const span = clip(b, x, z, dx, dz);
      if (span === null) continue;
      const d = span[0] * reach;
      if (best === null || d < best.d) best = { d, what: `${b.kind} #${b.id}` };
    }
  }
  return best;
}

/** Her town look's target on a seed, as `openingFor` chooses it: the nearest red window a person at the dock's start looks at, else the point inland. */
function townLookOf(seed: number): { eye: { x: number; y: number; z: number }; at: { x: number; y: number; z: number } } {
  const town = directorTown(seed, walkGround(seed));
  const dock = dockFor(seed);
  const eye = { x: dock.x, y: dockEyeY(seed, dock), z: dock.z };
  const reds = redWindows(seed, eye, town, DOCK_RED_FAR).filter((r) => lookedAsAPerson(dock, eye.y, r, DOCK_RED_FAR));
  const at = reds.length === 0
    ? { x: dock.x + dock.inland.x * 60, y: eye.y + 4, z: dock.z + dock.inland.z * 60 }
    : reds.reduce((a, c) => (Math.hypot(a.x - dock.x, a.z - dock.z) <= Math.hypot(c.x - dock.x, c.z - dock.z) ? a : c));
  return { eye, at };
}

describe("what she sees from where she wakes", () => {
  it("looks into town along a line clear of every building's box, sheds and port buildings included, with no wall in the frame within TOWN_CLEAR", () => {
    const bad: string[] = [];
    for (const seed of ALL_SEEDS) {
      const { eye, at } = townLookOf(seed);
      // The replica is the opening's own look.
      const look = openingFor(seed, false, directorTown(seed, walkGround(seed))).keys.at(-1)!.look;
      const want = aimAt(eye, at);
      expect(look.yaw, `seed ${seed}`).toBeCloseTo(want.yaw, 9);
      expect(look.pitch, `seed ${seed}`).toBeCloseTo(want.pitch, 9);
      const through = lineThrough(boxesOf(seed), eye, at);
      if (through.length > 0) bad.push(`seed ${seed}: the line passes through ${through.join(", ")}`);
      const wall = nearestInFrame(boxesOf(seed), eye.x, eye.z, look.yaw, VIEW_HALF, TOWN_CLEAR);
      if (wall !== null) bad.push(`seed ${seed}: ${wall.what} ${wall.d.toFixed(1)} m off in the town look's frame`);
    }
    expect(bad).toEqual([]);
  }, timeLimit(900_000));

  it("faces open water at 0 s: no building within SEA_OPEN in the seaward frame (EASED of it on the eased step, seed 4 alone), and water straight ahead that far", () => {
    const bad: string[] = [];
    const eased: number[] = [];
    for (const seed of ALL_SEEDS) {
      const d = dockFor(seed);
      expect(d.kind, `seed ${seed}`).toBe("pier");
      // Never the loose step, which judges neither look. The eased step only where every pier's clear place has a body in it: seed 4,
      // whose piers' ends all stand within TOWN_CLEAR of a stack of crab pots 2.1 to 3.1 m over the deck (or of a building).
      const stage = dockStage(d);
      expect(stage, `seed ${seed}`).not.toBe("loose");
      if (stage === "eased") eased.push(seed);
      const open = stage === "eased" ? SEA_OPEN * EASED : SEA_OPEN;
      const wall = nearestInFrame(boxesOf(seed), d.x, d.z, d.yaw, VIEW_HALF, open);
      if (wall !== null) bad.push(`seed ${seed}: ${wall.what} ${wall.d.toFixed(1)} m off in the seaward frame`);
      const base = baseGround(seed);
      for (let t = DOCK_END_IN + 0.05; t <= open; t += 0.25) {
        const x = d.x + Math.sin(d.yaw) * t;
        const z = d.z + Math.cos(d.yaw) * t;
        if (base.heightAt(x, z) >= SEA_LEVEL) {
          bad.push(`seed ${seed}: ground above the sea ${t.toFixed(1)} m ahead`);
          break;
        }
        if (t < DOCK_END_IN + 2 && deckTopAt(seed, x, z) !== null) {
          bad.push(`seed ${seed}: a deck ${t.toFixed(1)} m ahead`);
          break;
        }
      }
    }
    expect(eased).toEqual([4]);
    expect(bad).toEqual([]);
  }, timeLimit(900_000));

  it("stands clear where she wakes: a walker's hull there is pushed by nothing (no bollard, gear or rail), so her way home starts walkable", () => {
    const pushed: string[] = [];
    for (const seed of ALL_SEEDS) {
      const d = dockFor(seed);
      const foot = footGround(seed);
      const pos = { x: d.x, y: foot.heightAt(d.x, d.z) + PLAYER_HALF.y, z: d.z };
      const vel = { x: 0, y: 0, z: 0 };
      constrainSteps(seed, foot, pos, vel);
      townConstrain({ forest: { seed } }, pos, vel);
      const off = Math.hypot(pos.x - d.x, pos.z - d.z);
      if (off >= 1e-3) pushed.push(`seed ${seed}: pushed ${off.toFixed(3)} m at (${d.x.toFixed(2)}, ${d.z.toFixed(2)})`);
    }
    expect(pushed).toEqual([]);
  }, timeLimit(240_000));

  it("has nothing with a body (a travel lift, a boat, a yard's stack, a pile, a tree) within TOWN_CLEAR in either look's frame, the game's world named", () => {
    expect(ALL_SEEDS).toContain(1175766972);
    const bad: string[] = [];
    for (const seed of ALL_SEEDS) {
      const d = dockFor(seed);
      const { eye } = townLookOf(seed);
      // A body under the deck she stands on (a pile's head, a skiff's gunwale) is under her feet, not in her look.
      const deck = eye.y - (PLAYER_HALF.y + PLAYER_EYE_OFFSET);
      const tall = bodiesOf(seed).filter((b) => b.top > deck + BODY_OVER);
      const look = openingFor(seed, false, directorTown(seed, walkGround(seed))).keys.at(-1)!.look;
      const sea = nearestInFrame(tall, d.x, d.z, d.yaw, VIEW_HALF, TOWN_CLEAR);
      if (sea !== null) bad.push(`seed ${seed}: ${sea.what} ${sea.d.toFixed(1)} m off in the seaward frame`);
      const town = nearestInFrame(tall, eye.x, eye.z, look.yaw, VIEW_HALF, TOWN_CLEAR);
      if (town !== null) bad.push(`seed ${seed}: ${town.what} ${town.d.toFixed(1)} m off in the town look's frame`);
    }
    expect(bad).toEqual([]);
  }, timeLimit(900_000));

  it("measures its frames as the test does: a building beside the line is seen, one behind is not", () => {
    // (The constants the chooser and these checks share.)
    expect([SEA_OPEN, VIEW_HALF]).toEqual([30, (40 * Math.PI) / 180]);
    expect(TOWN_CLEAR).toBeGreaterThanOrEqual(12);
    // The bodies' rule here (a tree a metre about its trunk; nothing under half a metre over her deck counts) is the chooser's.
    expect([BODY_OVER, TREE_BODY]).toEqual([0.5, 1]);
    // A wall 10 m wide and 8 m tall, 20 m ahead of an eye at the origin looking along +z (yaw 0), its face square to the look.
    const wall: Box = { id: 1, kind: "shed", cx: 0, cz: 21, ux: 1, uz: 0, hu: 5, hv: 1, top: 8 };
    const eye = { x: 0, y: 1.6, z: 0 };
    // The line to a point past it at eye height passes through it, at its face; over its top, or to one side of it, it does not.
    expect(lineThrough([wall], eye, { x: 0, y: 1.6, z: 40 })).toEqual(["shed #1 at 20.0 m"]);
    expect(lineThrough([wall], eye, { x: 0, y: 30, z: 40 })).toEqual([]);
    expect(lineThrough([wall], eye, { x: 12, y: 1.6, z: 40 })).toEqual([]);
    // Short of it, nothing: the line stops before the wall.
    expect(lineThrough([wall], eye, { x: 0, y: 1.6, z: 15 })).toEqual([]);
    // In the frame ahead, it is found at its face; with a reach short of it, or behind the eye, or wholly outside the frame to one side, it is not.
    expect(nearestInFrame([wall], 0, 0, 0, VIEW_HALF, 30)).toEqual({ d: expect.closeTo(20, 6) as number, what: "shed #1" });
    expect(nearestInFrame([wall], 0, 0, 0, VIEW_HALF, 15)).toBeNull();
    expect(nearestInFrame([wall], 0, 0, Math.PI, VIEW_HALF, 30)).toBeNull();
    const beside: Box = { ...wall, id: 2, cx: 25, cz: 10 };
    expect(nearestInFrame([beside], 0, 0, 0, VIEW_HALF, 30)).toBeNull();
    // Of two in the frame, the nearer; the edge of the frame counts: a wall at 40 degrees off the look is caught only at its edge.
    const nearer: Box = { ...wall, id: 3, cz: 14 };
    expect(nearestInFrame([wall, nearer], 0, 0, 0, VIEW_HALF, 30)?.what).toBe("shed #3");
    const edge: Box = { id: 4, kind: "shed", cx: Math.sin(VIEW_HALF) * 20, cz: Math.cos(VIEW_HALF) * 20, ux: 1, uz: 0, hu: 0.5, hv: 0.5, top: 8 };
    expect(nearestInFrame([edge], 0, 0, 0, VIEW_HALF, 30)?.what).toBe("shed #4");
    expect(nearestInFrame([edge], 0, 0, 0, VIEW_HALF - (5 * Math.PI) / 180, 30)).toBeNull();
  });
});
