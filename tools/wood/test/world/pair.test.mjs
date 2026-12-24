import { expect, it } from "vitest";
import { makeWorld, worldDigest } from "../../../../client/src/wood/world/place.ts";
import { actionAt, actionsFor, apply, doorsOf, end, mended, newProgress } from "../../../../client/src/wood/world/progress.ts";
import { Run } from "../../../../client/src/wood/world/run.ts";
import { solve } from "../../../../client/src/wood/world/solve.ts";
import { blocked, route } from "../../../../client/src/wood/world/walk.ts";

const DT = 1 / 30;
const IDLE = { forward: 0, strafe: 0, yaw: 0, sprint: false, use: false };
const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const HUNT_CUES = ["phone", "chain", "toll", "clear"];

// Two runs of one world linked as two players are: each tick, what one has done in its bell and its progress is handed
// to the other, and each is told where the other stands. Either run can be replaced (a capture wakes a new one).
class Duo {
  constructor(a, b) {
    this.a = a;
    this.b = b;
    this.clock = 0;
    this.mortal = false;
    this.deaf = false; // the second run is not handed the first's beats
    this.seen = new Map();
    this.log = { a: [], b: [] };
    for (const r of [a, b]) {
      r.bell.paired = true;
      r.clock = 0;
    }
    this.link();
  }
  link() {
    const { a, b } = this;
    const beatA = a.takeBeat();
    const beatB = b.takeBeat();
    // a wire shares progress first, then hands over beats (a beat does nothing for a player who has not lifted the phone)
    a.shareProgress(b.progress);
    b.shareProgress(a.progress);
    if (beatB) a.adopt(beatB);
    if (beatA && !this.deaf) b.adopt(beatA);
    a.partner = { x: b.player.x, z: b.player.z };
    b.partner = { x: a.player.x, z: a.player.z };
  }
  // One tick of both runs, then the exchange. A capture does not end a run here: `caught` stays for the test to read.
  step(inputA, inputB = IDLE) {
    // The walkers that only set a scene up do not flee a hunt, so a capture does not end them; `mortal` lets it.
    for (const [run, input] of [[this.a, inputA], [this.b, inputB]]) {
      const walking = run.phase === "walk";
      run.tick(input, DT);
      if (!this.mortal && walking && run.phase === "caught") run.phase = "walk";
    }
    this.clock += DT;
    this.a.clock = this.b.clock = this.clock;
    this.link();
    for (const side of ["a", "b"]) {
      const run = this[side];
      let from = this.seen.get(run) ?? 0;
      for (; from < run.cues.length; from++) {
        if (!HUNT_CUES.includes(run.cues[from])) continue;
        // A run that woke while the chain was groaning hears that groan again (a restored bell does not keep `warned`): its own, and no new beat.
        if (run.cues[from] === "chain" && this.regroan === run) {
          this.regroan = null;
          continue;
        }
        this.log[side].push({ cue: run.cues[from], at: this.clock });
      }
      this.seen.set(run, from);
    }
  }
  // A caught run wakes as the rules say, still paired, and its hunt restored if one is on.
  wake(side) {
    const groaning = this[side].bell.warned;
    const next = this[side].restart();
    if (groaning) this.regroan = next;
    next.bell.paired = true;
    next.clock = this.clock;
    this[side] = next;
    next.startRestored();
  }
}

// Follows `route` with real ticks of the duo, `who` being the run that walks and the other idle.
function walkDuo(duo, side, p) {
  const way = route(duo[side].world, doorsOf(duo[side].world, duo[side].progress), duo[side].player, p);
  expect(way.length, "a route to " + JSON.stringify(p)).toBeGreaterThan(0);
  for (let i = 0; i < way.length; i++) {
    const w = way[i];
    const last = i === way.length - 1;
    for (let n = 0; n < 600; n++) {
      const run = duo[side];
      const d = dist(run.player, w);
      if (d < (last ? 0.2 : 0.12)) break;
      if (n === 599) throw new Error("stuck on the way to " + JSON.stringify(w));
      const input = { forward: 1, strafe: 0, yaw: Math.atan2(w.x - run.player.x, w.z - run.player.z), sprint: d > 1, use: false };
      duo.step(side === "a" ? input : IDLE, side === "b" ? input : IDLE);
    }
  }
}

