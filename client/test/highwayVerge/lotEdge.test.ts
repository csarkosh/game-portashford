import { expect, it } from "vitest";
import { lotEdge } from "../../src/highwayVerge/lotEdge.js";

function strip(z: number) {
  const shade = lotEdge([[0,z],[10,z],[11,z+5],[1,z+5]], 0, 15);
  return (x: number, at: number) => (-shade.at([x,0,at])[0]-0.125)*128;
}

it("tracks the sloping back edge and both ends of a roadside lot", () => {
  expect(strip(-15)(5,-14.75)).toBeCloseTo(0.25);
  expect(strip(10)(5,14.5)).toBeCloseTo(0.5);
  expect(strip(10)(10.5,14)).toBeCloseTo(0.3);
});

it("leaves the entrance and strip joins intact", () => {
  expect(strip(0)(0.5,2.5)).toBeGreaterThan(2.2);
  expect(strip(0)(10.75,5)).toBeCloseTo(0.25);
  expect(strip(5)(9.75,5)).toBeCloseTo(0.25);
  expect(strip(0)(5,5)).toBeGreaterThan(2.2);
});
