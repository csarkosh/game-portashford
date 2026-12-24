import { expect, it } from "vitest";
import {
  cellCentre,
  makeWorld,
  makeWorldWith,
} from "../../../../client/src/wood/world/place.ts";
import {
  blocked,
  cellAt,
  constrain,
  GATE_HALF,
  inChurch,
  onGround,
  POLE_R,
  ROUTE_R,
  route,
} from "../../../../client/src/wood/world/walk.ts";

const R = 0.29;
const SHUT = { gates: 0, done: 0 };
// every door open: gates bit k is the k-th lock of the barred site (two of them), done bit i is site i mended (three)
const OPEN = { gates: 3, done: 7 };
const seeds = (n) => {
  const out = [];
  for (let s = 0; s < n; s++) out.push(s);
  out.push(4294967295);
  return out;
};
const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};
// Worlds the game could be given that the ordinary draw almost never makes: the fixed placement and the last resort.
const SPECIAL = [1, 7, 19, 450, 4294967295];
const fixedOf = (seed) => {
  const key = `fixed ${seed}`;
  if (!worlds.has(key)) worlds.set(key, makeWorldWith(seed, 0));
  return worlds.get(key);
};
const lastResortOf = (seed) => {
  const key = `last resort ${seed}`;
  if (!worlds.has(key)) worlds.set(key, makeWorldWith(seed, 0, 0, true));
  return worlds.get(key);
};
// Every world a sweep covers, each with a name for its messages.
const sweep = (n) => [
  ...seeds(n).map((s) => [`seed ${s}`, worldOf(s)]),
  ...SPECIAL.map((s) => [`fixed placement of seed ${s}`, fixedOf(s)]),
  ...SPECIAL.map((s) => [`last resort of seed ${s}`, lastResortOf(s)]),
];
const DU = [0, 1, 0, -1];
const DV = [1, 0, -1, 0];
const dirOf = (area, s) =>
  [
    area.ahead,
    area.right,
    { x: -area.ahead.x, z: -area.ahead.z },
    { x: -area.right.x, z: -area.right.z },
  ][s];
const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const nbOf = (area, ci, s) => {
  const c = area.layout.cells[ci];
  return area.layout.cells.findIndex(
    (o) => o.u === c.u + DU[s] && o.v === c.v + DV[s],
  );
};
const mid = (area, ci, s) => {
  const c = cellCentre(area, ci),
    d = dirOf(area, s);
  return { x: c.x + (d.x * area.cell) / 2, z: c.z + (d.z * area.cell) / 2 };
};
// Cells reachable from `start` through open edges only.
function openReach(area, start) {
  const seen = [start];
  for (let i = 0; i < seen.length; i++)
    for (let s = 0; s < 4; s++) {
      if (area.layout.cells[seen[i]].edges[s] !== "open") continue;
      const nb = nbOf(area, seen[i], s);
      if (nb >= 0 && seen.indexOf(nb) < 0) seen.push(nb);
    }
  return seen;
}
// Walks from `from` in a straight line, `steps` of `len` metres, through constrain.
function walk(world, doors, from, dir, steps, len) {
  let pos = from;
  for (let i = 0; i < steps; i++) {
    const p = { x: pos.x + dir.x * len, z: pos.z + dir.z * len };
    pos = constrain(world, doors, p, pos, R);
  }
  return pos;
}
const along = (p, o, d) => (p.x - o.x) * d.x + (p.z - o.z) * d.z;

it("a walker cannot pass a wall", () => {
  for (const seed of seeds(25)) {
    const w = worldOf(seed);
    w.areas.forEach((area, ai) => {
      area.layout.cells.forEach((c, ci) => {
        for (let s = 0; s < 4; s++) {
          if (c.edges[s] !== "wall") continue;
          let pos = cellCentre(area, ci);
          const d = dirOf(area, s);
          for (let i = 0; i < 200; i++) {
            pos = constrain(
              w,
              SHUT,
              { x: pos.x + d.x * 0.1, z: pos.z + d.z * 0.1 },
              pos,
              R,
            );
            const at = cellAt(w, pos);
            expect(
              at && at.area === ai && at.cell === ci,
              `seed ${seed} area ${ai} cell ${ci} side ${s}`,
            ).toBe(true);
          }
        }
      });
    });
  }
}, 120000);

it("a locked gate opens with its bit", () => {
  for (const seed of seeds(25)) {
    const w = worldOf(seed);
    const area = w.areas[w.barred];
    expect(area.layout.locked.length).toBe(2);
    area.layout.locked.forEach((l, k) => {
      const d = dirOf(area, l.side),
        m = mid(area, l.cell, l.side);
      const start = cellCentre(area, l.cell);
      const stopped = walk(
        w,
        { gates: 3 - (1 << k), done: 0 },
        start,
        d,
        60,
        0.1,
      );
      expect(along(stopped, m, d), `seed ${seed} lock ${k} shut`).toBeLessThan(
        0,
      );
      const none = walk(w, SHUT, start, d, 60, 0.1);
      expect(along(none, m, d), `seed ${seed} lock ${k} none`).toBeLessThan(0);
      const through = walk(w, { gates: 1 << k, done: 0 }, start, d, 60, 0.1);
      expect(
        along(through, m, d),
        `seed ${seed} lock ${k} open`,
      ).toBeGreaterThan(0.5);
    });
  }
}, 120000);

it("the shortcut opens only when the area is done", () => {
  for (const seed of seeds(25)) {
    const w = worldOf(seed);
    w.areas.forEach((area, ai) => {
      const { cell, side } = area.layout.shortcut;
      expect(nbOf(area, cell, side)).toBe(-1);
      const d = dirOf(area, side),
        m = mid(area, cell, side);
      const inner = { x: m.x - d.x * 2.5, z: m.z - d.z * 2.5 };
      const outer = { x: m.x + d.x * 2.5, z: m.z + d.z * 2.5 };
      const nd = { x: -d.x, z: -d.z };
      const others = { gates: 3, done: 7 - (1 << ai) };
      expect(along(walk(w, others, inner, d, 60, 0.1), m, d)).toBeLessThan(0);
      if (isFree(w, outer, others))
        expect(
          along(walk(w, others, outer, nd, 60, 0.1), m, d),
        ).toBeGreaterThan(0);
      const done = { gates: 3, done: 1 << ai };
      expect(along(walk(w, done, inner, d, 60, 0.1), m, d)).toBeGreaterThan(
        0.5,
      );
      if (isFree(w, outer, done))
        expect(along(walk(w, done, outer, nd, 60, 0.1), m, d)).toBeLessThan(
          -0.5,
        );
    });
  }
}, 120000);

it("the church wall has three gates and no other way in", () => {
  let tried = 0;
  for (const seed of seeds(25)) {
    const w = worldOf(seed);
    const angles = w.gates.map((g) => Math.atan2(g.at.z, g.at.x));
    for (const g of w.gates) {
      const n = dist(g.at, w.tower);
      const d = { x: -g.at.x / n, z: -g.at.z / n };
      const start = { x: g.at.x - d.x * 4, z: g.at.z - d.z * 4 };
      const end = walk(w, SHUT, start, d, 120, 0.1);
      expect(inChurch(w, end), `seed ${seed} gate`).toBe(true);
    }
    for (let k = 0; k < 24; k++) {
      const a = ((k * 15 + 7.5) * Math.PI) / 180;
      if (
        angles.some(
          (g) => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) < 0.22,
        )
      )
        continue;
      const d = { x: -Math.cos(a), z: -Math.sin(a) };
      const start = { x: Math.cos(a) * 16, z: Math.sin(a) * 16 };
      const end = walk(w, SHUT, start, d, 160, 0.1);
      expect(
        dist(end, w.tower),
        `seed ${seed} dir ${k}`,
      ).toBeGreaterThanOrEqual(w.wall + R - 1e-6);
      tried++;
    }
  }
  expect(tried).toBeGreaterThan(400);
}, 120000);

it("every route stays on walkable ground", () => {
  for (const seed of seeds(60)) {
    const w = worldOf(seed);
    const check = (doors, from, to, what) => {
      const r = route(w, doors, from, to);
      expect(r.length, `seed ${seed} ${what}`).toBeGreaterThan(0);
      let a = from;
      for (const b of r) {
        expect(blocked(w, doors, a, b), `seed ${seed} ${what}`).toBe(false);
        a = b;
      }
    };
    check(SHUT, w.start, w.tower, "start to tower");
    for (const area of w.areas) {
      const out = {
        x: area.origin.x - area.ahead.x,
        z: area.origin.z - area.ahead.z,
      };
      check(SHUT, w.tower, out, "tower to entrance");
    }
    w.areas.forEach((area, ai) =>
      area.layout.cells.forEach((_, ci) =>
        check(OPEN, w.tower, cellCentre(area, ci), `to cell ${ai}.${ci}`),
      ),
    );
    const bar = w.areas[w.barred];
    const brk = cellCentre(bar, bar.layout.main[bar.layout.main.length - 1]);
    expect(route(w, SHUT, w.tower, brk), `seed ${seed} barred`).toEqual([]);
  }
}, 120000);

