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
      Math.abs(u - c.u * area.cell) <= area.cell / 2 &&
      v >= c.v * area.cell &&
      v <= (c.v + 1) * area.cell,
  );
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
  w.areas.forEach((a, i) => {
    expect(cellCentre(a, a.layout.main[0]), say("entrance frame")).toEqual({
      x: a.origin.x + a.ahead.x * a.cell * 0.5,
      z: a.origin.z + a.ahead.z * a.cell * 0.5,
    });
    w.areas.forEach((b, j) => {
      if (i === j) return;
      for (const p of w.trails[1 + j])
        expect(inside(a, p), say("trail through an area")).toBe(false);
    });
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
  for (const p of w.poles) {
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
  const flat = w.trails.flat();
  let bad = "";
  for (const t of w.trees) {
    if (d(t, w.tower) <= w.wall + t.r) bad = "tree in churchyard";
    if (d(t, w.tower) + t.r >= w.radius - 6 + 1e-9) bad = "tree outside radius";
    if (cells.some((c) => d(t, c.p) <= w.areas[0].cell)) bad = "tree in cell";
    if (flat.some((p) => d(t, p) <= t.r + 1.5)) bad = "tree on trail";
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
});

it("the fixed placement is laid out without collisions", () => {
  for (const s of SEEDS) check(makeWorldWith(s, 0), `fallback seed ${s}`);
});

it("the generator is pinned", () => {
  // WORLD_GEN rises when these move.
  expect(worldDigest(makeWorld(1))).toBe("6c444ecb90c24650");
  expect(worldDigest(makeWorld(7))).toBe("53c05a7f180c7d4f");
  expect(worldDigest(makeWorld(19))).toBe("54001c7ef121b9d0");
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
