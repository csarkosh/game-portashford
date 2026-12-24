import { expect, it } from "vitest";
import { cellCentre, makeWorld } from "../../../../client/src/wood/world/place.ts";
import { CROWD_LIMIT, dragged, GRIP_DEATH, gripOf, Pursuit, SEXTON_PACE, SEXTON_REACH } from "../../../../client/src/wood/world/pursuit.ts";
import { cellDist } from "../../../../client/src/wood/world/geom.ts";
import { SPRINT_SPEED } from "../../../../client/src/wood/world/step.ts";
import { blocked, cellAt, constrain, inChurch, onGround, route } from "../../../../client/src/wood/world/walk.ts";

const SEEDS = [1, 7, 19, 250];
const DT = 1 / 60;
const HUNT = 40;
const SHUT = { gates: 0, done: 0 };
// every door open: gates bit k is the k-th lock of the barred site (two of them), done bit i is site i mended (three)
const OPEN = { gates: 3, done: 7 };
const R = 0.29;
const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};

// A point `d` metres from the wall along the line from the tower through the church gate `i` (d < 0 is inside).
const atGate = (world, i, d) => {
  const g = world.gates[i].at;
  const len = dist(g, world.tower);
  return {
    x: world.tower.x + ((g.x - world.tower.x) / len) * (world.wall + d),
    z: world.tower.z + ((g.z - world.tower.z) / len) * (world.wall + d),
  };
};

// A point 1 m outside the wall, on the side farthest from every gate.
const outsideWall = (world) => {
  let best = null,
    bestGap = -1;
  for (let k = 0; k < 32; k++) {
    const dx = Math.sin((k * Math.PI) / 16),
      dz = Math.cos((k * Math.PI) / 16);
    const p = { x: world.tower.x + dx * (world.wall + 1), z: world.tower.z + dz * (world.wall + 1) };
    if (!onGround(world, p, R)) continue;
    const gap = Math.min(...world.gates.map((g) => dist(g.at, p)));
    if (gap > bestGap) {
      bestGap = gap;
      best = p;
    }
  }
  return best;
};

// Starts a hunt and ticks it for `seconds`; `each(pursuit, result, before)` runs after every tick, with each pursuer's position from before it, in a Map.
// With `untilCaught` the hunt ends at the capture.
function hunt(world, seed, repairs, player, doors, seconds, each, untilCaught = false) {
  const pu = new Pursuit(world, seed);
  pu.start(player, 0, repairs, doors);
  const results = [];
  for (let n = 0; n < seconds / DT; n++) {
    const before = new Map([...pu.crowd, ...pu.monsters].map((q) => [q, { x: q.x, z: q.z }]));
    const r = pu.tick(player, doors, DT);
    results.push(r);
    each?.(pu, r, before);
    if (untilCaught && r === "caught") break;
  }
  return { pu, results };
}

const breakCell = (world, a) => {
  const cells = world.areas[a].layout.cells;
  return cellCentre(world.areas[a], cells.findIndex((c) => c.role === "break"));
};

const everyHunt = (fn) => {
  for (const seed of SEEDS) for (let repairs = 0; repairs <= 3; repairs++) fn(worldOf(seed), seed, repairs);
};

it("the church is safe", { timeout: 600000 }, () => {
  let ticks = 0;
  everyHunt((world, seed, repairs) => {
    const player = atGate(world, repairs % 3, -3);
    expect(inChurch(world, player)).toBe(true);
    hunt(world, seed, repairs, player, OPEN, HUNT, (pu, r) => {
      ticks++;
      for (const q of [...pu.crowd, ...pu.monsters]) if (inChurch(world, q)) throw new Error("a pursuer is inside the wall, seed " + seed);
      if (r !== "none" || pu.exposure !== 0 || pu.pulling !== null) throw new Error("the church was not safe, seed " + seed);
    });
  });
  expect(ticks).toBeGreaterThan(16 * 2000);
});

