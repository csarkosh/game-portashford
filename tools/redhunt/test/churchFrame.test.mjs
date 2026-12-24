import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { actionsFor, newProgress } from "../../../client/src/wood/world/progress.ts";
import { plinths } from "../../../client/src/wood/world/church.ts";
import { churchFrame, churchPoint } from "../../../client/src/game/redhunt/churchFrame.ts";

const SEEDS = [1, 7, 13, 17, 29, 48];
const T = 60000;

describe("the church frame", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": forward and right are unit and perpendicular, (0, d) is gate 0, right is screen-right for a viewer at forward * 10", () => {
      const w = makeWorld(seed);
      const f = churchFrame(w);
      expect(f.origin).toEqual(w.tower);
      expect(Math.hypot(f.forward.x, f.forward.z)).toBeCloseTo(1, 9);
      expect(Math.hypot(f.right.x, f.right.z)).toBeCloseTo(1, 9);
      expect(Math.abs(f.forward.x * f.right.x + f.forward.z * f.right.z)).toBeLessThan(1e-9);
      const at = w.gates[0].at;
      // The gate is where the tower-to-gate line is, at its own distance.
      const d = Math.hypot(at.x - w.tower.x, at.z - w.tower.z);
      const p = churchPoint(f, 0, d);
      expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeLessThan(1e-6);
      // A viewer at forward * 10 looking at the tower faces yaw = atan2(-forward.x, -forward.z) (yaw 0 faces +z, the facing is (sin yaw, cos yaw));
      // with the world left-handed (+x to the right when facing +z) the screen-right of a facing (fx, fz) is (fz, -fx).
      const fx = -f.forward.x;
      const fz = -f.forward.z;
      expect(f.right.x).toBeCloseTo(fz, 9);
      expect(f.right.z).toBeCloseTo(-fx, 9);
    }, T);
  }
});

describe("the church frame against the earlier drawing's own arithmetic", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": matches a Math.hypot reference to rounding (not bit for bit)", () => {
      const w = makeWorld(seed);
      const gate = w.gates[0].at;
      const d = Math.hypot(gate.x - w.tower.x, gate.z - w.tower.z) || 1;
      const forward = { x: (gate.x - w.tower.x) / d, z: (gate.z - w.tower.z) / d };
      const right = { x: -forward.z, z: forward.x };
      const point = (x, z) => ({ x: w.tower.x + right.x * x + forward.x * z, z: w.tower.z + right.z * x + forward.z * z });
      const f = churchFrame(w);
      const near = (a, b) => {
        expect(Math.abs(a.x - b.x)).toBeLessThan(1e-12);
        expect(Math.abs(a.z - b.z)).toBeLessThan(1e-12);
      };
      near(f.origin, w.tower);
      near(f.forward, forward);
      near(f.right, right);
      // The corners are the rules' plinths and the phone's spot is the rules' action spot, each turned back into the frame by the reference axes.
      const inFrame = (p) => ({ x: (p.x - w.tower.x) * right.x + (p.z - w.tower.z) * right.z, z: (p.x - w.tower.x) * forward.x + (p.z - w.tower.z) * forward.z });
      const spot = actionsFor(w, newProgress()).find((a) => a.kind === "phone").at;
      for (const p of [...plinths(w), spot]) {
        const c = inFrame(p);
        near(churchPoint(f, c.x, c.z), point(c.x, c.z));
        near(churchPoint(f, c.x, c.z), p);
      }
    }, T);
  }
});