it("a point on a threshold stays on one side", () => {
  for (const seed of seeds(50)) {
    const w = worldOf(seed);
    const area = w.areas[w.barred];
    const l = area.layout.locked[0];
    const d = dirOf(area, l.side),
      m = mid(area, l.cell, l.side);
    const t = { x: -d.z, z: d.x };
    for (const sign of [-1, 1]) {
      const previous = { x: m.x + d.x * sign * 1.5, z: m.z + d.z * sign * 1.5 };
      for (const off of [0, 0.5, 2, 2.8]) {
        const p = { x: m.x + t.x * off, z: m.z + t.z * off };
        const q = constrain(w, SHUT, p, previous, R);
        expect(
          along(q, m, d) * sign,
          `seed ${seed} sign ${sign} off ${off}`,
        ).toBeGreaterThanOrEqual(R - 1e-6);
      }
    }
  }
}, 120000);

it("no step tunnels", () => {
  const s2 = Math.sqrt(0.5);
  for (const seed of seeds(25)) {
    const w = worldOf(seed);
    w.areas.forEach((area, ai) => {
      area.layout.cells.forEach((_, ci) => {
        const reach = openReach(area, ci);
        const exit = reach.some(
          (k) => area.layout.cells[k].edges.indexOf("entrance") >= 0,
        );
        const c = cellCentre(area, ci);
        const dirs = [];
        for (let s = 0; s < 4; s++) dirs.push(dirOf(area, s));
        for (const [a, b] of [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 0],
        ])
          dirs.push({
            x: (dirs[a].x + dirs[b].x) * s2,
            z: (dirs[a].z + dirs[b].z) * s2,
          });
        for (const d of dirs) {
          const q = constrain(
            w,
            SHUT,
            { x: c.x + d.x * 8, z: c.z + d.z * 8 },
            c,
            R,
          );
          const at = cellAt(w, q);
          const ok = at ? at.area === ai && reach.indexOf(at.cell) >= 0 : exit;
          expect(ok, `seed ${seed} area ${ai} cell ${ci}`).toBe(true);
        }
      });
    });
  }
}, 120000);

it("a gateway is a gap in a wall, not a missing wall", () => {
  for (const seed of seeds(25)) {
    const w = worldOf(seed);
    w.areas.forEach((area, ai) => {
      const ci = 0;
      expect(area.layout.cells[ci].edges[2]).toBe(
        area.barred ? "locked" : "entrance",
      );
      const open = { gates: 3, done: 0 };
      const d = dirOf(area, 2),
        m = mid(area, ci, 2),
        t = { x: -d.z, z: d.x };
      const centre = cellCentre(area, ci);
      for (const side of [-1, 1]) {
        const start = {
          x: m.x + t.x * side * 2 - d.x * 2,
          z: m.z + t.z * side * 2 - d.z * 2,
        };
        const stopped = walk(w, open, start, d, 60, 0.1);
        expect(
          along(stopped, m, d),
          `seed ${seed} area ${ai} aside`,
        ).toBeLessThan(0);
      }
      const through = walk(w, open, centre, d, 60, 0.1);
      expect(
        along(through, m, d),
        `seed ${seed} area ${ai} middle`,
      ).toBeGreaterThan(0.5);
    });
  }
}, 120000);

it("corners do not jitter or leak", () => {
  const s2 = Math.sqrt(0.5);
  for (const seed of seeds(25)) {
    const w = worldOf(seed);
    w.areas.forEach((area, ai) => {
      area.layout.cells.forEach((c, ci) => {
        const reach = openReach(area, ci);
        for (const su of [-1, 1])
          for (const sv of [-1, 1]) {
            if (
              c.edges[su > 0 ? 1 : 3] === "open" ||
              c.edges[sv > 0 ? 0 : 2] === "open"
            )
              continue;
            const d = {
              x: (area.right.x * su + area.ahead.x * sv) * s2,
              z: (area.right.z * su + area.ahead.z * sv) * s2,
            };
            let pos = cellCentre(area, ci);
            const last = [];
            for (let i = 0; i < 100; i++) {
              pos = constrain(
                w,
                SHUT,
                { x: pos.x + d.x * 0.1, z: pos.z + d.z * 0.1 },
                pos,
                R,
              );
              expect(Number.isNaN(pos.x + pos.z)).toBe(false);
              const at = cellAt(w, pos);
              expect(
                at && at.area === ai && reach.indexOf(at.cell) >= 0,
                `seed ${seed} area ${ai} cell ${ci}`,
              ).toBe(true);
              last.push(pos);
            }
            for (const p of last.slice(90)) {
              expect(Math.abs(p.x - pos.x)).toBeLessThan(1e-6);
              expect(Math.abs(p.z - pos.z)).toBeLessThan(1e-6);
            }
          }
      });
    });
  }
}, 120000);

it("the shortcut is a way home", () => {
  let shorter = 0,
    total = 0;
  const length = (from, r) => {
    let sum = 0,
      a = from;
    for (const b of r) {
      sum += dist(a, b);
      a = b;
    }
    return sum;
  };
  for (const seed of seeds(100)) {
    const w = worldOf(seed);
    w.areas.forEach((area, ai) => {
      const from = cellCentre(
        area,
        area.layout.main[area.layout.main.length - 1],
      );
      const shut = route(w, { gates: 3, done: 0 }, from, w.tower);
      const open = route(w, { gates: 3, done: 1 << ai }, from, w.tower);
      expect(shut.length, `seed ${seed} area ${ai} shut`).toBeGreaterThan(0);
      expect(open.length, `seed ${seed} area ${ai} open`).toBeGreaterThan(0);
      const ls = length(from, shut),
        lo = length(from, open);
      expect(lo, `seed ${seed} area ${ai}`).toBeLessThanOrEqual(ls + 1e-9);
      if (lo < ls - 1e-6) shorter++;
      total++;
      // The way out by the shortcut: to the shortcut's gate, along its path, and on from where it joins the main
      // (the route over the graph snaps to nodes at the gateway and at each join, which adds a little to it: the most it added over these 303
      // sites is 1.06 m, at seed 90 area 0; the allowance is that and 0.44 m more).
      const sc = w.paths.find((p) => p.kind === "shortcut" && p.site === ai);
      if (!sc) return;
      const gate = w.junctions[sc.from].at,
        fork = w.junctions[sc.to].at;
      const by =
        length(from, route(w, { gates: 3, done: 1 << ai }, from, gate)) +
        sc.length +
        length(fork, route(w, { gates: 3, done: 1 << ai }, fork, w.tower));
      expect(lo, `seed ${seed} area ${ai} by the shortcut`).toBeLessThanOrEqual(by + 1.5);
      if (by < ls - 1) expect(lo, `seed ${seed} area ${ai} shorter by the shortcut`).toBeLessThan(ls - 1e-6);
    });
  }
  expect(total).toBe(303);
  expect(shorter, "sites where the opened shortcut is the shorter way home").toBe(total);
}, 120000);

// The owner's ruling of 2026-12-19, asked what a site's shortcut gate is for: "Always the fast way home." Once a site's
// shortcut is open, the run back to the church from the site's far cell is shorter through it than through the
// entrance, at every site of every world, and shorter by a margin a player feels.
it("an opened shortcut is always the shorter way home", () => {
  const length = (from, r) => {
    let sum = 0,
      a = from;
    for (const b of r) {
      sum += dist(a, b);
      a = b;
    }
    return sum;
  };
  const savings = [];
  const worlds = [...seeds(100).map((s) => [`seed ${s}`, worldOf(s)]), ...seeds(100).map((s) => [`fixed placement of seed ${s}`, fixedOf(s)])];
  for (const [name, w] of worlds)
    w.areas.forEach((area, ai) => {
      const from = cellCentre(area, area.layout.main[area.layout.main.length - 1]);
      const shut = route(w, { gates: 3, done: 0 }, from, w.tower);
      const open = route(w, { gates: 3, done: 1 << ai }, from, w.tower);
      // no way at all is no saving: both routes must exist
      expect(shut.length, `${name} site ${ai} shut route`).toBeGreaterThan(0);
      expect(open.length, `${name} site ${ai} open route`).toBeGreaterThan(0);
      const ls = length(from, shut);
      const lo = length(from, open);
      savings.push({ name, ai, metres: ls - lo, share: (ls - lo) / ls });
    });
  expect(savings.length).toBe(606);
  for (const s of savings) expect(s.metres, `${s.name} site ${s.ai} saves`).toBeGreaterThan(1e-6);
  const ms = savings.map((s) => s.metres).sort((a, b) => a - b),
    ps = savings.map((s) => s.share).sort((a, b) => a - b);
  console.log(
    "saving by the shortcut: min",
    ms[0].toFixed(1),
    "m, 10th percentile",
    ms[Math.floor(ms.length / 10)].toFixed(1),
    "m, median",
    ms[Math.floor(ms.length / 2)].toFixed(1),
    "m; shares",
    (100 * ps[0]).toFixed(1),
    "%",
    (100 * ps[Math.floor(ps.length / 10)]).toFixed(1),
    "%",
    (100 * ps[Math.floor(ps.length / 2)]).toFixed(1),
    "%",
  );
  for (const s of savings) expect(s.metres >= 10 || s.share >= 0.1, `${s.name} site ${s.ai} saves ${s.metres.toFixed(1)} m`).toBe(true);
}, 240000);

