import { writeFileSync } from "node:fs";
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
  ROUTE_R,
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

// ---- a body can walk every route ----

const ROUTE_CLEAR = 0.35;
const isFree = (w, p, doors = OPEN) => {
  const q = constrain(w, doors, p, p, R);
  return q.x === p.x && q.z === p.z;
};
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

it("a body can walk every route", () => {
  const fails = [];
  let routes = 0;
  for (const seed of seeds(31)) {
    const w = worldOf(seed);
    const pts = points(w);
    for (const doors of [SHUT, OPEN])
      pts.forEach((a, i) =>
        pts.forEach((b, j) => {
          if ((i * 7 + j) % 3 !== 0 || i === j) return;
          const r = route(w, doors, a, b);
          if (r.length === 0) return;
          routes++;
          const bad = follow(w, doors, a, r);
          if (bad)
            fails.push(
              `seed ${seed} doors ${doors.gates}/${doors.done} ${i}->${j}: ${bad}`,
            );
        }),
      );
  }
  expect(
    fails.length,
    `${fails.length} of ${routes} routes stuck\n` +
      fails.slice(0, 5).join("\n"),
  ).toBe(0);
  expect(routes).toBeGreaterThan(3000);
}, 600000);

function stream(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

it("a body can walk from any free point to the tower and each break cell", () => {
  const fails = [];
  let routes = 0;
  for (const seed of seeds(31)) {
    const w = worldOf(seed);
    const next = stream(seed ^ 0x9e3779b9);
    const targets = [w.tower];
    for (const area of w.areas) {
      const c = cellCentre(area, area.layout.main[area.layout.main.length - 1]);
      if (isFree(w, c)) targets.push(c);
    }
    for (let k = 0; k < 200; k++) {
      const p = { x: (next() - 0.5) * 120, z: (next() - 0.5) * 120 };
      if (dist(p, w.tower) > w.radius - 3 || !isFree(w, p)) continue;
      for (const t of targets) {
        const r = route(w, OPEN, p, t);
        if (r.length === 0) {
          fails.push(
            `seed ${seed} no route from ${p.x.toFixed(2)},${p.z.toFixed(2)}`,
          );
          continue;
        }
        routes++;
        const bad = follow(w, OPEN, p, r);
        if (bad)
          fails.push(
            `seed ${seed} from ${p.x.toFixed(2)},${p.z.toFixed(2)}: ${bad}`,
          );
      }
    }
  }
  expect(
    fails.length,
    `${fails.length} failures over ${routes} routes\n` +
      fails.slice(0, 5).join("\n"),
  ).toBe(0);
  expect(routes).toBeGreaterThan(5000);
}, 600000);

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

it("every leg keeps clear", () => {
  const fails = [];
  let legs = 0;
  for (const seed of seeds(10)) {
    const w = worldOf(seed);
    if (!ringCache.has(seed)) ringCache.set(seed, ringPoints(w));
    const ring = ringCache.get(seed);
    const solids = [
      ...w.trees,
      ...w.poles.flat().map((p) => ({ x: p.x, z: p.z, r: POLE_R })),
    ];
    const pts = points(w);
    for (const doors of [SHUT, OPEN]) {
      const ps = pieces(w, doors);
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
  expect(legs).toBeGreaterThan(1000);
  expect(fails.length, fails.slice(0, 5).join("\n")).toBe(0);
}, 600000);

it("route is fast on a warm world", () => {
  const w = worldOf(5);
  const next = stream(77);
  const pts = [];
  while (pts.length < 2000) {
    const p = { x: (next() - 0.5) * 110, z: (next() - 0.5) * 110 };
    if (isFree(w, p) && dist(p, w.tower) < w.radius - 3) pts.push(p);
  }
  route(w, OPEN, pts[0], pts[1]);
  const t0 = performance.now();
  let found = 0;
  for (let i = 0; i < 1000; i++)
    found += route(w, OPEN, pts[2 * i], pts[2 * i + 1]).length > 0 ? 1 : 0;
  const mean = (performance.now() - t0) / 1000;
  if (process.env.WALK_REPORT)
    writeFileSync(process.env.WALK_REPORT, `mean ${mean} found ${found}`);
  expect(found).toBeGreaterThan(900);
  expect(mean).toBeLessThan(2);
}, 120000);

it("a route keeps a clearance of ROUTE_R", () => {
  expect(ROUTE_R).toBe(0.35);
});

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
    else
      p = {
        x: (next() - 0.5) * 2 * w.radius,
        z: (next() - 0.5) * 2 * w.radius,
      };
    if (dist(p, w.tower) > w.radius - 3 || !isFree(w, p)) continue;
    out.push(p);
  }
  return out;
}

it("every free point has a way", () => {
  const fails = [];
  let routes = 0;
  for (const seed of seeds(31)) {
    const w = worldOf(seed);
    for (const p of freePointsOf(w, seed, 2000)) {
      const tag = `seed ${seed} ${p.x.toFixed(2)},${p.z.toFixed(2)}`;
      const check = (doors, to, what) => {
        const r = route(w, doors, p, to);
        routes++;
        if (r.length === 0) return fails.push(`${tag}: no route ${what}`);
        const bad = follow(w, doors, p, r);
        if (bad) fails.push(`${tag}: ${what} ${bad}`);
      };
      check(OPEN, w.tower, "open to tower");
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
  expect(routes).toBeGreaterThan(80000);
}, 900000);

it("the points that once found no way find one", () => {
  const cases = [
    [18, { x: -31.97, z: -0.23 }],
    [19, { x: -31.56, z: 31.28 }],
    [23, { x: 35.03, z: -34.59 }],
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
    expect(isFree(w, p), `seed ${seed} start`).toBe(true);
    const r = route(w, OPEN, p, w.tower);
    expect(r.length, `seed ${seed}`).toBeGreaterThan(0);
    expect(follow(w, OPEN, p, r), `seed ${seed}`).toBe("");
  }
});