it("a player just outside is caught", { timeout: 600000 }, () => {
  everyHunt((world, seed, repairs) => {
    const player = outsideWall(world);
    expect(player, "a place outside the wall, seed " + seed).not.toBeNull();
    const { pu, results } = hunt(world, seed, repairs, player, SHUT, HUNT, undefined, true);
    expect(results, "seed " + seed + " repairs " + repairs).toContain("caught");
    expect(pu.monsters.length).toBeGreaterThan(0);
  });
});

it("no pursuer crosses a wall", { timeout: 600000 }, () => {
  let steps = 0,
    moved = 0;
  for (const seed of SEEDS)
    for (const doors of [SHUT, OPEN])
      for (let a = 0; a < 3; a++) {
        const world = worldOf(seed);
        const player = breakCell(world, a);
        hunt(world, seed, 3, player, doors, HUNT, (pu, r, before) => {
          const sextons = pu.monsters;
          [...pu.crowd, ...sextons].forEach((q) => {
            const was = before.get(q);
            if (!was) return;
            steps++;
            if (was.x !== q.x || was.z !== q.z) moved++;
            if (blocked(world, doors, was, q)) throw new Error("a pursuer crossed a wall, seed " + seed + " area " + a);
            if (!onGround(world, q, 0) && sextons.includes(q)) throw new Error("a Sexton stands among the trees, seed " + seed + " area " + a);
            if (inChurch(world, q)) throw new Error("a pursuer is inside the wall");
          });
        });
      }
  expect(steps).toBeGreaterThan(100000);
  expect(moved).toBeGreaterThan(1000);
});

it("a Sexton comes in through the gate", { timeout: 600000 }, () => {
  for (const seed of SEEDS) {
    const world = worldOf(seed);
    const a = world.areas.findIndex((x) => !x.barred);
    const area = world.areas[a];
    const cells = area.layout.cells;
    let far = 0;
    cells.forEach((c, i) => {
      if (c.v > cells[far].v) far = i;
    });
    const entrance = cells.findIndex((c) => c.role === "entrance");
    const player = cellCentre(area, far);
    // the Sexton starts 14 m back along the way in from the church, outside the site's entrance
    const pts = [world.gates[a].at, ...route(world, SHUT, world.gates[a].at, player)];
    const inside = pts.findIndex((q) => cellAt(world, q)?.area === a);
    expect(inside, "a way into the site, seed " + seed).toBeGreaterThan(0);
    // (a long last leg may cross the entrance cell before its end, so the start goes further back until it is outside)
    let from;
    for (let extra = 0; extra < 20 && (!from || cellAt(world, from)); extra++) {
      let back = 14 + extra;
      from = undefined;
      for (let k = inside; k > 0 && !from; k--) {
        const len = dist(pts[k - 1], pts[k]);
        if (len >= back) from = { x: pts[k].x + ((pts[k - 1].x - pts[k].x) * back) / len, z: pts[k].z + ((pts[k - 1].z - pts[k].z) * back) / len };
        else back -= len;
      }
    }
    expect(from, "a place on the path, seed " + seed).toBeDefined();
    expect(cellAt(world, from), "outside the site, seed " + seed).toBeNull();
    const pu = new Pursuit(world, seed);
    const sexton = { x: from.x, z: from.z, age: 0, waiting: false };
    pu.monsters.push(sexton);
    let atEntrance = -1,
      atPlayer = -1,
      prev = { x: sexton.x, z: sexton.z };
    for (let n = 0; n < HUNT / DT && atPlayer < 0; n++) {
      pu.tick(player, SHUT, DT);
      if (blocked(world, SHUT, prev, sexton)) throw new Error("a Sexton crossed a wall, seed " + seed);
      prev = { x: sexton.x, z: sexton.z };
      const at = cellAt(world, sexton);
      if (at?.area === a && at.cell === entrance && atEntrance < 0) atEntrance = n;
      if (at?.area === a && at.cell === far) atPlayer = n;
    }
    expect(atEntrance, "it stood in the entrance cell, seed " + seed).toBeGreaterThanOrEqual(0);
    expect(atPlayer, "and later in the player's cell, seed " + seed).toBeGreaterThan(atEntrance);
  }
});

