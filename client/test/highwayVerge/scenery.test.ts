import "../../src/coast.js";
import { expect, it } from "vitest";
import { CLUTTER_CLASS_COUNT, clutterCell } from "@csarkosh/engine/sim/clutter";
import { COHORT_GIANT, treeInCell } from "@csarkosh/engine/sim/vegetation";
import { cliffLists, cliffTransitions, collectRadius, detailRadius, sceneryEdges, seamPadding, understoryEnd } from "../../src/highwayVerge/scenery.js";
import { rootField } from "../../src/highwayVerge/rootShade.js";

it.each([0.55, 0.6, 0.7])("covers a diagonal grid crossing at reach %s", scale => {
  expect(collectRadius).toHaveLength(CLUTTER_CLASS_COUNT);
  for (let cls = 0; cls < CLUTTER_CLASS_COUNT; cls++) {
    const cell = clutterCell(cls);
    const { start, end } = sceneryEdges(cls, scale, cell);
    const travel = Math.SQRT2 * cell + 4;
    expect(seamPadding(cell)).toBeGreaterThan(travel);
    expect(end + travel).toBeLessThanOrEqual(collectRadius[cls]! * scale + 1e-6);
    expect(end - start).toBeGreaterThanOrEqual(5);
    expect(start).toBeGreaterThanOrEqual(detailRadius[cls]! * scale * 0.45 - 1e-6);
  }
});

it("holds both rock meshes throughout each transition in either direction", () => {
  for (const rings of [[60,160,400],[60,140,250],[0,80,200]] as const) {
    const bands = cliffTransitions(rings);
    const pad = 35;
    for (const i of [0,1]) {
      if (!rings[i]) continue;
      const out = bands[i]!.slice(2);
      expect(bands[i+1]!.slice(0,2)).toEqual(out);
      for (const x of out) {
        const rock = {x,z:0};
        for (const eye of [-pad,0,pad]) {
          const lists = cliffLists([rock],eye,0,bands,pad);
          expect(lists[i]).toContain(rock);
          expect(lists[i+1]).toContain(rock);
        }
      }
    }
    const atEye = cliffLists([{x:0,z:0}],0,0,bands,pad);
    expect(atEye[0]).toHaveLength(rings[0] ? 1 : 0);
    expect(atEye[1]).toHaveLength(rings[0] ? 0 : 1);
    expect(bands[2]![3]).toBeLessThan(rings[2]);
  }
});

it("softens from the actual planted trunk and leaves coarse terrain alone", () => {
  const shade = rootField();
  const seed = 20261121;
  for (let i=-32;i<10;i++) for (let j=350;j<370;j++) {
    const tree = treeInCell(seed,i,j);
    if (tree?.cohort !== COHORT_GIANT) continue;
    const {x,z} = tree;
    const side = shade(seed,x+0.65,z,1);
    expect(shade(seed,x,z,1)).toBe(1);
    expect(side).toBeGreaterThan(0);
    expect(side).toBeLessThan(1);
    expect(shade(seed,x,z,4)).toBe(0);
    expect(shade(seed,x+0.65,z,2)).toBe(side);
    return;
  }
  throw new Error("Expected a forest giant in the fixture");
});

it("keeps full foreground cover and a stable subset at the far edge", () => {
  for (const cls of [5,9,10]) for (const scale of [0.55,0.6,0.7]) {
    const cell = clutterCell(cls);
    let long = 0;
    for (let i = 0; i < 100; i++) {
      const end = understoryEnd(cls,scale,i/100);
      if (end === Infinity) long++;
      else {
        expect(end).toBeGreaterThan(detailRadius[cls]! * scale * 0.45 + 10);
        expect(end + seamPadding(cell)).toBeLessThan(collectRadius[cls]! * scale);
      }
    }
    expect(long).toBeGreaterThan(10);
    expect(long).toBeLessThan(40);
  }
  expect(understoryEnd(1,0.55,0.84)).toBe(Infinity);
});