it("routes end where asked", () => {
  for (const seed of seeds(50)) {
    const w = worldOf(seed);
    const to = cellCentre(w.areas[0], 0);
    const r = route(w, OPEN, w.start, to);
    expect(r[r.length - 1]).toEqual(to);
    expect(route(w, SHUT, to, to)).toEqual([to]);
    const bar = w.areas[w.barred];
    const inner = cellCentre(bar, bar.layout.main[bar.layout.main.length - 1]);
    expect(route(w, SHUT, w.tower, inner)).toEqual([]);
  }
}, 120000);

it("poles and trees are solid", () => {
  expect(POLE_R).toBe(0.15);
  expect(GATE_HALF).toBe(1.2);
  const w = worldOf(3);
  const pole = w.poles[0][1];
  const q = constrain(w, SHUT, pole, { x: pole.x + 3, z: pole.z }, R);
  expect(dist(q, pole)).toBeGreaterThanOrEqual(POLE_R + R - 1e-6);
  const tree = w.trees[0];
  const t = constrain(w, SHUT, tree, { x: tree.x, z: tree.z + 6 }, R);
  expect(dist(t, tree)).toBeGreaterThanOrEqual(tree.r + R - 1e-6);
}, 120000);

// ---- a body can walk every route ----

const ROUTE_CLEAR = 0.35;
// A point a body can stand on: on the ground, and `constrain` leaves it where it is.
const isFree = (w, p, doors = OPEN) => {
  if (!onGround(w, p, R)) return false;
  const q = constrain(w, doors, p, p, R);
  return q.x === p.x && q.z === p.z;
};
// A point drawn from the ground: in the glade, along a corridor or in a cell (or null when the draw misses).
function groundPoint(w, next) {
  const k = next();
  let p;
  if (k < 0.35) {
    const a = next() * 6.2831853,
      d = Math.sqrt(next()) * w.glade;
    p = { x: w.tower.x + Math.cos(a) * d, z: w.tower.z + Math.sin(a) * d };
  } else if (k < 0.85) {
    const path = w.paths[Math.floor(next() * w.paths.length)];
    const q = path.line[Math.floor(next() * path.line.length)];
    p = { x: q.x + (next() - 0.5) * 5, z: q.z + (next() - 0.5) * 5 };
  } else {
    const area = w.areas[Math.floor(next() * 3)];
    const c = cellCentre(area, Math.floor(next() * area.layout.cells.length));
    p = { x: c.x + (next() - 0.5) * 6, z: c.z + (next() - 0.5) * 6 };
  }
  return onGround(w, p, 0) ? p : null;
}
const lengthOf = (from, r) => {
  let sum = 0,
    a = from;
  for (const b of r) {
    sum += dist(a, b);
    a = b;
  }
  return sum;
};
// Walks a body of radius R from `from` to each waypoint in turn in straight 0.1 m steps; returns what went wrong, or "".
function follow(w, doors, from, r) {
  let pos = from;
  const limit = lengthOf(from, r) / 0.1 + 20 * r.length;
  let steps = 0;
  for (const wp of r) {
    for (;;) {
      const dx = wp.x - pos.x,
        dz = wp.z - pos.z,
        d = Math.sqrt(dx * dx + dz * dz);
      if (d <= 0.05) break;
      if (++steps > limit)
        return `too many steps near ${pos.x.toFixed(2)},${pos.z.toFixed(2)}`;
      const s = Math.min(0.1, d);
      pos = constrain(
        w,
        doors,
        { x: pos.x + (dx / d) * s, z: pos.z + (dz / d) * s },
        pos,
        R,
      );
    }
  }
  return "";
}
function points(w) {
  const out = [w.start, w.tower];
  for (const area of w.areas)
    area.layout.cells.forEach((_, ci) => {
      const c = cellCentre(area, ci);
      if (isFree(w, c)) out.push(c);
    });
  return out;
}