it("a Sexton goes round the church", { timeout: 600000 }, () => {
  let pairs = 0;
  for (const seed of [1, 19, 250]) {
    const world = worldOf(seed);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        if (i === j) continue;
        pairs++;
        const player = atGate(world, j, 3);
        const start = atGate(world, i, 3);
        const pu = new Pursuit(world, seed);
        const sexton = { x: start.x, z: start.z, age: 0, waiting: false };
        pu.monsters.push(sexton);
        let prev = { x: sexton.x, z: sexton.z },
          caught = false;
        for (let n = 0; n < 60 / DT && !caught; n++) {
          caught = pu.tick(player, OPEN, DT) === "caught";
          if (blocked(world, OPEN, prev, sexton)) throw new Error("a Sexton crossed a wall, seed " + seed + " gates " + i + j);
          if (inChurch(world, sexton)) throw new Error("a Sexton is inside the wall, seed " + seed + " gates " + i + j);
          prev = { x: sexton.x, z: sexton.z };
        }
        expect(caught, "seed " + seed + " from gate " + i + " to gate " + j).toBe(true);
      }
  }
  expect(pairs).toBe(18);
});

it("a Sexton with no way in waits", { timeout: 600000 }, () => {
  for (const seed of SEEDS) {
    const world = worldOf(seed);
    const a = world.barred;
    const doors = { gates: 1, done: 0 };
    // the cell just past the barred area's second (inner) gate, which only bit 1 of the gates opens
    const layout = world.areas[a].layout;
    const past = layout.main[layout.main.indexOf(layout.locked[1].cell) + 1];
    const player = cellCentre(world.areas[a], past);
    // no way leads out: none at all, or one with a leg across the shut gate
    const way = route(world, doors, player, world.tower);
    let from = player,
      shut = way.length === 0;
    for (const w of way) {
      if (blocked(world, doors, from, w)) shut = true;
      from = w;
    }
    expect(shut, "sealed, seed " + seed).toBe(true);
    const { pu, results } = hunt(world, seed, 0, player, doors, HUNT);
    expect(pu.monsters.length, "seed " + seed).toBeGreaterThan(0);
    for (const m of pu.monsters) {
      expect(m.waiting, "seed " + seed).toBe(true);
      expect(blocked(world, doors, m, player), "seed " + seed).toBe(true);
      expect(dist(m, player)).toBeGreaterThan(1.29);
    }
    expect(results, "seed " + seed).not.toContain("caught");
    // a Sexton that waits asks again now and then, never every tick
    expect(pu.asks, "seed " + seed).toBeLessThan(3 * (HUNT / 2 + 3));
  }
});

it("a Sexton does not search on every tick on its way in", { timeout: 600000 }, () => {
  for (const seed of SEEDS) {
    const world = worldOf(seed);
    const a = world.areas.findIndex((x) => !x.barred);
    const player = breakCell(world, a);
    const { pu } = hunt(world, seed, 1, player, SHUT, HUNT);
    expect(pu.asks, "seed " + seed).toBeLessThan(3 * (HUNT / 0.5 + 3));
    expect(pu.asks).toBeLessThan((HUNT / DT) / 4);
  }
});

