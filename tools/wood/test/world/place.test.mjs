import { beforeAll, expect, it } from "vitest";
import {
  cellCentre,
  lastWorld,
  makeWorld,
  makeWorldWith,
  worldDigest,
} from "../../../../client/src/wood/world/place.ts";
import { WORLD_GEN } from "../../../../client/src/wood/world/version.ts";
import { createHash } from "node:crypto";
import { D, cellDist, sampleLine, shortcutAt } from "../../../../client/src/wood/world/geom.ts";

// A seed whose fixed placement is pinned (the random placement fits for every seed).
const FIXED_SEED = 450;
const SEEDS = [];
for (let s = 0; s < 500; s++) SEEDS.push(s);
SEEDS.push(4294967295);
const d = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const DIR = Array.from({ length: 16 }, (_, i) => D(i));
const bearingOf = (a) => DIR.findIndex((q) => d(q, a.ahead) < 1e-9);
// the gap in sixteenths between two sites' bearings, the short way round
const gapOf = (w, i, j) => {
  const x = Math.abs(bearingOf(w.areas[i]) - bearingOf(w.areas[j]));
  return Math.min(x, 16 - x);
};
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
  w.gates.forEach((g, i) => {
    expect(
      Math.abs(d(g.at, w.tower) - w.wall),
      say("gate on the wall"),
    ).toBeLessThan(1e-9);
    // the gate faces the mouth of its main path: the first point of the path, on the glade's edge
    const mouth = w.paths.find((p) => p.kind === "main" && p.site === i).line[0];
    expect(
      (g.at.x * mouth.x + g.at.z * mouth.z) / (w.wall * w.glade),
      say("gate faces its mouth"),
    ).toBeGreaterThanOrEqual(1 - 1e-9);
    expect(
      DIR.some((q) => d({ x: q.x * w.wall, z: q.z * w.wall }, g.at) < 1e-9),
      say("gate on a literal direction"),
    ).toBe(true);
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
  let bad = "";
  for (const t of w.trees) {
    if (d(t, w.tower) <= w.wall + t.r) bad = "tree in churchyard";
    if (d(t, w.tower) + t.r >= w.radius - 6 + 1e-9) bad = "tree outside radius";
    if (cells.some((c) => d(t, c.p) <= w.areas[0].cell)) bad = "tree in cell";
  }
  expect(bad, say("trees")).toBe("");
}

it("same seed, same world", () => {
  for (const s of [0, 7, 19, 4294967295])
    expect(makeWorld(s)).toEqual(makeWorld(s));
  expect(makeWorld(-1).seed).toBe(4294967295);
}, 60000);

const FIXED = new Map(),
  LAST = new Map();
const fixedW = (s) => {
  if (!FIXED.has(s)) FIXED.set(s, makeWorldWith(s, 0));
  return FIXED.get(s);
};
const lastW = (s) => {
  if (!LAST.has(s)) LAST.set(s, makeWorldWith(s, 0, 0, true));
  return LAST.get(s);
};

// Every world is built once for the whole file.
beforeAll(() => {
  for (const s of SEEDS) world(s);
}, 600000);

// The fixed placement and the last resort's forced draw are held to the same rules on every seed.
const shortcutsOf = (w) => w.paths.filter((p) => p.kind === "shortcut").length;

it("every world is laid out without collisions", () => {
  for (const s of SEEDS) check(world(s), `seed ${s}`);
}, 120000);

// each of these two makes 501 worlds on its own plan: about 0.3 s a world on a loaded Mac, so about 150 s (the room is for that)
it("the fixed placement is laid out without collisions", () => {
  for (const s of SEEDS) check(fixedW(s), `fallback seed ${s}`);
}, 600000);

it("the last resort is laid out without collisions", () => {
  for (const s of SEEDS) check(lastW(s), `last resort seed ${s}`);
}, 600000);

it("few worlds come from the fixed placement", () => {
  // the fixed placement puts the sites at 85, 105 and 130 m on bearings 0, 4 and 8 sixteenths (gaps of 4, 4 and 8)
  let fixed = 0;
  for (const s of SEEDS) {
    const w = world(s);
    const ds = w.areas.map((_, i) => entranceDist(w, i));
    if (Math.abs(ds[0] - 85) < 1e-6 && Math.abs(ds[1] - 105) < 1e-6 && Math.abs(ds[2] - 130) < 1e-6) fixed++;
  }
  console.log("worlds from the fixed placement:", fixed, "of", SEEDS.length);
  expect(fixed).toBeLessThanOrEqual(5);
}, 120000);

it("the fixed placement and the last resort keep the every-world rules", () => {
  for (const s of SEEDS)
    for (const [w, name] of [[fixedW(s), "fixed"], [lastW(s), "last resort"]]) {
      const ls = linksOf(w);
      expect(ls.length, `${name} seed ${s} links`).toBeGreaterThanOrEqual(3);
      expect(new Set(ls.flatMap((l) => l.sites)).size, `${name} seed ${s} no site alone`).toBe(3);
      const pairs = new Set(ls.map((l) => [...l.sites].sort().join("-")));
      for (const [i, j] of [[0, 1], [0, 2], [1, 2]])
        if (gapOf(w, i, j) <= 5) expect(pairs.has(`${i}-${j}`), `${name} seed ${s} close pair ${i}-${j}`).toBe(true);
      const { adj } = graph(w);
      let edges = 0;
      for (const [, l] of adj) edges += l.length;
      expect(edges / 2 - adj.size + 1, `${name} seed ${s} loops`).toBeGreaterThanOrEqual(4);
      // the fixed placement has all three shortcuts; the forced draw skips a site whose shortcut it cannot route, so only
      // one is certain (measured: three in 500 of 501 seeds, two in 1); the way home through an opened gate is the short
      // one at every site all the same, which `walk.test.mjs` holds
      if (name === "fixed") expect(shortcutsOf(w), `fixed seed ${s} shortcuts`).toBe(3);
      else expect(shortcutsOf(w), `last resort seed ${s} shortcuts`).toBeGreaterThanOrEqual(1);
    }
}, 600000);

// The allowed gaps between bearings, in sixteenths of a turn: a quarter turn or more each, at least two of them 5 or less.
const ALLOWED = new Set(["4,4,8", "4,5,7", "5,5,6"]);
it("bearings vary within the allowed gaps, and near, middle and far are drawn evenly", () => {
  const triples = new Set();
  const orders = {};
  for (const s of SEEDS) {
    const w = world(s);
    const b = w.areas.map(bearingOf).sort((x, y) => x - y);
    const gaps = [b[1] - b[0], b[2] - b[1], 16 - b[2] + b[0]];
    const key = [...gaps].sort((x, y) => x - y).join(",");
    expect(ALLOWED.has(key), `seed ${s} gaps ${gaps}`).toBe(true);
    triples.add(gaps.join(","));
    const order = [0, 1, 2].sort((x, y) => entranceDist(w, x) - entranceDist(w, y)).join("");
    orders[order] = (orders[order] ?? 0) + 1;
  }
  console.log("gap triples seen:", [...triples].sort().join(" "), "; near-middle-far orders:", JSON.stringify(orders));
  expect(triples.size).toBeGreaterThanOrEqual(8);
  expect(Object.keys(orders).length).toBe(6);
  for (const n of Object.values(orders)) expect(n / SEEDS.length).toBeGreaterThan(0.08);
}, 120000);

it("a world does not depend on the worlds built before it", () => {
  // paths.ts keeps scratch arrays at module level: a world built after another, after itself, or alone is the same
  for (let k = 0; k < 8; k++) {
    const a = 3 * k + 1,
      b = 3 * k + 2;
    const alone = world(a);
    makeWorld(b);
    expect(makeWorld(a), `seed ${a} after ${b}`).toEqual(alone);
    expect(makeWorld(a), `seed ${a} after itself`).toEqual(alone);
    expect(makeWorld(b), `seed ${b} after ${a}`).toEqual(world(b));
  }
}, 300000);

it("no two fields of a world share a point", () => {
  const seen = new Map();
  const walk = (v, path) => {
    if (v && typeof v === "object") {
      expect(seen.has(v), `${path} shares ${seen.get(v)}`).toBe(false);
      seen.set(v, path);
      for (const k of Object.keys(v)) walk(v[k], `${path}.${k}`);
    }
  };
  for (let s = 0; s < 30; s++) {
    walk(world(s), `world ${s}`);
    // a copy changed in place changes nothing of another world of the same seed
    const a = makeWorld(s);
    a.tower.x = 99;
    a.areas[0].ahead.x = 99;
    expect(makeWorld(s)).toEqual(world(s));
  }
}, 120000);


// ---- the corridors ----

const WORLDS = new Map();
// what each cached world cost to make: networks built, layouts drawn again, where it was found, and whether the last
// resort's forced draw was needed
const BUILT = new Map();
const world = (s) => {
  if (!WORLDS.has(s)) {
    WORLDS.set(s, makeWorld(s));
    BUILT.set(s, { builds: lastWorld.builds, forced: lastWorld.forced, phase: lastWorld.phase, chained: lastWorld.chained, redraws: lastWorld.redraws });
  }
  return WORLDS.get(s);
};
const entranceDist = (w, i) => d(w.areas[i].origin, w.tower);
const band = (v) => ((x) => (x >= 75 && x <= 90 ? 0 : x >= 95 && x <= 115 ? 1 : x >= 120 && x <= 140 ? 2 : -1))(Math.round(v * 1e6) / 1e6);
const bySite = (w, kind) => w.paths.filter((p) => p.kind === kind);
// A shortcut may end on a braid or a link, which cuts it at that fork into two paths. The whole braids or links of a world:
// the paths of one kind joined where only they and shortcuts meet (a link's clearing ends a half), each with its outer ends, its length and its theme.
const wholes = (w, kind) => {
  const of = w.paths.filter((p) => p.kind === kind);
  const joint = (id) => {
    const here = w.paths.filter((p) => p.from === id || p.to === id);
    return w.junctions[id].kind !== "clearing" && here.filter((p) => p.kind === kind).length === 2 && here.every((p) => p.kind === kind || p.kind === "shortcut");
  };
  const used = new Set();
  const out = [];
  for (const p of of) {
    if (used.has(p.id)) continue;
    let pieces = [p];
    used.add(p.id);
    let ends = [p.from, p.to];
    for (let side = 0; side < 2; side++)
      for (;;) {
        const at = ends[side];
        if (!joint(at)) break;
        const next = of.find((q) => !used.has(q.id) && (q.from === at || q.to === at));
        if (!next) break;
        used.add(next.id);
        pieces.push(next);
        ends[side] = next.from === at ? next.to : next.from;
      }
    out.push({
      pieces,
      from: ends[0],
      to: ends[1],
      site: p.site,
      theme: p.theme,
      length: pieces.reduce((a, q) => a + q.length, 0),
    });
  }
  return out;
};
const chain = (w, i) => w.paths.filter((p) => p.kind === "main" && p.site === i);
const chainLine = (w, i) => {
  const out = [];
  for (const p of chain(w, i)) p.line.forEach((q, k) => (k > 0 || out.length === 0) && out.push(q));
  return out;
};
const lenOf = (line) => {
  let t = 0;
  for (let i = 1; i < line.length; i++) t += d(line[i - 1], line[i]);
  return t;
};
const near = (p, line) => {
  let m = Infinity;
  for (let i = 1; i < line.length; i++) m = Math.min(m, segDist(p, line[i - 1], line[i]));
  return m;
};

it("the glade is open and the sites are far", () => {
  for (const s of SEEDS) {
    const w = world(s);
    const say = `seed ${s}`;
    expect(w.glade, say).toBeGreaterThanOrEqual(30);
    expect(w.glade, say).toBeLessThanOrEqual(38);
    expect(w.half, say).toBe(2.5);
    const bands = w.areas.map((_, i) => band(entranceDist(w, i)));
    expect([...bands].sort(), `${say} bands ${bands}`).toEqual([0, 1, 2]);
    for (const a of w.areas)
      a.layout.cells.forEach((_, k) =>
        expect(d(cellCentre(a, k), w.tower) - 4.3, `${say} cell near the glade`).toBeGreaterThanOrEqual(w.glade + 12),
      );
    const lines = [];
    w.gates.forEach((g, i) => lines.push([g.at, w.paths.find((p) => p.kind === "main" && p.site === i).line[0]]));
    const road = w.paths.find((p) => p.kind === "road");
    const mouth = road.line[road.line.length - 1];
    let nearest = w.gates[0].at;
    for (const g of w.gates) if (d(g.at, mouth) < d(nearest, mouth)) nearest = g.at;
    lines.push([mouth, nearest]);
    const clearings = w.junctions.filter((j) => j.kind === "clearing");
    const inGlade = w.trees.filter((t) => d(t, w.tower) < w.glade);
    expect(inGlade.length, `${say} trees in the glade`).toBeGreaterThanOrEqual(8);
    expect(inGlade.length, `${say} trees in the glade`).toBeLessThanOrEqual(16);
    for (const t of w.trees) {
      const inClearing = clearings.some((c) => d(t, c.at) < c.r);
      expect(d(t, w.tower) < w.glade || inClearing, `${say} a tree on the thicket`).toBe(true);
      expect(d(t, w.tower) - t.r, `${say} tree near the wall`).toBeGreaterThanOrEqual(w.wall + 2.5);
      for (const l of lines) expect(segDist(t, l[0], l[1]) - t.r, `${say} tree on a way across the glade`).toBeGreaterThanOrEqual(3);
    }
    w.poles.forEach((run) => {
      for (const p of run)
        if (d(p, w.tower) < w.glade) for (const t of w.trees) expect(d(p, t) - t.r, `${say} tree at a pole`).toBeGreaterThanOrEqual(2);
    });
  }
}, 120000);

// Every thicket rule, over every world.
it("every path is a corridor through thicket", () => {
  for (const s of SEEDS) {
    const w = world(s);
    const say = (m) => `seed ${s}: ${m}`;
    const pts = [];
    w.paths.forEach((p) => {
      expect(p.id).toBe(w.paths.indexOf(p));
      expect(Math.abs(p.length - lenOf(p.line)), say(`path ${p.id} length`)).toBeLessThan(1e-9);
      for (let i = 1; i < p.line.length; i++)
        expect(d(p.line[i - 1], p.line[i]), say(`path ${p.id} step`)).toBeLessThanOrEqual(3);
      expect(d(w.junctions[p.from].at, p.line[0]), say("path starts at its junction")).toBeLessThan(1e-9);
      expect(d(w.junctions[p.to].at, p.line[p.line.length - 1]), say("path ends at its junction")).toBeLessThan(1e-9);
      sampleLine(p.line, 1).forEach((q, k) => pts.push({ p: p.id, k, q }));
    });
    const gj = w.junctions.filter((j) => j.kind === "glade");
    const sc = w.areas.map((a) => shortcutAt(a));
    const buckets = new Map();
    const key = (x, z) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
    for (const e of pts) {
      // cells
      w.areas.forEach((a, i) => {
        if (d(e.q, a.origin) <= 6 || d(e.q, sc[i]) <= 6) return;
        expect(cellDist(a, e.q), say(`path ${e.p} near a cell`)).toBeGreaterThanOrEqual(3.5 - 1e-9);
      });
      if (d(e.q, w.tower) < w.glade - 1e-9)
        expect(gj.some((j) => d(j.at, e.q) <= 2), say(`path ${e.p} in the glade`)).toBe(true);
      const k = key(e.q.x, e.q.z);
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(e);
    }
    const shared = (a, b) => {
      const pa = w.paths[a],
        pb = w.paths[b];
      return [pa.from, pa.to].filter((j) => j === pb.from || j === pb.to);
    };
    for (const e of pts) {
      const bx = Math.floor(e.q.x / 8),
        bz = Math.floor(e.q.z / 8);
      for (let x = bx - 1; x <= bx + 1; x++)
        for (let z = bz - 1; z <= bz + 1; z++)
          for (const o of buckets.get(`${x},${z}`) ?? []) {
            if (o.p < e.p || (o.p === e.p && o.k <= e.k)) continue;
            const dd = d(e.q, o.q);
            if (dd >= 8) continue;
            if (o.p === e.p) {
              expect(o.k - e.k, say(`path ${e.p} comes back on itself`)).toBeLessThanOrEqual(25);
              continue;
            }
            const ok = shared(e.p, o.p).some((j) => d(e.q, w.junctions[j].at) <= 12 && d(o.q, w.junctions[j].at) <= 12);
            expect(ok, say(`paths ${e.p} and ${o.p} are ${dd.toFixed(1)} m apart`)).toBe(true);
          }
    }
    // clearings and ends keep clear of cells and of paths that do not end at them
    for (const j of w.junctions) {
      if (j.kind !== "clearing" && j.kind !== "end") continue;
      for (const a of w.areas) expect(cellDist(a, j.at) - j.r, say(`${j.kind} near a cell`)).toBeGreaterThanOrEqual(3.5 - 1e-9);
      for (const p of w.paths) {
        if (p.from === j.id || p.to === j.id) continue;
        expect(near(j.at, p.line) - j.r, say(`${j.kind} ${j.id} near path ${p.id}`)).toBeGreaterThanOrEqual(3.5 - 1e-9);
      }
      if (j.kind === "clearing") {
        expect(j.r).toBeGreaterThanOrEqual(6);
        expect(j.r).toBeLessThanOrEqual(8);
      } else {
        expect(j.r).toBeGreaterThanOrEqual(4);
        expect(j.r).toBeLessThanOrEqual(6);
      }
    }
    for (const j of w.junctions) if (j.kind === "fork") expect(j.r).toBe(4);
  }
}, 600000);

it("main paths wind", () => {
  for (const s of SEEDS) {
    const w = world(s);
    const lens = [];
    for (let i = 0; i < 3; i++) {
      const line = chainLine(w, i);
      const a = line[0],
        b = line[line.length - 1];
      const say = `seed ${s} site ${i}`;
      expect(d(a, w.tower), say).toBeCloseTo(w.glade, 6);
      expect(d(b, w.areas[i].origin), say).toBeLessThan(1e-9);
      const L = lenOf(line);
      lens.push(L);
      expect(L, `${say} length`).toBeGreaterThanOrEqual(60);
      expect(L, `${say} length`).toBeLessThanOrEqual(220);
      expect(L / d(a, b), `${say} winding`).toBeGreaterThanOrEqual(1.45);
      let stray = 0,
        last = 0,
        changes = 0;
      for (const q of line) {
        stray = Math.max(stray, segDist(q, a, b));
        const side = ((q.x - a.x) * -(b.z - a.z) + (q.z - a.z) * (b.x - a.x)) / d(a, b);
        if (Math.abs(side) < 1.5) continue;
        const sg = side > 0 ? 1 : -1;
        if (last !== 0 && sg !== last) changes++;
        last = sg;
      }
      expect(stray, `${say} stray`).toBeGreaterThanOrEqual(8);
      expect(changes, `${say} sides`).toBeGreaterThanOrEqual(2);
      // the last 6 m run straight along the area's axis into the gateway
      const ar = w.areas[i];
      const cumL = [0];
      for (let k = 1; k < line.length; k++) cumL.push(cumL[k - 1] + d(line[k - 1], line[k]));
      for (let k = 0; k < line.length; k++) {
        const q = line[k];
        if (cumL[cumL.length - 1] - cumL[k] > 6) continue;
        const rx = q.x - ar.origin.x,
          rz = q.z - ar.origin.z;
        expect(Math.abs(rx * ar.right.x + rz * ar.right.z), `${say} last 6 m`).toBeLessThan(1e-9);
        expect(rx * ar.ahead.x + rz * ar.ahead.z, `${say} last 6 m`).toBeLessThanOrEqual(1e-9);
      }
    }
    expect(Math.max(...lens) / Math.min(...lens), `seed ${s} unlike lengths`).toBeGreaterThanOrEqual(1.4);
    // three mouths at least 12 m apart on the glade's edge
    const mouths = w.paths.filter((p) => p.kind === "main" && p.line[0] && w.junctions[p.from].kind === "glade").map((p) => p.line[0]);
    expect(mouths.length).toBe(3);
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(d(mouths[i], mouths[j])).toBeGreaterThanOrEqual(12);
  }
}, 120000);

const graph = (w, skip = -1) => {
  // junction ids as nodes, the glade's junctions joined into one, paths as edges
  const glade = w.junctions.filter((j) => j.kind === "glade").map((j) => j.id);
  const node = (id) => (glade.includes(id) ? glade[0] : id);
  const adj = new Map();
  const edge = (a, b, c) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push([b, c]);
    adj.get(b).push([a, c]);
  };
  for (const p of w.paths) if (p.id !== skip) edge(node(p.from), node(p.to), p.length);
  return { node, adj, glade };
};