function stream(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

// Wall pieces, rebuilt from the layout: solid parts, and the shut gateway spans.
function pieces(w, doors) {
  const out = [];
  w.areas.forEach((area) => {
    area.layout.cells.forEach((c, ci) => {
      const ctr = cellCentre(area, ci);
      for (let s = 0; s < 4; s++) {
        const kind = c.edges[s];
        const nb = nbOf(area, ci, s);
        if (kind === "open" && nb >= 0) continue;
        const d = dirOf(area, s),
          t = s % 2 === 0 ? area.right : area.ahead;
        const m = { x: ctr.x + d.x * 3, z: ctr.z + d.z * 3 };
        const at = (o) => ({ x: m.x + t.x * o, z: m.z + t.z * o });
        if (kind === "wall" || kind === "open") out.push([at(-3), at(3)]);
        else {
          out.push([at(-3), at(-GATE_HALF)], [at(GATE_HALF), at(3)]);
          const open =
            kind === "entrance" ||
            (kind === "locked" &&
              ((doors.gates >>
                area.layout.locked.findIndex(
                  (l) =>
                    (l.cell === ci && l.side === s) ||
                    (l.cell === nb && l.side === (s + 2) % 4),
                )) &
                1) ===
                1) ||
            (kind === "shortcut" && ((doors.done >> area.index) & 1) === 1);
          if (!open) out.push([at(-GATE_HALF), at(GATE_HALF)]);
        }
      }
    });
  });
  return out;
}
const ptSeg = (p, a, b) => {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    l2 = dx * dx + dz * dz;
  const t =
    l2 === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2));
  return dist(p, { x: a.x + dx * t, z: a.z + dz * t });
};
const cross2 = (a, b, c) =>
  (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
const segSeg = (a, b, c, d) => {
  if (
    cross2(a, b, c) * cross2(a, b, d) < 0 &&
    cross2(c, d, a) * cross2(c, d, b) < 0
  )
    return 0;
  return Math.min(
    ptSeg(a, c, d),
    ptSeg(b, c, d),
    ptSeg(c, a, b),
    ptSeg(d, a, b),
  );
};
// The church wall's solid part as points and its gate posts, sampled finely.
function ringPoints(w) {
  const out = [];
  for (let k = 0; k < 6283; k++) {
    const a = k * 0.001;
    const p = {
      x: w.tower.x + Math.cos(a) * w.wall,
      z: w.tower.z + Math.sin(a) * w.wall,
    };
    if (!w.gates.some((g) => dist(p, g.at) < g.half)) out.push(p);
  }
  return out;
}
const ringCache = new Map();
const legGap = (w, ps, solids, ring, a, b) => {
  let m = Infinity;
  for (const [c, d] of ps) m = Math.min(m, segSeg(a, b, c, d));
  for (const o of solids) m = Math.min(m, ptSeg(o, a, b) - o.r);
  for (const p of ring)
    if (dist(p, w.tower) > 0) m = Math.min(m, ptSeg(p, a, b));
  return m;
};

// One pass of routes between the tower, the trailhead and the free cell centres, each walked by a body of radius R, and
// on the first ten seeds (and the largest) each leg measured against the walls, trunks, poles and the church wall.
it("a body can walk every route, and every leg keeps clear", () => {
  const fails = [];
  let routes = 0,
    legs = 0;
  for (const seed of seeds(15)) {
    const w = worldOf(seed);
    const measured = seed < 10 || seed === 4294967295;
    if (measured && !ringCache.has(seed)) ringCache.set(seed, ringPoints(w));
    const ring = measured ? ringCache.get(seed) : [];
    const solids = [
      ...w.trees,
      ...w.poles.flat().map((p) => ({ x: p.x, z: p.z, r: POLE_R })),
    ];
    const pts = points(w);
    for (const doors of [SHUT, OPEN]) {
      const ps = measured ? pieces(w, doors) : [];
      const own = (p) => {
        let m = Infinity;
        for (const [c, d] of ps) m = Math.min(m, ptSeg(p, c, d));
        for (const o of solids) m = Math.min(m, dist(p, o) - o.r);
        for (const q of ring) m = Math.min(m, dist(p, q));
        return Math.min(ROUTE_CLEAR, m - 1e-6);
      };
      pts.forEach((a, i) =>
        pts.forEach((b, j) => {
          if ((i * 7 + j) % 3 !== 0 || i === j) return;
          const r = route(w, doors, a, b);
          if (r.length === 0) return;
          routes++;
          const bad = follow(w, doors, a, r);
          if (bad)
            fails.push(`seed ${seed} doors ${doors.gates}/${doors.done} ${i}->${j}: ${bad}`);
          if (!measured) return;
          let from = a;
          r.forEach((to, k) => {
            let clr = ROUTE_CLEAR;
            if (k === 0) clr = Math.min(clr, own(a));
            if (k === r.length - 1) clr = Math.min(clr, own(b));
            // the ring is sampled every 0.012 m, so a sample's gap may overstate by 0.006 m
            const gap = legGap(w, ps, solids, ring, from, to);
            legs++;
            if (gap < clr - 0.007)
              fails.push(
                `seed ${seed} ${i}->${j} leg ${k}: ${gap.toFixed(3)} < ${clr.toFixed(3)}`,
              );
            from = to;
          });
        }),
      );
    }
  }
  expect(
    fails.length,
    `${fails.length} of ${routes} routes failed\n` + fails.slice(0, 5).join("\n"),
  ).toBe(0);
  expect(routes).toBeGreaterThan(1700);
  expect(legs).toBeGreaterThan(36000);
}, 600000);

it("a route keeps a clearance of ROUTE_R", () => {
  expect(ROUTE_R).toBe(0.35);
}, 120000);

// ---- every free point has a way ----

// A free point that hugs a wall, a trunk or a pole: pushed into it by `constrain`, so at exactly R.
function hugger(w, k, next) {
  const kind = k % 3;
  if (kind === 0 || kind === 1) {
    const list = kind === 0 ? w.trees : w.poles.flat();
    const o = list[Math.floor(next() * list.length)];
    const a = next() * 6.2831853;
    const r = o.r ?? POLE_R;
    const d = { x: Math.cos(a), z: Math.sin(a) };
    const prev = { x: o.x + d.x * (r + 1.2), z: o.z + d.z * (r + 1.2) };
    return constrain(
      w,
      OPEN,
      { x: o.x + d.x * (r + 0.1), z: o.z + d.z * (r + 0.1) },
      prev,
      R,
    );
  }
  const area = w.areas[Math.floor(next() * 3)];
  const cells = area.layout.cells;
  const ci = Math.floor(next() * cells.length);
  const s = Math.floor(next() * 4);
  if (cells[ci].edges[s] !== "wall") return { x: 1e9, z: 1e9 };
  const c = cellCentre(area, ci),
    d = dirOf(area, s),
    t = s % 2 === 0 ? area.right : area.ahead;
  const off = (next() - 0.5) * 4;
  const side = next() < 0.5 && nbOf(area, ci, s) < 0 ? 1 : -1;
  const at = (f) => ({
    x: c.x + d.x * f + t.x * off,
    z: c.z + d.z * f + t.z * off,
  });
  return constrain(w, OPEN, at(3 - 0.1 * side), at(3 + side * 1.2), R);
}

function freePointsOf(w, seed, count) {
  const next = stream(seed ^ 0x51ed270b);
  const out = [];
  for (let k = 0; k < count; k++) {
    let p;
    if (k % 4 === 0) p = hugger(w, k >> 2, next);
    else p = groundPoint(w, next) ?? { x: 1e9, z: 1e9 };
    if (dist(p, w.tower) > w.radius - 3 || !isFree(w, p)) continue;
    out.push(p);
  }
  return out;
}

it("every free point has a way", () => {
  const fails = [];
  let routes = 0,
    found = 0;
  for (const seed of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 30, 4294967295]) {
    const w = worldOf(seed);
    // the last cell of each site's main line: the break cells
    const breaks = [];
    for (const area of w.areas) {
      const c = cellCentre(area, area.layout.main[area.layout.main.length - 1]);
      if (isFree(w, c)) breaks.push(c);
    }
    for (const p of freePointsOf(w, seed, 1000)) {
      const tag = `seed ${seed} ${p.x.toFixed(2)},${p.z.toFixed(2)}`;
      const check = (doors, to, what) => {
        const r = route(w, doors, p, to);
        routes++;
        if (r.length === 0) return fails.push(`${tag}: no route ${what}`);
        found++;
        const bad = follow(w, doors, p, r);
        if (bad) fails.push(`${tag}: ${what} ${bad}`);
      };
      check(OPEN, w.tower, "open to tower");
      breaks.forEach((c, k) => check(OPEN, c, `open to break cell ${k}`));
      const at = cellAt(w, p);
      if (!isFree(w, p, SHUT)) continue;
      if (!at && !inChurch(w, p)) check(SHUT, w.tower, "shut to tower");
      else if (at && at.area !== w.barred) {
        const area = w.areas[at.area];
        const c = cellCentre(area, 0);
        const to = isFree(w, c, SHUT)
          ? c
          : {
              x: area.origin.x - area.ahead.x,
              z: area.origin.z - area.ahead.z,
            };
        check(SHUT, to, "shut to entrance");
      }
    }
  }
  expect(
    fails.length,
    `${fails.length} of ${routes} routes failed\n` +
      fails.slice(0, 8).join("\n"),
  ).toBe(0);
  // every route asked for was found (and walked)
  expect(found).toBe(routes);
  expect(routes).toBeGreaterThan(15300);
}, 900000);

// Seeds 18 and 19 pin points found in worlds that this generator still draws the same way there. Seed 23's point was found in
// a world of generation 1; in generation 2 that point lies in the thicket, so its case now runs from the nearest free
// ground (a different point in a different world) and no longer pins the old regression itself.
it("the points that once found no way find one", () => {
  const cases = [
    [18, { x: -37.43, z: 13.12 }],
    [19, { x: 30.17, z: 60.46 }],
    [23, { x: -29.28, z: 65.99 }],
  ];
  for (const [seed, p0] of cases) {
    const w = worldOf(seed);
    let p = p0;
    for (const [dx, dz] of [
      [0, 0],
      [0.01, 0],
      [-0.01, 0],
      [0, 0.01],
      [0, -0.01],
      [0.02, 0.02],
      [-0.02, -0.02],
    ]) {
      p = { x: p0.x + dx, z: p0.z + dz };
      if (isFree(w, p)) break;
    }
    // the points are of the world as it was drawn when they were found: where the thicket now stands over one, the
    // nearest free ground within 6 m stands in (the same open ground beside the same sort of wall)
    if (!isFree(w, p)) {
      let best = Infinity;
      for (let dx = -6; dx <= 6; dx += 0.25)
        for (let dz = -6; dz <= 6; dz += 0.25) {
          const q = { x: p0.x + dx, z: p0.z + dz };
          if (isFree(w, q) && Math.hypot(dx, dz) < best) {
            best = Math.hypot(dx, dz);
            p = q;
          }
        }
    }
    expect(isFree(w, p), `seed ${seed} start`).toBe(true);
    const r = route(w, OPEN, p, w.tower);
    expect(r.length, `seed ${seed}`).toBeGreaterThan(0);
    expect(follow(w, OPEN, p, r), `seed ${seed}`).toBe("");
  }
}, 120000);

