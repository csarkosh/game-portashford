import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { cellAt, onGround } from "../../../client/src/wood/world/walk.ts";
import { churchFrame, churchPoint } from "../../../client/src/game/redhunt/churchFrame.ts";
import { actionsFor, newProgress } from "../../../client/src/wood/world/progress.ts";
import { edgeLine, siteFrame, sitePoint } from "../../../client/src/game/redhunt/siteFrame.ts";
import { chainMid, nearSexton, viewsOf } from "../../../client/src/game/redhunt/views.ts";

const OLD = ["start", "tower-10", "glade-out", "path-mid", "path-deep", "site-gate", "site-in"];
const NEW = ["gate-mill", "gate-well", "gate-lodge", "pole-near", "mark-near", "shortcut-out", "fence-corner"];
const VIEWS = [...OLD, "church-19", "church-10", "phone-1", "gate-side", ...NEW];
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const T = 60000;

describe("still views", () => {
  for (const seed of [1, 7, 17]) {
    it("seed " + seed + ": eighteen named views on walkable ground with finite yaws", () => {
      const w = makeWorld(seed);
      const views = viewsOf(w);
      expect(views.map((v) => v.name)).toEqual(VIEWS);
      for (const v of views) {
        expect(onGround(w, { x: v.x, z: v.z }, 0.35), v.name).toBe(true);
        expect(Number.isFinite(v.yaw), v.name).toBe(true);
      }
    }, T);

    it("seed " + seed + ": start faces the tower, tower-10 is 10 m out on the line from the start, path-deep is 14 m back along the farthest path, facing the tower's side", () => {
      const w = makeWorld(seed);
      const by = Object.fromEntries(viewsOf(w).map((v) => [v.name, v]));
      expect(by.start.x).toBe(w.start.x);
      expect(by.start.z).toBe(w.start.z);
      const toward = (v) => Math.atan2(w.tower.x - v.x, w.tower.z - v.z);
      expect(Math.cos(by.start.yaw - toward(by.start))).toBeGreaterThan(0.999);
      expect(dist(by["tower-10"], w.tower)).toBeCloseTo(10, 6);
      expect(Math.cos(by["tower-10"].yaw - toward(by["tower-10"]))).toBeGreaterThan(0.999);
      const cross = (by["tower-10"].x - w.tower.x) * (w.start.z - w.tower.z) - (by["tower-10"].z - w.tower.z) * (w.start.x - w.tower.x);
      expect(Math.abs(cross)).toBeLessThan(1e-6);
      // path-deep: 14 m back along the line of the path that holds the walkable point farthest from the tower (that path's midpoint if it is
      // shorter), on the ground and on that line, facing along it toward the tower's side.
      let far = null;
      for (const p of w.paths) p.line.forEach((q, i) => { if (onGround(w, q, 0.35) && (far === null || dist(q, w.tower) > far.d)) far = { d: dist(q, w.tower), path: p, i }; });
      const line = far.path.line;
      const seg = (j) => dist(line[j], line[j + 1]);
      const upto = line.slice(0, far.i).reduce((n, _, j) => n + seg(j), 0); // length of the line before the farthest point
      const whole = line.slice(0, -1).reduce((n, _, j) => n + seg(j), 0);
      const want = upto >= 14 ? upto - 14 : whole / 2;
      let at = null;
      let run = 0;
      for (let j = 0; j + 1 < line.length && at === null; j++) {
        if (run + seg(j) >= want) {
          const f = seg(j) === 0 ? 0 : (want - run) / seg(j);
          at = { x: line[j].x + (line[j + 1].x - line[j].x) * f, z: line[j].z + (line[j + 1].z - line[j].z) * f };
        }
        run += seg(j);
      }
      const deep = by["path-deep"];
      expect(dist(deep, at)).toBeLessThan(1e-6);
      expect(onGround(w, deep, 0.35)).toBe(true);
      expect(Math.sin(deep.yaw) * (deep.x - w.tower.x) + Math.cos(deep.yaw) * (deep.z - w.tower.z)).toBeLessThan(0);
    }, T);

    it("seed " + seed + ": site-gate stands 4 m outside area 0's entrance facing it, site-in is the first cell's centre facing ahead", () => {
      const w = makeWorld(seed);
      const by = Object.fromEntries(viewsOf(w).map((v) => [v.name, v]));
      const a = w.areas[0];
      expect(dist(by["site-gate"], a.origin)).toBeCloseTo(4, 6);
      expect(by["site-gate"].yaw).toBeCloseTo(Math.atan2(a.ahead.x, a.ahead.z), 9);
      expect(by["site-in"].yaw).toBeCloseTo(Math.atan2(a.ahead.x, a.ahead.z), 9);
    }, T);

    it("seed " + seed + ": glade-out and path-mid face away from the church; site-gate is outside every cell, site-in in area 0's first cell; views are repeatable", () => {
      const w = makeWorld(seed);
      const views = viewsOf(w);
      const by = Object.fromEntries(views.map((v) => [v.name, v]));
      for (const name of ["glade-out", "path-mid"]) {
        const v = by[name];
        const dot = Math.sin(v.yaw) * (v.x - w.tower.x) + Math.cos(v.yaw) * (v.z - w.tower.z);
        expect(dot, name).toBeGreaterThan(0);
      }
      expect(cellAt(w, by["site-gate"])).toBeNull();
      const inside = cellAt(w, by["site-in"]);
      expect(inside?.area).toBe(0);
      expect(inside?.cell).toBe(w.areas[0].layout.main[0]);
      expect(viewsOf(w)).toEqual(views);
    }, T);
  }
});

