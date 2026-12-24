import { expect, it } from "vitest";
import { makeWorld } from "../../../../client/src/wood/world/place.ts";
import { actionAt, actionsFor, apply, doorsOf, end, mended, newProgress } from "../../../../client/src/wood/world/progress.ts";
import { Run } from "../../../../client/src/wood/world/run.ts";
import { solve } from "../../../../client/src/wood/world/solve.ts";
import { blocked, inChurch, onGround, route } from "../../../../client/src/wood/world/walk.ts";
import { segDist } from "../../../../client/src/wood/world/geom.ts";
import { constrain } from "../../../../client/src/wood/world/walk.ts";
import { WORLD_GEN } from "../../../../client/src/wood/world/version.ts";

const DT = 1 / 30;
const SEEDS = [1, 7, 19, 250, 4294967295];
const ORDERS = [
  [0, 1, 2],
  [2, 0, 1],
];
const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const IDLE = { forward: 0, strafe: 0, yaw: 0, sprint: false, use: false };

// One tick of the run, with its clock kept in `run.clock`. The walkers of the older tests do not flee a hunt and are
// not what those tests are about, so a capture does not end them (`mortal` lets it).
function tick(run, input, mortal = false) {
  const walking = run.phase === "walk";
  // Nor does a hand drag them off their work: a walker who cannot die would be held for ever.
  if (!mortal) {
    // This fixture exercises static routes only. The mortal runs below retain solid crowds.
    for (const s of run.crowd) s.solid=false;
    run.pursuit.pulling = null;
    run.pursuit.exposure = 0;
  }
  run.tick(input, DT);
  run.clock = (run.clock ?? 0) + DT;
  if (!mortal && walking && run.phase === "caught") run.phase = "walk";
}
const live = (run, input) => tick(run, input, true);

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

