import { describe, expect, it } from "vitest";
import { EYE_CLEAR, gap } from "../../../client/src/game/redhunt/clearance.ts";

describe("the eye's clearance", () => {
  it("is 0.09 m", () => expect(EYE_CLEAR).toBe(0.09));

  // A box 4 long (along x) and 2 across, centred at (10, 20), turned 30 degrees.
  const a = Math.PI / 6;
  const along = { x: Math.cos(a), z: Math.sin(a) };
  const across = { x: -Math.sin(a), z: Math.cos(a) };
  const box = { kind: "box", centre: { x: 10, z: 20 }, along, halfAlong: 2, halfAcross: 1 };
  const at = (u, w) => ({ x: 10 + along.x * u + across.x * w, z: 20 + along.z * u + across.z * w });

  it("a box: negative inside, 0 on the edge, the distance outside, the diagonal off a corner", () => {
    expect(gap(box, at(0, 0))).toBeCloseTo(-1, 9);
    expect(gap(box, at(1, 0.5))).toBeCloseTo(-0.5, 9);
    expect(gap(box, at(2, 0))).toBeCloseTo(0, 9);
    expect(gap(box, at(0, 1))).toBeCloseTo(0, 9);
    expect(gap(box, at(2.75, 0.2))).toBeCloseTo(0.75, 9);
    expect(gap(box, at(0, -1.4))).toBeCloseTo(0.4, 9);
    expect(gap(box, at(5, 5))).toBeCloseTo(Math.hypot(3, 4), 9);
  });

  it("a disc: negative inside, 0 on the edge, the distance outside", () => {
    const d = { kind: "disc", centre: { x: -3, z: 4 }, r: 0.5 };
    expect(gap(d, { x: -3, z: 4 })).toBeCloseTo(-0.5, 9);
    expect(gap(d, { x: -2.5, z: 4 })).toBeCloseTo(0, 9);
    expect(gap(d, { x: -3, z: 6 })).toBeCloseTo(1.5, 9);
  });
});
