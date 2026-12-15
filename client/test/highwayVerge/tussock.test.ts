import { expect, it } from "vitest";
import { tussock } from "../../src/highwayVerge/tussock.js";

it.each([0,1,2])("roots variant %s in a volume with the same leaf tips at distance", variant => {
  const near=tussock(variant,0), far=tussock(variant,1);
  expect(near.positions).toEqual(tussock(variant,0).positions);
  for (const g of [near,far]) {
    const n=g.positions.length/3;
    expect(g.colors).toHaveLength(n*4);
    expect(g.normals).toHaveLength(n*3);
    expect(Math.max(...g.indices)).toBeLessThan(n);
    for (let i=0;i<n;i++) {
      expect(Math.hypot(...g.normals.slice(3*i,3*i+3))).toBeCloseTo(1,5);
    }
  }
  const quadrants=new Set<string>();
  for(let i=0;i<far.indices.length/3;i++){
    const root=far.positions.slice(i*9,i*9+3);
    const tip=far.positions.slice(i*9+6,i*9+9);
    quadrants.add([Math.sign(root[0]!),Math.sign(root[2]!)].join(","));
    expect(root[1]).toBeLessThan(0);
    expect(tip[1]).toBeGreaterThan(0.1);
    expect(near.positions.slice(i*15,i*15+6)).not.toEqual(far.positions.slice(i*9,i*9+6));
    expect(near.positions.slice(i*15+12,i*15+15)).toEqual(tip);
    expect(far.colors[12*i+9]).toBeGreaterThan(far.colors[12*i+1]!);
  }
  expect(quadrants.size).toBe(4);
  expect(far.indices.length).toBeLessThan(near.indices.length/3);
});
