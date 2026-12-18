import { expect, it } from "vitest";
import {
  cellCentre,
  makeWorld,
  makeWorldWith,
  worldDigest,
} from "../../../../client/src/wood/world/place.ts";

const SEEDS = [];
for (let s = 0; s < 500; s++) SEEDS.push(s);
SEEDS.push(4294967295);
const d = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const SIDE = (area, s) =>
  [
    area.ahead,
    area.right,
    { x: -area.ahead.x, z: -area.ahead.z },
    { x: -area.right.x, z: -area.right.z },
  ][s];

function inside(area, p) {
  const rx = p.x - area.origin.x,
    rz = p.z - area.origin.z;
  const u = rx * area.right.x + rz * area.right.z,
    v = rx * area.ahead.x + rz * area.ahead.z;
  return area.layout.cells.some(
    (c) =>
      Math.abs(u - c.u * area.cell) < area.cell / 2 - 0.01 &&
      v > c.v * area.cell + 0.01 &&
      v < (c.v + 1) * area.cell - 0.01,
  );
}

// Points every 0.25 m along a trail's segments.
function sample(tr) {
  const out = [];
  for (let i = 1; i < tr.length; i++) {
    const n = Math.max(1, Math.ceil(d(tr[i - 1], tr[i]) / 0.25));
    for (let k = 0; k <= n; k++)
      out.push({
        x: tr[i - 1].x + ((tr[i].x - tr[i - 1].x) * k) / n,
        z: tr[i - 1].z + ((tr[i].z - tr[i - 1].z) * k) / n,
      });
  }
  return out;
}
function segDist(p, a, b) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    l = dx * dx + dz * dz;
  const f =
    l === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l));
  return d(p, { x: a.x + dx * f, z: a.z + dz * f });
}

function check(w, label) {
  const say = (m) => `${label}: ${m}`;
  const cells = [];
  w.areas.forEach((a) =>
    a.layout.cells.forEach((_, i) =>
      cells.push({ a: a.index, p: cellCentre(a, i) }),
    ),
  );
  for (let i = 0; i < 3; i++)
    for (let j = i + 1; j < 3; j++) {
      const dot =
        w.areas[i].ahead.x * w.areas[j].ahead.x +
        w.areas[i].ahead.z * w.areas[j].ahead.z;
      expect(dot, say("bearings")).toBeLessThanOrEqual(1e-9);
    }
  let near = Infinity;
  for (const c of cells) {
    expect(d(c.p, w.tower), say("cell near church")).toBeGreaterThan(
      w.wall + w.areas[0].cell,
    );
    expect(d(c.p, w.tower), say("cell outside radius")).toBeLessThan(
      w.radius - 6,
    );
    for (const o of cells) if (o.a !== c.a) near = Math.min(near, d(c.p, o.p));
  }
  expect(near, say("areas touch")).toBeGreaterThanOrEqual(2 * w.areas[0].cell);
  w.areas.forEach((a) => {
    expect(cellCentre(a, a.layout.main[0]), say("entrance frame")).toEqual({
      x: a.origin.x + a.ahead.x * a.cell * 0.5,
      z: a.origin.z + a.ahead.z * a.cell * 0.5,
    });
  });
  // no sampled point of any trail lies inside any cell, its own area's included (the entrance edge is the way in)
  let trailBad = "";
  w.trails.forEach((tr, t) => {
    for (const p of sample(tr)) {
      for (const a of w.areas)
        if (inside(a, p)) trailBad = `trail ${t} through area ${a.index}`;
      if (t >= 4 && d(p, w.tower) <= w.wall)
        trailBad = `trail ${t} inside the wall`;
    }
  });
  expect(trailBad, say("trails")).toBe("");
  w.gates.forEach((g, i) => {
    expect(
      Math.abs(d(g.at, w.tower) - w.wall),
      say("gate on the wall"),
    ).toBeLessThan(1e-9);
    const o = w.areas[i].origin,
      ro = d(o, w.tower);
    expect(
      (g.at.x * o.x + g.at.z * o.z) / (w.wall * ro),
      say("gate faces its area"),
    ).toBeGreaterThanOrEqual(1 - 1e-9);
  });
  expect(w.areas.filter((a) => a.barred).length, say("one barred")).toBe(1);
  expect(w.areas[w.barred].barred).toBe(true);
  expect(w.areas[w.barred].tool).toBe(-1);
  expect(w.areas.filter((a) => !a.barred).map((a) => a.tool)).toEqual([0, 1]);
  const doors = [...w.gates.map((g) => g.at)];
  for (const a of w.areas)
    a.layout.cells.forEach((c, i) =>
      c.edges.forEach((e, s) => {
        if (e === "entrance" || e === "locked" || e === "shortcut") {
          const m = cellCentre(a, i),
            dir = SIDE(a, s);
          doors.push({
            x: m.x + dir.x * a.cell * 0.5,
            z: m.z + dir.z * a.cell * 0.5,
          });
        }
      }),
    );
  expect(w.poles.length, say("pole runs")).toBe(3);
  w.poles.forEach((run, i) => {
    const a = w.areas[i];
    expect(run.length, say("run length")).toBeGreaterThanOrEqual(2);
    // nearest the church first: the run starts at the gate end of its trail
    // (a pole 7 m along it, or the first cell of the main path when the trail
    // is short), so it begins no farther than the area's entrance plus two cells
    expect(d(run[0], w.gates[i].at), say("run start")).toBeLessThanOrEqual(
      d(w.gates[i].at, a.origin) + 2 * a.cell,
    );
    const last = run[run.length - 1];
    const b = a.layout.cells.findIndex((c) => c.role === "break");
    const m = cellCentre(a, b);
    const dx = last.x - m.x,
      dz = last.z - m.z;
    expect(
      Math.abs(dx * a.right.x + dz * a.right.z),
      say("last pole off break (right)"),
    ).toBeLessThanOrEqual(a.cell / 2);
    expect(
      Math.abs(dx * a.ahead.x + dz * a.ahead.z),
      say("last pole off break (ahead)"),
    ).toBeLessThanOrEqual(a.cell / 2);
  });
  for (const p of w.poles.flat()) {
    expect(d(p, w.tower), say("pole outside radius")).toBeLessThan(
      w.radius - 6,
    );
    for (const q of doors)
      expect(d(p, q), say("pole at a door")).toBeGreaterThanOrEqual(1.5);
  }
  expect(w.trails.length, say("trail count")).toBe(7);
  for (const t of w.trails) expect(t.length).toBeGreaterThanOrEqual(2);
  w.gates.forEach((g, i) => {
    expect(w.trails[1 + i][0]).toEqual(g.at);
    expect(w.trails[1 + i][w.trails[1 + i].length - 1]).toEqual(
      w.areas[i].origin,
    );
  });
  expect(w.trails[0][0]).toEqual(w.start);
  expect(d(w.start, w.tower), say("start near wall")).toBeGreaterThanOrEqual(
    w.wall + 6,
  );
  expect(d(w.start, w.tower), say("start outside radius")).toBeLessThanOrEqual(
    w.radius,
  );
  for (const c of cells)
    expect(d(w.start, c.p), say("start near area")).toBeGreaterThan(
      2 * w.areas[0].cell,
    );
  expect(w.trees.length, say("trees")).toBeGreaterThan(20);
  let bad = "";
  for (const t of w.trees) {
    if (d(t, w.tower) <= w.wall + t.r) bad = "tree in churchyard";
    if (d(t, w.tower) + t.r >= w.radius - 6 + 1e-9) bad = "tree outside radius";
    if (cells.some((c) => d(t, c.p) <= w.areas[0].cell)) bad = "tree in cell";
    for (const tr of w.trails)
      for (let k = 1; k < tr.length; k++)
        if (segDist(t, tr[k - 1], tr[k]) < t.r + 0.3) bad = "tree on trail";
  }
  expect(bad, say("trees")).toBe("");
}

