import { expect, it } from "vitest";
import { fixed, layoutArea, shapeKey } from "../../../../client/src/wood/world/layout.ts";

const THEMES = ["mill", "well", "lodge"];
const SEEDS = [];
for (let s = 0; s < 500; s++) SEEDS.push(s);
SEEDS.push(4294967295);
const DU = [0, 1, 0, -1];
const DV = [1, 0, -1, 0];
const find = (cells, u, v) => cells.findIndex((c) => c.u === u && c.v === v);

function check(l, opts, label) {
  const { cells, main } = l;
  const say = (m) => `${label}: ${m}`;
  expect(cells.length, say("cell count")).toBeGreaterThanOrEqual(6);
  expect(cells.length, say("cell count")).toBeLessThanOrEqual(9);
  expect(main.length, say("main length")).toBeGreaterThanOrEqual(3);
  expect(main.length, say("main length")).toBeLessThanOrEqual(5);
  expect(Math.min(...cells.map((c) => c.v)), say("cells toward the church")).toBeGreaterThanOrEqual(0);
  expect(cells[main[0]].role).toBe("entrance");
  expect(cells[main[main.length - 1]].role).toBe("break");
  expect(main.includes(l.record), say("record off main")).toBe(false);
  expect(main.includes(l.tool), say("tool off main")).toBe(false);
  expect(l.tool === -1, say("tool presence")).toBe(!opts.tool);
  if (opts.tool) expect(cells[l.tool].role).toBe("tool");
  expect(cells[l.record].role).toBe("record");
  const seen = new Set(cells.map((c) => `${c.u},${c.v}`));
  expect(seen.size, say("distinct cells")).toBe(cells.length);
  // shared edges agree, and passages are counted once
  let passages = 0;
  const reached = new Set([main[0]]);
  const queue = [main[0]];
  cells.forEach((c, i) => {
    for (let s = 0; s < 4; s++) {
      const j = find(cells, c.u + DU[s], c.v + DV[s]);
      if (j >= 0) {
        expect(cells[j].edges[(s + 2) % 4], say("shared edge")).toBe(c.edges[s]);
        if (c.edges[s] === "open" || c.edges[s] === "locked") {
          if (i < j) passages++;
        } else expect(c.edges[s], say("between cells")).toBe("wall");
      } else expect(["wall", "entrance", "locked", "shortcut"], say("outer edge")).toContain(c.edges[s]);
    }
  });
  while (queue.length) {
    const i = queue.pop();
    for (let s = 0; s < 4; s++) {
      const e = cells[i].edges[s];
      if (e !== "open" && e !== "locked") continue;
      const j = find(cells, cells[i].u + DU[s], cells[i].v + DV[s]);
      if (j >= 0 && !reached.has(j)) { reached.add(j); queue.push(j); }
    }
  }
  expect(reached.size, say("all reached")).toBe(cells.length);
  expect(passages, say("one loop")).toBe(cells.length);
  expect(cells[main[0]].edges[2], say("way in")).toBe(opts.barred ? "locked" : "entrance");
  expect(l.locked.length).toBe(opts.barred ? 2 : 0);
  for (const k of l.locked) {
    expect(main.includes(k.cell)).toBe(true);
    expect(cells[k.cell].edges[k.side]).toBe("locked");
  }
  if (opts.barred) {
    expect(l.locked[0]).toEqual({ cell: main[0], side: 2 });
    expect(l.locked[1].cell).toBe(main[main.length - 2]);
  }
  // consecutive main cells are adjacent and joined by an open or locked edge on both
  for (let k = 1; k < main.length; k++) {
    const a = cells[main[k - 1]], b = cells[main[k]];
    const s = [0, 1, 2, 3].find((t) => a.u + DU[t] === b.u && a.v + DV[t] === b.v);
    expect(s, say("main adjacent")).toBeDefined();
    expect(["open", "locked"], say("main edge")).toContain(a.edges[s]);
    expect(["open", "locked"], say("main edge back")).toContain(b.edges[(s + 2) % 4]);
  }
  // the record and the tool sit on different side branches
  if (opts.tool) {
    const off = (i) => !main.includes(i);
    const comp = [l.record];
    for (let k = 0; k < comp.length; k++)
      for (let s = 0; s < 4; s++) {
        const e = cells[comp[k]].edges[s];
        if (e !== "open" && e !== "locked") continue;
        const j = find(cells, cells[comp[k]].u + DU[s], cells[comp[k]].v + DV[s]);
        if (j >= 0 && off(j) && !comp.includes(j)) comp.push(j);
      }
    expect(comp.includes(l.tool), say("record and tool on different branches")).toBe(false);
  }
  // the shortcut is on the break or on a cell joined to it, always faces the church (side 2), and stands at least two
  // cells along the front from the entrance cell (a gate beside the entrance gains nothing over the entrance)
  {
    const bi = main[main.length - 1];
    const sci = l.shortcut.cell;
    const b = cells[bi];
    const joined = sci === bi || ["open", "locked"].some((e) => [0, 1, 2, 3].some((t) => b.edges[t] === e && find(cells, b.u + DU[t], b.v + DV[t]) === sci));
    expect(joined, say("shortcut on or beside break")).toBe(true);
    expect(l.shortcut.side, say("shortcut faces the church")).toBe(2);
    expect(Math.abs(cells[sci].u), say("shortcut two cells along the front")).toBeGreaterThanOrEqual(2);
    expect(find(cells, cells[sci].u, cells[sci].v - 1), say("nothing between the gate and the church")).toBe(-1);
  }
  expect(cells[l.shortcut.cell].edges[l.shortcut.side]).toBe("shortcut");
  const sc = cells[l.shortcut.cell];
  expect(find(cells, sc.u + DU[l.shortcut.side], sc.v + DV[l.shortcut.side]), say("shortcut leaves")).toBe(-1);
}