// What a player meets: a body pushed against a wall by the controls and held by `constrain` must always have a way home,
// whatever kind of wall it was pushed at (a cell's wall, a gate's post, the thicket beside a path), and from whichever
// side. A way exists with every door open, and with the doors shut unless the body is inside the barred site (the whole of it is sealed in).
// measured over these seeds: 53700 pushed bodies, 5148 left where they were; the floor is 40000
const MIN_PUSHED = 40000;
it("a body held by constrain always has a route home", () => {
  let pushed = 0,
    unmoved = 0;
  const fails = [];
  const aim = (w, doors, prev, raw, tag) => {
    if (!isFree(w, prev, doors)) return;
    const q = constrain(w, doors, raw, prev, R);
    // a body `constrain` moved was pushed out of a wall; one it left where it was had room already
    if (q.x === raw.x && q.z === raw.z) unmoved++;
    else pushed++;
    const c = cellAt(w, q);
    // with the barred site's locks shut, everything inside it is sealed in
    const sealedIn = doors.gates === 0 && c !== null && w.areas[c.area].barred;
    if (sealedIn) return;
    if (route(w, doors, q, w.tower).length === 0) fails.push(`${tag} held at ${q.x.toFixed(3)},${q.z.toFixed(3)} doors ${doors.gates}/${doors.done}`);
  };
  for (let seed = 0; seed <= 20; seed++) {
    const w = worldOf(seed);
    for (const doors of [OPEN, SHUT, { gates: 3, done: 0 }]) {
      // the walls of every cell, from inside and from outside, along their length and at their corners
      for (const area of w.areas)
        area.layout.cells.forEach((cell, ci) => {
          for (let s = 0; s < 4; s++) {
            if (cell.edges[s] === "open") continue;
            const m = mid(area, ci, s),
              d = dirOf(area, s),
              t = { x: -d.z, z: d.x };
            for (const along of [-2.9, -1.6, -1.4, 0, 1.4, 1.6, 2.9])
              for (const side of [-1, 1]) {
                const prev = { x: m.x + t.x * along + d.x * side * 1.2, z: m.z + t.z * along + d.z * side * 1.2 };
                const raw = { x: m.x + t.x * along - d.x * side * 0.6, z: m.z + t.z * along - d.z * side * 0.6 };
                aim(w, doors, prev, raw, `seed ${seed} area ${area.index} cell ${ci} edge ${s} (${cell.edges[s]}) at ${along}`);
              }
          }
        });
      // the church's gates
      for (const g of w.gates) {
        const r = Math.hypot(g.at.x - w.tower.x, g.at.z - w.tower.z),
          ux = (g.at.x - w.tower.x) / r,
          uz = (g.at.z - w.tower.z) / r;
        for (const along of [-2.5, -1.6, -1.4, 0, 1.4, 1.6, 2.5])
          for (const side of [-1, 1])
            aim(
              w,
              doors,
              { x: g.at.x - uz * along + ux * side * 1.2, z: g.at.z + ux * along + uz * side * 1.2 },
              { x: g.at.x - uz * along - ux * side * 0.6, z: g.at.z + ux * along - uz * side * 0.6 },
              `seed ${seed} gate at ${g.at.x.toFixed(1)},${g.at.z.toFixed(1)} at ${along}`,
            );
      }
      // the thicket beside every path, pushed at from the path
      for (const p of w.paths)
        for (let i = 1; i < p.line.length - 1; i += 3) {
          const a = p.line[i - 1],
            b = p.line[i + 1],
            l = Math.hypot(b.x - a.x, b.z - a.z) || 1,
            nx = -(b.z - a.z) / l,
            nz = (b.x - a.x) / l;
          for (const side of [-1, 1])
            aim(
              w,
              doors,
              { x: p.line[i].x, z: p.line[i].z },
              { x: p.line[i].x + nx * side * (w.half + 1.5), z: p.line[i].z + nz * side * (w.half + 1.5) },
              `seed ${seed} path ${p.id} (${p.kind}) at ${i}`,
            );
        }
    }
  }
  expect(pushed, `pushed ${pushed}, left unmoved ${unmoved}`).toBeGreaterThan(MIN_PUSHED);
  expect(fails.slice(0, 8), `${fails.length} of ${pushed + unmoved} held bodies have no way home`).toEqual([]);
}, 600000); // about 20 s when the Mac is quiet; the room is for a loaded one

// ---- the thicket is solid, and the paths are the way ----

// The distance from p to a path's centre line.
const toLine = (p, line) => {
  let m = Infinity;
  for (let i = 1; i < line.length; i++) m = Math.min(m, ptSeg(p, line[i - 1], line[i]));
  return m;
};
const toAnyLine = (w, p) => {
  let m = Infinity;
  for (const path of w.paths) m = Math.min(m, toLine(p, path.line));
  return m;
};
// The five shapes of walkable ground, written out from the world's own numbers.
function groundBy(w, p, r) {
  if (dist(p, w.tower) < w.wall) return true;
  if (dist(p, w.tower) <= w.glade - r) return true;
  if (toAnyLine(w, p) <= w.half - r) return true;
  for (const j of w.junctions) if (dist(p, j.at) <= j.r - r) return true;
  return cellAt(w, p) !== null;
}
// Every door open: `gates` is a bit mask (one bit per lock of the barred site's layout, which has two: walk.ts `active`
// and `passable` shift by the lock's index) and `done` one bit per site, so 3 and 7 are all of them.
const OPEN_ALL = { gates: 3, done: 7 };

it("the thicket is solid", () => {
  const fails = [];
  let pushed = 0;
  for (const seed of seeds(30)) {
    const w = worldOf(seed);
    for (const path of w.paths)
      for (let i = 0; i < path.line.length; i += 10) {
        const a = path.line[Math.max(0, i - 1)],
          b = path.line[Math.min(path.line.length - 1, i + 1)];
        const len = dist(a, b);
        const dx = (b.x - a.x) / len,
          dz = (b.z - a.z) / len;
        for (const side of [-1, 1]) {
          let pos = path.line[i];
          let bad = "";
          for (let k = 0; k < 100 && !bad; k++) {
            pos = constrain(
              w,
              OPEN_ALL,
              { x: pos.x - dz * side * 0.1, z: pos.z + dx * side * 0.1 },
              pos,
              R,
            );
            if (!onGround(w, pos, R)) bad = `off the ground after step ${k}`;
          }
          // (a body pushed along a wall's line from an entrance or shortcut gateway may slip in: a cell is ground too)
          const ends =
            toAnyLine(w, pos) <= w.half - R + 1e-6 ||
            w.junctions.some((j) => dist(pos, j.at) <= j.r - R + 1e-6) ||
            dist(pos, w.tower) <= w.glade - R + 1e-6 ||
            cellAt(w, pos) !== null;
          if (!bad && !ends) bad = "ended in the thicket";
          pushed++;
          if (bad) fails.push(`seed ${seed} path ${path.id} vertex ${i} side ${side}: ${bad}`);
        }
      }
  }
  expect(pushed).toBeGreaterThan(5000);
  expect(fails.length, fails.slice(0, 5).join("\n")).toBe(0);
}, 300000);

it("a step cannot jump the thicket", () => {
  const fails = [];
  let pairs = 0,
    joinedPairs = 0;
  for (const seed of seeds(30)) {
    const w = worldOf(seed);
    // the junctions each path touches; points inside a junction both paths touch are one open ground, not a hop
    const touch = w.paths.map((p) => w.junctions.filter((j) => toLine(j.at, p.line) <= j.r + 0.5));
    for (const p of w.paths)
      for (const q of w.paths) {
        if (p.id >= q.id) continue;
        const shared = touch[p.id].filter((j) => touch[q.id].includes(j));
        for (let i = 0; i < p.line.length; i++)
          for (let j = 0; j < q.line.length; j++) {
            const a = p.line[i],
              b = q.line[j];
            const d = dist(a, b);
            if (d < 8 || d > 20) continue;
            if (shared.some((s) => dist(a, s.at) <= s.r || dist(b, s.at) <= s.r)) continue;
            // a point already in the second corridor has nothing to jump
            if (toLine(a, q.line) <= w.half) continue;
            if (onGround(w, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, 0)) continue;
            pairs++;
            if (shared.length > 0) joinedPairs++;
            const got = constrain(w, OPEN_ALL, b, a, R);
            if (toLine(got, q.line) > w.half) continue;
            // arriving in a junction both paths open on is arriving in open ground they share
            if (shared.some((s) => dist(got, s.at) <= s.r)) continue;
            // The straight line, followed from a while it stays on the ground, may run into the corridor that got
            // ends in (the first path's own, the second's where they overlap, or a third's that joins them): then
            // arriving there is a walk, not a hop. A hop ends in a corridor the line never touched on the ground.
            let reached = false;
            const n = Math.ceil(d / 0.05);
            for (let k = 0; k <= n && !reached; k++) {
              const s = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
              if (!onGround(w, s, R)) break;
              reached = w.paths.some((r) => toLine(got, r.line) <= w.half && toLine(s, r.line) <= w.half);
            }
            if (!reached) fails.push(`seed ${seed} path ${p.id} vertex ${i} to path ${q.id} vertex ${j}`);
          }
      }
  }
  expect(pairs).toBeGreaterThan(2000);
  expect(joinedPairs, "pairs of paths that share a junction").toBeGreaterThan(200);
  expect(fails.length, fails.slice(0, 5).join("\n")).toBe(0);
}, 300000);

it("a walker can follow every path", () => {
  const fails = [];
  let walked = 0;
  for (const [name, w] of sweep(30))
    for (const path of w.paths) {
      let pos = path.line[0];
      let bad = "";
      for (let k = 1; k < path.line.length && !bad; k++) {
        const target = path.line[k];
        for (let guard = 0; guard < 100; guard++) {
          const dx = target.x - pos.x,
            dz = target.z - pos.z,
            d = Math.sqrt(dx * dx + dz * dz);
          if (d < 1e-6) break;
          const s = Math.min(0.19, d);
          const next = constrain(
            w,
            OPEN_ALL,
            { x: pos.x + (dx / d) * s, z: pos.z + (dz / d) * s },
            pos,
            R,
          );
          if (dist(next, pos) < s * 0.5) {
            bad = `stopped at ${next.x.toFixed(2)},${next.z.toFixed(2)} on the way to vertex ${k}`;
            pos = next;
            break;
          }
          pos = next;
        }
      }
      walked++;
      if (!bad && dist(pos, path.line[path.line.length - 1]) > 0.5)
        bad = `ended ${dist(pos, path.line[path.line.length - 1]).toFixed(2)} m short`;
      if (bad) fails.push(`${name} path ${path.id} (${path.kind}): ${bad}`);
    }
  expect(walked).toBeGreaterThan(970);
  expect(fails.length, fails.slice(0, 5).join("\n")).toBe(0);
}, 600000);