it("same seed, same world", () => {
  for (const s of [0, 7, 19, 4294967295])
    expect(makeWorld(s)).toEqual(makeWorld(s));
  expect(makeWorld(-1).seed).toBe(4294967295);
});

it("every world is laid out without collisions", () => {
  for (const s of SEEDS) check(makeWorld(s), `seed ${s}`);
}, 120000);

it("the fixed placement is laid out without collisions", () => {
  for (const s of SEEDS) check(makeWorldWith(s, 0), `fallback seed ${s}`);
}, 120000);

it("the last resort is laid out without collisions", () => {
  for (const s of SEEDS) check(makeWorldWith(s, 0, 0), `last resort seed ${s}`);
}, 120000);

it("few worlds come from the fixed placement", () => {
  let fixed = 0;
  for (const s of SEEDS)
    if (worldDigest(makeWorld(s)) === worldDigest(makeWorldWith(s, 0))) fixed++;
  expect(fixed).toBeLessThanOrEqual(25);
}, 120000);

it("no two fields of a world share a point", () => {
  const seen = new Map();
  const walk = (v, path) => {
    if (v && typeof v === "object") {
      expect(seen.has(v), `${path} shares ${seen.get(v)}`).toBe(false);
      seen.set(v, path);
      for (const k of Object.keys(v)) walk(v[k], `${path}.${k}`);
    }
  };
  for (let s = 0; s < 50; s++) {
    walk(makeWorld(s), `world ${s}`);
    const a = makeWorld(s);
    a.tower.x = 99;
    a.areas[0].ahead.x = 99;
    expect(makeWorld(s)).toEqual(makeWorld(s));
    expect(worldDigest(makeWorld(s))).toBe(worldDigest(makeWorld(s)));
  }
});

it("the generator is pinned", () => {
  // WORLD_GEN rises when these move.
  expect(worldDigest(makeWorld(1))).toBe("d2d8e82b412bc485");
  expect(worldDigest(makeWorld(7))).toBe("7086a90d76fcd881");
  // Seed 428 is the one seed in 0..499 and 4294967295 that takes the fixed placement.
  expect(worldDigest(makeWorld(428))).toBe("925648b76a7d406a");
  expect(worldDigest(makeWorld(19))).toBe("0118dc79609d574e");
});

it("worlds differ", () => {
  const seen = new Set();
  for (let s = 0; s < 100; s++) {
    const w = makeWorld(s);
    seen.add(
      w.areas
        .map(
          (a) =>
            `${a.ahead.x},${a.ahead.z},${Math.round(d(a.origin, w.tower))}`,
        )
        .join("|"),
    );
  }
  expect(seen.size).toBeGreaterThanOrEqual(60);
});
