import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { plinths } from "../../../client/src/wood/world/church.ts";
import { BELFRY_POST } from "../../../client/src/game/redhunt/church.ts";
import { POLE_R } from "../../../client/src/wood/world/walk.ts";
import { GROUND_Y } from "../../../client/src/game/redhunt/redWorld.ts";
import { EYE_CLEAR, gap, standsNear } from "../../../client/src/game/redhunt/clearance.ts";
import { lampsOf, lanternPoles } from "../../../client/src/game/redhunt/lamps.ts";
import { cellAt } from "../../../client/src/wood/world/walk.ts";
import { POLE, armAxis, attachPoints, lanternAt, lineGeometry, poleFootprints, runsOf, spanPoints } from "../../../client/src/game/redhunt/line.ts";
import { EMBER_RISE, PLATE, POLE_LANTERN } from "../../../client/src/game/redhunt/lantern.ts";

const SEEDS = [1, 7, 13, 17, 29, 48];
const T = 120000;
const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};
const geos = new Map();
const geoOf = (seed, tier) => {
  const key = seed + tier;
  if (!geos.has(key)) geos.set(key, lineGeometry(worldOf(seed), tier));
  return geos.get(key);
};
/** Where a run's tail hangs from: the last pole's insulator on the arm's other side from its lantern (`last` the attach point on the arm's own side). */
const tailTop = (w, run, last) => {
  const p = runsOf(w)[run].poles.at(-1), ax = armAxis(p.dir);
  return [last[0] - ax.x * p.side, last[1], last[2] - ax.z * p.side];
};
const verts = (g) => g.positions.length / 3;
const BUDGET = { high: 45000, low: 20000 };

describe("the lantern poles: arm, insulator and cable", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": each lantern's lens is on its arm's end, the insulator is on the arm's side, and in a site the broken cable hangs on the other side", () => {
      const w = worldOf(seed), g = geoOf(seed, "high"), lamps = lampsOf(w), att = attachPoints(w);
      const p = g.poles.positions, bad = [];
      lanternPoles(w).forEach(({ run, pole }, n) => {
        const r = runsOf(w)[run], q = r.poles[pole], l = lamps[4 + n], ax = armAxis(q.dir), tag = run + "/" + pole;
        const armY = GROUND_Y + 3.25;
        let arm = false;
        for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 1] - armY) < 0.01 && Math.hypot(p[i] - l.x, p[i + 2] - l.z) <= 0.03) { arm = true; break; }
        if (!arm) bad.push("no arm end at the lens " + tag);
        const a = att[run][pole + 1];
        if ((a[0] - q.at.x) * ax.x * q.side + (a[2] - q.at.z) * ax.z * q.side <= 0) bad.push("insulator off the arm's side " + tag);
        if (cellAt(w, q.at) !== null) {
          if (q.drop !== -q.side) bad.push("drop on the arm's side " + tag);
          // The drawn cable: the second-to-last pole's broken cable hangs down its side (the run's last two poles are in a site on some seeds).
          if (pole === r.poles.length - 2) {
            const b = g.last[run].broken.positions;
            let sum = 0, count = 0;
            for (let i = 0; i < b.length; i += 3) {
              const h = b[i + 1] - GROUND_Y;
              if (h > 0.5 && h < 4.5 && Math.hypot(b[i] - q.at.x, b[i + 2] - q.at.z) < 0.4) { sum += (b[i] - q.at.x) * ax.x + (b[i + 2] - q.at.z) * ax.z; count++; }
            }
            if (count === 0 || Math.sign(sum) !== q.drop) bad.push("drawn cable on the wrong side " + tag);
          }
        }
      });
      expect(bad).toEqual([]);
    }, T);
  }
  it("the side of every in-site pole of seed 17 is pinned: the side of its arm that faces the site's cells", () => {
    const w = worldOf(17), sides = [];
    runsOf(w).forEach((r, run) => r.poles.forEach((p, k) => { if (cellAt(w, p.at) !== null) sides.push(run + "/" + k + ":" + p.side); }));
    expect(sides).toEqual(["0/9:1", "0/10:-1", "0/11:-1", "0/12:-1", "1/11:-1", "1/12:-1", "1/13:-1", "1/14:-1", "2/6:1", "2/7:-1", "2/8:-1", "2/9:-1"]);
  }, T);
  it("where the site's centre lies on the arm's own line the pole keeps the side the pole before it had (seed 3 has such a pole)", () => {
    const w = worldOf(3), hits = [];
    runsOf(w).forEach((r, run) => r.poles.forEach((p, k) => {
      const c = cellAt(w, p.at);
      if (c === null || k === 0) return;
      const a = w.areas[c.area];
      let x = 0, z = 0;
      for (const cell of a.layout.cells) {
        x += a.origin.x + a.right.x * a.cell * cell.u + a.ahead.x * a.cell * (cell.v + 0.5);
        z += a.origin.z + a.right.z * a.cell * cell.u + a.ahead.z * a.cell * (cell.v + 0.5);
      }
      const n = a.layout.cells.length, ax = armAxis(p.dir);
      if (Math.abs((x / n - p.at.x) * ax.x + (z / n - p.at.z) * ax.z) < 1e-9) hits.push(p.side === r.poles[k - 1].side ? "ok" : "differs " + run + "/" + k);
    }));
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.filter((h) => h !== "ok")).toEqual([]);
  }, T);
});