it("the glade is open", () => {
  const fails = [];
  let straight = 0,
    leftTheGround = 0;
  // how far in from the edge of the ground a point stands, up to ROUTE_R (less 1e-6)
  const depth = (w, p) => {
    let lo = 0,
      hi = ROUTE_R;
    if (onGround(w, p, hi)) return hi - 1e-6;
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2;
      if (onGround(w, p, mid)) lo = mid;
      else hi = mid;
    }
    return lo - 1e-6;
  };
  for (const seed of seeds(30)) {
    const w = worldOf(seed);
    const next = stream(seed ^ 0x2545f491);
    const solids = [
      ...w.trees,
      ...w.poles.flat().map((p) => ({ x: p.x, z: p.z, r: POLE_R })),
    ];
    // anywhere in the glade a body of ROUTE_R can stand, the rim included
    const inGlade = () => {
      for (;;) {
        const a = next() * 6.2831853,
          d = Math.sqrt(next()) * w.glade;
        const p = { x: w.tower.x + Math.cos(a) * d, z: w.tower.z + Math.sin(a) * d };
        if (d > w.wall && onGround(w, p, ROUTE_R)) return p;
      }
    };
    for (let k = 0; k < 40; k++) {
      const a = inGlade(),
        b = inGlade();
      // the church wall's circle, and every tree and pole, keep 0.35 m from the straight line
      if (ptSeg(w.tower, a, b) < w.wall + 0.35) continue;
      if (solids.some((o) => ptSeg(o, a, b) - o.r < 0.35)) continue;
      straight++;
      const r = route(w, OPEN_ALL, a, b);
      if (r.length === 1 && r[0].x === b.x && r[0].z === b.z) continue;
      // The ground is the union of shapes each shrunk by the body's radius, so near the rim, where a junction's
      // disc meets the glade's, a straight line between two standing places can leave it; then it is not a leg.
      const g = Math.min(depth(w, a), depth(w, b));
      const q = constrain(w, OPEN_ALL, b, a, g);
      if (q.x === b.x && q.z === b.z) fails.push(`seed ${seed} pair ${k}: ${r.length} legs on ground the line stays on`);
      else leftTheGround++;
    }
  }
  expect(straight).toBeGreaterThan(500);
  expect(fails.length, fails.slice(0, 5).join("\n")).toBe(0);
  expect(leftTheGround).toBeLessThan(straight / 20);
}, 300000);

// From the tower to each site's break cell (a pole stands in some of them) with every door open: each leg stays on the
// paths (the ground shrunk by ROUTE_R, sampled every 0.5 m), and a body that walks it in steps arrives. The routes
// between the entrances, and from the trailhead to the tower, stay on the paths too.
it("a walker reaches break cells that hold a pole, and routes stay on the paths", () => {
  const fails = [];
  let walked = 0,
    legs = 0;
  const onPaths = (w, from, r, what, name) => {
    let a = from;
    for (const b of r) {
      const n = Math.max(1, Math.ceil(dist(a, b) / 0.5));
      for (let k = 0; k <= n; k++) {
        const p = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
        if (!onGround(w, p, ROUTE_R - 1e-6)) {
          fails.push(`${name} ${what}: off the ground at ${p.x.toFixed(2)},${p.z.toFixed(2)}`);
          return;
        }
      }
      legs++;
      a = b;
    }
  };
  const named = [73, 211, 777, 65535, 3000000000, 90].map((s) => [`seed ${s}`, worldOf(s)]);
  for (const [name, w] of [...sweep(30), ...named]) {
    w.areas.forEach((area, ai) => {
      const to = cellCentre(area, area.layout.main[area.layout.main.length - 1]);
      const r = route(w, OPEN_ALL, w.tower, to);
      if (r.length === 0) return fails.push(`${name} area ${ai}: no route`);
      onPaths(w, w.tower, r, `tower to break ${ai}`, name);
      let pos = w.tower;
      for (const wp of r)
        for (let guard = 0; guard < 2000; guard++) {
          const dx = wp.x - pos.x,
            dz = wp.z - pos.z,
            d = Math.sqrt(dx * dx + dz * dz);
          if (d < 0.05) break;
          const s = Math.min(0.19, d);
          const next = constrain(w, OPEN_ALL, { x: pos.x + (dx / d) * s, z: pos.z + (dz / d) * s }, pos, R);
          if (dist(next, pos) < s * 0.25) {
            pos = next;
            break;
          }
          pos = next;
        }
      walked++;
      if (dist(pos, to) > 0.5) fails.push(`${name} area ${ai}: stopped ${dist(pos, to).toFixed(1)} m short`);
    });
    if (named.some(([, nw]) => nw === w)) continue;
    w.areas.forEach((area, ai) =>
      w.areas.forEach((other, bi) => {
        if (ai === bi) return;
        const r = route(w, OPEN_ALL, area.origin, other.origin);
        if (r.length === 0) fails.push(`${name} entrance ${ai} to entrance ${bi}: no route`);
        else onPaths(w, area.origin, r, `entrance ${ai} to entrance ${bi}`, name);
      }),
    );
    const r = route(w, OPEN_ALL, w.start, w.tower);
    if (r.length === 0) fails.push(`${name} trailhead to tower: no route`);
    else onPaths(w, w.start, r, "trailhead to tower", name);
  }
  expect(walked).toBeGreaterThan(110);
  expect(legs).toBeGreaterThan(12400);
  expect(fails.length, fails.slice(0, 5).join("\n")).toBe(0);
}, 600000);

it("a route takes a link when it is shorter", () => {
  const fails = [];
  let shorter = 0;
  const lengthOfLine = (line) => {
    let sum = 0;
    for (let i = 1; i < line.length; i++) sum += dist(line[i - 1], line[i]);
    return sum;
  };
  for (const seed of seeds(30)) {
    const w = worldOf(seed);
    const home = (i) => {
      // the site's main paths, and the glade junction they start from
      const mine = w.paths.filter((p) => p.kind === "main" && p.site === i);
      const glade = mine
        .flatMap((p) => [p.from, p.to])
        .map((id) => w.junctions[id])
        .find((j) => j.kind === "glade");
      return { length: mine.reduce((sum, p) => sum + lengthOfLine(p.line), 0), glade: glade.at };
    };
    const via = [0, 1, 2].map(home);
    for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
      const r = route(w, OPEN_ALL, w.areas[i].origin, w.areas[j].origin);
      const len = lengthOf(w.areas[i].origin, r);
      const back = via[i].length + dist(via[i].glade, via[j].glade) + via[j].length;
      if (r.length === 0) fails.push(`seed ${seed} ${i}->${j}: no route`);
      else if (len > back * 1.1) fails.push(`seed ${seed} ${i}->${j}: ${len.toFixed(1)} > ${back.toFixed(1)} + 10%`);
      else if (len < back * 0.98) shorter++;
    }
  }
  expect(fails.length, fails.slice(0, 5).join("\n")).toBe(0);
  expect(shorter).toBeGreaterThan(0);
}, 300000);

it("onGround agrees with the shapes", () => {
  const fails = [];
  let onCount = 0;
  for (const seed of seeds(19)) {
    const w = worldOf(seed);
    const next = stream(seed ^ 0x7f4a7c15);
    for (let k = 0; k < 500; k++) {
      let p;
      if (k % 2 === 0) p = { x: (next() * 2 - 1) * w.radius, z: (next() * 2 - 1) * w.radius };
      else {
        // near the edges of the shapes, where they disagree most easily
        const kind = next();
        let c;
        if (kind < 0.5) {
          const path = w.paths[Math.floor(next() * w.paths.length)];
          c = path.line[Math.floor(next() * path.line.length)];
        } else if (kind < 0.7) c = w.junctions[Math.floor(next() * w.junctions.length)].at;
        else if (kind < 0.85) {
          const a = next() * 6.2831853;
          c = { x: w.tower.x + Math.cos(a) * w.glade, z: w.tower.z + Math.sin(a) * w.glade };
        } else {
          const area = w.areas[Math.floor(next() * 3)];
          c = cellCentre(area, Math.floor(next() * area.layout.cells.length));
        }
        p = { x: c.x + (next() - 0.5) * 12, z: c.z + (next() - 0.5) * 12 };
      }
      for (const r of [0, R]) {
        const got = onGround(w, p, r),
          want = groundBy(w, p, r);
        if (got) onCount++;
        if (got !== want) fails.push(`seed ${seed} ${p.x.toFixed(3)},${p.z.toFixed(3)} r ${r}: ${got}`);
      }
    }
  }
  expect(onCount).toBeGreaterThan(5000);
  expect(fails.length, fails.slice(0, 5).join("\n")).toBe(0);
}, 120000);

// ---- a route never crosses a shut gateway ----

