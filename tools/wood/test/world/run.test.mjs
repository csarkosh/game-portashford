import { expect, it } from "vitest";
import { actionsFor, doorsOf, end, mended, newProgress } from "../../../../client/src/wood/world/progress.ts";
import { Run } from "../../../../client/src/wood/world/run.ts";
import { solve } from "../../../../client/src/wood/world/solve.ts";
import { blocked, inChurch, route } from "../../../../client/src/wood/world/walk.ts";
import { WORLD_GEN } from "../../../../client/src/wood/world/version.ts";

const DT = 1 / 30;
const SEEDS = [1, 7, 19, 250, 4294967295];
const ORDERS = [
  [0, 1, 2],
  [2, 0, 1],
];
const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const IDLE = { forward: 0, strafe: 0, yaw: 0, sprint: false, use: false };

// One tick of the run, with its clock kept in `run.clock`.
function tick(run, input) {
  run.tick(input, DT);
  run.clock = (run.clock ?? 0) + DT;
}

// Follows `route` with real ticks, never teleporting. `each` is called after every tick.
function walkTo(run, p, each) {
  const way = route(run.world, doorsOf(run.world, run.progress), run.player, p);
  expect(way.length, "a route to " + JSON.stringify(p)).toBeGreaterThan(0);
  for (let i = 0; i < way.length; i++) {
    const w = way[i];
    const last = i === way.length - 1;
    for (let n = 0; n < 400; n++) {
      const d = dist(run.player, w);
      if (d < (last ? 0.2 : 0.12)) break;
      if (n === 399) throw new Error("stuck on the way to " + JSON.stringify(w) + " from " + JSON.stringify(run.player) + " seed " + run.world.seed + " leg " + i + " of " + JSON.stringify(way) + " bell " + run.bell.active + run.bell.kind);
      const yaw = Math.atan2(w.x - run.player.x, w.z - run.player.z);
      tick(run, { forward: 1, strafe: 0, yaw, sprint: d > 1, use: false });
      each?.(run);
    }
  }
}

// Holds `use` until the progress changes (or the run is won).
function doIt(run) {
  const before = JSON.stringify(run.progress);
  for (let n = 0; n < 60; n++) {
    tick(run, { ...IDLE, use: true });
    if (run.phase === "won" || JSON.stringify(run.progress) !== before) break;
  }
  tick(run, IDLE);
  expect(JSON.stringify(run.progress) !== before || run.phase === "won").toBe(true);
}

function waitHome(run, each) {
  for (let n = 0; n < 90 / DT; n++) {
    if (!run.bell.active && !run.bell.warned && run.safe) return;
    tick(run, IDLE);
    each?.(run);
  }
  throw new Error("the hunt never ended");
}

const phoneAt = (run) => actionsFor(run.world, newProgress()).find((a) => a.kind === "phone").at;

// Plays the solved steps; `onStep(run, step, index)` runs before each step and returns true to stop there.
function play(seed, order, onStep, each) {
  const run = new Run({ seed });
  const steps = solve(run.world, order).steps;
  for (let k = 0; k < steps.length; k++) {
    const step = steps[k];
    if (onStep?.(run, step, k)) return { run, steps, k };
    if (step.kind === "phone" && run.progress.read && step.part !== 2) continue;
    walkTo(run, step.at, each);
    doIt(run);
    if (step.kind === "splice") {
      walkTo(run, phoneAt(run), each);
      waitHome(run, each);
    }
  }
  return { run, steps, k: steps.length };
}

it("a run is played to the end", { timeout: 600000 }, () => {
  for (const seed of SEEDS)
    for (const order of ORDERS) {
      const { run } = play(seed, order);
      expect(run.phase, "seed " + seed + " order " + order).toBe("won");
    }
});

it("no hunt before the phone is lifted", { timeout: 120000 }, () => {
  const run = new Run({ seed: 7 });
  const goals = actionsFor(run.world, newProgress())
    .filter((a) => a.kind !== "phone")
    .map((a) => a.at)
    .filter((p) => route(run.world, doorsOf(run.world, run.progress), run.player, p).length > 0);
  expect(goals.length).toBeGreaterThan(0);
  const wild = [];
  let g = 0;
  while ((run.clock ?? 0) < 180) {
    walkTo(run, goals[g % goals.length], (r) => {
      if (r.bell.warned || r.bell.active) wild.push(r.clock);
    });
    g++;
  }
  expect(wild).toEqual([]);
  expect(run.cues.filter((c) => c === "chain" || c === "toll" || c === "phone")).toEqual([]);
  expect(run.progress.read).toBe(false);
});