it("the paths interweave", () => {
  let twoBraids = 0,
    oneBraid = 0;
  for (const s of SEEDS) {
    const w = world(s);
    const say = (m) => `seed ${s}: ${m}`;
    const braids = wholes(w, "braid");
    const links = w.paths.filter((p) => p.kind === "link");
    const clearings = w.junctions.filter((j) => j.kind === "clearing");
    const spurs = w.paths.filter((p) => p.kind === "spur");
    if (braids.length >= 2) twoBraids++;
    if (braids.length >= 1) oneBraid++;
    for (let i = 0; i < 3; i++) expect(braids.filter((p) => p.site === i).length, say("braids on a main path")).toBeLessThanOrEqual(2);
    expect(clearings.length, say("links")).toBeGreaterThanOrEqual(3);
    expect(clearings.length, say("links")).toBeLessThanOrEqual(6);
    expect(spurs.length, say("spurs")).toBeLessThanOrEqual(2);
    for (const b of braids) {
      const jf = w.junctions[b.from],
        jt = w.junctions[b.to];
      expect(["fork", "cross"]).toContain(jf.kind);
      expect(["fork", "cross"]).toContain(jt.kind);
      // the two forks lie on the same main path, 25 to 60 m apart along it
      const line = chainLine(w, b.site);
      const cum = [0];
      for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + d(line[i - 1], line[i]));
      const at = (j) => cum[line.findIndex((q) => d(q, j.at) < 1e-9)];
      expect(Math.abs(at(jt) - at(jf)), say("braid span")).toBeGreaterThanOrEqual(25 - 1e-6);
      expect(Math.abs(at(jt) - at(jf)), say("braid span")).toBeLessThanOrEqual(60 + 1e-6);
      expect(b.theme).toBe(w.areas[b.site].theme);
    }
    for (const sp of spurs) {
      expect(sp.length, say("spur length")).toBeGreaterThanOrEqual(12);
      expect(sp.length, say("spur length")).toBeLessThanOrEqual(30);
      expect(w.junctions[sp.to].kind).toBe("end");
      expect(["fork", "cross"]).toContain(w.junctions[sp.from].kind);
    }
    // a link's halves meet at a clearing and are themed by the sites they lead to
    for (const c of w.junctions.filter((j) => j.kind === "clearing")) {
      const halves = links.filter((p) => p.from === c.id || p.to === c.id);
      expect(halves.length, say("a clearing joins two halves")).toBe(2);
      expect(halves[0].site, say("halves lead to different sites")).not.toBe(halves[1].site);
      for (const h of halves) expect(h.theme).toBe(w.areas[h.site].theme);
    }
    // every junction is the end of a path, and every path end is a junction
    for (const j of w.junctions)
      expect(w.paths.some((p) => p.from === j.id || p.to === j.id), say(`junction ${j.id} ${j.kind}`)).toBe(true);
    for (let i = 0; i < 3; i++)
      expect(w.junctions.filter((j) => (j.kind === "fork" || j.kind === "cross") && chain(w, i).some((p) => p.to === j.id)).length, say("a fork on every main path")).toBeGreaterThanOrEqual(1);
    // loops: edges - nodes + 1, the glade counted once
    const { adj } = graph(w);
    let edges = 0;
    for (const [, l] of adj) edges += l.length;
    const loops = edges / 2 - adj.size + 1;
    expect(loops, say("loops")).toBeGreaterThanOrEqual(4);
  }
  console.log("worlds with two braids:", twoBraids, "; with one:", oneBraid, "; of", SEEDS.length);
  expect(twoBraids / SEEDS.length).toBeGreaterThanOrEqual(0.8);
  expect(oneBraid / SEEDS.length).toBeGreaterThanOrEqual(0.95);
}, 120000);

