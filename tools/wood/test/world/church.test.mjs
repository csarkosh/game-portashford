import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../../client/src/wood/world/place.ts";
import { PLINTH_R, churchFrame, churchPoint, plinths } from "../../../../client/src/wood/world/church.ts";
import { BODY_R, stepTo } from "../../../../client/src/wood/world/step.ts";
import { constrain, route } from "../../../../client/src/wood/world/walk.ts";
import { actionAt, actionsFor, newProgress } from "../../../../client/src/wood/world/progress.ts";

const SEEDS = [1, 7, 13, 17, 29, 48];
const HULL = BODY_R;
const OPEN = { gates: 3, done: 7 };
const SIDE = 0.7071067811865476;
const DIRS = [[1, 0], [SIDE, SIDE], [0, 1], [-SIDE, SIDE], [-1, 0], [-SIDE, -SIDE], [0, -1], [SIDE, -SIDE]];
const T = 120000;
const d2 = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);

const tally = { lines: 0, slid: 0 };
const segDist = (p, a, b) => {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return d2(p, { x: a.x + dx * t, z: a.z + dz * t });
};
// Walks straight at `spot` through the rules' own step until the action in reach is the phone's; counts the steps constrain moved the walker off its intended step.
const walkTo = (w, posts, from, spot) => {
  let at = from, n = 0, moved = 0;
  for (; n < 600; n++) {
    const a = actionAt(w, newProgress(), at);
    if (a && a.kind === "phone") break;
    const yaw = Math.atan2(spot.x - at.x, spot.z - at.z);
    const want = stepTo(at, { forward: 1, strafe: 0, yaw, sprint: false }, 0.05);
    const got = constrain(w, OPEN, want, at, HULL);
    if (d2(want, got) > 1e-9) moved++;
    at = got;
    for (const s of posts) if (d2(at, s) < PLINTH_R + HULL - 1e-6) throw new Error("inside a plinth at " + at.x + ", " + at.z);
  }
  const a = actionAt(w, newProgress(), at);
  return { at, n, moved, phone: !!a && a.kind === "phone" };
};

describe("the belfry's plinths in the rules", () => {
  for (const seed of SEEDS) {
    const w = makeWorld(seed);
    const f = churchFrame(w);
    const posts = plinths(w);

    it("seed " + seed + ": four plinths of radius 0.42 at church-frame (+-2.24, +-1.86)", () => {
      expect(posts.length).toBe(4);
      const want = [[-2.24, -1.86], [-2.24, 1.86], [2.24, -1.86], [2.24, 1.86]].map(([x, z]) => churchPoint(f, x, z));
      for (const p of want) expect(posts.some((s) => d2(s, p) < 1e-9 && s.r === PLINTH_R)).toBe(true);
      expect(PLINTH_R).toBe(0.42);
    }, T);

    it("seed " + seed + ": a walker pushed at each plinth from eight directions stays 0.42 + hull from its centre", () => {
      for (const s of posts) {
        for (const [dx, dz] of DIRS) {
          const prev = { x: s.x + dx * 1.5, z: s.z + dz * 1.5 };
          for (const reach of [0, -1.5]) {
            const end = constrain(w, OPEN, { x: s.x + dx * reach, z: s.z + dz * reach }, prev, HULL);
            expect(d2(end, s)).toBeGreaterThanOrEqual(PLINTH_R + HULL - 1e-6);
          }
        }
      }
    }, T);

    it("seed " + seed + ": a walker walks from gate 0 to the phone's action spot and arrives", () => {
      const spot = actionsFor(w, newProgress()).find((a) => a.kind === "phone").at;
      let at = { x: w.gates[0].at.x, z: w.gates[0].at.z };
      const legs = route(w, OPEN, at, spot);
      expect(legs.length).toBeGreaterThan(0);
      for (const to of legs) {
        for (let i = 0; i < 400 && d2(at, to) > 1e-6; i++) {
          const l = d2(at, to);
          const k = Math.min(1, 0.1 / l);
          at = constrain(w, OPEN, { x: at.x + (to.x - at.x) * k, z: at.z + (to.z - at.z) * k }, at, HULL);
        }
      }
      expect(d2(at, spot)).toBeLessThan(0.05);
    }, T);

    it("seed " + seed + ": a walker heading straight for the phone's spot from each church gate arrives at the phone and does not stall", () => {
      const spot = actionsFor(w, newProgress()).find((a) => a.kind === "phone").at;
      w.gates.forEach((g, i) => {
        const meets = posts.some((s) => segDist(s, g.at, spot) < PLINTH_R + HULL);
        const r = walkTo(w, posts, { x: g.at.x, z: g.at.z }, spot);
        expect(r.phone, `seed ${seed} gate ${i} stalled at ${r.at.x}, ${r.at.z} after ${r.n} steps`).toBe(true);
        if (meets) {
          tally.lines++;
          expect(r.moved, `seed ${seed} gate ${i}: the line meets a plinth but constrain never moved the walker`).toBeGreaterThan(0);
          tally.slid += r.moved;
        }
      });
    }, T);

    it("seed " + seed + ": a route from each church gate to the tower exists", () => {
      for (const g of w.gates) expect(route(w, OPEN, g.at, w.tower).length, "gate").toBeGreaterThan(0);
    }, T);

    it("seed " + seed + ": no plinth is within 0.9 m of the phone spot or the tower", () => {
      const spot = actionsFor(w, newProgress()).find((a) => a.kind === "phone").at;
      for (const s of posts) {
        expect(d2(s, spot) - s.r).toBeGreaterThan(0.9);
        expect(d2(s, w.tower) - s.r).toBeGreaterThan(0.9);
      }
    }, T);
  }

  it("some gate line meets a plinth on these seeds, and the walkers slid round it; else a walker started behind a plinth arrives", () => {
    if (tally.lines > 0) {
      expect(tally.slid).toBeGreaterThan(0);
      return;
    }
    // No gate's line met a plinth: start 3 m out from a plinth, on the far side from the phone's spot, on the line through its centre and the spot.
    const w = makeWorld(SEEDS[0]);
    const posts = plinths(w);
    const spot = actionsFor(w, newProgress()).find((a) => a.kind === "phone").at;
    const s = posts[3];
    const d = d2(s, spot);
    const from = { x: s.x + ((s.x - spot.x) / d) * 3, z: s.z + ((s.z - spot.z) / d) * 3 };
    const r = walkTo(w, posts, from, spot);
    expect(r.phone, `stalled at ${r.at.x}, ${r.at.z}`).toBe(true);
    expect(r.moved).toBeGreaterThan(0);
  }, T);
});