describe("the runs", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": every pole is in exactly one run, in the rules' order, with a unit direction and an anchor on a belfry post of its own (within 0.45 m of the post's axis, above 4 m)", () => {
      const w = worldOf(seed);
      const runs = runsOf(w);
      expect(runs.length).toBe(3);
      const order = [];
      const wrong = [];
      const posts = plinths(w);
      const used = new Set();
      runs.forEach((run, i) => {
        if (run.area !== i) wrong.push("area " + run.area + " != " + i);
        for (const p of run.poles) order.push(p.at);
        if (run.poles.length !== w.poles[i].length) wrong.push("run " + i + " has " + run.poles.length + " poles of " + w.poles[i].length);
        run.poles.forEach((p, k) => {
          if (p.at !== w.poles[i][k] && (p.at.x !== w.poles[i][k].x || p.at.z !== w.poles[i][k].z)) wrong.push("pole " + i + "/" + k + " moved");
          if (Math.abs(Math.hypot(p.dir.x, p.dir.z) - 1) > 1e-9) wrong.push("dir " + i + "/" + k + " not unit");
          const other = run.poles.length === 1 ? null : k + 1 < run.poles.length ? run.poles[k + 1].at : run.poles[k - 1].at;
          if (other !== null) {
            const sign = k + 1 < run.poles.length ? 1 : -1;
            const dx = (other.x - p.at.x) * sign, dz = (other.z - p.at.z) * sign;
            const l = Math.hypot(dx, dz);
            if (Math.abs(dx / l - p.dir.x) > 1e-9 || Math.abs(dz / l - p.dir.z) > 1e-9) wrong.push("dir " + i + "/" + k + " not along the line");
          }
        });
        if (!(run.anchor.y > 4)) wrong.push("anchor height " + i + " " + run.anchor.y); // the posts' tops are at 6.95, the bracket 0.75 under, the wire 0.12 over it
        let post = -1;
        posts.forEach((q, n) => { if (Math.hypot(run.anchor.at.x - q.x, run.anchor.at.z - q.z) <= 0.45) post = n; });
        if (post < 0) wrong.push("anchor " + i + " is not on a post");
        if (used.has(post)) wrong.push("post " + post + " shared");
        used.add(post);
      });
      expect(order).toEqual(w.poles.flat());
      expect(wrong).toEqual([]);
    }, T);
  }
});

