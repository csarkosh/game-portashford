import "../../src/coast.js";
import { expect,it } from "vitest";
import { treesInRect,COHORT_GIANT } from "@csarkosh/engine/sim/vegetation";
import { treeMatrixBuffer } from "@csarkosh/engine/game/forestInstances";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { groveGeometry,groveLists,groveNames,varyColony } from "../../src/highwayVerge/groves.js";

it("keeps the same landmarks through ring overlap, changes of origin and reversed traversal",()=>{
  const seed=20261121;
  const trees=treesInRect(seed,-285,3465,-210,3550);
  const groups=groveLists(seed,[trees],-250,3508);
  expect(groveNames).toEqual(["shelves","garden"]);
  // The formerly marked tree remains bare, and the adjacent brackets stay put.
  expect(groups.flat().some(t=>Math.hypot(t.x+238.16,t.z-3482.66)<0.05)).toBe(false);
  expect(groups[0]!.some(t=>Math.hypot(t.x+244.11,t.z-3484.62)<0.05)).toBe(true);
  const again=groveLists(seed,[[...trees].reverse(),trees],-244,3504);
  for(const [i,group] of groups.entries()){
    expect(group.length).toBeGreaterThan(0);
    expect(new Set(again[i])).toEqual(new Set(group));
    expect(again[i]?.length).toBe(group.length);
    expect(group.every(t=>t.cohort===COHORT_GIANT && t.x-roadCenterX(seed,t.z)>=34)).toBe(true);
  }
  expect(new Set(groups.flat()).size).toBe(groups.flat().length);
  expect(groveLists(seed,[trees],0,0).flat()).toHaveLength(0);
});

it("keeps each accessory inside one small indexed mesh with unit face normals",()=>{
  for(const name of groveNames) {
    const g=groveGeometry(name);
    expect(g.positions.length).toEqual(g.normals.length);
    expect(g.colors.length*3).toEqual(g.positions.length*4);
    expect(g.indices.length/3).toBeLessThan(900);
    expect(Math.max(...g.indices)).toBeLessThan(g.positions.length/3);
    for(let j=0;j<g.normals.length;j+=9)
      expect(Math.hypot(...g.normals.subarray(j,j+3))).toBeCloseTo(1,5);
  }
});

it("varies growth on the same trunk without changing its horizontal placement",()=>{
  const trees=treesInRect(20261121,-285,3465,-210,3550).filter(t=>t.cohort===COHORT_GIANT);
  const matrices=treeMatrixBuffer(trees,false);
  const expected=matrices.slice();
  varyColony(trees,matrices);
  const ratios=new Set<number>();
  trees.forEach((t,i)=>{
    const base=i*16;
    expect(matrices[base+12]).toBe(expected[base+12]);
    expect(matrices[base+14]).toBe(expected[base+14]);
    const spread=matrices[base+5]!/t.scale;
    expect(spread).toBeGreaterThan(0.83);
    expect(spread).toBeLessThan(1.19);
    ratios.add(Math.round(spread*10));
  });
  expect(ratios.size).toBeGreaterThan(2);
  varyColony(trees,expected);
  expect(matrices).toEqual(expected);
});