// The site a path end belongs to: the main path it lies on.
const attachSite = (w, j) => [0, 1, 2].find((i) => chain(w, i).some((p) => p.from === j || p.to === j));
// The links of a world: for each clearing, the two sites its halves join.
const linksOf = (w) =>
  w.junctions
    .filter((j) => j.kind === "clearing")
    .map((c) => {
      const halves = wholes(w, "link").filter((h) => h.from === c.id || h.to === c.id);
      const ends = halves.map((h) => (h.from === c.id ? h.to : h.from));
      return { c, halves, ends, sites: ends.map((e) => attachSite(w, e)) };
    });
const arcAt = (w, site, j) => {
  const line = chainLine(w, site);
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + d(line[i - 1], line[i]));
  return cum[line.findIndex((q) => d(q, w.junctions[j].at) < 1e-9)];
};

it("links cross the woods at different depths", () => {
  let farPair = 0,
    spread = 0,
    four = 0;
  const winding = [];
  for (const s of SEEDS) {
    const w = world(s);
    const say = (m) => `seed ${s}: ${m}`;
    const ls = linksOf(w);
    expect(ls.length, say("links")).toBeGreaterThanOrEqual(3);
    expect(ls.length, say("links")).toBeLessThanOrEqual(6);
    if (ls.length >= 4) four++;
    for (const l of ls) {
      expect(l.halves.length, say("a link has two halves")).toBe(2);
      expect(l.sites[0], say("a link joins two sites")).not.toBe(undefined);
      expect(l.sites[1], say("a link joins two sites")).not.toBe(undefined);
      expect(l.sites[0], say("a link joins two different sites")).not.toBe(l.sites[1]);
      // each half has the theme of the site whose main path it leaves
      l.halves.forEach((h, k) => expect(h.theme, say("half theme")).toBe(w.areas[l.sites[k]].theme));
      const total = l.halves[0].length + l.halves[1].length;
      const chord = d(w.junctions[l.ends[0]].at, w.junctions[l.ends[1]].at);
      expect(total, say("link length")).toBeLessThanOrEqual(180 + 1e-6);
      winding.push(total / chord);
    }
    const sitesLinked = new Set(ls.flatMap((l) => l.sites));
    expect(sitesLinked.size, say("no site alone")).toBe(3);
    // the two pairs of sites at most 5 sixteenths apart are each linked at least once
    const pairs = new Set(ls.map((l) => [...l.sites].sort().join("-")));
    let close = 0;
    for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
      if (gapOf(w, i, j) <= 5) {
        close++;
        expect(pairs.has(`${i}-${j}`), say(`close pair ${i}-${j} linked`)).toBe(true);
      }
    }
    expect(close, say("two close pairs")).toBe(2);
    if (pairs.size === 3) farPair++;
    // two links between the same pair leave each main path at forks 30 m apart along it
    for (let a = 0; a < ls.length; a++)
      for (let b = a + 1; b < ls.length; b++) {
        if ([...ls[a].sites].sort().join() !== [...ls[b].sites].sort().join()) continue;
        for (let k = 0; k < 2; k++) {
          const site = ls[a].sites[k];
          const ja = ls[a].ends[k],
            jb = ls[b].ends[ls[b].sites.indexOf(site)];
          expect(Math.abs(arcAt(w, site, ja) - arcAt(w, site, jb)), say("two links of one pair leave a main path close")).toBeGreaterThanOrEqual(30 - 1e-6);
        }
      }
    const depth = ls.map((l) => d(l.c.at, w.tower));
    // in at least 80% of worlds: the nearest and farthest clearing differ by 25 m and one is more than glade + 40 m out
    if (Math.max(...depth) - Math.min(...depth) >= 25 && Math.max(...depth) > w.glade + 40) spread++;
  }
  console.log("worlds with the far pair linked too:", farPair, "of", SEEDS.length, "; four or more links:", four, "; depth spread >= 25 m:", spread);
  expect(spread / SEEDS.length).toBeGreaterThanOrEqual(0.8);
  // The floor stood at 0.25 before the shortcut rule. Measured now: 24.4% over seeds 0..499 and 4294967295. The shortcuts are laid last, and worlds are
  // rebuilt until every shortcut pays, so the floor is 0.2.
  expect(four / SEEDS.length, "four or more links").toBeGreaterThanOrEqual(0.2);
  winding.sort((a, b) => a - b);
  const med = winding[Math.floor(winding.length / 2)];
  console.log("median link length over chord:", med.toFixed(3));
  expect(med, "the median of link length over chord").toBeGreaterThanOrEqual(1.2);
}, 120000);