describe("spanPoints", () => {
  const a = [3, 5.8, -4], b = [17, 5.9, 9];
  it("passes through both ends, has n + 1 points and bottoms out the stated dip below the lower end", () => {
    const n = 400;
    const p = spanPoints(a, b, n);
    expect(p.length).toBe((n + 1) * 3);
    expect(Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2])).toBeLessThan(1e-6);
    expect(Math.hypot(p[n * 3] - b[0], p[n * 3 + 1] - b[1], p[n * 3 + 2] - b[2])).toBeLessThan(1e-6);
    let low = Infinity;
    for (let i = 0; i <= n; i++) low = Math.min(low, p[i * 3 + 1]);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const dip = Math.max(0.3, 0.03 * length);
    expect(Math.abs(low - (a[1] - dip))).toBeLessThan(1e-3);
    expect(low).toBeGreaterThanOrEqual(a[1] - dip - 1e-6);
  });
  it("keeps a short span's dip at 0.3", () => {
    const p = spanPoints([0, 5, 0], [6, 5, 0], 200);
    let low = Infinity;
    for (let i = 0; i <= 200; i++) low = Math.min(low, p[i * 3 + 1]);
    expect(Math.abs(low - 4.7)).toBeLessThan(1e-3);
  });
  it("runs straight in plan", () => {
    const p = spanPoints(a, b, 20);
    let off = 0;
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      off = Math.max(off, Math.hypot(p[i * 3] - (a[0] + (b[0] - a[0]) * t), p[i * 3 + 2] - (a[2] + (b[2] - a[2]) * t)));
    }
    expect(off).toBeLessThan(1e-5);
  });
});

describe("the cable", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": no span of any run is lower than 2.6 m above the ground, and the first clears the church gate (3.4 m where it crosses the wall's ring)", () => {
      const w = worldOf(seed);
      const low = [], ring = [];
      attachPoints(w).forEach((pts, i) => {
        for (let k = 0; k + 1 < pts.length; k++) {
          const s = spanPoints(pts[k], pts[k + 1], 60);
          for (let j = 0; j <= 60; j++) {
            const y = s[j * 3 + 1] - GROUND_Y;
            if (y < 2.6) low.push("run " + i + " span " + k + " at " + y);
            if (k === 0 && Math.abs(Math.hypot(s[j * 3] - w.tower.x, s[j * 3 + 2] - w.tower.z) - w.wall) < 0.5 && y < 3.4) ring.push("run " + i + " " + y);
            if (k === 0 && Math.hypot(s[j * 3] - w.tower.x, s[j * 3 + 2] - w.tower.z) < 0.6) ring.push("run " + i + " passes the bell's axis");
          }
        }
      });
      expect(low).toEqual([]);
      expect(ring).toEqual([]);
    }, T);

    it("seed " + seed + ": the cross-arm is perpendicular to the line to 1e-9 and the cable hangs from its insulator", () => {
      const w = worldOf(seed);
      const bad = [];
      runsOf(w).forEach((run, i) => {
        const att = attachPoints(w)[i];
        if (att.length !== run.poles.length + 1) bad.push("attach count " + i);
        run.poles.forEach((p, k) => {
          const ax = armAxis(p.dir);
          if (Math.abs(ax.x * p.dir.x + ax.z * p.dir.z) > 1e-9 || Math.abs(Math.hypot(ax.x, ax.z) - 1) > 1e-9) bad.push("arm " + i + "/" + k);
          const a = att[k + 1];
          // 0.5 m from the pole's axis along the arm, at the wire's height (the lean moves it a little).
          const along = (a[0] - p.at.x) * ax.x + (a[2] - p.at.z) * ax.z;
          const front = (a[0] - p.at.x) * p.dir.x + (a[2] - p.at.z) * p.dir.z;
          if (Math.abs(Math.abs(along) - 0.5) > 0.16 || Math.abs(front) > 0.16 || Math.abs(a[1] - GROUND_Y - POLE.wire.y) > 1e-9) bad.push("attach " + i + "/" + k);
        });
      });
      expect(bad).toEqual([]);
    }, T);
  }
});