function useUntilChanged(duo) {
  const before = JSON.stringify(duo.a.progress);
  for (let n = 0; n < 60 && JSON.stringify(duo.a.progress) === before; n++) duo.step({ ...IDLE, use: true });
  duo.step(IDLE);
  expect(JSON.stringify(duo.a.progress) !== before).toBe(true);
}

const phoneAt = (run) => actionsFor(run.world, newProgress()).find((a) => a.kind === "phone").at;

// The point `d` metres from the church wall along the line through church gate `i` (negative: inside).
const byGate = (world, i, d) => {
  const g = world.gates[i].at;
  const len = dist(g, world.tower);
  return {
    x: world.tower.x + ((g.x - world.tower.x) / len) * (world.wall + d),
    z: world.tower.z + ((g.z - world.tower.z) / len) * (world.wall + d),
  };
};

// Takes the pursuers off a run, so that one who stands outside a wall to wait is not taken before the test is done.
const quiet = (run) => {
  run.crowd.length = 0;
  run.monsters.length = 0;
};

// Two runs of a seed, the phone lifted by the first, both at the church, in step.
function readyDuo(seed) {
  const duo = new Duo(new Run({ seed }), new Run({ seed }));
  walkDuo(duo, "b", duo.b.world.tower);
  walkDuo(duo, "a", phoneAt(duo.a));
  useUntilChanged(duo);
  expect(duo.a.progress.read).toBe(true);
  expect(duo.b.progress.read).toBe(true);
  return duo;
}

// The first splice of the solved order, the player standing at it, and the second player standing at the church.
function atFirstSplice(seed) {
  const duo = readyDuo(seed);
  const steps = solve(duo.a.world, [0, 1, 2]).steps;
  const splice = steps.find((s) => s.kind === "splice");
  for (const step of steps) {
    if (step === splice) break;
    if (step.kind === "phone") continue;
    walkDuo(duo, "a", step.at);
    useUntilChanged(duo);
  }
  walkDuo(duo, "a", splice.at);
  return { duo, splice };
}

it("two runs from one seed stand in the same world", { timeout: 120000 }, () => {
  for (const seed of [7, 19, 0, 4294967295]) {
    const a = new Run({ seed });
    const b = new Run({ seed });
    expect(a.world, "separately made").not.toBe(b.world);
    expect(worldDigest(a.world), "seed " + seed).toBe(worldDigest(b.world));
    expect(a.player).toEqual(b.player);
    expect(worldDigest(a.world)).not.toBe(worldDigest(new Run({ seed: seed === 7 ? 19 : 7 }).world));
  }
});