it("the sites are joined through the woods", () => {
  let both = 0;
  for (const s of SEEDS) {
    const w = world(s);
    const glade = w.junctions.filter((j) => j.kind === "glade").map((j) => j.id);
    const adj = new Map();
    const edge = (a, b) => {
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      adj.get(a).push(b);
      adj.get(b).push(a);
    };
    for (const p of w.paths) if (!glade.includes(p.from) && !glade.includes(p.to)) edge(p.from, p.to);
    const ent = [0, 1, 2].map((i) => w.junctions.find((j) => j.kind === "entrance" && d(j.at, w.areas[i].origin) < 1e-9).id);
    const reach = (from) => {
      const seen = new Set([from]);
      const todo = [from];
      while (todo.length)
        for (const v of adj.get(todo.pop()) ?? [])
          if (!seen.has(v)) {
            seen.add(v);
            todo.push(v);
          }
      return seen;
    };
    let all = true;
    ent.forEach((e, i) => {
      const r = reach(e);
      const others = ent.filter((o, k) => k !== i && r.has(o)).length;
      expect(others, `seed ${s} site ${i} alone without the glade`).toBeGreaterThanOrEqual(1);
      if (others < 2) all = false;
    });
    if (all) both++;
  }
  console.log("worlds where every entrance reaches both others without the glade:", both, "of", SEEDS.length);
  expect(both / SEEDS.length).toBeGreaterThanOrEqual(0.7);
}, 120000);