// The places a route is asked between: the tower, the trailhead, and in every site the centres of its entrance cell,
// of the last cell of its main line and of every cell that touches a locked gateway (both sides).
function endpointsOf(w) {
  const out = [
    { p: w.tower, place: -1, cell: -1 },
    { p: w.start, place: -2, cell: -1 },
  ];
  // ten junctions by a fixed rule: the first two of each kind, then forks, in the world's order
  const picked = [];
  for (const kind of ["fork", "clearing", "cross", "end", "glade"])
    for (const j of w.junctions.filter((q) => q.kind === kind).slice(0, 2)) picked.push(j);
  for (const j of w.junctions) if (picked.length < 10 && j.kind === "fork" && !picked.includes(j)) picked.push(j);
  picked.forEach((j, k) => out.push({ p: j.at, place: -10 - k, cell: -1 }));
  w.areas.forEach((area, ai) => {
    const cells = [0, area.layout.main[area.layout.main.length - 1]];
    for (const l of area.layout.locked) {
      cells.push(l.cell);
      const nb = nbOf(area, l.cell, l.side);
      if (nb >= 0) cells.push(nb);
    }
    for (const ci of cells)
      if (!out.some((e) => e.place === ai && e.cell === ci)) out.push({ p: cellCentre(area, ci), place: ai, cell: ci });
  });
  return out;
}
// Ordered pairs from different places, by a fixed rule (about a third of them).
const pairsOf = (pts) => {
  const out = [];
  pts.forEach((a, i) =>
    pts.forEach((b, j) => {
      // two woods points (the tower, the trailhead, junctions) make a pair on every second index sum, the rest on a third
      const woods = a.place < 0 && b.place < 0;
      if (a.place !== b.place && (woods ? (i + j) % 2 === 0 : (i * 7 + j) % 3 === 0)) out.push([a, b]);
    }),
  );
  return out;
};
// Whether a body in a site's cell can get out of the site under the doors, by a search over the cells (as nodes)
// and the gateways the doors leave open (as edges), written from the layout alone.
function canLeave(area, doors, start) {
  const lockOf = (ci, s) => {
    const nb = nbOf(area, ci, s);
    return area.layout.locked.findIndex((l) => (l.cell === ci && l.side === s) || (nb >= 0 && l.cell === nb && l.side === (s + 2) % 4));
  };
  const seen = [start];
  for (let i = 0; i < seen.length; i++)
    for (let s = 0; s < 4; s++) {
      const kind = area.layout.cells[seen[i]].edges[s];
      const nb = nbOf(area, seen[i], s);
      if (kind === "entrance") return true;
      if (kind === "shortcut" && nb < 0 && ((doors.done >> area.index) & 1) === 1) return true;
      let open = kind === "open" && nb >= 0;
      if (kind === "locked") {
        const k = lockOf(seen[i], s);
        open = k >= 0 && ((doors.gates >> k) & 1) === 1;
        if (open && nb < 0) return true;
      }
      if (open && nb >= 0 && !seen.includes(nb)) seen.push(nb);
    }
  return false;
}
const blockedLegs = (w, doors, from, r) => {
  let a = from,
    n = 0;
  for (const b of r) {
    if (blocked(w, doors, a, b)) n++;
    a = b;
  }
  return n;
};

// One route per (seed, doors, pair): no leg crosses a shut gateway, and the route is empty exactly when an end is in a
// site that the doors seal in (and then there is a route with every door open). Every one of the 32 door settings is
// tried on every third seed of 0 to 59, on the largest seed and on seed 250; four settings (none, two, five and all
// of the bits) on the rest.
it("no route crosses a shut gateway, and a sealed way is no route", () => {
  const fails = [];
  let routes = 0,
    sealed = 0,
    woodsPairs = 0;
  const every = [250, 4294967295];
  for (let s = 0; s <= 57; s += 3) every.push(s);
  const few = [
    { gates: 0, done: 0 },
    { gates: 1, done: 2 },
    { gates: 2, done: 5 },
    { gates: 3, done: 7 },
  ];
  const all = [];
  for (let gates = 0; gates <= 3; gates++) for (let done = 0; done <= 7; done++) all.push({ gates, done });
  const seedList = [...seeds(60), 250];
  for (const seed of seedList) {
    const w = worldOf(seed);
    const pairs = pairsOf(endpointsOf(w));
    expect(pairs.length, `seed ${seed} pairs`).toBeGreaterThanOrEqual(20);
    for (const doors of every.includes(seed) ? all : few)
      for (const [a, b] of pairs) {
        const tag = `seed ${seed} doors ${doors.gates}/${doors.done} ${a.place}.${a.cell} -> ${b.place}.${b.cell}`;
        const r = route(w, doors, a.p, b.p);
        routes++;
        if (a.place < 0 && b.place < 0) woodsPairs++;
        const bad = blockedLegs(w, doors, a.p, r);
        if (bad > 0) fails.push(`${tag}: ${bad} blocked legs`);
        const empty = r.length === 0;
        // an end in a site that the doors seal in (or out) is the only reason for no way
        const stuck = (a.place >= 0 && !canLeave(w.areas[a.place], doors, a.cell)) || (b.place >= 0 && !canLeave(w.areas[b.place], doors, b.cell));
        if (empty !== stuck) {
          fails.push(`${tag}: ${empty ? "[] but both ends can leave their site" : "a way to an end that is sealed in"}`);
          continue;
        }
        if (!empty) continue;
        sealed++;
        // the points are joined when everything is open
        if (route(w, OPEN_ALL, a.p, b.p).length === 0) fails.push(`${tag}: no route even with every door open`);
      }
  }
  // the call that showed it
  const w250 = worldOf(250);
  const d250 = { gates: 1, done: 0 };
  const r250 = route(w250, d250, cellCentre(w250.areas[2], 3), w250.tower);
  expect(blockedLegs(w250, d250, cellCentre(w250.areas[2], 3), r250), "seed 250, gates 1").toBe(0);
  expect(fails.length, `${fails.length} of ${routes} routes\n${fails.slice(0, 5).join("\n")}`).toBe(0);
  expect(routes).toBeGreaterThan(88000);
  expect(woodsPairs, "pairs of two woods points").toBeGreaterThan(41000);
  expect(sealed).toBeGreaterThan(8400);
}, 1800000);

// A body of radius R walks the waypoints in turn in steps of at most 0.19 m, each put through `constrain`; it has
// reached a waypoint within 0.5 m. Returns { at, moved, bad } where bad says where it stuck, or "".
function walkAlong(w, doors, from, wps) {
  let pos = from;
  let steps = 0;
  for (const [k, wp] of wps.entries()) {
    let idle = 0;
    const tol = k === wps.length - 1 ? 0.5 : 0.12;
    while (dist(pos, wp) > tol) {
      const d = dist(pos, wp);
      const s = Math.min(0.19, d);
      const next = constrain(
        w,
        doors,
        { x: pos.x + ((wp.x - pos.x) / d) * s, z: pos.z + ((wp.z - pos.z) / d) * s },
        pos,
        R,
      );
      idle = dist(next, pos) < 1e-4 ? idle + 1 : 0;
      pos = next;
      if (idle > 30 || ++steps > 20000)
        return {
          at: pos,
          bad: `stuck near ${pos.x.toFixed(2)},${pos.z.toFixed(2)} before ${wp.x.toFixed(2)},${wp.z.toFixed(2)}`,
        };
    }
  }
  return { at: pos, bad: "" };
}

// A walker that does what a played run does: every step it asks for the route again, heads for the first waypoint
// that is not within a metre of it (the last one at least), and steps 0.095 m toward it. Returns where it ends.
function replanWalk(w, doors, from, end, steps) {
  let pos = from;
  for (let i = 0; i < steps; i++) {
    if (dist(pos, end) <= 0.5) break;
    const r = route(w, doors, pos, end);
    if (r.length === 0) return { at: pos, bad: "no route" };
    let k = 0;
    while (k < r.length - 1 && dist(pos, r[k]) < 1) k++;
    const d = dist(pos, r[k]);
    if (d < 1e-9) break;
    const s = Math.min(0.095, d);
    pos = constrain(
      w,
      doors,
      { x: pos.x + ((r[k].x - pos.x) / d) * s, z: pos.z + ((r[k].z - pos.z) / d) * s },
      pos,
      R,
    );
  }
  return { at: pos, bad: "" };
}