it("every layout keeps the kit's rules", () => {
  let n = 0;
  for (const seed of SEEDS)
    for (const theme of THEMES)
      for (const tool of [true, false])
        for (const barred of [true, false]) {
          check(layoutArea(seed, theme, { tool, barred }), { tool, barred }, `${seed} ${theme} ${tool} ${barred}`);
          n++;
        }
  expect(n).toBe(501 * 12);
}, 120000);

// the break is the end of the main path: one way in, none on
const doorsOf = (cells, i) => cells[i].edges.filter((e) => e === "open" || e === "locked").length;
it("the break is a dead end in every layout, the fallback included", () => {
  for (const tool of [true, false])
    for (const barred of [true, false]) {
      const l = fixed(tool, barred);
      check(l, { tool, barred }, `fixed ${tool} ${barred}`);
      expect(doorsOf(l.cells, l.main[l.main.length - 1]), `fixed ${tool} ${barred} break`).toBe(1);
    }
  for (const seed of SEEDS)
    for (const theme of THEMES)
      for (const [tool, barred] of [[true, false], [false, true], [true, true], [false, false]]) {
        const l = layoutArea(seed, theme, { tool, barred });
        expect(doorsOf(l.cells, l.main[l.main.length - 1]), `${seed} ${theme} ${tool} ${barred} break`).toBe(1);
      }
}, 120000);

it("the same seed gives the same layout", () => {
  const o = { tool: true, barred: false };
  expect(layoutArea(7, "mill", o)).toEqual(layoutArea(7, "mill", o));
});

it("layouts differ", () => {
  for (const theme of THEMES) {
    const keys = [];
    for (let s = 0; s < 200; s++) keys.push(shapeKey(layoutArea(s, theme, { tool: true, barred: false })));
    expect(new Set(keys).size).toBeGreaterThanOrEqual(40);
    for (let s = 1; s < keys.length; s++) expect(keys[s]).not.toBe(keys[s - 1]);
  }
});

it("a turned or mirrored copy has the same key", () => {
  const sideOf = (du, dv) => (du === 0 ? (dv > 0 ? 0 : 2) : du > 0 ? 1 : 3);
  const turns = [(u, v) => [u, v], (u, v) => [-v, u], (u, v) => [-u, -v], (u, v) => [v, -u]];
  for (let seed = 0; seed < 30; seed++) {
    const l = layoutArea(seed, "well", { tool: true, barred: seed % 2 === 0 });
    const key = shapeKey(l);
    let copies = 0;
    for (const mirror of [false, true])
      for (const turn of turns) {
        const move = (u, v) => turn(mirror ? -u : u, v);
        const map = [0, 1, 2, 3].map((s) => sideOf(...move(DU[s], DV[s])));
        const cells = l.cells.map((c) => {
          const [u, v] = move(c.u, c.v);
          const edges = [];
          for (let s = 0; s < 4; s++) edges[map[s]] = c.edges[s];
          return { ...c, u: u + 7, v: v - 3, edges };
        });
        expect(shapeKey({ ...l, cells })).toBe(key);
        copies++;
      }
    expect(copies).toBe(8);
  }
});