it("a splice starts a hunt that ends inside the wall", { timeout: 120000 }, () => {
  const { run } = play(1, [0, 1, 2], (r, step) => step.kind === "splice");
  const world = run.world;
  const steps = solve(world, [0, 1, 2]).steps;
  const splice = steps.find((s) => s.kind === "splice");
  expect(run.cues).not.toContain("phone");
  walkTo(run, splice.at);
  doIt(run);
  expect(run.cues).toContain("phone");
  expect(run.bell.kind).toBe("script");
  // the clock of each toll and clear since the splice
  let tolled = -1,
    cleared = -1,
    sawActive = false,
    read = run.cues.length;
  const seen = (r) => {
    if (r.bell.active) sawActive = true;
    for (; read < r.cues.length; read++) {
      if (r.cues[read] === "toll") tolled = r.clock;
      if (r.cues[read] === "clear" && cleared < 0) cleared = r.clock;
    }
  };
  walkTo(run, phoneAt(run), seen);
  expect(inChurch(world, run.player)).toBe(true);
  for (let n = 0; n < 90 / DT && cleared < 0; n++) {
    tick(run, IDLE);
    seen(run);
  }
  expect(sawActive).toBe(true);
  expect(tolled).toBeGreaterThan(0);
  expect(cleared).toBeGreaterThan(0);
  expect(cleared - tolled).toBeGreaterThanOrEqual(6 - 2 * DT);
  expect(run.bell.active).toBe(false);
  expect(run.safe).toBe(true);
});

it("the compass never points through a wall", { timeout: 300000 }, () => {
  let n = 0,
    sampled = 0,
    idle = 0;
  const bad = [];
  const sample = (run) => {
    if (++n % 25 !== 0 || sampled >= 200) return;
    sampled++;
    const t = run.target;
    if (blocked(run.world, doorsOf(run.world, run.progress), run.player, t)) bad.push({ at: run.player, to: t });
    if (t.x === run.player.x && t.z === run.player.z) idle++;
  };
  for (const seed of [7, 250]) play(seed, [0, 1, 2], undefined, sample);
  expect(sampled).toBe(200);
  expect(bad).toEqual([]);
  expect(idle).toBeLessThan(sampled);
});

it("the compass leads home during a hunt, and stands still with no way", { timeout: 60000 }, () => {
  const { run, steps } = play(7, [0, 1, 2], (r, step) => step.kind === "splice");
  const splice = steps.find((s) => s.kind === "splice");
  walkTo(run, splice.at);
  doIt(run);
  const world = run.world;
  const doors = doorsOf(world, run.progress);
  // outside the wall in a hunt: the way to the nearest gate leads on
  expect(run.safe).toBe(false);
  const t = run.target;
  expect(dist(t, run.player)).toBeGreaterThan(0.5);
  expect(blocked(world, doors, run.player, t)).toBe(false);
  // from the thicket no route exists: the compass stays on the player
  run.player = { x: world.tower.x + world.radius * 3, z: world.tower.z + world.radius * 3 };
  expect(run.target).toEqual(run.player);
});

function untilFirstSplice(seed) {
  const { run, steps } = play(seed, [0, 1, 2], (r, step) => step.kind === "splice");
  const step = steps.find((s) => s.kind === "splice");
  walkTo(run, step.at);
  return { run, step };
}

it("caught in a repair's hunt, the last step is undone", { timeout: 120000 }, () => {
  const { run, step } = untilFirstSplice(1);
  const world = run.world;
  const area = step.area;
  doIt(run);
  expect(mended(world, run.progress) & (1 << area)).toBeTruthy();
  const held = { ...run.progress };
  const bellStep = run.bell.step;
  run.caught();
  expect(run.phase).toBe("caught");
  const next = run.restart();
  expect(next.world).toBe(world);
  expect(next.phase).toBe("walk");
  expect(next.progress.stages[area]).toBe(end(world, area) - 1);
  expect(mended(world, next.progress)).toBe(mended(world, held) & ~(1 << area));
  expect(next.progress.read).toBe(true);
  expect(next.progress.records).toBe(held.records);
  expect(next.progress.tools).toBe(held.tools);
  expect(next.progress.gates).toBe(held.gates);
  expect(dist(next.player, step.at)).toBeLessThan(0.5);
  expect(next.bell.active).toBe(false);
  expect(next.bell.warned).toBe(false);
  expect(next.bell.kind).toBe("roam");
  expect(next.bell.step).toBe(bellStep);
  for (let n = 0; n < 20; n++) tick(next, IDLE);
  expect(next.bell.active).toBe(false);
  // doing the step again starts the hunt again
  doIt(next);
  expect(next.cues).toContain("phone");
  expect(next.bell.kind).toBe("script");
  expect(mended(world, next.progress)).toBe(mended(world, held));
});