describe("the geometry", () => {
  it("every array is consistent and finite, on both tiers", () => {
    const bad = [];
    for (const tier of ["high", "low"]) {
      const g = geoOf(17, tier);
      const pieces = [["poles", g.poles], ["cable", g.cable]];
      g.last.forEach((l, i) => pieces.push(["broken" + i, l.broken], ["joined" + i, l.joined]));
      for (const [name, a] of pieces) {
        const n = verts(a);
        for (const [arr, len] of [[a.normals, n * 3], [a.colors, n * 4], [a.uvs, n * 2], [a.surface, n * 12]]) if (arr.length !== len) bad.push(tier + name + " length " + arr.length + " != " + len);
        let indexed = true;
        for (const i of a.indices) if (!(i < n)) indexed = false;
        if (!indexed) bad.push(tier + name + " index out of range");
        if (a.indices.length % 3 !== 0) bad.push(tier + name + " indices not triangles");
        for (const [label, arr] of [["positions", a.positions], ["normals", a.normals], ["colors", a.colors], ["uvs", a.uvs], ["surface", a.surface]]) {
          let finite = true;
          for (const v of arr) if (!Number.isFinite(v)) { finite = false; break; }
          if (!finite) bad.push(tier + name + " " + label + " not finite");
        }
        if (n === 0) bad.push(tier + name + " empty");
      }
    }
    expect(bad).toEqual([]);
  }, T);

  for (const tier of ["high", "low"]) {
    it(tier + ": the whole line is within its vertex budget, and Low is lighter", () => {
      const counts = SEEDS.map((seed) => {
        const g = geoOf(seed, tier);
        let n = verts(g.poles) + verts(g.cable);
        for (const l of g.last) n += Math.max(verts(l.broken), verts(l.joined));
        return n;
      });
      expect(Math.max(...counts)).toBeLessThanOrEqual(BUDGET[tier]);
      expect(Math.min(...counts)).toBeGreaterThan(1000);
    }, T);
  }
  it("Low has fewer vertices than High", () => {
    expect(verts(geoOf(17, "low").poles)).toBeLessThan(verts(geoOf(17, "high").poles));
    expect(verts(geoOf(17, "low").cable)).toBeLessThan(verts(geoOf(17, "high").cable));
  }, T);

  for (const tier of ["high", "low"]) {
    it(tier + ": each lantern pole carries a cage's two plates and rods round its lamp, in the poles' own mesh", () => {
      const w = worldOf(17), g = geoOf(17, tier), p = g.poles.positions;
      const lamps = lampsOf(w).filter((l) => l.kind === "pole");
      expect(lamps.length).toBeGreaterThan(10);
      const missing = [];
      for (const l of lamps) {
        // Vertices of the lower plate (0.052 under its centre at the ember - 0.186 + 0.026 ...), the upper plate and the arm's hanger, all within the plate's reach of the ember's axis.
        const has = (y, tol) => { for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 1] - y) < tol && Math.hypot(p[i] - l.x, p[i + 2] - l.z) < 0.25) return true; return false; };
        if (!has(l.y - 0.186 + 0.026, 0.03)) missing.push("lower plate");
        if (!has(l.y - 0.186 + 0.026 + 0.33, 0.03)) missing.push("upper plate");
        if (!has(GROUND_Y + 3.25, 0.03)) missing.push("arm");
      }
      expect(missing).toEqual([]);
    }, T);
  }

  it("is the same on two builds of a seed", () => {
    const a = lineGeometry(worldOf(7), "high"), b = lineGeometry(worldOf(7), "high");
    expect(Array.from(a.poles.positions)).toEqual(Array.from(b.poles.positions));
    expect(Array.from(a.last[1].broken.positions)).toEqual(Array.from(b.last[1].broken.positions));
  }, T);

  for (const seed of SEEDS) {
    it("seed " + seed + ": the cable (all but the last spans) and the joined spans stay 2.5 m above the ground; the poles stand on it and reach 6.2 m", () => {
      const g = geoOf(seed, "high");
      let lowest = Infinity;
      for (let i = 1; i < g.cable.positions.length; i += 3) lowest = Math.min(lowest, g.cable.positions[i]);
      for (const l of g.last) for (let i = 1; i < l.joined.positions.length; i += 3) lowest = Math.min(lowest, l.joined.positions[i]);
      expect(lowest - GROUND_Y).toBeGreaterThan(2.5);
      let foot = Infinity, top = -Infinity;
      const w = worldOf(seed);
      for (let i = 1; i < g.poles.positions.length; i += 3) {
        // the belfry's brackets are in this mesh too: they are not poles
        if (Math.hypot(g.poles.positions[i - 1] - w.tower.x, g.poles.positions[i + 1] - w.tower.z) < 4) continue;
        foot = Math.min(foot, g.poles.positions[i]);
        top = Math.max(top, g.poles.positions[i]);
      }
      expect(Math.abs(foot - GROUND_Y)).toBeLessThan(0.01);
      expect(top - GROUND_Y).toBeGreaterThan(POLE.height - 0.01);
      expect(top - GROUND_Y).toBeLessThan(POLE.height + 0.15);
    }, T);

    it("seed " + seed + ": the broken last span hangs down the second-to-last pole (nothing low off its axis) and leaves a 2 to 3 m tail from the last pole no lower than 2.8 m", () => {
      const w = worldOf(seed);
      const g = geoOf(seed, "high");
      const bad = [];
      attachPoints(w).forEach((pts, i) => {
        if (w.poles[i].length < 2) { bad.push("run " + i + " has under two poles"); return; }
        const e = tailTop(w, i, pts[pts.length - 1]);
        const axis = w.poles[i][w.poles[i].length - 2];
        const pos = g.last[i].broken.positions;
        let coil = 0, widest = 0, tail = Infinity;
        for (let v = 0; v < pos.length / 3; v++) {
          const h = pos[v * 3 + 1] - GROUND_Y;
          const off = Math.hypot(pos[v * 3] - axis.x, pos[v * 3 + 2] - axis.z);
          if (h < 2.6 && off > 0.32) bad.push("run " + i + " low vertex " + off + " off the pole at " + h);
          if (h <= 0.15) { coil++; widest = Math.max(widest, off); }
          if (Math.hypot(pos[v * 3] - e[0], pos[v * 3 + 2] - e[2]) < 0.05) tail = Math.min(tail, pos[v * 3 + 1]);
        }
        if (coil < 20) bad.push("run " + i + " has no coil at the foot (" + coil + ")");
        if (widest > 0.32) bad.push("run " + i + " coil reaches " + widest);
        const drop = e[1] - tail;
        if (!(drop >= 1.95 && drop <= 3.05)) bad.push("run " + i + " tail " + drop);
        if (!(tail - GROUND_Y >= 2.8)) bad.push("run " + i + " tail ends at " + (tail - GROUND_Y));
        // the joined span is the full parabola from the same two ends
        const s = pts[pts.length - 2];
        const j = g.last[i].joined.positions;
        let nearS = Infinity, nearE = Infinity;
        for (let v = 0; v < j.length / 3; v++) {
          nearS = Math.min(nearS, Math.hypot(j[v * 3] - s[0], j[v * 3 + 1] - s[1], j[v * 3 + 2] - s[2]));
          nearE = Math.min(nearE, Math.hypot(j[v * 3] - pts[pts.length - 1][0], j[v * 3 + 1] - pts[pts.length - 1][1], j[v * 3 + 2] - pts[pts.length - 1][2]));
        }
        if (nearS > 0.03 || nearE > 0.03) bad.push("joined run " + i + " misses an end");
      });
      expect(bad).toEqual([]);
    }, T);
  }
});

