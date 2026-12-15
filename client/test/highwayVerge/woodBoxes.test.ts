import { stumpGeometry } from "../../src/highwayVerge/stump.js";
import "../../src/coast.js";
import { expect,it } from "vitest";
import { CLUTTER_FUNGUS, clutterInRect } from "@csarkosh/engine/sim/clutter";
import { COHORT_GIANT, COHORT_SNAG, COHORT_LOG, COHORT_SAPLING, treesInRect, type TreeInstance } from "@csarkosh/engine/sim/vegetation";
import { sweepBox } from "@csarkosh/engine/sim/collision";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { Brush } from "@csarkosh/engine/sim/level";
import { treeBoxes,stumpBoxes,woodBoxes } from "../../src/highwayVerge/woodBoxes.js";

const seed=20261121;
const giant: TreeInstance={x:16,z:16,groundH:1,groundDx:0,groundDz:0,species:0,scale:4,hash:0,variant:0,cohort:COHORT_GIANT};
const tile=(cx=0,cz=0)=>({cx,cz,props:[] as Brush[]});

it("gives a tall tree broad roots, a narrower trunk and free corners",()=>{
  const t=tile();
  treeBoxes(t,seed,giant);
  const at=(x:number,y:number,z:number)=>t.props.some(({box:{min,max}})=>x>=min.x&&x<=max.x&&z>=min.z&&z<=max.z&&y>=min.y&&y<=max.y);
  expect(at(17,1.2,16)).toBe(true);
  expect(at(17,2.7,16)).toBe(false);
  expect(at(16,4.1,16)).toBe(true);
  expect(at(17.28,1.2,17.28)).toBe(false);
  expect(sweepBox({x:12,y:1.9,z:16},PLAYER_HALF,{x:8,y:0,z:0},t.props.map(p=>p.box))).not.toBeNull();
});

it("supports a tapered cut stump, with mushrooms still passable",()=>{
  const t=tile();
  const s={...giant,cls:CLUTTER_FUNGUS,scale:1.25};
  stumpBoxes(t,s);
  expect(t.props).toHaveLength(0);
  stumpBoxes(t,{...s,variant:1});
  const boxes=t.props.map(p=>p.box);
  expect(Math.max(...boxes.map(b=>b.max.y))).toBeCloseTo(1.605);
  expect(sweepBox({x:14,y:1.9,z:16},PLAYER_HALF,{x:4,y:0,z:0},boxes)).not.toBeNull();
  expect(sweepBox({x:14,y:2.52,z:16},PLAYER_HALF,{x:4,y:0,z:0},boxes)).toBeNull();
});

it.each([COHORT_GIANT,COHORT_SAPLING,COHORT_LOG,COHORT_SNAG])("keeps a clipped trunk on either side of a tile boundary for cohort %i",cohort=>{
  const t={...giant,cohort,x:31.96,scale:2.4,hash:0.12};
  const a=tile(), b=tile(1);
  treeBoxes(a,seed,t);
  treeBoxes(b,seed,t);
  expect(a.props.some(p=>p.box.max.x===32)).toBe(true);
  expect(b.props.some(p=>p.box.min.x===32)).toBe(true);
  for (const p of [...a.props,...b.props]) {
    const {min,max}=p.box;
    expect(min.x).toBeLessThan(max.x);
    expect(min.z).toBeLessThan(max.z);
    expect(min.y).toBeLessThan(max.y);
  }
});

it("regenerates the same preview forest and includes both types of dead wood",()=>{
  const a=tile(-9,110), b=tile(-9,110);
  woodBoxes(a,seed); woodBoxes(b,seed);
  expect(a.props.length).toBeGreaterThan(0);
  expect(a).toEqual(b);
  const trees=treesInRect(seed,-310,3490,-220,3560);
  const stumps=clutterInRect(seed,CLUTTER_FUNGUS,-310,3490,-220,3560).filter(s=>s.variant===1);
  expect(trees.some(t=>t.cohort===COHORT_LOG)).toBe(true);
  expect(stumps.length).toBeGreaterThan(0);
});

it("blocks the curved log on its visible spine and follows its mirror",()=>{
  const log=treesInRect(seed,-250,3543,-243,3550).find(t=>t.cohort===COHORT_LOG)!;
  const cx=Math.floor(log.x/32),cz=Math.floor(log.z/32);
  const colliders=(variant:number)=>{
    const t=tile(cx,cz);
    treeBoxes(t,seed,{...log,variant});
    return t.props.map(p=>p.box);
  };
  const a=colliders(0), b=colliders(1);
  expect(a).not.toEqual(b);
  for(const boxes of [a,b]) {
    const m=boxes[Math.floor(boxes.length/2)]!;
    const x=(m.min.x+m.max.x)/2;
    const z=(m.min.z+m.max.z)/2;
    const hit=sweepBox({x,y:m.min.y+0.92,z:z-4},PLAYER_HALF,{x:0,y:0,z:8},boxes);
    expect(hit?.t).toBeGreaterThan(0.1);
    expect(hit?.t).toBeLessThan(0.5);
    const top=Math.max(...boxes.map(p=>p.max.y));
    expect(sweepBox({x,y:top+0.95,z:z-4},PLAYER_HALF,{x:0,y:0,z:8},boxes)).toBeNull();
  }
});

it("keeps the drawn stump within a few centimetres of its physical profile",()=>{
  const {positions,normals,indices}=stumpGeometry();
  expect(Math.max(...indices)).toBeLessThan(positions.length/3);
  expect(positions.length).toEqual(normals.length);
  let top=0, width=0;
  for(let i=0;i<positions.length;i+=3){
    const h=positions[i+1]!;
    top=Math.max(top,h);
    if(h>0.4) width=Math.max(width,Math.hypot(positions[i]!,positions[i+2]!));
  }
  expect(Math.abs(top-0.5)).toBeLessThan(0.025);
  expect(Math.abs(width-0.248)).toBeLessThan(0.025);
});