it("the compass never points through a wall", { timeout: 600000 }, () => {
  let sampled = 0,
    idle = 0;
  const bad = [];
  const sample = (run) => {
    sampled++;
    const t = run.target;
    if (blocked(run.world, doorsOf(run.world, run.progress), run.player, t)) bad.push({ at: run.player, to: t });
    if (t.x === run.player.x && t.z === run.player.z) idle++;
  };
  for (const seed of [7, 250]) play(seed, [0, 1, 2], undefined, sample);
  expect(sampled).toBeGreaterThanOrEqual(200);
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

it("caught before the phone is lifted, it wakes at the trailhead", { timeout: 60000 }, () => {
  const run = new Run({ seed: 19 });
  run.caught();
  const next = run.restart();
  expect(next.progress).toEqual(run.progress);
  expect(next.player).toEqual(run.world.start);
});

it("caught after the phone and before any repair, it wakes at the phone with nothing lost", { timeout: 60000 }, () => {
  const run = new Run({ seed: 19 });
  const phone = phoneAt(run);
  walkTo(run, phone);
  doIt(run);
  expect(run.progress.read).toBe(true);
  run.caught();
  const next = run.restart();
  expect(next.progress).toEqual(run.progress);
  expect(dist(next.player, phone)).toBeLessThan(0.5);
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

it("a save round-trips", { timeout: 600000 }, () => {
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

it("the compass is never through a wall after a stray off the route", { timeout: 600000 }, () => {
  const bad = [];
  let strays = 0;
  const check = (run) => {
    const t = run.target;
    if (blocked(run.world, doorsOf(run.world, run.progress), run.player, t)) bad.push({ at: run.player, to: t });
  };
  for (const seed of [7, 250]) {
    play(seed, [0, 1, 2], (run) => {
      // at the start of each step, wander in eight directions by real ticks, asking for the compass all the while
      for (let d = 0; d < 8; d++) {
        const yaw = (d * Math.PI) / 4;
        for (let n = 0; n < 24; n++) {
          tick(run, { forward: 1, strafe: 0, yaw, sprint: false, use: false });
          check(run);
          strays++;
        }
      }
      return false;
    }, check);
  }
  expect(strays).toBeGreaterThan(100);
  expect(bad).toEqual([]);
});

const MALFORMED = (world) => {
  const ok = { gen: WORLD_GEN, seed: 7, progress: newProgress(), checkpoint: null };
  const pr = (o) => ({ ...ok, progress: { ...newProgress(), ...o } });
  return [
    { ...ok, progress: undefined },
    { ...ok, progress: null },
    { ...ok, progress: { read: true } },
    { ...ok, progress: { read: true, stages: [0, 0] } },
    pr({ read: "yes" }),
    pr({ stages: [end(world, 0) + 1, 0, 0] }),
    pr({ stages: [-1, 0, 0] }),
    pr({ stages: [0.5, 0, 0] }),
    pr({ stages: [NaN, 0, 0] }),
    pr({ gates: 8 }),
    pr({ tools: 4 }),
    pr({ records: 8 }),
    pr({ last: 3 }),
    pr({ gates: Infinity }),
    { ...ok, checkpoint: { x: 1e5, z: 1e5 } },
    { ...ok, checkpoint: { x: NaN } },
    { ...ok, checkpoint: { x: 0, z: Infinity } },
    { ...ok, checkpoint: "here" },
    { ...ok, checkpoint: { x: 0, z: 0, extra: 1 }, bell: {} },
    { ...ok, bell: { step: 1 } },
    { ...ok, bell: { step: NaN, active: false, kind: "roam", remaining: 1, real: true, lastThird: 0, lastFalse: false, lastEcho: false, lastLength: null } },
    { ...ok, bell: null },
    { seed: 7, progress: newProgress() },
    { seed: 7 },
  ];
};

it("a malformed save starts fresh and never throws", { timeout: 120000 }, () => {
  const world = makeWorld(7);
  const list = MALFORMED(world);
  expect(list.length).toBeGreaterThanOrEqual(10);
  list.forEach((save, i) => {
    let run;
    expect(() => (run = new Run(save)), "save " + i).not.toThrow();
    expect(run.progress, "save " + i).toEqual(newProgress());
    expect(run.player, "save " + i).toEqual(run.world.start);
    expect(onGround(run.world, run.player, 0.29), "save " + i).toBe(true);
    expect(run.bell.paired, "save " + i).toBe(false);
    expect(run.save.checkpoint).toBeNull();
  });
});

it("a time step that is not a positive number does nothing, and a long one counts as a quarter second", { timeout: 60000 }, () => {
  for (const dt of [NaN, Infinity, 0, -1, -Infinity]) {
    const run = new Run({ seed: 7 });
    run.player = phoneAt(run);
    const at = { ...run.player };
    for (let n = 0; n < 5; n++) run.tick({ forward: 1, strafe: 0, yaw: 0, sprint: true, use: true }, dt);
    expect(run.progress.read, "dt " + dt).toBe(false);
    expect(run.player, "dt " + dt).toEqual(at);
    expect(run.bell.sinceRing, "dt " + dt).toBe(99);
  }
  const run = new Run({ seed: 7 });
  run.player = phoneAt(run);
  const at = { ...run.player };
  run.tick({ forward: 1, strafe: 0, yaw: 0, sprint: true, use: true }, 1e9);
  expect(run.progress.read).toBe(false);
  expect(dist(run.player, at)).toBeLessThanOrEqual(5.6 * 0.25 + 1e-9);
  expect(Number.isFinite(run.bell.sinceRing)).toBe(true);
});

// A player standing at the point `d` metres from the church wall along the line through the church gate `i`.
const byGate = (world, i, d) => {
  const g = world.gates[i].at;
  const len = dist(g, world.tower);
  return {
    x: world.tower.x + ((g.x - world.tower.x) / len) * (world.wall + d),
    z: world.tower.z + ((g.z - world.tower.z) / len) * (world.wall + d),
  };
};

// A run whose phone is lifted, with a roaming hunt about to toll.
function readyToBeHunted(seed) {
  const run = new Run({ seed });
  walkTo(run, phoneAt(run));
  doIt(run);
  expect(run.progress.read).toBe(true);
  return run;
}

it("a player inside the wall is not caught, one outside it is", { timeout: 600000 }, () => {
  for (const seed of [1, 19]) {
    // just outside: the hunt takes them (the control: the hunt below is a real one)
    const out = readyToBeHunted(seed);
    out.player = byGate(out.world, 0, 1);
    out.bell.tollIn(0.5);
    let hunted = false;
    for (let n = 0; n < 90 / DT && out.phase === "walk"; n++) {
      live(out, IDLE);
      if (out.bell.active && out.crowd.length > 0 && out.monsters.length > 0) hunted = true;
    }
    expect(hunted, "seed " + seed).toBe(true);
    expect(out.phase, "seed " + seed).toBe("caught");

    // just inside a gate: every pursuer comes to the wall and the player is never taken
    const run = readyToBeHunted(seed);
    run.player = byGate(run.world, 0, -1.5);
    expect(run.safe).toBe(true);
    run.bell.tollIn(0.5);
    let span = 0,
      cleared = false;
    for (let n = 0; n < 90 / DT; n++) {
      live(run, IDLE);
      if (run.bell.active) span++;
      for (const q of [...run.crowd, ...run.monsters]) expect(inChurch(run.world, q), "seed " + seed).toBe(false);
      expect(run.phase, "seed " + seed).toBe("walk");
      if (!run.bell.active && span > 0) {
        cleared = true;
        break;
      }
    }
    expect(span, "a hunt ran, seed " + seed).toBeGreaterThan(6 / DT);
    expect(cleared, "seed " + seed).toBe(true);
    // the hunt's end sends its pursuers away, and a new life starts with none
    expect(run.crowd.length).toBe(0);
    expect(run.monsters.length).toBe(0);
  }
});

it("a restart leaves no pursuers from the life before", { timeout: 600000 }, () => {
  const run = readyToBeHunted(7);
  run.player = byGate(run.world, 0, 1);
  run.bell.tollIn(0.5);
  for (let n = 0; n < 90 / DT && run.phase === "walk"; n++) live(run, IDLE);
  expect(run.phase).toBe("caught");
  expect(run.crowd.length).toBeGreaterThan(0);
  const next = run.restart();
  expect(next.world).toBe(run.world);
  expect(next.crowd.length).toBe(0);
  expect(next.monsters.length).toBe(0);
});

// Plays by the compass: flees to the church whenever a hunt is on, otherwise does what the compass leads to.
function playHunted(seed, limit, from, taken = 0) {
  let run = from ?? new Run({ seed });
  let caught = taken;
  let pursued = 0;
  let nav = null;
  let flee = null;
  const step = (goal, input) => {
    const doors = doorsOf(run.world, run.progress);
    const key = JSON.stringify(goal) + JSON.stringify(doors);
    if (!nav || nav.key !== key || nav.at >= nav.way.length) nav = { key, way: route(run.world, doors, run.player, goal), at: 0 };
    while (nav.at < nav.way.length - 1 && dist(run.player, nav.way[nav.at]) < 0.12) nav.at++;
    const w = nav.way[nav.at] ?? run.player;
    if (nav.at < nav.way.length && blocked(run.world, doors, run.player, w)) nav = null;
    const d = dist(run.player, w);
    const yaw = Math.atan2(w.x - run.player.x, w.z - run.player.z);
    live(run, { forward: d > 0.05 ? 1 : 0, strafe: 0, yaw, sprint: d > 1, use: false, ...input });
  };
  while (run.phase !== "won" && (run.clock ?? 0) < limit) {
    if (run.phase === "caught") {
      const clock = run.clock;
      run = run.restart();
      run.clock = clock;
      caught++;
      nav = null;
      continue;
    }
    if (run.crowd.length > 0 && run.monsters.length > 0) pursued++;
    const hunted = (run.bell.active || run.bell.warned) && !run.safe;
    if (hunted) {
      // the nearest gate by route, chosen once for the whole flight
      if (!flee) {
        const doors = doorsOf(run.world, run.progress);
        let best = Infinity;
        for (const g of run.world.gates) {
          const way = route(run.world, doors, run.player, g.at);
          let len = way.length === 0 ? Infinity : 0,
            at = run.player;
          for (const w of way) {
            len += dist(at, w);
            at = w;
          }
          if (len < best) {
            best = len;
            flee = g.at;
          }
        }
      }
      // the gate stands on the wall: on through it to the tower
      if (dist(run.player, flee) < 0.5) flee = run.world.tower;
      step(flee);
      continue;
    }
    flee = null;
    if (run.bell.active || run.bell.warned) {
      live(run, IDLE);
      continue;
    }
    const a = actionAt(run.world, run.progress, run.player);
    const useful = a && apply(run.world, run.progress, a).cue !== "none" && apply(run.world, run.progress, a).cue !== "wrong";
    if (useful) {
      const before = JSON.stringify(run.progress);
      for (let n = 0; n < 60 && run.phase === "walk" && JSON.stringify(run.progress) === before; n++) live(run, { ...IDLE, use: true });
      live(run, IDLE);
      continue;
    }
    const t = run.target;
    const d = dist(run.player, t);
    if (d < 1e-9) {
      live(run, IDLE);
      continue;
    }
    step(t);
  }
  return { run, caught, pursued };
}

it("a played run survives real pursuit", { timeout: 1800000 }, () => {
  for (const seed of [1, 19]) {
    const { run, caught, pursued } = playHunted(seed, 40 * 60);
    expect(pursued, "pursuers walked, seed " + seed).toBeGreaterThan(30 / DT);
    expect(run.phase, "seed " + seed + " caught " + caught + " times " + JSON.stringify({ progress: run.progress, at: run.player, clock: run.clock })).toBe("won");
    expect(run.clock, "seed " + seed).toBeLessThan(40 * 60);
  }
});

it("a capture is re-attempted and the run is still won", { timeout: 1800000 }, () => {
  const { run, step } = untilFirstSplice(7);
  const world = run.world;
  const area = step.area;
  doIt(run);
  expect(run.bell.kind).toBe("script");
  // the player stands still outside the wall until the hunt takes them
  for (let n = 0; n < 120 / DT && run.phase === "walk"; n++) live(run, IDLE);
  expect(run.phase, "caught in the hunt the splice began").toBe("caught");
  expect(run.safe).toBe(false);
  expect(run.bell.kind).toBe("script");
  // it wakes at that break with its last step undone, and does it again
  const clock = run.clock;
  const next = run.restart();
  next.clock = clock;
  expect(next.phase).toBe("walk");
  expect(next.progress.stages[area]).toBe(end(world, area) - 1);
  expect(dist(next.player, step.at)).toBeLessThan(0.5);
  expect(next.crowd.length).toBe(0);
  const { run: last, caught, pursued } = playHunted(7, 40 * 60, next, 1);
  expect(pursued).toBeGreaterThan(30 / DT);
  expect(caught).toBeGreaterThanOrEqual(1);
  expect(last.phase, "won after " + caught + " captures").toBe("won");
  expect(last.clock).toBeLessThan(40 * 60);
});

// Walks `run` toward its compass at walking speed for `ticks` ticks; `each(target)` sees every tick's target.
function followCompass(run, ticks, each) {
  for (let n = 0; n < ticks; n++) {
    const t = run.target;
    each?.(t, n);
    const d = dist(run.player, t);
    tick(run, { forward: d > 0.05 ? 1 : 0, strafe: 0, yaw: Math.atan2(t.x - run.player.x, t.z - run.player.z), sprint: false, use: false });
  }
}

// Whether four consecutive targets go A, B, A, B with A and B more than a metre apart.
function swings(targets) {
  for (let i = 0; i + 3 < targets.length; i++) {
    const [a, b, c, d] = targets.slice(i, i + 4);
    if (dist(a, c) < 1e-6 && dist(b, d) < 1e-6 && dist(a, b) > 1) return i;
  }
  return -1;
}

it("the compass asks for a route once per leg", { timeout: 600000 }, () => {
  const run = new Run({ seed: 7 });
  let changes = 0,
    last = null;
  followCompass(run, 60 / DT, (t) => {
    if (!last || dist(t, last) > 1e-9) changes++;
    last = t;
  });
  expect(changes).toBeGreaterThan(3);
  expect(run.plans, "asks for " + changes + " targets").toBeLessThanOrEqual(changes + 3);
  expect(run.plans).toBeLessThan(60 / DT / 10);
});

const CASE = { gen: WORLD_GEN, seed: 19, progress: { read: true, stages: [3, 0, 0], gates: 0, tools: 1, records: 1, last: 0 }, checkpoint: { x: -11.106041003187737, z: 5.154779557397155 } };

it("the compass does not swing", { timeout: 600000 }, () => {
  // the place found beside church gate 0 on seed 19
  const run = new Run(CASE);
  expect(run.player).toEqual(CASE.checkpoint);
  const seen = [];
  followCompass(run, 400, (t) => seen.push(t));
  expect(dist(run.player, CASE.checkpoint)).toBeGreaterThan(5);
  expect(swings(seen)).toBe(-1);
  // twelve starts round the church gates of three worlds, with a fresh run's first objective
  let starts = 0;
  for (const seed of [1, 7, 19]) {
    const world = makeWorld(seed);
    const shut = { gates: 0, done: 0 };
    for (const g of world.gates) {
      const len = dist(g.at, world.tower);
      const u = { x: (g.at.x - world.tower.x) / len, z: (g.at.z - world.tower.z) / len };
      const v = { x: -u.z, z: u.x };
      for (const [a, b] of [[-0.3, 0], [0.3, 0], [0, 1.3], [0, -1.3]]) {
        const want = { x: g.at.x + u.x * a + v.x * b, z: g.at.z + u.z * a + v.z * b };
        const prev = { x: g.at.x + u.x * 1.5, z: g.at.z + u.z * 1.5 };
        const at = constrain(world, shut, want, prev, 0.29);
        const r = new Run({ seed });
        r.player = at;
        const targets = [];
        followCompass(r, 400, (t) => targets.push(t));
        expect(swings(targets), "seed " + seed + " start " + JSON.stringify(at)).toBe(-1);
        starts++;
      }
    }
  }
  expect(starts).toBe(36);
});

it("a player carried off the leg is given a new route", { timeout: 120000 }, () => {
  const run = new Run({ seed: 7 });
  // in the open glade, where there is ground to be carried to
  const g = run.world.gates[0].at;
  const len = dist(g, run.world.tower);
  run.player = { x: run.world.tower.x + ((g.x - run.world.tower.x) / len) * (run.world.wall + 8), z: run.world.tower.z + ((g.z - run.world.tower.z) / len) * (run.world.wall + 8) };
  followCompass(run, 10);
  const doors = doorsOf(run.world, run.progress);
  const t0 = run.target;
  const from = run.player;
  let moved = null;
  for (let i = 0; i < 16 && !moved; i++) {
    const p = { x: from.x + 6 * Math.sin((i * Math.PI) / 8), z: from.z + 6 * Math.cos((i * Math.PI) / 8) };
    if (onGround(run.world, p, 0.29) && segDist(p, from, t0) > 4) moved = p;
  }
  expect(moved, "ground to be carried to").not.toBeNull();
  const before = run.plans;
  run.player = moved;
  const t1 = run.target;
  expect(run.plans).toBe(before + 1);
  expect(blocked(run.world, doors, run.player, t1)).toBe(false);
});

it("no way is asked once while the player stands still", { timeout: 120000 }, () => {
  const run = new Run({ seed: 7 });
  void run.target;
  run.player = { x: run.world.tower.x + run.world.radius * 3, z: run.world.tower.z + run.world.radius * 3 };
  const before = run.plans;
  for (let n = 0; n < 100; n++) expect(run.target).toEqual(run.player);
  expect(run.plans - before).toBe(1);
});

// Whether every point of the straight line from a to b, sampled each metre with both ends included, is on the ground.
function lineOnGround(world, a, b) {
  const len = dist(a, b);
  const n = Math.max(1, Math.ceil(len));
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    if (!onGround(world, { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f }, 0)) return false;
  }
  return true;
}

it("the compass does not aim through the thicket", { timeout: 600000 }, () => {
  let carries = 0,
    leaving = 0;
  for (const seed of [1, 7, 19]) {
    const world = makeWorld(seed);
    // starts by a fixed rule: the middle of every path
    for (const path of world.paths) {
      const start = path.line[Math.floor(path.line.length / 2)];
      const run = new Run({ seed });
      run.player = { x: start.x, z: start.z };
      let last = null,
        passed = 0;
      for (let n = 0; n < 1500 && passed < 8; n++) {
        const t = run.target;
        if (last && dist(t, last) > 1e-9) {
          passed++;
          const len = dist(run.player, t);
          if (len > 6) {
            const ux = (t.x - run.player.x) / len,
              uz = (t.z - run.player.z) / len;
            const home = { ...run.player };
            for (const side of [1, -1]) {
              // carried 3.5 m sideways, which the plan kept (4 m) still allows
              const there = { x: home.x - uz * 3.5 * side, z: home.z + ux * 3.5 * side };
              if (!onGround(world, there, 0.29)) continue;
              run.player = there;
              carries++;
              // where the plan kept before the carry would have aimed
              if (!lineOnGround(world, there, t)) leaving++;
              const next = run.target;
              expect(lineOnGround(world, run.player, next), "seed " + seed + " carried to " + JSON.stringify(there)).toBe(true);
              run.player = { ...home };
            }
            void run.target;
          }
        }
        last = t;
        const d = dist(run.player, t);
        tick(run, { forward: d > 0.05 ? 1 : 0, strafe: 0, yaw: Math.atan2(t.x - run.player.x, t.z - run.player.z), sprint: false, use: false });
      }
    }
  }
  expect(carries).toBeGreaterThan(50);
  // some of the carries would have been aimed through the thicket by the plan kept before them
  expect(leaving, "of " + carries + " carries").toBeGreaterThan(0);
});

it("a player who moves where no way led is asked for again", { timeout: 120000 }, () => {
  const run = new Run({ seed: 7 });
  void run.target;
  run.player = { x: run.world.tower.x + run.world.radius * 3, z: run.world.tower.z + run.world.radius * 3 };
  expect(run.target).toEqual(run.player);
  const before = run.plans;
  run.player = { x: run.player.x + 1.5, z: run.player.z };
  expect(run.target).toEqual(run.player);
  expect(run.plans).toBe(before + 1);
  for (let n = 0; n < 50; n++) void run.target;
  expect(run.plans).toBe(before + 1);
});

// ---- a partner's progress and beats off the wire ----

it("a malformed partner's progress changes nothing", { timeout: 120000 }, () => {
  const run = new Run({ seed: 7 });
  walkTo(run, phoneAt(run));
  doIt(run);
  const held = JSON.parse(JSON.stringify(run.progress));
  const ok = { read: true, stages: [1, 0, 0], gates: 0, tools: 0, records: 1, last: 0 };
  const bad = [
    { ...ok, stages: undefined },
    { read: true, gates: 0, tools: 0, records: 0, last: -1 },
    { ...ok, stages: [1, 0] },
    { ...ok, stages: [1, 0, 0, 0] },
    { ...ok, stages: [NaN, 0, 0] },
    { ...ok, stages: [0, Infinity, 0] },
    { ...ok, stages: [0.5, 0, 0] },
    { ...ok, stages: [-1, 0, 0] },
    { ...ok, stages: [end(run.world, 0) + 1, 0, 0] },
    { ...ok, stages: ["1", 0, 0] },
    { ...ok, gates: 8 },
    { ...ok, tools: NaN },
    { ...ok, records: 8 },
    { ...ok, last: 3 },
    { ...ok, read: "yes" },
    null,
    undefined,
    "progress",
    7,
    [],
  ];
  bad.forEach((remote, i) => {
    expect(() => run.shareProgress(remote), "remote " + i).not.toThrow();
    expect(run.progress, "remote " + i).toEqual(held);
  });
  // a whole one that is ahead is still taken
  run.shareProgress(ok);
  expect(run.progress.stages).toEqual([1, 0, 0]);
  expect(run.progress.records).toBe(held.records | 1);
});

it("a malformed beat changes nothing", { timeout: 120000 }, () => {
  const run = new Run({ seed: 7 });
  walkTo(run, phoneAt(run));
  doIt(run);
  const was = { step: run.bell.step, active: run.bell.active, kind: run.bell.kind, snap: run.snapshot() };
  const ok = { step: was.step + 1, phase: "hunt", script: true, real: true, seconds: 20 };
  const bad = [
    { ...ok, step: NaN },
    { ...ok, step: Infinity },
    { ...ok, step: -1 },
    { ...ok, step: 0.5 },
    { ...ok, step: "9" },
    { ...ok, step: undefined },
    { ...ok, phase: "loud" },
    { ...ok, phase: undefined },
    { ...ok, script: "yes" },
    { ...ok, real: undefined },
    { ...ok, seconds: NaN },
    { ...ok, seconds: "20" },
    null,
    undefined,
    "beat",
    9,
  ];
  bad.forEach((beat, i) => {
    expect(() => run.adopt(beat), "beat " + i).not.toThrow();
    expect(run.bell.step, "beat " + i).toBe(was.step);
    expect(run.bell.active, "beat " + i).toBe(was.active);
    expect(run.bell.kind, "beat " + i).toBe(was.kind);
    expect(run.snapshot(), "beat " + i).toEqual(was.snap);
    expect(run.crowd.length, "beat " + i).toBe(0);
  });
  // a whole one is taken
  run.adopt(ok);
  expect(run.bell.step).toBe(ok.step);
  expect(run.bell.kind).toBe("script");
});

it("a beat does nothing for a player who has not lifted the phone", { timeout: 60000 }, () => {
  const run = new Run({ seed: 7 });
  run.adopt({ step: 1, phase: "hunt", script: true, real: true, seconds: 20 });
  expect(run.bell.step).toBe(0);
  expect(run.bell.active).toBe(false);
  expect(run.crowd.length).toBe(0);
  // a wire shares progress first: then the same beat is taken
  const lifted = new Run({ seed: 7 });
  walkTo(lifted, phoneAt(lifted));
  doIt(lifted);
  run.shareProgress(lifted.progress);
  run.adopt({ step: 1, phase: "hunt", script: true, real: true, seconds: 20 });
  expect(run.bell.step).toBe(1);
  expect(run.bell.active).toBe(true);
});

// ---- a repair undone only by the hunt it began ----

it("a repair whose hunt is over is not undone by a partner's hunt", { timeout: 300000 }, () => {
  const { run, step } = untilFirstSplice(1);
  doIt(run);
  expect(mended(run.world, run.progress) & (1 << step.area)).toBeTruthy();
  walkTo(run, phoneAt(run));
  waitHome(run);
  expect(run.bell.active).toBe(false);
  const held = JSON.parse(JSON.stringify(run.progress));
  // a partner's scripted hunt arrives (a pairing snapshot, before `paired` is set) and the player is caught in it
  run.adopt({ step: run.bell.step + 1, phase: "hunt", script: true, real: true, seconds: 20 });
  expect(run.bell.kind).toBe("script");
  expect(run.bell.active).toBe(true);
  run.caught();
  const next = run.restart();
  expect(next.progress).toEqual(held);
  expect(mended(next.world, next.progress) & (1 << step.area)).toBeTruthy();
});

it("a repair's hunt that a partner's beat replaces is not undone either", { timeout: 300000 }, () => {
  const { run } = untilFirstSplice(1);
  doIt(run);
  expect(run.bell.kind).toBe("script");
  const held = JSON.parse(JSON.stringify(run.progress));
  run.adopt({ step: run.bell.step + 1, phase: "hunt", script: true, real: true, seconds: 20 });
  run.caught();
  const next = run.restart();
  expect(next.progress).toEqual(held);
});

// ---- a hunt begins only while the player walks ----

it("a hunt beat adopted after the run is won or while caught builds no crowd", { timeout: 600000 }, () => {
  const hunt = (run) => ({ step: run.bell.step + 1, phase: "hunt", script: true, real: true, seconds: 20 });
  // the control: a player who walks is given a crowd
  const walking = readyToBeHunted(7);
  walking.adopt(hunt(walking));
  expect(walking.bell.active).toBe(true);
  expect(walking.crowd.length).toBeGreaterThan(0);
  // caught
  const caught = readyToBeHunted(7);
  caught.caught();
  expect(caught.phase).toBe("caught");
  caught.adopt(hunt(caught));
  expect(caught.crowd.length).toBe(0);
  expect(caught.monsters.length).toBe(0);
  // won
  const { run: won } = play(1, [0, 1, 2]);
  expect(won.phase).toBe("won");
  won.adopt(hunt(won));
  expect(won.crowd.length).toBe(0);
  expect(won.monsters.length).toBe(0);
});

// ---- what a HUD and a drawer read ----

it("a run shows how long it is held and by what, read only", { timeout: 60000 }, () => {
  const run = readyToBeHunted(7);
  expect(run.exposure).toBe(0);
  expect(run.pulling).toBeNull();
  expect(Object.getOwnPropertyDescriptor(Run.prototype, "exposure").set).toBeUndefined();
  expect(Object.getOwnPropertyDescriptor(Run.prototype, "pulling").set).toBeUndefined();
  // it reads the pursuit's own
  const shadow = { x: 1, z: 2, pace: 0.5, area: -1 };
  run.pursuit.exposure = 1.25;
  run.pursuit.pulling = shadow;
  expect(run.exposure).toBe(1.25);
  expect(run.pulling).toBe(shadow);
});
