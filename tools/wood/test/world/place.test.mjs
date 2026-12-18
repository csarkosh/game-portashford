import { expect, it } from "vitest";
import {
  cellCentre,
  makeWorld,
  makeWorldWith,
  worldDigest,
} from "../../../../client/src/wood/world/place.ts";
import { D, cellDist, sampleLine, shortcutAt } from "../../../../client/src/wood/world/geom.ts";

// Seed 450 is the one seed in 0..499 and 4294967295 that takes the fixed placement.
const FIXED_SEED = 450;
const SEEDS = [];
for (let s = 0; s < 500; s++) SEEDS.push(s);
SEEDS.push(4294967295);
const d = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const DIR = Array.from({ length: 16 }, (_, i) => D(i));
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
  expect(w.trails.length, say("trail count")).toBe(4 + w.paths.filter((p) => p.kind !== "road" && p.kind !== "main").length);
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
}, 120000);


// ---- the corridors ----

const WORLDS = new Map();
const world = (s) => {
  if (!WORLDS.has(s)) WORLDS.set(s, makeWorld(s));
  return WORLDS.get(s);
};
const entranceDist = (w, i) => d(w.areas[i].origin, w.tower);
const band = (v) => ((x) => (x >= 75 && x <= 90 ? 0 : x >= 95 && x <= 115 ? 1 : x >= 120 && x <= 140 ? 2 : -1))(Math.round(v * 1e6) / 1e6);
const bySite = (w, kind) => w.paths.filter((p) => p.kind === kind);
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
  for (const s of SEEDS) {
    const w = world(s);
    const say = (m) => `seed ${s}: ${m}`;
    const braids = bySite(w, "braid").length ? w.paths.filter((p) => p.kind === "braid") : [];
    const links = w.paths.filter((p) => p.kind === "link");
    const spurs = w.paths.filter((p) => p.kind === "spur");
    expect(braids.length, say("braids")).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < 3; i++) expect(braids.filter((p) => p.site === i).length, say("braids on a main path")).toBeLessThanOrEqual(2);
    expect(links.length % 2, say("links come in halves")).toBe(0);
    expect(links.length / 2, say("links")).toBeGreaterThanOrEqual(1);
    expect(links.length / 2, say("links")).toBeLessThanOrEqual(3);
    expect(spurs.length, say("spurs")).toBeLessThanOrEqual(2);
    for (const b of braids) {
      const jf = w.junctions[b.from],
        jt = w.junctions[b.to];
      expect(jf.kind).toBe("fork");
      expect(jt.kind).toBe("fork");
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
      expect(w.junctions[sp.from].kind).toBe("fork");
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
      expect(w.junctions.filter((j) => j.kind === "fork" && chain(w, i).some((p) => p.to === j.id)).length, say("a fork on every main path")).toBeGreaterThanOrEqual(1);
    // loops: edges - nodes + 1, the glade counted once
    const { adj } = graph(w);
    let edges = 0;
    for (const [, l] of adj) edges += l.length;
    const loops = edges / 2 - adj.size + 1;
    expect(loops, say("loops")).toBeGreaterThanOrEqual(2);
  }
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
      expect(w.junctions[p.to].kind).toBe("fork");
      expect(chain(w, i).some((m) => m.line.some((q) => d(q, p.line[p.line.length - 1]) < 1e-9)), `seed ${s} ends on its main path`).toBe(true);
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
      // arclength of each mark's nearest line point
      const cum = [0];
      for (let i = 1; i < p.line.length; i++) cum.push(cum[i - 1] + d(p.line[i - 1], p.line[i]));
      for (let i = 1; i < mine.length; i++) {
        const gap = d(mine[i].at, mine[i - 1].at);
        expect(gap, `seed ${s} path ${p.id} mark spacing`).toBeGreaterThanOrEqual(2);
        expect(gap, `seed ${s} path ${p.id} mark spacing`).toBeLessThanOrEqual(38);
      }
      if (mine.length >= 3) expect(new Set(mine.map((m) => m.kind)).size, `seed ${s} path ${p.id} marks alike`).toBeGreaterThan(1);
    }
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
      `b${bySite(w, "braid").length}l${bySite(w, "link").length / 2}s${bySite(w, "spur").length}`,
      pairs,
    ].join("|");
    expect(sig, `seeds ${s - 1} and ${s} alike`).not.toBe(last);
    last = sig;
    seen.add(sig);
  }
  console.log("distinct signatures over seeds 0..199:", seen.size);
  expect(seen.size).toBeGreaterThanOrEqual(120);
}, 120000);

it("the generator is pinned", () => {
  // WORLD_GEN rises when these move.
  expect(worldDigest(makeWorld(1))).toBe("346bf45c6d1464bc");
  expect(worldDigest(makeWorld(7))).toBe("6dd0b94c2abb392d");
  // a seed that takes the fixed placement
  expect(worldDigest(makeWorld(FIXED_SEED))).toBe("8e76f175d18e5b04");
  expect(worldDigest(makeWorld(19))).toBe("485d64a734113a94");
});