// Plays the first run by the compass as the played-run tests do (flees to the church whenever a hunt is on, otherwise does
// what the compass leads to) with the second standing at the church wall, until the first has won or `limit` seconds pass or
// `stop(duo)` says so.
function playPair(seed, limit, stop, deaf = false) {
  const duo = new Duo(new Run({ seed }), new Run({ seed }));
  duo.deaf = deaf;
  walkDuo(duo, "b", duo.b.world.tower);
  duo.mortal = true;
  let nav = null;
  let flee = null;
  let caught = 0;
  const live = (input) => duo.step(input, IDLE);
  const walk = (goal, input) => {
    const run = duo.a;
    const doors = doorsOf(run.world, run.progress);
    const key = JSON.stringify(goal) + JSON.stringify(doors);
    if (!nav || nav.key !== key || nav.at >= nav.way.length) nav = { key, way: route(run.world, doors, run.player, goal), at: 0 };
    while (nav.at < nav.way.length - 1 && dist(run.player, nav.way[nav.at]) < 0.12) nav.at++;
    const w = nav.way[nav.at] ?? run.player;
    if (nav.at < nav.way.length && blocked(run.world, doors, run.player, w)) nav = null;
    const d = dist(run.player, w);
    live({ forward: d > 0.05 ? 1 : 0, strafe: 0, yaw: Math.atan2(w.x - run.player.x, w.z - run.player.z), sprint: d > 1, use: false, ...input });
  };
  while (duo.a.phase !== "won" && duo.clock < limit) {
    if (stop?.(duo)) break;
    if (duo.a.phase === "caught") {
      duo.wake("a");
      caught++;
      nav = null;
      continue;
    }
    const run = duo.a;
    const hunted = (run.bell.active || run.bell.warned) && !run.safe;
    if (hunted) {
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
      if (dist(run.player, flee) < 0.5) flee = run.world.tower;
      walk(flee);
      continue;
    }
    flee = null;
    if (run.bell.active || run.bell.warned) {
      live(IDLE);
      continue;
    }
    const a = actionAt(run.world, run.progress, run.player);
    const useful = a && apply(run.world, run.progress, a).cue !== "none" && apply(run.world, run.progress, a).cue !== "wrong";
    if (useful) {
      const before = JSON.stringify(run.progress);
      for (let n = 0; n < 60 && duo.a.phase === "walk" && JSON.stringify(duo.a.progress) === before; n++) live({ ...IDLE, use: true });
      live(IDLE);
      continue;
    }
    const t = run.target;
    if (dist(run.player, t) < 1e-9) {
      live(IDLE);
      continue;
    }
    walk(t);
  }
  return { duo, caught };
}

it("every groan, toll and clearing reaches the other run", { timeout: 1800000 }, () => {
  for (const seed of [7, 19]) {
    // The first run is played to the end; the second stands at the church and hears everything through the link.
    const { duo, caught } = playPair(seed, 40 * 60);
    expect(duo.a.phase, "seed " + seed + " caught " + caught + " times").toBe("won");
    expect(duo.clock, "seed " + seed).toBeLessThan(40 * 60);
    // (`last`, the area mended most recently, is each player's own: a run that has one keeps it.)
    const mine = { ...duo.a.progress, last: 0 };
    const theirs = { ...duo.b.progress, last: 0 };
    expect(theirs, "the second run's progress follows, seed " + seed).toEqual(mine);
    // What happened before the win: the first run's answer silences its own bell and nothing is sent for it.
    const a = duo.log.a;
    const b = duo.log.b;
    for (const cue of ["chain", "toll", "clear", "phone"]) expect(a.filter((e) => e.cue === cue).length, cue + " on seed " + seed).toBeGreaterThanOrEqual(3);
    expect(b.map((e) => e.cue), "kind and order, seed " + seed).toEqual(a.map((e) => e.cue));
    a.forEach((e, i) => expect(Math.abs((b[i]?.at ?? Infinity) - e.at), "event " + i + " " + e.cue + " seed " + seed).toBeLessThanOrEqual(0.1));
    // The control: the same play with the beats not handed to the second run. Its own bell still runs, and the lists
    // are no longer the same, so the agreement above is delivery and not two bells drawing alike.
    // (played only until the delivered list's first six events have happened, and that prefix is compared)
    const SIX = 6;
    const deaf = playPair(seed, 40 * 60, (d) => d.clock > a[SIX - 1].at + 0.2, true).duo;
    const c = deaf.log.b;
    const same = c.length >= SIX && c.slice(0, SIX).every((e, i) => e.cue === a[i].cue && Math.abs(e.at - a[i].at) <= 0.1);
    expect(same, "without delivery the second run's first events differ, seed " + seed).toBe(false);
    expect(c.filter((e) => e.cue === "phone").length, "no phone rings undelivered, seed " + seed).toBe(0);
  }
});