describe("the poles' footprints and the eye's clearance", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": the footprints are the rules' pole solids, and no walker's centre comes within the eye's clearance of the drawn pole below 2.8 m", () => {
      const w = worldOf(seed);
      const feet = poleFootprints(w);
      const poles = w.poles.flat();
      expect(feet.length).toBe(poles.length);
      const off = [];
      feet.forEach((f, k) => {
        if (f.kind !== "disc" || Math.abs(f.r - POLE_R) > 1e-9 || Math.abs(f.centre.x - poles[k].x) > 1e-9 || Math.abs(f.centre.z - poles[k].z) > 1e-9) off.push(k);
      });
      expect(off).toEqual([]);
      const g = geoOf(seed, "high");
      const bad = [];
      const pos = g.poles.positions;
      // Six poles round the world: every sixth.
      const step = Math.max(1, Math.floor(poles.length / 6));
      for (let k = 0; k < poles.length && k < step * 6; k += step) {
        const stands = standsNear(w, poles[k], 1.2, 0.1);
        if (stands.length === 0) bad.push("no stands near pole " + k);
        for (const s of stands) {
          if (gap(feet[k], s) < EYE_CLEAR) bad.push("footprint " + k);
          // every drawn vertex of this pole low enough for a head to meet it
          for (let v = 0; v < pos.length / 3; v++) {
            if (pos[v * 3 + 1] - GROUND_Y > 2.8) continue;
            if (Math.hypot(pos[v * 3] - poles[k].x, pos[v * 3 + 2] - poles[k].z) > 1.2) continue;
            if (Math.hypot(pos[v * 3] - s.x, pos[v * 3 + 2] - s.z) < EYE_CLEAR) {
              bad.push("pole " + k + " vertex within " + EYE_CLEAR);
              break;
            }
          }
          if (bad.length > 5) break;
        }
        if (bad.length > 5) break;
      }
      expect(bad).toEqual([]);
    }, T);
  }
});