describe("the church views", () => {
  const face = (v, to) => Math.cos(v.yaw - Math.atan2(to.x - v.x, to.z - v.z));
  /** `want` is where a view is asked; it stands there, or on the line to the tower a whole number of 0.5 m steps nearer. */
  const nearAsked = (v, want, tower) => {
    const d = dist(want, tower);
    const k = dist(v, want) / 0.5;
    expect(Math.abs(k - Math.round(k)), v.name + " steps").toBeLessThan(1e-6);
    if (k > 0.5) expect(Math.abs((v.x - want.x) * (tower.z - want.z) - (v.z - want.z) * (tower.x - want.x)) / d, v.name + " line").toBeLessThan(1e-6);
  };
  for (const seed of [1, 7, 13, 17, 29, 48]) {
    it("seed " + seed + ": church-19, church-10, phone-1 and gate-side stand where asked, facing the tower; church-19 and gate-side on ground", () => {
      const w = makeWorld(seed);
      const by = Object.fromEntries(viewsOf(w).map((v) => [v.name, v]));
      const f = churchFrame(w);
      expect(onGround(w, by["church-19"], 0.35)).toBe(true);
      expect(onGround(w, by["gate-side"], 0.35)).toBe(true);
      for (const n of ["church-19", "church-10", "phone-1", "gate-side"]) expect(face(by[n], w.tower), n).toBeGreaterThan(0.999999);
      nearAsked(by["church-19"], churchPoint(f, 0, 19), w.tower);
      nearAsked(by["church-10"], churchPoint(f, 0, 10), w.tower);
      const phone = actionsFor(w, newProgress()).find((a) => a.kind === "phone").at;
      expect(by["phone-1"].x).toBe(phone.x);
      expect(by["phone-1"].z).toBe(phone.z);
      // gate-side: 6 m outside gate 1 on the tower-to-gate line, then 3 m to its left (a viewer facing the tower, +x right when facing +z).
      const g = w.gates[1].at;
      const D = dist(g, w.tower);
      const ux = (g.x - w.tower.x) / D;
      const uz = (g.z - w.tower.z) / D;
      nearAsked(by["gate-side"], { x: g.x + ux * 6 + uz * 3, z: g.z + uz * 6 - ux * 3 }, w.tower);
    }, T);
  }
  it("the old views are unchanged on seed 17", () => {
    const old = [{"name":"start","x":0,"z":-75,"yaw":0},{"name":"tower-10","x":0,"z":-10,"yaw":0},{"name":"glade-out","x":0,"z":12,"yaw":0},{"name":"path-mid","x":19.297983360055333,"z":74.29072096644391,"yaw":-0.5043785777719584},{"name":"path-deep","x":79.86312236058737,"z":-62,"yaw":4.71238898038469},{"name":"site-gate","x":42.47786099252497,"z":102.55062810875283,"yaw":0.3926990816987242},{"name":"site-in","x":45.15664501908059,"z":109.01778483633184,"yaw":0.3926990816987242}];
    expect(viewsOf(makeWorld(17)).slice(0, 7)).toEqual(old);
    const all = [{"name":"start","x":0,"z":-75,"yaw":0},{"name":"tower-10","x":0,"z":-10,"yaw":0},{"name":"glade-out","x":0,"z":12,"yaw":0},{"name":"path-mid","x":19.297983360055333,"z":74.29072096644391,"yaw":-0.5043785777719584},{"name":"path-deep","x":79.86312236058737,"z":-62,"yaw":4.71238898038469},{"name":"site-gate","x":42.47786099252497,"z":102.55062810875283,"yaw":0.3926990816987242},{"name":"site-in","x":45.15664501908059,"z":109.01778483633184,"yaw":0.3926990816987242},{"name":"church-19","x":0,"z":19,"yaw":3.141592653589793},{"name":"church-10","x":0,"z":10,"yaw":3.141592653589793},{"name":"phone-1","x":0,"z":1.5,"yaw":3.141592653589793},{"name":"gate-side","x":10.606601717798213,"z":-14.849242404917497,"yaw":-0.6202494859828215}];
    expect(viewsOf(makeWorld(17)).slice(0, 11)).toEqual(all);
  }, T);
});