it("a walker leaves a church gate post", { timeout: 60000 }, () => {
  // Seed 19: a body standing just inside the church wall, 0.2 m along it from gate 2's centre, with the doors as a
  // played run had them, is asked for a way to a far site's entrance. Without the pull-taut step of `route` it is sent
  // out through the gate to a node and straight back in, and a walker that asks again at every step flips between the
  // two and stays on the wall: so with it, 200 steps carry it past 5 m. The points are built from the world's own gate
  // 2 (the case was first found at gate 0 of this seed's world as it was before the shortcut rule changed, and is the
  // mirror image of it here), and the test first checks they sit where the case needs them.
  const w = worldOf(19);
  const doors = { gates: 0, done: 1 };
  const g = w.gates[2].at,
    t = w.tower;
  const rd = Math.hypot(g.x - t.x, g.z - t.z),
    rx = (g.x - t.x) / rd,
    rz = (g.z - t.z) / rd;
  // the gate's own frame: along the radius out of the church, and along the wall
  const at = (radial, along) => ({ x: g.x + rx * radial - rz * along, z: g.z + rz * radial + rx * along });
  const from = at(-0.006, 0.209),
    first = at(0.233, 0.513);
  // the far site's entrance: 1.2 m outside the entrance point of the site farthest from the gate, on the line to the tower
  const far = w.areas.reduce((best, a) => (dist(a.origin, g) > dist(best.origin, g) ? a : best));
  const fd = dist(far.origin, t);
  const end = { x: far.origin.x + ((t.x - far.origin.x) / fd) * 1.2, z: far.origin.z + ((t.z - far.origin.z) / fd) * 1.2 };
  // the preconditions of the case
  expect(w.wall, "the church wall is where the case was found").toBe(12);
  expect(rd, "gate 2 stands on the wall").toBeCloseTo(w.wall, 6);
  expect(inChurch(w, from), "from is inside the church").toBe(true);
  expect(w.wall - dist(from, t), "from is on the wall's inner face, within 0.02 m").toBeLessThan(0.02);
  expect(dist(from, g), "from is 0.2 m from gate 2's centre").toBeCloseTo(0.209, 2);
  expect(isFree(w, from, doors), "from is ground a body may stand on").toBe(true);
  expect(inChurch(w, first), "first is outside the church").toBe(false);
  expect(dist(first, t) - w.wall, "first is 0.24 m outside the wall").toBeCloseTo(0.244, 2);
  expect(dist(first, g), "first is 0.56 m from gate 2's centre").toBeCloseTo(0.563, 2);
  expect(dist(far.origin, g), "the end is at a site far from the gate (over 100 m)").toBeGreaterThan(100);
  const walked = replanWalk(w, doors, from, end, 200);
  expect(walked.bad).toBe("");
  expect(dist(walked.at, from)).toBeGreaterThan(5);
  // and the way it is given by route is one a body can walk
  const r = route(w, doors, from, end);
  expect(r.length).toBeGreaterThan(0);
  expect(walkAlong(w, doors, from, r).bad).toBe("");
  // the case as first found: doors shut, 0.24 m outside the wall by gate 2, to the gate 1 side (13 m out on gate 1's radius)
  const g1 = w.gates[1].at,
    d1 = dist(g1, t),
    goal = { x: t.x + ((g1.x - t.x) / d1) * 13, z: t.z + ((g1.z - t.z) / d1) * 13 };
  const r1 = route(w, SHUT, first, goal);
  expect(r1.length).toBeGreaterThan(0);
  expect(walkAlong(w, SHUT, first, r1).bad).toBe("");
  const moved = replanWalk(w, SHUT, first, goal, 200);
  expect(moved.bad).toBe("");
  expect(dist(moved.at, first)).toBeGreaterThan(5);
});

it("a route never begins where the body stands", { timeout: 600000 }, () => {
  const bad = [];
  let routes = 0;
  for (const seed of [21, 137, 2000]) {
    const w = worldOf(seed);
    const ends = [w.start, ...w.areas.map((a) => cellCentre(a, 0))];
    // the gates' graph nodes: the waypoints of routes from the tower that lie by a gate, and the points a metre
    // either side of each gate on its radius
    const froms = [];
    for (const g of w.gates) {
      const dx = g.at.x - w.tower.x,
        dz = g.at.z - w.tower.z,
        d = Math.sqrt(dx * dx + dz * dz);
      for (const k of [-1, 1]) froms.push({ x: g.at.x + (dx / d) * k, z: g.at.z + (dz / d) * k });
      for (const e of [...ends, w.tower])
        for (const wp of route(w, SHUT, w.tower, e).concat(route(w, SHUT, e, w.tower)))
          if (dist(wp, g.at) < 2.5) froms.push({ x: wp.x, z: wp.z });
    }
    for (const from of froms) {
      if (!isFree(w, from, SHUT)) continue;
      for (const to of ends) {
        routes++;
        const r = route(w, SHUT, from, to);
        const sealed = w.areas.some((a) => a.barred && dist(to, cellCentre(a, 0)) < 1e-9);
        if (r.length === 0) {
          if (!sealed) bad.push(`seed ${seed} from ${from.x},${from.z}: no route`);
          continue;
        }
        if (r.length > 1 && dist(from, r[0]) <= 0.01) bad.push(`seed ${seed} from ${from.x},${from.z}: first waypoint on the start`);
        const walked = walkAlong(w, SHUT, from, r);
        if (walked.bad) bad.push(`seed ${seed} from ${from.x},${from.z}: ${walked.bad}`);
      }
    }
  }
  expect(routes).toBeGreaterThan(50);
  expect(bad.slice(0, 5)).toEqual([]);
});

// Where a body may begin a walk beside a wall, a post or a corridor's edge, by a fixed rule.
function wallStarts(w) {
  const out = [];
  const t = w.tower;
  for (const g of w.gates) {
    const dx = g.at.x - t.x,
      dz = g.at.z - t.z,
      d = Math.sqrt(dx * dx + dz * dz),
      ux = dx / d,
      uz = dz / d;
    for (const off of [0.3, -0.3])
      for (const side of [1.3, -1.3])
        out.push({
          x: t.x + ux * (d + off) - uz * side,
          z: t.z + uz * (d + off) + ux * side,
        });
  }
  for (const area of w.areas) {
    const edge = area.layout.cells[0].edges.findIndex((e) => e === "entrance" || e === "locked");
    const s = edge < 0 ? 2 : edge;
    const m = mid(area, 0, s),
      d = dirOf(area, s),
      p = { x: -d.z, z: d.x };
    for (const side of [GATE_HALF, -GATE_HALF])
      out.push({ x: m.x + d.x * 0.3 + p.x * side, z: m.z + d.z * 0.3 + p.z * side });
  }
  const mains = w.paths.filter((p) => p.kind === "main");
  const longest = mains.reduce((a, b) => (b.line.length > a.line.length ? b : a), mains[0]);
  for (let k = 0; k < 10; k++) {
    const i = Math.min(k * 5, longest.line.length - 1),
      a = longest.line[Math.max(0, i - 1)],
      b = longest.line[Math.min(longest.line.length - 1, i + 1)],
      l = dist(a, b) || 1,
      nx = -(b.z - a.z) / l,
      nz = (b.x - a.x) / l,
      e = (w.half - 0.3) * (k % 2 === 0 ? 1 : -1);
    // 0.4 m back along the line: a path piece ends at an entrance heading straight in, and a start beside its end would
    // lie exactly on the entrance's wall line, which is no place to start (the router finds no way from a point on a wall)
    out.push({ x: longest.line[i].x + nx * e - ((b.x - a.x) / l) * 0.4, z: longest.line[i].z + nz * e - ((b.z - a.z) / l) * 0.4 });
  }
  return out;
}

it("a walker can start beside any wall", { timeout: 1800000 }, () => {
  const fails = [];
  let starts = 0;
  const worldsOf = seeds(10).map((s) => [s, worldOf(s)]);
  for (const [seed, w] of worldsOf) {
    const ends = [w.tower, w.start, ...w.areas.map((a) => cellCentre(a, 0))];
    for (const doors of [SHUT, OPEN]) {
      // the barred site's entrance is a locked gateway: with the doors shut its first room is sealed, and no route is right
      const sealed = (to) => doors.gates === 0 && w.areas.some((a) => a.barred && to === ends[2 + a.index]);
      // a start inside the barred site's first room, with the doors shut, is sealed in
      const sealedIn = (p) => {
        const c = cellAt(w, p);
        return doors.gates === 0 && c !== null && c.cell === 0 && w.areas[c.area].barred;
      };
      for (const raw of wallStarts(w)) {
        const from = constrain(w, doors, raw, raw, R);
        if (!isFree(w, from, doors)) continue;
        starts++;
        for (const to of ends) {
          const r = route(w, doors, from, to);
          const tag = `seed ${seed} doors ${doors.gates}/${doors.done} from ${from.x.toFixed(3)},${from.z.toFixed(3)} to ${to.x.toFixed(2)},${to.z.toFixed(2)}`;
          if (r.length === 0) {
            if (!sealed(to) && !sealedIn(from)) fails.push(`${tag}: no route`);
            continue;
          }
          const walked = walkAlong(w, doors, from, r);
          if (walked.bad) fails.push(`${tag}: ${walked.bad}`);
          // beside a church gate, a walker that asks again at every step still gets away (an out-and-back route
          // leaves it going to and fro on the wall)
          if (w.gates.some((g) => dist(g.at, from) < 3) && dist(from, to) > 8) {
            const go = replanWalk(w, doors, from, to, 90);
            if (go.bad) fails.push(`${tag}: ${go.bad} while asking again`);
            else if (dist(go.at, from) < 4) fails.push(`${tag}: to and fro near ${go.at.x.toFixed(2)},${go.at.z.toFixed(2)} while asking again`);
          }
        }
      }
    }
  }
  expect(starts).toBeGreaterThan(490);
  expect(fails.slice(0, 5)).toEqual([]);
});