it("paths cross", () => {
  let with1 = 0;
  const hist = {};
  for (const s of SEEDS) {
    const w = world(s);
    const say = (m) => `seed ${s}: ${m}`;
    const crosses = w.junctions.filter((j) => j.kind === "cross");
    hist[crosses.length] = (hist[crosses.length] ?? 0) + 1;
    expect(crosses.length, say("crosses")).toBeLessThanOrEqual(3);
    if (crosses.length >= 1) with1++;
    for (const j of crosses) {
      expect(j.r, say("cross radius")).toBe(5);
      const here = w.paths.filter((p) => p.from === j.id || p.to === j.id);
      const mains = here.filter((p) => p.kind === "main");
      expect(mains.length, say("a cross lies on a main path")).toBe(2);
      const into = mains.find((p) => p.to === j.id),
        out = mains.find((p) => p.from === j.id);
      expect(into && out, say("the main path runs through the cross")).toBeTruthy();
      const a = into.line[into.line.length - 2],
        b = out.line[1];
      const t = { x: b.x - a.x, z: b.z - a.z };
      const sides = new Set();
      for (const p of here) {
        if (p.kind === "main") continue;
        // the point of the path 8 m from the cross, on the way out
        const line = p.from === j.id ? p.line : [...p.line].reverse();
        const q = line.find((v) => d(v, j.at) >= 8) ?? line[line.length - 1];
        const cp = t.x * (q.z - j.at.z) - t.z * (q.x - j.at.x);
        sides.add(Math.sign(cp));
      }
      expect(sides.has(1) && sides.has(-1), say("a path comes in from each side of the main path")).toBe(true);
      expect(here.length, say("four ways meet")).toBeGreaterThanOrEqual(4);
    }
  }
  console.log("worlds by number of crosses:", JSON.stringify(hist));
  expect(with1 / SEEDS.length).toBeGreaterThanOrEqual(0.5);
}, 120000);

