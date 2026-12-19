import { expect, it } from "vitest";
import { cellCentre, makeWorld } from "../../../../client/src/wood/world/place.ts";
import { Pursuit } from "../../../../client/src/wood/world/pursuit.ts";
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
          [...pu.crowd, ...pu.monsters].forEach((q) => {
            const was = before.get(q);
            if (!was) return;
            steps++;
            if (was.x !== q.x || was.z !== q.z) moved++;
            if (blocked(world, doors, was, q)) throw new Error("a pursuer crossed a wall, seed " + seed + " area " + a);
            if (!onGround(world, q, 0)) throw new Error("a pursuer stands in the thicket, seed " + seed + " area " + a);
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
    let from,
      back = 14;
    for (let k = inside; k > 0 && !from; k--) {
      const len = dist(pts[k - 1], pts[k]);
      if (len >= back) from = { x: pts[k].x + ((pts[k - 1].x - pts[k].x) * back) / len, z: pts[k].z + ((pts[k - 1].z - pts[k].z) * back) / len };
      else back -= len;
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

it("shadows rise on walkable ground only", { timeout: 600000 }, () => {
  let seen = 0;
  everyHunt((world, seed, repairs) => {
    for (const player of [world.start, breakCell(world, 0), atGate(world, 1, 4)]) {
      const pu = new Pursuit(world, seed);
      pu.start(player, 1, repairs, SHUT);
      for (const s of pu.crowd) {
        seen++;
        expect(inChurch(world, s)).toBe(false);
        expect(onGround(world, s, 0.3)).toBe(true);
        const c = constrain(world, SHUT, s, s, 0.3);
        expect(c.x === s.x && c.z === s.z, "not in a wall's thickness").toBe(true);
        for (const t of world.trees) expect(dist(t, s), "clear of a trunk").toBeGreaterThanOrEqual(t.r + 0.3);
        for (const line of world.poles) for (const q of line) expect(dist(q, s), "clear of a pole").toBeGreaterThanOrEqual(0.15 + 0.3);
        const at = cellAt(world, s);
        expect(s.area).toBe(at ? at.area : -1);
        expect(dist(s, player)).toBeGreaterThanOrEqual(4.7);
      }
    }
  });
  expect(seen).toBeGreaterThan(1000);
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