it("shadows do not pull through a wall", { timeout: 600000 }, () => {
  let walls = 0;
  for (const seed of SEEDS) {
    const world = worldOf(seed);
    for (let a = 0; a < 3; a++) {
      const area = world.areas[a];
      area.layout.cells.forEach((c, ci) => {
        c.edges.forEach((edge, side) => {
          if (edge !== "wall") return;
          // the neighbour across this wall edge
          const du = [0, 1, 0, -1][side],
            dv = [1, 0, -1, 0][side];
          const nb = area.layout.cells.findIndex((o) => o.u === c.u + du && o.v === c.v + dv);
          if (nb < 0 || walls >= 40) return;
          const mine = cellCentre(area, ci),
            theirs = cellCentre(area, nb);
          const len = dist(mine, theirs);
          const player = { x: mine.x + ((theirs.x - mine.x) / len) * (len / 2 - 0.6), z: mine.z + ((theirs.z - mine.z) / len) * (len / 2 - 0.6) };
          const shadow = { x: player.x + ((theirs.x - mine.x) / len) * 1.2, z: player.z + ((theirs.z - mine.z) / len) * 1.2, pace: 0.5, area: a };
          if (!blocked(world, SHUT, shadow, player) || cellAt(world, shadow)?.cell !== nb || cellAt(world, player)?.cell !== ci) return;
          walls++;
          const pu = new Pursuit(world, seed);
          pu.crowd.push(shadow);
          for (let n = 0; n < 5 / DT; n++) {
            pu.tick(player, SHUT, DT);
            if (pu.pulling !== null) throw new Error("a shadow pulled through a wall, seed " + seed);
          }
          expect(pu.exposure).toBe(0);
        });
      });
    }
  }
  expect(walls).toBeGreaterThan(5);
});

it("shadows pull within a cell: the control for the wall", { timeout: 60000 }, () => {
  const world = worldOf(1);
  const area = world.areas[0];
  const mine = cellCentre(area, 1);
  const player = { x: mine.x, z: mine.z };
  const pu = new Pursuit(world, 1);
  pu.crowd.push({ x: player.x + 1.2, z: player.z, pace: 0.5, area: 0 });
  let got = false;
  for (let n = 0; n < 8 / DT; n++) if (pu.tick(player, SHUT, DT) === "caught") got = true;
  expect(pu.pulling).not.toBeNull();
  expect(got).toBe(true);
});

it("shadows rise on walkable ground or among the trees, never in a wall, the church or a trunk of the glade", { timeout: 600000 }, () => {
  let seen = 0,
    trees = 0;
  const wrong = [];
  everyHunt((world, seed, repairs) => {
    for (const player of [world.start, breakCell(world, 0), atGate(world, 1, 4)]) {
      const pu = new Pursuit(world, seed);
      pu.start(player, 1, repairs, SHUT);
      for (const s of pu.crowd) {
        seen++;
        const say = (why) => wrong.push([why, seed, repairs, s.x, s.z]);
        if (inChurch(world, s)) say("church");
        if (dist(s, player) < 4.7) say("on the player");
        const at = cellAt(world, s);
        if (s.area !== (at ? at.area : -1)) say("area");
        if (!onGround(world, s)) {
          trees++;
          if (at) say("in a site");
          for (const area of world.areas) if (cellDist(area, s) < 0.8) say("in a site's wall");
          if (dist(s, world.tower) > world.radius) say("outside the wood");
          continue;
        }
        if (!onGround(world, s, 0.3)) say("the ground's edge");
        const c = constrain(world, SHUT, s, s, 0.3);
        if (c.x !== s.x || c.z !== s.z) say("in a wall's thickness");
        for (const t of world.trees) if (dist(t, s) < t.r + 0.3) say("in a trunk");
        for (const line of world.poles) for (const q of line) if (dist(q, s) < 0.15 + 0.3) say("in a pole");
      }
    }
  });
  expect(wrong).toEqual([]);
  expect(seen).toBeGreaterThan(10000);
  expect(trees).toBeGreaterThan(seen / 3);
});

// Counted in the original game: about 240 in the opening ranks, wings and lanes, and with the packs 450 at no repairs
// and 650 at three; up to some 130 of them within the 36 metres a figure is drawn at.
it("the crowd is as large as the original game's, round the player wherever the hunt finds them", { timeout: 600000 }, () => {
  const near = [[], [], [], []];
  everyHunt((world, seed, repairs) => {
    for (const path of world.paths.filter((p) => p.kind === "main" || p.kind === "road")) {
      const player = path.line[Math.floor(path.line.length / 2)];
      const pu = new Pursuit(world, seed);
      pu.start(player, 0, repairs, SHUT);
      near[repairs].push(pu.crowd.filter((s) => dist(s, player) < 36).length);
    }
  });
  const least = near.map((n) => Math.min(...n));
  expect(least[0], JSON.stringify(near)).toBeGreaterThanOrEqual(130);
  expect(least[3], JSON.stringify(near)).toBeGreaterThanOrEqual(190);
});