it("a splice by one starts the hunt for both, each with their own pursuers", { timeout: 300000 }, () => {
  const { duo } = atFirstSplice(1);
  // the second player is outside the wall too, elsewhere
  duo.b.player = byGate(duo.b.world, 1, 8);
  expect(duo.b.safe).toBe(false);
  expect(duo.a.bell.active).toBe(false);
  useUntilChanged(duo);
  expect(duo.a.bell.kind).toBe("script");
  expect(duo.b.bell.kind).toBe("script");
  expect(duo.b.cues).toContain("phone");
  let both = false;
  for (let n = 0; n < 12 / DT && !both; n++) {
    duo.step(IDLE);
    both = duo.a.bell.active && duo.b.bell.active;
  }
  expect(both).toBe(true);
  const { a, b } = duo;
  expect(a.bell.step).toBe(b.bell.step);
  expect(a.crowd.length).toBeGreaterThan(0);
  expect(b.crowd.length).toBeGreaterThan(0);
  expect(a.crowd).not.toBe(b.crowd);
  expect(a.monsters).not.toBe(b.monsters);
  expect(a.crowd[0]).not.toBe(b.crowd[0]);
  const where = (run) => JSON.stringify(run.crowd.map((s) => [s.x, s.z]));
  expect(where(a)).not.toBe(where(b));
  expect(a.safe).toBe(false);
});

it("the hunt after a repair waits for both to be inside the wall", { timeout: 300000 }, () => {
  const run = (seed, second, first = (world) => byGate(world, 0, -1.5)) => {
    const duo = readyDuo(seed);
    const world = duo.a.world;
    duo.a.player = first(world);
    duo.b.player = second(world);
    duo.link();
    duo.a.bell.tollIn(0.5);
    duo.a.bell.kind = "script";
    duo.link();
    return duo;
  };
  for (const seed of [1, 19]) {
    // one inside, the other out: the hunt outlasts its floor and runs on while the second stands outside
    const duo = run(seed, (world) => byGate(world, 1, 6));
    let sinceActive = 0;
    for (let n = 0; n < 24 / DT; n++) {
      duo.step(IDLE);
      quiet(duo.b);
      if (duo.a.bell.active) sinceActive += DT;
    }
    expect(sinceActive, "seed " + seed).toBeGreaterThan(20);
    expect(duo.a.bell.active, "first inside, second out, seed " + seed).toBe(true);
    expect(duo.b.bell.active, "seed " + seed).toBe(true);
    expect(duo.a.safe).toBe(true);
    expect(duo.b.safe).toBe(false);
    // the second comes inside: the hunt ends for both
    duo.b.player = byGate(duo.a.world, 1, -1.5);
    expect(duo.b.safe).toBe(true);
    for (let n = 0; n < 3 / DT && (duo.a.bell.active || duo.b.bell.active); n++) duo.step(IDLE);
    expect(duo.a.bell.active, "seed " + seed).toBe(false);
    expect(duo.b.bell.active, "seed " + seed).toBe(false);
    expect(duo.a.crowd.length).toBe(0);
    expect(duo.b.crowd.length).toBe(0);
    expect(duo.a.bell.step).toBe(duo.b.bell.step);

    // the other order: the partner is inside first and the player whose repair began the hunt stays outside
    const rev = run(seed, (world) => byGate(world, 1, -1.5), (world) => byGate(world, 0, 6));
    let revActive = 0;
    for (let n = 0; n < 24 / DT; n++) {
      rev.step(IDLE);
      quiet(rev.a);
      if (rev.b.bell.active) revActive += DT;
    }
    expect(revActive, "seed " + seed).toBeGreaterThan(20);
    expect(rev.a.bell.active, "first out, partner inside, seed " + seed).toBe(true);
    expect(rev.b.bell.active, "seed " + seed).toBe(true);
    expect(rev.a.safe).toBe(false);
    expect(rev.b.safe).toBe(true);
    rev.a.player = byGate(rev.a.world, 0, -1.5);
    expect(rev.a.safe).toBe(true);
    for (let n = 0; n < 3 / DT && (rev.a.bell.active || rev.b.bell.active); n++) rev.step(IDLE);
    expect(rev.a.bell.active, "seed " + seed).toBe(false);
    expect(rev.b.bell.active, "seed " + seed).toBe(false);
    expect(rev.a.bell.warned || rev.b.bell.warned).toBe(false);
    expect(rev.a.bell.kind).toBe("roam");
    expect(rev.b.bell.kind).toBe("roam");
    expect(rev.a.bell.step).toBe(rev.b.bell.step);

    // both inside from the start: the hunt still lasts its six-second floor, then ends
    const home = run(seed, (world) => byGate(world, 1, -1.5));
    let span = 0;
    for (let n = 0; n < 30 / DT && (span === 0 || home.a.bell.active || home.b.bell.active); n++) {
      home.step(IDLE);
      if (home.a.bell.active) span += DT;
    }
    expect(span, "the floor, seed " + seed).toBeGreaterThanOrEqual(6 - 2 * DT);
    expect(span, "ended, seed " + seed).toBeLessThan(30);
    expect(home.b.bell.active).toBe(false);
  }
});