const walkFrom = (w, skip = -1) => {
  const { node, adj, glade } = graph(w, skip);
  const dist = new Map([[-1, 0]]);
  // the tower stands in the glade: a straight line to any of its junctions, and between them
  const pending = [[-1, 0]];
  const adjAll = (id) => (id === -1 ? glade.map((g) => [g, w.glade]) : adj.get(id) ?? []);
  const done = new Set();
  const best = new Map([[-1, 0]]);
  while (pending.length) {
    pending.sort((a, b) => a[1] - b[1]);
    const [u, du] = pending.shift();
    if (done.has(u)) continue;
    done.add(u);
    const nbs = [...adjAll(u)];
    if (u === glade[0]) for (const g of glade) if (g !== u) nbs.push([g, d(w.junctions[g].at, w.junctions[u].at)]);
    for (const [v, c] of nbs) {
      const nv = node(v);
      if (!best.has(nv) || du + c < best.get(nv)) {
        best.set(nv, du + c);
        pending.push([nv, du + c]);
      }
    }
  }
  void dist;
  return { best, node };
};

it("every site can be reached, and by more than one way", () => {
  for (const s of SEEDS) {
    const w = world(s);
    const base = walkFrom(w);
    const entrances = [0, 1, 2].map((i) => w.junctions.find((j) => j.kind === "entrance" && d(j.at, w.areas[i].origin) < 1e-9).id);
    for (const e of entrances) expect(base.best.has(e), `seed ${s} unreachable`).toBe(true);
    const roadGlade = w.junctions[w.paths.find((p) => p.kind === "road").to];
    expect(roadGlade.kind).toBe("glade");
    let kept = [0, 0, 0];
    const cut = w.paths.filter((p) => p.kind === "braid" || p.kind === "link");
    entrances.forEach((e, i) => {
      kept[i] = 1;
      for (const p of cut) if (!walkFrom(w, p.id).best.has(e)) kept[i] = 0;
    });
    expect(kept.reduce((a, b) => a + b, 0), `seed ${s} one way only`).toBeGreaterThanOrEqual(2);
  }
}, 120000);

it("a shortcut path leads home", () => {
  for (const s of SEEDS) {
    const w = world(s);
    w.areas.forEach((a, i) => {
      const sc = w.paths.filter((p) => p.kind === "shortcut" && p.site === i);
      expect(sc.length, `seed ${s} shortcut`).toBe(1);
      const p = sc[0];
      expect(d(p.line[0], shortcutAt(a)), `seed ${s} shortcut start`).toBeLessThan(1e-9);
      expect(w.junctions[p.from].kind).toBe("shortcut");
      // the fork it ends at becomes a cross when a spur later leaves the path from the other side
      expect(["fork", "cross"]).toContain(w.junctions[p.to].kind);
      // it ends on a path of the network: a main, a braid or a link, never a spur, the road or another shortcut
      const end = p.line[p.line.length - 1];
      expect(
        w.paths.some((m) => ["main", "braid", "link"].includes(m.kind) && m.line.some((q) => d(q, end) < 1e-9)),
        `seed ${s} ends on a path`,
      ).toBe(true);
      for (const q of sampleLine(p.line, 0.5))
        for (const o of w.areas) expect(inside(o, q), `seed ${s} shortcut in a cell`).toBe(false);
    });
  }
}, 120000);

it("paths are themed by their site", () => {
  for (const s of SEEDS) {
    const w = world(s);
    for (const p of w.paths) {
      if (p.kind === "road") {
        expect(p.theme).toBe("road");
        expect(p.site).toBe(-1);
      } else {
        expect(p.theme, `seed ${s} path ${p.id}`).toBe(w.areas[p.site].theme);
      }
    }
    for (const m of w.marks) {
      const p = w.paths[m.path];
      expect(m.theme).toBe(p.theme);
      expect(Math.abs(near(m.at, p.line) - 2.5), `seed ${s} mark off the edge`).toBeLessThan(0.5);
      expect([-1, 1]).toContain(m.side);
      expect([0, 1, 2, 3]).toContain(m.kind);
    }
    for (const p of w.paths) {
      const mine = w.marks.filter((m) => m.path === p.id);
      if (p.length >= 12) expect(mine.length, `seed ${s} path ${p.id} marks`).toBeGreaterThanOrEqual(1);
      // arclength along the path of each mark's nearest line point: 13 to 27 m between consecutive marks
      const cum = [0];
      for (let i = 1; i < p.line.length; i++) cum.push(cum[i - 1] + d(p.line[i - 1], p.line[i]));
      const arc = (q) => {
        let best = Infinity,
          bs = 0;
        for (let i = 1; i < p.line.length; i++) {
          const a = p.line[i - 1],
            b = p.line[i];
          const l = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1;
          const f = Math.max(0, Math.min(1, ((q.x - a.x) * (b.x - a.x) + (q.z - a.z) * (b.z - a.z)) / l));
          const dd = d(q, { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f });
          if (dd < best) {
            best = dd;
            bs = cum[i - 1] + f * Math.sqrt(l);
          }
        }
        return bs;
      };
      for (let i = 1; i < mine.length; i++) {
        const gap = arc(mine[i].at) - arc(mine[i - 1].at);
        expect(gap, `seed ${s} path ${p.id} mark spacing`).toBeGreaterThanOrEqual(13 - 1e-6);
        expect(gap, `seed ${s} path ${p.id} mark spacing`).toBeLessThanOrEqual(27 + 1e-6);
      }
      if (mine.length >= 3) expect(new Set(mine.map((m) => m.kind)).size, `seed ${s} path ${p.id} marks alike`).toBeGreaterThan(1);
    }
  }
}, 120000);