it("the packs go on wherever a hunted player runs, and fresh shadows rise across the way", { timeout: 600000 }, () => {
  const least = [];
  for (const seed of SEEDS) {
    const world = worldOf(seed);
    const way = route(world, OPEN, breakCell(world, 0), world.tower);
    const player = { ...breakCell(world, 0) };
    const pu = new Pursuit(world, seed);
    pu.start(player, 0, 0, OPEN);
    let low = Infinity,
      at = 0;
    for (let n = 0; n < 30 / DT; n++) {
      let left = SPRINT_SPEED * DT;
      while (left > 0 && at < way.length) {
        const d = dist(player, way[at]);
        const k = Math.min(1, left / Math.max(d, 1e-9));
        player.x += (way[at].x - player.x) * k;
        player.z += (way[at].z - player.z) * k;
        left -= d;
        if (k === 1) at++;
      }
      if (inChurch(world, player)) break;
      pu.tick(player, OPEN, DT);
      if (n % 30 === 0) low = Math.min(low, pu.crowd.filter((s) => dist(s, player) < 36).length);
    }
    least.push(low);
    expect(pu.crowd.length).toBeLessThanOrEqual(CROWD_LIMIT);
  }
  expect(Math.min(...least), JSON.stringify(least)).toBeGreaterThanOrEqual(80);
});

it("more repairs, more pursuers", { timeout: 600000 }, () => {
  for (const seed of SEEDS) {
    const world = worldOf(seed);
    for (const player of [world.start, atGate(world, 0, 3), breakCell(world, 1)]) {
      const sizes = [0, 1, 2, 3].map((repairs) => {
        const pu = new Pursuit(world, seed);
        pu.start(player, 0, repairs, SHUT);
        return pu.crowd.length;
      });
      expect(sizes[3], "seed " + seed + " " + sizes).toBeGreaterThan(sizes[0]);
    }
  }
});

it("the same seed and calls give the same pursuers", { timeout: 600000 }, () => {
  const world = worldOf(7);
  const player = world.start;
  const make = () => {
    const pu = new Pursuit(world, 7);
    pu.start(player, 2, 2, SHUT);
    for (let n = 0; n < 300; n++) pu.tick(player, SHUT, DT);
    return JSON.stringify([pu.crowd, pu.monsters]);
  };
  expect(make()).toBe(make());
});

it("clear leaves nobody, and a start after it begins afresh", { timeout: 60000 }, () => {
  const world = worldOf(1);
  const pu = new Pursuit(world, 1);
  pu.start(world.start, 0, 1, SHUT);
  expect(pu.crowd.length).toBeGreaterThan(0);
  expect(pu.monsters.length).toBe(1);
  pu.clear();
  expect(pu.crowd).toEqual([]);
  expect(pu.monsters).toEqual([]);
  expect(pu.exposure).toBe(0);
  expect(pu.pulling).toBeNull();
  pu.start(world.start, 0, 1, SHUT);
  expect(pu.monsters.length).toBe(1);
});

