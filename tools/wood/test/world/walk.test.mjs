import { expect, it } from "vitest";
import {
  cellCentre,
  makeWorld,
} from "../../../../client/src/wood/world/place.ts";
import {
  blocked,
  cellAt,
  constrain,
  GATE_HALF,
  inChurch,
  POLE_R,
  route,
} from "../../../../client/src/wood/world/walk.ts";

const R = 0.29;
const SHUT = { gates: 0, done: 0 };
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
  for (const seed of seeds(50)) {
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
  for (const seed of seeds(50)) {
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
  for (const seed of seeds(50)) {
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
      if (
        constrain(w, others, outer, outer, R).x === outer.x &&
        constrain(w, others, outer, outer, R).z === outer.z
      )
        expect(
          along(walk(w, others, outer, nd, 60, 0.1), m, d),
        ).toBeGreaterThan(0);
      const done = { gates: 3, done: 1 << ai };
      expect(along(walk(w, done, inner, d, 60, 0.1), m, d)).toBeGreaterThan(
        0.5,
      );
      if (
        constrain(w, done, outer, outer, R).x === outer.x &&
        constrain(w, done, outer, outer, R).z === outer.z
      )
        expect(along(walk(w, done, outer, nd, 60, 0.1), m, d)).toBeLessThan(
          -0.5,
        );
    });
  }
}, 120000);

it("the church wall has three gates and no other way in", () => {
  let tried = 0;
  for (const seed of seeds(50)) {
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
  expect(tried).toBeGreaterThan(500);
}, 120000);

it("every route stays on walkable ground", () => {
  for (const seed of seeds(100)) {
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
});

it("no step tunnels", () => {
  const s2 = Math.sqrt(0.5);
  for (const seed of seeds(50)) {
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
  for (const seed of seeds(50)) {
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
  for (const seed of seeds(50)) {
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
    });
  }
  expect(total).toBe(303);
  expect(shorter * 2).toBeGreaterThanOrEqual(total);
}, 120000);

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
});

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
});