it("shared progress only moves forward", () => {
  const world = makeWorld(7);
  // (a remote's stage may not pass the end of its area's work, or the whole remote is ignored)
  const ends = [0, 1, 2].map((i) => end(world, i));
  const a = new Run({ seed: 7 });
  a.progress = { read: true, stages: [3, 2, 1], gates: 5, tools: 3, records: 6, last: 1 };
  const held = JSON.parse(JSON.stringify(a.progress));
  // a remote that is behind in every field changes nothing
  a.shareProgress({ read: false, stages: [2, 1, 0], gates: 1, tools: 1, records: 2, last: -1 });
  expect(a.progress).toEqual(held);
  a.shareProgress(newProgress());
  expect(a.progress).toEqual(held);
  // one stage behind in one area and ahead in another: only the ahead one moves
  a.shareProgress({ read: true, stages: [1, ends[1], 1], gates: 2, tools: 0, records: 1, last: 0 });
  expect(a.progress.stages).toEqual([3, Math.max(2, ends[1]), 1]);
  expect(a.progress.gates).toBe(7);
  expect(a.progress.tools).toBe(3);
  expect(a.progress.records).toBe(7);
  expect(a.progress.last).toBe(1);
  // sharing is idempotent and the remote is not changed
  const remote = { read: true, stages: [0, 0, ends[2]], gates: 0, tools: 0, records: 0, last: 2 };
  const copy = JSON.parse(JSON.stringify(remote));
  a.shareProgress(remote);
  const once = JSON.parse(JSON.stringify(a.progress));
  a.shareProgress(remote);
  expect(a.progress).toEqual(once);
  expect(remote).toEqual(copy);
  expect(a.progress.stages[2]).toBe(Math.max(1, ends[2]));
  // a run that has done nothing yet takes the other's last
  const fresh = new Run({ seed: 7 });
  fresh.shareProgress({ read: true, stages: [1, 0, 0], gates: 0, tools: 0, records: 0, last: 2 });
  expect(fresh.progress.last).toBe(2);
  expect(world.seed).toBe(7);
});

it("one player caught never moves the other's progress backward", { timeout: 300000 }, () => {
  const { duo } = atFirstSplice(1);
  useUntilChanged(duo);
  expect(mended(duo.a.world, duo.a.progress)).not.toBe(0);
  const stagesBefore = [...duo.b.progress.stages];
  duo.a.caught();
  expect(duo.a.phase).toBe("caught");
  expect(() => duo.wake("a")).not.toThrow();
  for (let n = 0; n < 60; n++) {
    expect(() => duo.step(IDLE)).not.toThrow();
    quiet(duo.a);
    quiet(duo.b);
  }
  duo.b.progress.stages.forEach((s, i) => expect(s).toBeGreaterThanOrEqual(stagesBefore[i]));
  expect(duo.b.progress.read).toBe(true);
});