// Hunts with the player walking at 2.85 m/s along a table direction (so the hunt's direction of travel is exactly it),
// from several places on several worlds. `visit(spawn)` runs for each Sexton as it appears; the hunt's Sexton counts at
// `at` seconds come back as a string of digits, one per hunt.
const WALK_SEEDS = [1, 7, 19, 250, 3, 11];
const WALK_HEADINGS = [0, 2, 5, 7, 9, 11, 13, 15];
function walkingHunts(seconds, at, visit) {
  let counts = "";
  for (const seed of WALK_SEEDS) {
    const world = worldOf(seed);
    const starts = [world.start, atGate(world, 0, 3), atGate(world, 1, 25), breakCell(world, 0), breakCell(world, 2)];
    for (const from of starts)
      for (const k of WALK_HEADINGS) {
        const heading = (k * Math.PI) / 8;
        const step = { x: (Math.sin(heading) * 2.85) / 60, z: (Math.cos(heading) * 2.85) / 60 };
        const player = { x: from.x, z: from.z };
        const pu = new Pursuit(world, seed);
        pu.start(player, heading, 3, OPEN);
        const seen = new Set();
        const note = (first) => {
          for (const m of pu.monsters)
            if (!seen.has(m)) {
              seen.add(m);
              const dx = m.x - player.x,
                dz = m.z - player.z;
              const turn = Math.abs(Math.atan2(dx * Math.cos(heading) - dz * Math.sin(heading), dx * Math.sin(heading) + dz * Math.cos(heading)));
              visit({ first, d: Math.sqrt(dx * dx + dz * dz), turn, seed, pu, m, at: { x: m.x, z: m.z } });
            }
        };
        note(true);
        for (let n = 1; n <= seconds * 60; n++) {
          const next = { x: player.x + step.x, z: player.z + step.z };
          if (onGround(world, next, R)) {
            player.x = next.x;
            player.z = next.z;
          }
          pu.tick(player, OPEN, DT);
          note(false);
          if (n === at * 60) counts += pu.monsters.length;
        }
      }
  }
  return counts;
}

// A step of one monster tick (0.034 m) between the place it was put and the place the test sees.
const SLACK = 0.05;

it("a Sexton ahead of the player appears far enough to be seen and turned from", { timeout: 600000 }, () => {
  let ahead = 0,
    resort = 0,
    others = 0;
  walkingHunts(8, 8, (s) => {
    if (s.turn > Math.PI / 4 + 1e-6) return void others++;
    ahead++;
    // 18 m is 2.2 s of a sprint toward it and 16 m is 1.9 s
    if (s.d < (s.first ? 18 : 16) - SLACK) resort++;
  });
  expect(ahead).toBeGreaterThan(200);
  expect(others).toBeGreaterThan(0);
  // only a last resort (nothing else fits anywhere) puts one nearer
  expect(resort / ahead).toBeLessThan(0.02);
});

it("a Sexton never appears nearer than 8 m", { timeout: 600000 }, () => {
  let all = 0,
    nearest = Infinity;
  walkingHunts(8, 8, (s) => {
    all++;
    nearest = Math.min(nearest, s.d);
  });
  expect(all).toBeGreaterThan(500);
  expect(nearest).toBeGreaterThanOrEqual(8 - SLACK);
});

it("a hunt still gets its Sextons", { timeout: 600000 }, () => {
  const counts = walkingHunts(10, 10, () => {});
  const before = "3".repeat(240); // every hunt had its three by 10 s before the change
  expect(counts.length).toBe(before.length);
  for (let i = 0; i < counts.length; i++) expect(Number(counts[i]), "hunt " + i).toBeGreaterThanOrEqual(Number(before[i]));
});

// The first 80 m of a hunt's way home (its `home` from `homeFrom`, as the rule reads them): how far a place is from it, and how far along it the nearest point is.
function wayNear(pu, p) {
  let at = pu.homeFrom,
    run = 0,
    left = 80,
    best = Infinity,
    along = 0;
  for (const w of pu.home) {
    const len = dist(at, w);
    const t = len < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - at.x) * (w.x - at.x) + (p.z - at.z) * (w.z - at.z)) / (len * len)));
    const d = dist(p, { x: at.x + (w.x - at.x) * t, z: at.z + (w.z - at.z) * t });
    if (d < best) {
      best = d;
      along = run + t * len;
    }
    run += len;
    left -= len;
    if (left <= 0) break;
    at = w;
  }
  return { off: best, along };
}

