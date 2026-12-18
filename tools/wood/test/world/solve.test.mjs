import { writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { cellCentre, makeWorld } from "../../../../client/src/wood/world/place.ts";
import {
  actionsFor,
  apply,
  doorsOf,
  mended,
  newProgress,
} from "../../../../client/src/wood/world/progress.ts";
import { solve } from "../../../../client/src/wood/world/solve.ts";
import {
  cellAt,
  constrain,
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
  for (const seed of seedList(500)) {
    const w = worldOf(seed);
    for (let oi = 0; oi < 6; oi++) {
      const r = solveOf(seed, oi);
      expect(r.ok, `seed ${seed} order ${ORDERS[oi]} ${r.stuck ?? ""}`).toBe(true);
      const last = r.steps[r.steps.length - 1];
      expect(last.kind).toBe("phone");
      expect(apply(w, replay(w, r.steps).pr, last).cue).toBe("answer");
      const { states, pr } = replay(w, r.steps);
      expect(mended(w, pr)).toBe(7);
      for (const s of states) {
        expect(s.listed.some((l) => same(l, s.a)), `seed ${seed} ${s.a.kind}`).toBe(true);
        expect(route(w, doorsOf(w, s.pr), s.pos, s.a.at).length, `seed ${seed} order ${ORDERS[oi]} to ${s.a.kind} ${s.a.area}`).toBeGreaterThan(0);
      }
      expect(r.walked).toBeGreaterThan(0);
    }
  }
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
  for (const seed of seedList(500)) {
    const w = worldOf(seed);
    for (let oi = 0; oi < 6; oi++) {
      const r = solveOf(seed, oi);
      const { states } = replay(w, r.steps);
      for (const s of states) {
        const L = s.listed;
        for (let i = 0; i < L.length; i++)
          for (let j = i + 1; j < L.length; j++)
            expect(dist(L[i].at, L[j].at), `seed ${seed} ${L[i].kind}/${L[j].kind}`).toBeGreaterThanOrEqual(1.6);
        for (const a of L) unique.set(seed + ":" + a.area + a.kind + a.part, [w, a]);
      }
    }
  }
  expect(unique.size).toBeGreaterThan(5000);
  for (const [name, [w, a]] of unique) {
    const p = a.at;
    for (const doors of [SHUT, OPEN]) {
      const q = constrain(w, doors, p, p, R);
      expect(q.x === p.x && q.z === p.z, `${name} constrain`).toBe(true);
    }
    const q = constrain(w, SHUT, p, p, 0.35);
    expect(q.x === p.x && q.z === p.z, `${name} 0.35 from walls`).toBe(true);
    for (const run of w.poles)
      for (const o of run) expect(dist(p, o) - POLE_R, `${name} pole`).toBeGreaterThanOrEqual(0.35 - 1e-9);
    for (const t of w.trees) expect(dist(p, t) - t.r, `${name} tree`).toBeGreaterThanOrEqual(0.35 - 1e-9);
    const seed = Number(name.split(":")[0]);
    const here = cellAt(w, p);
    if (a.kind === "phone") {
      expect(Math.abs(dist(p, w.tower) - 1.5)).toBeLessThan(1e-6);
      expect(here).toBeNull();
      continue;
    }
    const area = w.areas[a.area];
    const L = area.layout;
    if (a.kind === "gate" && here === null) continue;
    expect(here, name).not.toBeNull();
    expect(here.area, name).toBe(a.area);
    if (a.kind === "record") expect(here.cell).toBe(L.record);
    if (a.kind === "tool") expect(here.cell).toBe(L.tool);
    if (a.kind === "splice") expect(here.cell).toBe(L.main[L.main.length - 1]);
    if (a.kind === "work") expect(L.main).toContain(here.cell);
    if (a.kind === "gate") {
      const c = cellCentre(area, here.cell);
      expect(dist(c, p)).toBeGreaterThan(0.5);
    }
    void seed;
  }
}, 120000);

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