it("poles stand clear and in order along their path", () => {
  let wide = 0;
  for (const s of SEEDS) {
    const w = world(s);
    w.poles.forEach((run, i) => {
      const a = w.areas[i];
      const cellPoles = a.layout.main.slice(1).map((m) => cellCentre(a, m));
      const poles = run.filter((p) => !cellPoles.some((c) => d(c, p) < 1e-9));
      const line = [w.gates[i].at, ...chainLine(w, i)];
      const cum = [0];
      for (let k = 1; k < line.length; k++) cum.push(cum[k - 1] + d(line[k - 1], line[k]));
      const arc = (q) => {
        let best = Infinity,
          bs = 0;
        for (let k = 1; k < line.length; k++) {
          const p0 = line[k - 1],
            p1 = line[k];
          const l = (p1.x - p0.x) ** 2 + (p1.z - p0.z) ** 2 || 1;
          const f = Math.max(0, Math.min(1, ((q.x - p0.x) * (p1.x - p0.x) + (q.z - p0.z) * (p1.z - p0.z)) / l));
          const dd = d(q, { x: p0.x + (p1.x - p0.x) * f, z: p0.z + (p1.z - p0.z) * f });
          if (dd < best) {
            best = dd;
            bs = cum[k - 1] + f * Math.sqrt(l);
          }
        }
        return bs;
      };
      const ps = poles.map(arc);
      for (const p of poles) {
        for (const q of w.paths) expect(near(p, q.line), `seed ${s} pole ${JSON.stringify(p)} near path ${q.id}`).toBeGreaterThanOrEqual(w.half + 0.4 - 1e-9);
        for (const j of w.junctions) expect(d(p, j.at), `seed ${s} pole in a junction`).toBeGreaterThanOrEqual(j.r - 1e-9);
      }
      for (let k = 1; k < poles.length; k++) {
        const gap = ps[k] - ps[k - 1];
        expect(gap, `seed ${s} run ${i} pole ${k} in order and apart`).toBeGreaterThanOrEqual(10 - 1e-6);
        if (gap > 18 + 1e-6) {
          // only across a junction's disc, and then no more than 26 m
          wide++;
          expect(gap, `seed ${s} run ${i} pole ${k} gap`).toBeLessThanOrEqual(26 + 1e-6);
          const crossed = w.junctions.some((j) => {
            const pj = arc(j.at);
            return pj > ps[k - 1] && pj < ps[k] && near(j.at, line) < j.r + 0.5;
          });
          expect(crossed, `seed ${s} run ${i} pole ${k} gap over ground with no junction`).toBe(true);
        }
      }
    });
  }
  console.log("pole gaps over 18 m (across a junction):", wide);
}, 120000);

it("main paths leave the glade behind", () => {
  for (const s of SEEDS) {
    const w = world(s);
    for (let i = 0; i < 3; i++) {
      const line = chainLine(w, i);
      let run = 0;
      for (let k = 0; k < line.length; k++) {
        if (k > 0) run += d(line[k - 1], line[k]);
        if (run > 10) expect(d(line[k], w.tower), `seed ${s} main ${i} at ${run.toFixed(1)} m`).toBeGreaterThanOrEqual(w.glade + 10 - 1e-9);
      }
    }
    for (const p of w.paths) {
      if (p.kind === "main" || p.kind === "road") continue;
      for (const q of p.line) expect(d(q, w.tower), `seed ${s} path ${p.id} ${p.kind} runs along the glade`).toBeGreaterThanOrEqual(w.glade + 8 - 1e-9);
    }
  }
}, 120000);

it("the radius reaches ten metres past the farthest point", () => {
  for (const s of SEEDS) {
    const w = world(s);
    let far = 0;
    for (const a of w.areas)
      for (const c of a.layout.cells)
        for (const u of [-3, 3])
          for (const v of [0, 6]) {
            const across = c.u * a.cell + u,
              along = c.v * a.cell + v;
            const q = { x: a.origin.x + a.right.x * across + a.ahead.x * along, z: a.origin.z + a.right.z * across + a.ahead.z * along };
            far = Math.max(far, d(q, w.tower));
          }
    for (const p of w.paths) for (const q of p.line) far = Math.max(far, d(q, w.tower) + w.half);
    for (const j of w.junctions) far = Math.max(far, d(j.at, w.tower) + j.r);
    expect(Math.abs(w.radius - (far + 10)), `seed ${s} radius`).toBeLessThanOrEqual(0.01);
  }
}, 120000);

it("walking takes long enough for a hunt", () => {
  const w3 = [[], [], []];
  let far150 = 0;
  for (const s of SEEDS) {
    const w = world(s);
    const { best } = walkFrom(w);
    const order = [0, 1, 2].sort((a, b) => entranceDist(w, a) - entranceDist(w, b));
    order.forEach((i, r) => {
      const e = w.junctions.find((j) => j.kind === "entrance" && d(j.at, w.areas[i].origin) < 1e-9).id;
      const walk = best.get(e);
      expect(walk, `seed ${s} site ${i}`).toBeGreaterThanOrEqual(70);
      w3[r].push(walk);
      if (r === 2 && walk >= 150) far150++;
    });
  }
  expect(far150 / SEEDS.length).toBeGreaterThanOrEqual(0.9);
  const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  console.log("median walk near/middle/far", w3.map((a) => Math.round(med(a))));
}, 120000);