it("a Sexton that has just appeared cannot cut off a sprinting player", { timeout: 600000 }, () => {
  let off = 0,
    placed = 0,
    nearest = Infinity;
  walkingHunts(8, 8, (s) => {
    if (s.pu.home.length === 0) return;
    placed++;
    const way = wayNear(s.pu, s.at);
    // a place on the way home's first stretch that only the fallbacks (the way home dropped, or nothing else fits) would give
    if (s.pu.onHomeWay(s.at)) return void off++;
    // the Sexton walks to the nearest point of the way (less its reach) after the player has sprinted along the way to it
    const sexton = (way.off - SEXTON_REACH) / SEXTON_PACE;
    const player = way.along / SPRINT_SPEED;
    nearest = Math.min(nearest, sexton - player);
    expect(sexton, "seed " + s.seed + " off " + way.off + " along " + way.along).toBeGreaterThan(player);
  });
  expect(placed).toBeGreaterThan(500);
  // Measured: 49 of 720 placements (6.8%), all of them ahead of the player, come from the fallbacks. In a wood of paths
  // the ahead cone near the way home often has no free ground that clears it, and then a Sexton is placed on the old,
  // nearer terms rather than not at all.
  expect(off / placed).toBeLessThan(0.08);
});

it("a hand that holds drags the body toward its shadow: slowly at first, faster as the grip closes, and never onto it", () => {
  const shadow = { x: 0, z: 0 };
  const first = dragged({ x: 1.8, z: 0 }, shadow, 0, 1);
  const last = dragged({ x: 1.8, z: 0 }, shadow, GRIP_DEATH, 0.25);
  expect([gripOf(0), gripOf(GRIP_DEATH), first.z, last.z]).toEqual([0, 1, 0, 0]);
  expect(first.x).toBeCloseTo(1.8 - 1.02, 9);
  expect(last.x).toBeCloseTo(1.8 - 2.5 * 0.25, 9);
  // However long it drags, the body stops 0.54 m from the shadow, and a body nearer than that is not pushed away.
  expect(dragged({ x: 0, z: 1.8 }, shadow, GRIP_DEATH, 60).z).toBeCloseTo(0.54, 9);
  expect(dragged({ x: 0.3, z: 0 }, shadow, 2, 1)).toEqual({ x: 0.3, z: 0 });
  // A sprint away (5.6 m/s) outruns the drag at its strongest; standing still does not.
  expect(DT * SPRINT_SPEED).toBeGreaterThan(1.8 - dragged({ x: 1.8, z: 0 }, shadow, GRIP_DEATH, DT).x);
});

it("a player who stands in reach of a shadow is drawn to it and killed; one who sprints away from the first pull goes free", { timeout: 60000 }, () => {
  const world = worldOf(1);
  const mine = cellCentre(world.areas[0], 1);
  const stand = (sprintAfter) => {
    // Beside the cell's middle, where its work stands.
    let player = { x: mine.x + 0.9, z: mine.z };
    const pu = new Pursuit(world, 1);
    const shadow = { x: player.x, z: player.z + 1.7, pace: 0, area: 0 };
    pu.crowd.push(shadow);
    let got = false, nearest = Infinity, pulled = false;
    for (let n = 0; n < 8 / DT && !got; n++) {
      if (pu.pulling !== null) {
        pulled = true;
        player = constrain(world, SHUT, dragged(player, pu.pulling, pu.exposure, DT), player, R);
        if (sprintAfter) player = constrain(world, SHUT, { x: player.x, z: player.z - SPRINT_SPEED * DT }, player, R);
      }
      nearest = Math.min(nearest, Math.hypot(player.x - shadow.x, player.z - shadow.z));
      got = pu.tick(player, SHUT, DT) === "caught";
    }
    return { got, nearest, pulled, exposure: pu.exposure };
  };
  const still = stand(false), ran = stand(true);
  expect([still.got, still.pulled, ran.got, ran.pulled, ran.exposure]).toEqual([true, true, false, true, 0]);
  expect(still.nearest).toBeLessThan(0.6);
});