describe("the belfry anchors", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": each run hangs from the nearest untaken post to its gate, on an iron arm toward the gate, just under the eave", () => {
      const w = worldOf(seed);
      const posts = plinths(w);
      const runs = runsOf(w);
      const geo = geoOf(seed, "high").poles.positions;
      const taken = new Set();
      const bad = [];
      // the height the code derives: the arm 0.75 under the post's top, the wire riding the poles' 0.12 over an arm
      const expected = BELFRY_POST.top - 0.75 + (POLE.wire.y - POLE.arm.y);
      runs.forEach((run, i) => {
        const g = w.gates[i].at;
        let want = -1;
        posts.forEach((q, n) => {
          if (!taken.has(n) && (want < 0 || Math.hypot(q.x - g.x, q.z - g.z) < Math.hypot(posts[want].x - g.x, posts[want].z - g.z))) want = n;
        });
        taken.add(want);
        const q = posts[want];
        if (Math.abs(run.anchor.y - expected) > 0.2) bad.push("run " + i + " anchor height " + run.anchor.y);
        const out = { x: run.anchor.at.x - q.x, z: run.anchor.at.z - q.z };
        const ol = Math.hypot(out.x, out.z);
        const gl = Math.hypot(g.x - q.x, g.z - q.z);
        if (Math.abs(ol - 0.4) > 1e-9) bad.push("run " + i + " arm length " + ol);
        if ((out.x * (g.x - q.x) + out.z * (g.z - q.z)) / (ol * gl) <= 0.99) bad.push("run " + i + " anchor is not toward its gate, or is on the wrong post (nearest untaken is " + want + ")");
        // the bracket's rod: vertices within 0.06 of the segment from the post's axis to the anchor, at the arm's height (the anchor's less the wire's rise over an arm)
        const y = GROUND_Y + run.anchor.y - (POLE.wire.y - POLE.arm.y);
        let near = 0;
        for (let v = 0; v < geo.length; v += 3) {
          const px = geo[v] - q.x, pz = geo[v + 2] - q.z, py = geo[v + 1] - y;
          const t = Math.min(1, Math.max(0, (px * out.x + pz * out.z) / (ol * ol)));
          if (Math.hypot(px - out.x * t, pz - out.z * t, py) <= 0.06) near++;
        }
        if (near < 16) bad.push("run " + i + " bracket has " + near + " vertices");
      });
      expect(bad).toEqual([]);
    }, T);
  }
});