it("caught in a roaming hunt, nothing is undone", { timeout: 120000 }, () => {
  // after the first repair is home and its hunt over, move on to the next area and be caught there
  const { run } = play(7, [0, 1, 2], (r, step) => step.kind === "record" && mended(r.world, r.progress) !== 0);
  const world = run.world;
  expect(run.bell.kind).toBe("roam");
  expect(mended(world, run.progress)).not.toBe(0);
  const record = actionsFor(world, run.progress).find((a) => a.kind === "record");
  walkTo(run, record.at);
  doIt(run);
  const held = JSON.parse(JSON.stringify(run.progress));
  const from = { ...run.player };
  run.bell.tollIn(0.5); // a roaming hunt
  for (let n = 0; n < 30; n++) tick(run, IDLE);
  expect(run.bell.kind).toBe("roam");
  expect(run.bell.active).toBe(true);
  run.caught();
  const next = run.restart();
  expect(next.progress).toEqual(held);
  expect(dist(next.player, from)).toBeGreaterThan(5);
  expect(next.world).toBe(world);
  // it wakes at the last repair
  const spliced = solve(world, [0, 1, 2]).steps.find((s) => s.kind === "splice");
  expect(dist(next.player, spliced.at)).toBeLessThan(0.5);
  expect(next.bell.active).toBe(false);
});

it("caught before any repair, it wakes at the trailhead with nothing lost", { timeout: 60000 }, () => {
  const run = new Run({ seed: 19 });
  walkTo(run, phoneAt(run));
  doIt(run);
  expect(run.progress.read).toBe(true);
  run.caught();
  const next = run.restart();
  expect(next.progress).toEqual(run.progress);
  expect(next.player).toEqual(run.world.start);
});

it("a paired run keeps the repair when caught", { timeout: 120000 }, () => {
  const { run, step } = untilFirstSplice(1);
  run.bell.paired = true;
  doIt(run);
  const held = JSON.parse(JSON.stringify(run.progress));
  run.caught();
  const next = run.restart();
  expect(next.progress).toEqual(held);
  expect(mended(run.world, next.progress) & (1 << step.area)).toBeTruthy();
});

it("a save from another generator starts fresh", { timeout: 120000 }, () => {
  const { run } = play(7, [0, 1, 2], (r, step) => step.kind === "splice");
  expect(run.progress).not.toEqual(newProgress());
  const fresh = new Run({ ...run.save, gen: WORLD_GEN + 1 });
  expect(fresh.progress).toEqual(newProgress());
  expect(fresh.player).toEqual(fresh.world.start);
  expect(fresh.save.gen).toBe(WORLD_GEN);
  expect(new Run({ seed: 7 }).save.checkpoint).toBeNull();
});

it("a save round-trips", { timeout: 300000 }, () => {
  let moments = 0,
    n = 0;
  const check = (run) => {
    if (++n % 400 !== 0 || moments >= 10) return;
    moments++;
    const save = JSON.parse(JSON.stringify(run.save));
    expect(new Run(run.save).save).toEqual(save);
    expect(new Run(JSON.parse(JSON.stringify(run.save))).save).toEqual(save);
  };
  play(7, [1, 0, 2], undefined, check);
  expect(moments).toBe(10);
  const { run } = play(7, [1, 0, 2]);
  expect(run.save.progress.stages).toEqual(run.progress.stages);
  expect(new Run(run.save).save).toEqual(run.save);
});

it("shares progress and beats with a partner", { timeout: 60000 }, () => {
  const a = new Run({ seed: 7 });
  const b = new Run({ seed: 7 });
  walkTo(a, phoneAt(a));
  doIt(a);
  b.shareProgress(a.progress);
  expect(b.progress.read).toBe(true);
  expect(b.progress).toEqual(a.progress);
  a.bell.tollIn(1);
  const beat = a.takeBeat();
  expect(beat).not.toBeNull();
  b.adopt(beat);
  expect(b.snapshot().step).toBe(beat.step);
  expect(a.takeBeat()).toBeNull();
});
