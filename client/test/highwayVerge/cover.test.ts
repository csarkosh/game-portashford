import { expect, it } from "vitest";
import { bladeDistance, vergeDensity } from "../../src/highwayVerge/cover.js";
import { vergeStart } from "../../src/highwayVerge/start.js";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";

it("keeps the road bare, brings grass closer and rejoins the meadow", () => {
  const seed = 20261121;
  const start = vergeStart(seed);
  expect(start.x - roadCenterX(seed, start.z)).toBeCloseTo(5.3);
  const fringe = new Set<number>();
  for (let z = start.z; z < start.z + 40; z++) {
    const at = (r: number) => bladeDistance(seed, start.x, z, r);
    for (const r of [0, 3.5, 5.5, 13.5, 24, Infinity]) expect(at(r)).toBe(r);
    expect(at(7)).toBeGreaterThan(7.5);
    fringe.add(at(7));
    for (let i = 56; i <= 135; i++) expect(at(i / 10)).toBeGreaterThanOrEqual(at((i - 1) / 10));
  }
  expect(fringe.size).toBeGreaterThan(30);
});

it("adds stable patches of grass only in the verge and leaves the field at normal density", () => {
  let sum=0, min=Infinity, max=0;
  for(let z=4470;z<4670;z++) {
    const x=roadCenterX(20261121,z)+9;
    const gain=vergeDensity(9,x,z,20261121);
    expect(vergeDensity(9,x,z,20261121)).toBe(gain);
    expect(vergeDensity(21,x,z,20261121)).toBe(1);
    expect(vergeDensity(Infinity,x,z,20261121)).toBe(1);
    sum+=gain;
    min=Math.min(min,gain);
    max=Math.max(max,gain);
  }
  expect(sum/200).toBeGreaterThan(1.2);
  expect(min).toBeGreaterThan(0);
  expect(max-min).toBeGreaterThan(0.75);
});