describe("runs off the happy path", () => {
  const w = worldOf(17);
  const withPoles = (poles) => ({ ...w, poles });
  it("a run of one pole joins the anchor to the pole, and while unmended hangs from the belfry no lower than 2.8 m, the tail from the pole", () => {
    const one = withPoles([[w.poles[0][0]], w.poles[1], w.poles[2]]);
    const g = lineGeometry(one, "high");
    const pts = attachPoints(one)[0];
    expect(pts.length).toBe(2);
    const bad = [];
    const j = g.last[0].joined.positions;
    let nearA = Infinity, nearP = Infinity;
    for (let v = 0; v < j.length; v += 3) {
      nearA = Math.min(nearA, Math.hypot(j[v] - pts[0][0], j[v + 1] - pts[0][1], j[v + 2] - pts[0][2]));
      nearP = Math.min(nearP, Math.hypot(j[v] - pts[1][0], j[v + 1] - pts[1][1], j[v + 2] - pts[1][2]));
    }
    if (nearA > 0.03 || nearP > 0.03) bad.push("joined misses an end");
    const b = g.last[0].broken.positions;
    let low = Infinity, hangs = 0;
    for (let v = 0; v < b.length; v += 3) {
      low = Math.min(low, b[v + 1] - GROUND_Y);
      if (Math.hypot(b[v] - pts[0][0], b[v + 2] - pts[0][2]) < 0.05 && b[v + 1] < pts[0][1] - 1) hangs++;
    }
    if (!(low >= 2.8)) bad.push("broken reaches " + low);
    if (hangs < 8) bad.push("nothing hangs from the anchor (" + hangs + ")");
    expect(bad).toEqual([]);
  }, T);
  it("a run of no poles draws nothing and leaves the other runs as they were", () => {
    const none = withPoles([[], w.poles[1], w.poles[2]]);
    const a = lineGeometry(none, "high"), b = geoOf(17, "high");
    expect(a.last[0].broken.positions.length + a.last[0].joined.positions.length).toBe(0);
    for (const i of [1, 2]) {
      expect(Array.from(a.last[i].broken.positions)).toEqual(Array.from(b.last[i].broken.positions));
      expect(Array.from(a.last[i].joined.positions)).toEqual(Array.from(b.last[i].joined.positions));
      expect(attachPoints(none)[i]).toEqual(attachPoints(w)[i]);
    }
    expect(a.poles.positions.length).toBeLessThan(b.poles.positions.length);
  }, T);
  it("more runs with poles than belfry posts throws, naming the seed and the counts", () => {
    const many = withPoles([...w.poles, w.poles[0], w.poles[1]]);
    expect(() => lineGeometry(many, "high")).toThrow(/seed 17.*5 runs.*4 belfry posts/);
  });
});

/** A box in the world: its centre, its three unit axes and its half sizes; whether `p` is inside it padded by `pad`. */
const inBox = (b, p, pad) => {
  const d = [p[0] - b.c[0], p[1] - b.c[1], p[2] - b.c[2]];
  return b.axes.every((a, i) => Math.abs(d[0] * a[0] + d[1] * a[1] + d[2] * a[2]) <= b.half[i] + pad);
};

/**
 * The poles whose cross-arm a span's cable passes through: where a run turns a corner the arm is square to the outgoing line only, so the incoming span reaches the pole along the arm and crosses its timber on
 * the way to the insulator. Pinned as it stands (found while testing the tail; not changed here: it is a question of how a corner pole is drawn, for the project's ruling), by seed, as "run/pole".
 */
const CORNER_POLES = { 17: ["0/3", "0/6", "2/7"], 29: ["1/6"], 48: ["0/5"] };

