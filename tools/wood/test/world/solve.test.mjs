import { writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { cellCentre, makeWorld } from "../../../../client/src/wood/world/place.ts";
import {
  actionsFor,
  apply,
  doorsOf,
  mended,
  newProgress,
  spotStats,
} from "../../../../client/src/wood/world/progress.ts";
import { solve } from "../../../../client/src/wood/world/solve.ts";
import {
  cellAt,
  constrain,
  inChurch,
  POLE_R,
  route,
} from "../../../../client/src/wood/world/walk.ts";

const R = 0.29;
const SHUT = { gates: 0, done: 0 };
const OPEN = { gates: 3, done: 7 };
const ORDERS = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];
const seedList = (n) => {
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
const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
const same = (a, b) => a.area === b.area && a.kind === b.kind && a.part === b.part;
// Replays a solve: the state before each step.
function replay(w, steps) {
  const out = [];
  let pr = newProgress();
  let pos = w.start;
  for (const a of steps) {
    out.push({ pr, pos, a, listed: actionsFor(w, pr) });
    pos = a.at;
    pr = apply(w, pr, a).progress;
  }
  return { states: out, pr };
}
const timeNote = [];
const solved = new Map();
const solveOf = (seed, oi) => {
  const k = seed * 6 + oi;
  if (!solved.has(k)) solved.set(k, solve(worldOf(seed), ORDERS[oi]));
  return solved.get(k);
};

it("every seed finishes in every order", () => {
  const t0 = performance.now();
  const bad = [];
  for (const seed of seedList(500)) {
    const w = worldOf(seed);
    for (let oi = 0; oi < 6; oi++) {
      const r = solveOf(seed, oi);
      expect(r.ok, `seed ${seed} order ${ORDERS[oi]} ${r.stuck ?? ""}`).toBe(true);
      const last = r.steps[r.steps.length - 1];
      expect(last.kind).toBe("phone");
      const { states, pr } = replay(w, r.steps);
      expect(apply(w, pr, last).cue).toBe("answer");
      expect(mended(w, pr)).toBe(7);
      for (const s of states) {
        if (!s.listed.some((l) => same(l, s.a))) bad.push(`seed ${seed} ${s.a.kind} not listed`);
        if (route(w, doorsOf(w, s.pr), s.pos, s.a.at).length === 0)
          bad.push(`seed ${seed} order ${ORDERS[oi]} to ${s.a.kind} ${s.a.area} unreachable`);
      }
      expect(r.walked).toBeGreaterThan(0);
    }
  }
  expect(bad.slice(0, 10)).toEqual([]);
  timeNote.push("finish sweep " + Math.round(performance.now() - t0) + " ms");
}, 120000);

it("a world with a tool sealed behind its own gate is caught", () => {
  for (const seed of seedList(50)) {
    const w = structuredClone(worldOf(seed));
    const barred = w.areas[w.barred];
    const holder = w.areas.find((a) => a.tool === 0);
    holder.tool = -1;
    holder.layout.tool = -1;
    barred.tool = 0;
    barred.layout.tool = barred.layout.main[barred.layout.main.length - 1];
    for (const order of ORDERS) {
      const r = solve(w, order);
      expect(r.ok, `seed ${seed} order ${order}`).toBe(false);
      expect(r.stuck.toLowerCase()).toContain("gate");
    }
  }
}, 120000);

it("a solve ends on any input", () => {
  const w = worldOf(3);
  expect(solve(w, [0, 1, 2]).ok).toBe(true);
  for (const order of [[], [0, 1], [0, 0, 0], [2, 2, 1], [7, 1, 0]]) {
    const r = solve(w, order);
    expect(r.ok).toBe(false);
    expect(r.stuck.length).toBeGreaterThan(0);
  }
});

it("every action stands on free ground", () => {
  const unique = new Map();
  let worstPair = Infinity;
  let pairWhere = "";
  for (const seed of seedList(500)) {
    const w = worldOf(seed);
    for (let oi = 0; oi < 6; oi++) {
      const { states } = replay(w, solveOf(seed, oi).steps);
      for (const s of states) {
        const L = s.listed;
        for (let i = 0; i < L.length; i++)
          for (let j = i + 1; j < L.length; j++) {
            const d = dist(L[i].at, L[j].at);
            if (d < worstPair) {
              worstPair = d;
              pairWhere = `seed ${seed} ${L[i].kind}/${L[j].kind}`;
            }
          }
        for (const a of L) unique.set(seed + ":" + a.area + a.kind + a.part, [w, a]);
      }
    }
  }
  expect(worstPair, pairWhere).toBeGreaterThanOrEqual(1.6);
  expect(unique.size).toBeGreaterThan(5000);
  const bad = [];
  for (const [name, [w, a]] of unique) {
    const p = a.at;
    for (const doors of [SHUT, OPEN]) {
      const q = constrain(w, doors, p, p, R);
      if (q.x !== p.x || q.z !== p.z) bad.push(name + " not free for 0.29");
    }
    const q = constrain(w, SHUT, p, p, 0.35);
    if (q.x !== p.x || q.z !== p.z) bad.push(name + " within 0.35 of a wall part");
    let near = Infinity;
    for (const run of w.poles) for (const o of run) near = Math.min(near, dist(p, o) - POLE_R);
    for (const t of w.trees) near = Math.min(near, dist(p, t) - t.r);
    if (near < 0.35 - 1e-9) bad.push(name + " " + near + " from a pole or tree");
    const here = cellAt(w, p);
    if (a.kind === "phone") {
      if (!inChurch(w, p) || Math.abs(dist(p, w.tower) - 1.5) > 1e-6) bad.push(name + " phone off its stand");
      continue;
    }
    const area = w.areas[a.area];
    const L = area.layout;
    if (a.kind === "gate" && a.part === 0) {
      // the one stand outside its cell: before the way in, on its outward normal
      const lock = L.locked[0];
      const c = cellCentre(area, lock.cell);
      const d = [area.ahead, area.right, { x: -area.ahead.x, z: -area.ahead.z }, { x: -area.right.x, z: -area.right.z }][lock.side];
      const mid = { x: c.x + (d.x * area.cell) / 2, z: c.z + (d.z * area.cell) / 2 };
      const off = (p.x - mid.x) * d.x + (p.z - mid.z) * d.z;
      const side = Math.abs((p.x - mid.x) * -d.z + (p.z - mid.z) * d.x);
      if (here !== null) bad.push(name + " gate 0 stand is on the grid");
      if (inChurch(w, p)) bad.push(name + " gate 0 stand inside the church wall");
      if (Math.abs(off - 1.2) > 0.01 || side > 0.01) bad.push(name + ` gate 0 stand off its normal (${off}, ${side})`);
      continue;
    }
    if (here === null || here.area !== a.area) {
      bad.push(name + " outside its area");
      continue;
    }
    if (a.kind === "gate") {
      const lock = L.locked[1];
      const dv = [[0, 1], [1, 0], [0, -1], [-1, 0]][lock.side];
      const cell = L.cells[lock.cell];
      const nb = L.cells.findIndex((o) => o.u === cell.u + dv[0] && o.v === cell.v + dv[1]);
      const want = nb >= 0 && L.main.indexOf(nb) < L.main.indexOf(lock.cell) ? nb : lock.cell;
      if (here.cell !== want) bad.push(name + " gate 1 stand not on the entrance side");
    }
    if (a.kind === "record" && here.cell !== L.record) bad.push(name + " record cell");
    if (a.kind === "tool" && here.cell !== L.tool) bad.push(name + " tool cell");
    if (a.kind === "splice" && here.cell !== L.main[L.main.length - 1]) bad.push(name + " splice cell");
    if (a.kind === "work" && !L.main.includes(here.cell)) bad.push(name + " work cell");
  }
  expect(bad.slice(0, 10)).toEqual([]);
}, 120000);

it("every stand comes from the slot table", () => {
  let worst = 0,
    missed = 0,
    wide = 0;
  for (const seed of seedList(500)) {
    const st = spotStats(worldOf(seed));
    worst = Math.max(worst, st.worst);
    missed += st.missed;
    wide += st.wide;
  }
  if (process.env.SLOT_REPORT) writeFileSync(process.env.SLOT_REPORT, `worst slot index ${worst} missed ${missed} wide ${wide}`);
  expect(missed).toBe(0);
  expect(wide).toBe(0);
});

it("the solver walks, it does not teleport", () => {
  for (const seed of seedList(49)) {
    const w = worldOf(seed);
    for (const oi of [0, 5]) {
      const r = solveOf(seed, oi);
      const { states } = replay(w, r.steps);
      let pos = w.start;
      for (const s of states) {
        const doors = doorsOf(w, s.pr);
        const way = route(w, doors, pos, s.a.at);
        for (const wp of way) {
          const cap = Math.ceil(dist(pos, wp) / 0.1) * 3 + 20;
          for (let n = 0; n < cap && dist(pos, wp) > 0.05; n++) {
            const d = dist(pos, wp);
            const f = Math.min(0.1, d) / d;
            const want = { x: pos.x + (wp.x - pos.x) * f, z: pos.z + (wp.z - pos.z) * f };
            pos = constrain(w, doors, want, pos, R);
          }
          expect(dist(pos, wp), `seed ${seed} order ${ORDERS[oi]} waypoint`).toBeLessThanOrEqual(0.05);
        }
        expect(dist(pos, s.a.at), `seed ${seed} order ${ORDERS[oi]} ${s.a.kind}`).toBeLessThanOrEqual(0.05);
      }
    }
  }
}, 120000);

it("the order of areas is the player's", () => {
  let varied = 0,
    total = 0;
  for (const seed of seedList(500)) {
    const lens = [];
    for (let oi = 0; oi < 6; oi++) {
      const r = solveOf(seed, oi);
      const seq = [];
      for (const a of r.steps) {
        if (a.kind === "tool" || a.kind === "phone") continue;
        if (seq[seq.length - 1] !== a.area) seq.push(a.area);
      }
      expect(seq, `seed ${seed} order ${ORDERS[oi]}`).toEqual(ORDERS[oi]);
      lens.push(r.walked);
    }
    total++;
    if (Math.max(...lens) - Math.min(...lens) > 1e-6) varied++;
  }
  if (process.env.ORDER_REPORT) writeFileSync(process.env.ORDER_REPORT, `varied ${varied} of ${total}`);
  expect(varied / total).toBeGreaterThan(0.9);
}, 120000);

it("the shortcut opens when the span is mended", () => {
  let seen = 0;
  for (const seed of seedList(100)) {
    const w = worldOf(seed);
    for (const area of w.areas) {
      const L = area.layout;
      // follow a solve in the order that mends this area first, up to its splice
      const oi = ORDERS.findIndex((o) => o[0] === area.index);
      const r = solveOf(seed, oi);
      const { states } = replay(w, r.steps);
      const k = states.findIndex((s) => s.a.kind === "splice" && s.a.area === area.index);
      const before = states[k].pr;
      const after = apply(w, before, states[k].a).progress;
      expect(doorsOf(w, before).done & (1 << area.index)).toBe(0);
      expect(doorsOf(w, after).done & (1 << area.index)).toBe(1 << area.index);
      const breakCell = L.main[L.main.length - 1];
      const c = cellCentre(area, breakCell);
      const sd = [area.ahead, area.right, { x: -area.ahead.x, z: -area.ahead.z }, { x: -area.right.x, z: -area.right.z }][L.shortcut.side];
      const sc = cellCentre(area, L.shortcut.cell);
      const out = [2.0, 2.5, 3.0, 3.5].map((f) => ({ x: sc.x + sd.x * (3 + f), z: sc.z + sd.z * (3 + f) }));
      const len = (way, from) => {
        let t = 0, p = from;
        for (const q of way) { t += dist(p, q); p = q; }
        return t;
      }
      for (const o of out) {
        const q = constrain(w, OPEN, o, o, R);
        if (q.x !== o.x || q.z !== o.z) continue;
        const open = route(w, doorsOf(w, after), c, o);
        expect(open.length, `seed ${seed} area ${area.index}`).toBeGreaterThan(0);
        const shut = route(w, doorsOf(w, before), c, o);
        if (shut.length > 0) expect(len(open, c)).toBeLessThan(len(shut, c));
        seen++;
        break;
      }
    }
  }
  expect(seen).toBeGreaterThan(100);
}, 120000);

it("report timings", () => {
  if (process.env.SOLVE_REPORT) writeFileSync(process.env.SOLVE_REPORT, timeNote.join("\n"));
});