it("worlds differ from above", () => {
  const seen = new Set();
  let last = "";
  for (let s = 0; s < 200; s++) {
    const w = world(s);
    const bearing = (a) => DIR.findIndex((q) => d(q, a.ahead) < 1e-9);
    const order = [0, 1, 2].sort((a, b) => entranceDist(w, a) - entranceDist(w, b));
    const pairs = w.junctions
      .filter((j) => j.kind === "clearing")
      .map((c) => w.paths.filter((p) => p.kind === "link" && (p.from === c.id || p.to === c.id)).map((p) => p.site).sort().join("-"))
      .sort()
      .join(",");
    const sig = [
      w.areas.map(bearing).join("."),
      `near${order[0]}far${order[2]}`,
      `b${wholes(w, "braid").length}l${w.junctions.filter((j) => j.kind === "clearing").length}s${bySite(w, "spur").length}x${w.junctions.filter((j) => j.kind === "cross").length}`,
      pairs,
    ].join("|");
    expect(sig, `seeds ${s - 1} and ${s} alike`).not.toBe(last);
    last = sig;
    seen.add(sig);
  }
  console.log("distinct signatures over seeds 0..199:", seen.size);
  expect(seen.size).toBeGreaterThanOrEqual(120);
}, 120000);

it("a seed whose every draw fails takes the next seed's world", () => {
  // the chain: the next seed is (imul(s, 0x9e3779b1) + 1) >>> 0; `dead` links of it fail without drawing
  const next = (x) => (Math.imul(x, 0x9e3779b1) + 1) >>> 0;
  for (const [asked, dead] of [[5, 1], [4294967295, 1], [12, 3]]) {
    let chainSeed = asked;
    for (let i = 0; i < dead; i++) chainSeed = next(chainSeed);
    const w = makeWorldWith(asked, 60, 8, false, dead);
    expect(w.seed).toBe(asked);
    expect(w, `seed ${asked} after ${dead} dead`).toEqual({ ...makeWorld(chainSeed), seed: asked });
    check(w, `seed ${asked} on the chain`);
    expect(makeWorldWith(asked, 60, 8, false, dead), `seed ${asked} twice`).toEqual(w);
    expect(w).not.toEqual(world(asked));
  }
}, 120000);

// A shortcut path leaves its site's wall. `hug` is the share of a shortcut's length, not counting its first 10 m from
// the gate, that lies within 9 m of a cell of its own site, the line sampled every 1 m. Measured over the shortcuts of
// these seeds, the median fell from 0.900 (and the 90th percentile stood at 1.000) to 0.116 once the shortcut's search
// charged more for ground near its own site; pinned a quarter above.
it("a shortcut leaves its site's wall", () => {
  const hugs = [];
  for (const s of SEEDS) {
    const w = world(s);
    for (const p of w.paths.filter((q) => q.kind === "shortcut")) {
      const area = w.areas[p.site];
      const pts = sampleLine(p.line, 1);
      let n = 0,
        near = 0,
        run = 0;
      for (let i = 0; i < pts.length; i++) {
        if (i > 0) run += d(pts[i], pts[i - 1]);
        if (run < 10) continue;
        n++;
        if (cellDist(area, pts[i]) <= 9) near++;
      }
      hugs.push(n === 0 ? 0 : near / n);
    }
  }
  hugs.sort((a, b) => a - b);
  const median = hugs[Math.floor(hugs.length / 2)];
  console.log("shortcut hug: median", median.toFixed(3), "90th percentile", hugs[Math.floor(hugs.length * 0.9)].toFixed(3));
  expect(median).toBeLessThanOrEqual(0.145);
}, 120000);

// What a world costs to build is the generator's own measure of whether its search does its work: one build out of
// or two is the usual world. A world is also built again until its shortcuts are the short way home at every site, and
// a site whose layout cannot pay is drawn again, so the usual world takes a few more. Measured over these seeds: median
// 8, most 78 (seeds 1..3000 and the largest seed: median 8, p99 55, most 78); the limits are the median and the most
// rounded up a quarter above. A world whose drawn placements all fail goes to the fixed placement after 60 builds.
it("a world builds for cause", () => {
  const builds = [];
  for (const s of SEEDS) {
    world(s);
    builds.push(BUILT.get(s).builds);
    expect(BUILT.get(s).forced, `seed ${s} came from the forced draw`).toBe(false);
  }
  builds.sort((a, b) => a - b);
  console.log("builds per world: median", builds[Math.floor(builds.length / 2)], "most", builds[builds.length - 1]);
  expect(builds[Math.floor(builds.length / 2)]).toBeLessThanOrEqual(10);
  expect(builds[builds.length - 1]).toBeLessThanOrEqual(100);
}, 300000);

// A world is found on the placements drawn for it almost always: 3 of these 501 seeds (0.8% of 3000 seeds) go on to the
// ladder of fixed placements, none to the last resort or to another seed of the chain. At most 2%.
it("few worlds leave the drawn placements", () => {
  let left = 0;
  for (const s of SEEDS) {
    world(s);
    if (BUILT.get(s).phase !== "drawn" || BUILT.get(s).chained > 0) left++;
  }
  console.log("worlds that left the drawn placements:", left, "of", SEEDS.length);
  expect(left).toBeLessThanOrEqual(Math.floor(SEEDS.length * 0.02));
}, 300000);

it("the generator is pinned", () => {
  // WORLD_GEN rises when these move.
  expect(worldDigest(world(1))).toBe("58a7f685dfc24dc8");
  expect(worldDigest(world(7))).toBe("a01571c1139b941d");
  expect(worldDigest(world(19))).toBe("6be539b2e804cce3");
  // the fixed placement
  expect(worldDigest(makeWorldWith(FIXED_SEED, 0))).toBe("66d0c945790d231a");
}, 120000);

it("every world, the fixed placement and the forced draw are pinned", () => {
  expect(WORLD_GEN).toBe(2);
  // one digest over the 501 cached worlds, in seed order
  const all = createHash("sha256");
  for (const s of SEEDS) all.update(`${s}:${worldDigest(world(s))};`);
  expect(all.digest("hex").slice(0, 16)).toBe("6cf093526831533f");
  for (const [s, fixed, forced] of [
    [1, "df81d7be1f06152a", "1cab1fbfc76e306d"],
    [7, "57a60e9698615dd6", "b0178236ae5085a5"],
    [19, "49728aacd12be41c", "b20783517031766c"],
  ]) {
    expect(worldDigest(fixedW(s)), `fixed placement seed ${s}`).toBe(fixed);
    expect(worldDigest(lastW(s)), `forced draw seed ${s}`).toBe(forced);
  }
}, 600000);