describe("the cable clears every pole's own timber and lantern", () => {
  /** Each pole's cross-arm, and each lantern's cage and iron arm, as boxes (the arm's box runs from the pole's axis to the cage's centre). */
  const boxesOf = (w) => {
    const out = [], insulators = [];
    runsOf(w).forEach((r, run) => r.poles.forEach((p, k) => {
      const ax = armAxis(p.dir);
      const lean = (h) => [p.at.x + p.lean.x * h, GROUND_Y + h, p.at.z + p.lean.z * h];
      out.push({ name: "cross-arm " + run + "/" + k, c: lean(POLE.arm.y), axes: [[ax.x, 0, ax.z], [0, 1, 0], [p.dir.x, 0, p.dir.z]], half: [POLE.arm.length / 2, POLE.arm.across / 2, POLE.arm.across / 2] });
      for (const s of [-1, 1]) {
        const c = lean(POLE.arm.y);
        insulators.push([c[0] + ax.x * s * 0.5, GROUND_Y + 5.87, c[2] + ax.z * s * 0.5]);
      }
    }));
    for (const { run, pole } of lanternPoles(w)) {
      const p = runsOf(w)[run].poles[pole], e = lanternAt(p), ax = armAxis(p.dir), tag = run + "/" + pole;
      const low = e[1] - EMBER_RISE + PLATE.thick / 2;
      const axes = [[p.dir.x, 0, p.dir.z], [0, 1, 0], [ax.x, 0, ax.z]];
      out.push({ name: "cage " + tag, c: [e[0], low + PLATE.gap / 2, e[2]], axes, half: [PLATE.across / 2, PLATE.gap / 2 + PLATE.thick / 2, PLATE.across / 2] });
      const mid = [(p.at.x + p.lean.x * POLE_LANTERN.armY + e[0]) / 2, GROUND_Y + POLE_LANTERN.armY, (p.at.z + p.lean.z * POLE_LANTERN.armY + e[2]) / 2];
      const len = Math.hypot(e[0] - p.at.x - p.lean.x * POLE_LANTERN.armY, e[2] - p.at.z - p.lean.z * POLE_LANTERN.armY);
      out.push({ name: "lantern arm " + tag, c: mid, axes: [[ax.x * p.side, 0, ax.z * p.side], [0, 1, 0], [p.dir.x, 0, p.dir.z]], half: [len / 2 + POLE_LANTERN.arm, POLE_LANTERN.arm, POLE_LANTERN.arm] });
    }
    return { boxes: out, insulators };
  };
  for (const seed of SEEDS) {
    it("seed " + seed + ": on both tiers, whole spans, the hang-down and the tail, mended or not, have no vertex in a cage, a lantern arm or a cross-arm padded by the wire's radius and 2 cm (but at an insulator's top)", () => {
      const w = worldOf(seed), { boxes, insulators } = boxesOf(w), pad = POLE.wire.r + 0.02, bad = [], crossed = new Set();
      for (const tier of ["high", "low"]) {
        const g = geoOf(seed, tier);
        const sets = [["cable", g.cable.positions], ...g.last.flatMap((l, i) => [["broken " + i, l.broken.positions], ["joined " + i, l.joined.positions]])];
        for (const [name, p] of sets) {
          for (let i = 0; i < p.length; i += 3) {
            const v = [p[i], p[i + 1], p[i + 2]];
            if (insulators.some((q) => Math.hypot(v[0] - q[0], v[1] - q[1], v[2] - q[2]) <= 0.05 + POLE.wire.r)) continue;
            const hit = boxes.find((b) => inBox(b, v, pad));
            if (hit !== undefined && hit.name.startsWith("cross-arm")) crossed.add(hit.name.slice(10));
            else if (hit !== undefined) bad.push(tier + " " + name + " vertex " + i / 3 + " in " + hit.name);
          }
        }
      }
      expect(bad).toEqual([]);
      expect([...crossed].sort()).toEqual(CORNER_POLES[seed] ?? []);
    }, T);
  }
});

/** The side each pole's broken cable hangs down, `+` or `-`, a run to a string, pinned (seed: runs). */
const DROPS = { 1: ["+++++++----", "+++++++++-+++++", "-+-+++-+++--"], 7: ["------+--++++", "-+-++-+--", "+-------------"], 13: ["----+--+++", "++-+++++++++", "-+++++++--++"], 17: ["+---------+++", "-+++++++-++++++", "++-++--+++"], 29: ["+---+---++", "+--------++++", "-+++++-++++--"], 48: ["--+-+-----", "-++++++++++", "---------+-----"] };
describe("which side the broken cable hangs down each pole", () => {
  it("is pinned on the six seeds", () => {
    const got = {};
    for (const seed of SEEDS) got[seed] = runsOf(worldOf(seed)).map((r) => r.poles.map((p) => (p.drop > 0 ? "+" : "-")).join(""));
    expect(got).toEqual(DROPS);
  }, T);
});