describe("the views of the way to a site", () => {
  const yawOf = (v, to) => Math.cos(v.yaw - Math.atan2(to.x - v.x, to.z - v.z));
  /** `want` is where a view is asked; it stands there, or on the line toward `anchor` a whole number of 0.5 m steps nearer. */
  const nearAsked = (v, want, anchor) => {
    const k = dist(v, want) / 0.5;
    expect(Math.abs(k - Math.round(k)), v.name + " steps").toBeLessThan(1e-6);
    if (k > 0.5) expect(Math.abs((v.x - want.x) * (anchor.z - want.z) - (v.z - want.z) * (anchor.x - want.x)) / dist(want, anchor), v.name + " line").toBeLessThan(1e-6);
  };
  for (const seed of [1, 7, 13, 17, 29, 48]) {
    it("seed " + seed + ": the seven new views stand on ground, repeatably, and face what they are for", () => {
      const w = makeWorld(seed);
      const views = viewsOf(w);
      const by = Object.fromEntries(views.map((v) => [v.name, v]));
      for (const n of NEW) {
        expect(by[n], n).toBeDefined();
        expect(onGround(w, by[n], 0.35), n).toBe(true);
        expect(Number.isFinite(by[n].yaw), n).toBe(true);
      }
      expect(viewsOf(w)).toEqual(views);
      // The gates: 4 m outside each area's entrance on its ahead line, facing it.
      ["mill", "well", "lodge"].forEach((t, i) => {
        const a = w.areas[i];
        const v = by["gate-" + t];
        nearAsked(v, { x: a.origin.x - a.ahead.x * 4, z: a.origin.z - a.ahead.z * 4 }, a.origin);
        expect(yawOf(v, a.origin), v.name).toBeGreaterThan(0.999999);
        expect(v.yaw).toBeCloseTo(Math.atan2(a.ahead.x, a.ahead.z), 9);
      });
      // The pole: faces run 0's pole of index 2, on the main path's centre line.
      expect(yawOf(by["pole-near"], w.poles[0][2]), "pole-near").toBeGreaterThan(0.999);
      expect(dist(by["pole-near"], w.poles[0][2])).toBeLessThan(40);
      // The mark: 3 m from path 0's first mark (or moved toward the path's centre in 0.5 m steps), facing it.
      const m = w.marks.find((q) => q.path === 0) ?? w.marks[0];
      expect(yawOf(by["mark-near"], m.at), "mark-near").toBeGreaterThan(0.999999);
      expect(dist(by["mark-near"], m.at)).toBeLessThan(3.01);
      // The shortcut: 5 m outside area 0's shortcut gate, facing it.
      const a0 = w.areas[0];
      const sc = a0.layout.shortcut;
      const e = edgeLine(a0, sc.cell, sc.side);
      const mid = { x: (e.a.x + e.b.x) / 2, z: (e.a.z + e.b.z) / 2 };
      nearAsked(by["shortcut-out"], { x: mid.x + e.out.x * 5, z: mid.z + e.out.z * 5 }, mid);
      expect(yawOf(by["shortcut-out"], mid), "shortcut-out").toBeGreaterThan(0.999999);
      // The corner: the farthest corner of area 0's outline from the tower; the view stands inside the site, 2 to 5 m from it, with the corner in front of it.
      const c = by["fence-corner"];
      const corners = [];
      for (const cell of a0.layout.cells) for (const du of [-0.5, 0.5]) for (const dv of [0, 1]) corners.push(sitePoint(siteFrame(a0), (cell.u + du) * a0.cell, (cell.v + dv) * a0.cell));
      const far = corners.reduce((b, q) => (dist(q, w.tower) > dist(b, w.tower) ? q : b));
      expect(onGround(w, c, 0.29), "fence-corner on ground").toBe(true);
      expect(cellAt(w, c)?.area, "fence-corner inside area 0").toBe(0);
      expect(dist(c, far), "fence-corner distance").toBeGreaterThanOrEqual(2 - 1e-9);
      expect(dist(c, far)).toBeLessThanOrEqual(5 + 1e-9);
      expect(Math.sin(c.yaw) * (far.x - c.x) / dist(c, far) + Math.cos(c.yaw) * (far.z - c.z) / dist(c, far), "the corner is in front of fence-corner").toBeGreaterThan(0.99);
    }, T);
  }
});