it("a partner who pairs mid-run is brought to the present", { timeout: 300000 }, () => {
  // the first player alone: a hunt of a repair is on
  const lone = new Run({ seed: 1 });
  const steps = solve(lone.world, [0, 1, 2]).steps;
  const splice = steps.find((s) => s.kind === "splice");
  // alone: walk and do each step to the first splice, by the duo's helpers, without linking the second run
  const alone = new Duo(lone, new Run({ seed: 1 }));
  alone.link = () => {};
  walkDuo(alone, "a", phoneAt(lone));
  useUntilChanged(alone);
  for (const step of steps) {
    if (step === splice) break;
    if (step.kind === "phone") continue;
    walkDuo(alone, "a", step.at);
    useUntilChanged(alone);
  }
  walkDuo(alone, "a", splice.at);
  useUntilChanged(alone);
  for (let n = 0; n < 12 / DT && !lone.bell.active; n++) alone.step(IDLE);
  expect(lone.bell.active).toBe(true);
  expect(lone.bell.kind).toBe("script");
  const stepBefore = lone.bell.step;

  // the partner pairs now, from nothing
  const late = new Run({ seed: 1 });
  expect(late.bell.step).toBe(0);
  lone.takeBeat(); // what the wire carried already
  const beat = lone.snapshot();
  expect(lone.bell.step).toBe(stepBefore);
  expect(lone.takeBeat()).toBeNull();
  late.shareProgress(lone.progress);
  late.adopt(beat);
  expect(late.bell.step).toBe(stepBefore);
  expect(late.bell.kind).toBe("script");
  expect(late.bell.active).toBe(true);
  expect(Math.abs(late.bell.remaining - lone.bell.remaining)).toBeLessThan(0.1);
  expect(late.progress).toEqual(lone.progress);
  expect(late.crowd.length).toBeGreaterThan(0);
  expect(late.crowd).not.toBe(lone.crowd);

  // a snapshot of a bell that has settled into a quiet gap or a hunt brings a late partner to the same step and state
  const quietRun = new Run({ seed: 1 });
  quietRun.bell.tollIn(0.1);
  for (let n = 0; n < 5 / DT; n++) quietRun.tick({ ...IDLE }, DT);
  const other = new Run({ seed: 1 });
  other.shareProgress(lone.progress);
  other.adopt(quietRun.snapshot());
  expect(other.bell.step).toBe(quietRun.bell.step);
  expect(other.bell.active).toBe(quietRun.bell.active);
  // an older snapshot never rewinds a run that is ahead
  late.adopt(new Run({ seed: 1 }).snapshot());
  expect(late.bell.step).toBe(stepBefore);
  expect(late.bell.active).toBe(true);
});

it("a paired player caught mid-hunt wakes into the same hunt", { timeout: 300000 }, () => {
  const { duo } = atFirstSplice(1);
  // the second player is outside the wall too, elsewhere
  duo.b.player = byGate(duo.b.world, 1, 8);
  useUntilChanged(duo);
  let both = false;
  for (let n = 0; n < 12 / DT && !both; n++) {
    duo.step(IDLE);
    both = duo.a.bell.active && duo.b.bell.active;
  }
  expect(both).toBe(true);
  const before = [duo.a, duo.b].map((r) => JSON.parse(JSON.stringify(r.progress)));
  // the first player is caught and wakes the way a paired player does, the hunt still on
  duo.a.caught();
  expect(duo.a.phase).toBe("caught");
  expect(() => duo.wake("a")).not.toThrow();
  expect(duo.a.phase).toBe("walk");
  expect(duo.a.bell.active, "the woken player's bell is still active").toBe(true);
  // a crowd of their own rises within 3 s
  let rose = duo.a.crowd.length > 0;
  for (let n = 0; n < 3 / DT && !rose; n++) {
    expect(() => duo.step(IDLE)).not.toThrow();
    rose = duo.a.crowd.length > 0;
  }
  expect(rose, "a crowd rose for the woken player").toBe(true);
  expect(duo.a.crowd).not.toBe(duo.b.crowd);
  // neither run's progress moved backward
  [duo.a, duo.b].forEach((run, k) => {
    run.progress.stages.forEach((s, i) => expect(s, `run ${k} area ${i}`).toBeGreaterThanOrEqual(before[k].stages[i]));
    for (const f of ["gates", "tools", "records"]) expect(run.progress[f] & before[k][f], `run ${k} ${f}`).toBe(before[k][f]);
    expect(run.progress.read).toBe(true);
  });
});