describe("the midpoint view of a hand-made chain", () => {
  const tower = { x: 0, z: 0 };
  const facing = (m) => ({ x: Math.sin(m.yaw), z: Math.cos(m.yaw) });
  it("with a repeated point: the midpoint of the line, facing along the segment, away from the tower", () => {
    const m = chainMid(tower, [{ x: 10, z: 0 }, { x: 10, z: 0 }, { x: 20, z: 0 }, { x: 20, z: 0 }, { x: 30, z: 0 }]);
    expect(m.x).toBeCloseTo(20, 9);
    expect(m.z).toBeCloseTo(0, 9);
    expect(facing(m).x).toBeCloseTo(1, 9);
    expect(facing(m).z).toBeCloseTo(0, 9);
  });
  it("on a line that runs toward the tower and then away: faces along the segment it is on, not a point two back", () => {
    const m = chainMid(tower, [{ x: 30, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 30 }]);
    expect(m.x).toBeCloseTo(10, 9);
    expect(m.z).toBeCloseTo(5, 9);
    expect(facing(m).x).toBeCloseTo(0, 9);
    expect(facing(m).z).toBeCloseTo(1, 9);
    expect(facing(m).x * m.x + facing(m).z * m.z).toBeGreaterThan(0);
  });
});

describe("sexton-near", () => {
  it("stands the walker 4 m from the Sexton, on ground, facing it, toward where the walker was", () => {
    const w = makeWorld(17);
    const mid = viewsOf(w).find((v) => v.name === "path-mid");
    const sexton = { x: mid.x + 3, z: mid.z + 3 };
    const v = nearSexton(w, sexton, mid);
    expect(v.name).toBe("sexton-near");
    expect(dist(v, sexton)).toBeCloseTo(4, 6);
    expect(onGround(w, { x: v.x, z: v.z }, 0.35)).toBe(true);
    expect(Math.cos(v.yaw - Math.atan2(sexton.x - v.x, sexton.z - v.z))).toBeGreaterThan(0.999);
  }, T);
});

describe("the picture names", () => {
  const py = spawnSync("python3", ["-I", "tools/redhunt/stills.py", "--names"], { encoding: "utf8", cwd: new URL("../../../", import.meta.url).pathname });
  const listed = py.status === 0 ? py.stdout.split("\n").filter((n) => n !== "") : null;
  it.skipIf(listed === null)("the views viewsOf returns and the two hunt pictures are exactly the names stills.py lists", () => {
    const names = [...viewsOf(makeWorld(17)).map((v) => v.name), "hunt-start", "hunt-8s", "sexton-near"];
    expect(names).toEqual(listed);
  });
  if (listed === null) it("python3 with Pillow is not available here: the names check is skipped", () => undefined);
});
