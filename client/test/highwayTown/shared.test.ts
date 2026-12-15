import "../../src/terrain.js";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { afterEach, expect, it, vi } from "vitest";
import { holdFarWindow, dropFarWindow } from "../../src/sim/roadside/farWalk.js";
import { stopsFor } from "../../src/sim/roadside/lookup.js";
import { VH_K0, VH_WINDOW } from "../../src/sim/town/villageTuning.js";
import { forgetWarmed, warmSlices, warmedOf } from "../../src/game/town/villageWarm.js";
import { createVillageStream } from "../../src/game/town/villageParts.js";
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { village } from "../villages/highwayCensus.js";
import { villageGroundSlices } from "../../src/game/town/villageGeometry.js";
import { stepsNear } from "../../src/sim/town/steps/field.js";
import { constrainVillage } from "../../src/sim/villages/things.js";
import { dropVillages } from "../../src/sim/villages/lookup.js";
import { buildSlot, SEA, SlotTable, SLOT_LENGTH, SLOT_PANELS } from "../../src/sim/furniture/slots.js";
import type { Village } from "../../src/sim/villages/record.js";
import { villageFeatureMask } from "../../src/sim/villages/ground.js";

const seed = 20261121;
function ground(v:Village,lod:0|1) {
  const slices=villageGroundSlices(seed,v,lod);
  for(;;) {const r=slices.next(); if(r.done)return r.value;}
}
afterEach(()=>{vi.unstubAllEnvs();dropVillages();});

it("keeps the default village unchanged and attaches a single surveyed way on each side of the home window",()=>{
  vi.stubEnv("VITE_HIGHWAY_TOWNS","0");
  const ordinary=[0,-1].map(w=>village(seed,w)!);
  for(const v of ordinary) expect(v.access).toBeUndefined();
  dropVillages();
  vi.stubEnv("VITE_HIGHWAY_TOWNS","1");
  for(const base of ordinary){
    const v=village(seed,base.window)!;
    expect(v.buildings).toEqual(base.buildings);
    expect(v.parking).toEqual(base.parking);
    expect(v.access).toBeDefined();
    const {way,steps}=v.access!;
    expect(stepsNear(seed,way.cx,way.cz)).toBe(v.steps);
    expect(v.steps.stands).toEqual(steps.stands);
    expect(v.steps.bars.length).toBe(base.steps.bars.length+steps.bars.length);
    expect(v.steps.bars.slice(0,base.steps.bars.length)).toEqual(base.steps.bars);
    const mask=villageFeatureMask(seed,way.fx,way.fz,{tree:1,clutter:1,bare:0,meadow:1});
    expect([mask.tree,mask.clutter]).toEqual([0,0]);
    const slot=Math.floor(way.cz/SLOT_LENGTH), table=new SlotTable();
    buildSlot(seed,slot,table);
    expect(table.flags[SEA][1+Math.floor((way.cz-slot*SLOT_LENGTH)*SLOT_PANELS/SLOT_LENGTH)]).toBe(0);
    for(const lod of [0,1] as const){
      const a=ground(base,lod).solid!, b=ground(v,lod).solid!;
      expect(b.positions.length).toBeGreaterThan(a.positions.length);
      expect(b.positions.every(Number.isFinite)).toBe(true);
      expect(b.indices.every(i=>i<b.positions.length/3)).toBe(true);
      let near=false;
      for(let i=a.positions.length;i<b.positions.length;i+=3) {
        if(Math.abs(b.positions[i]!-way.cx)<3 && Math.abs(b.positions[i+2]!-way.cz)<3)near=true;
      }
      expect(near).toBe(true);
    }
    const bar=steps.bars[0]!;
    const at={x:bar.cx,y:way.hy,z:bar.cz};
    expect(constrainVillage(seed,at,{x:0,y:0,z:0},1)).toBe(true);
    expect(Math.hypot(at.x-bar.cx,at.z-bar.cz)).toBeGreaterThan(0);
    const record=structuredClone(v.access);
    dropVillages();
    expect(village(seed,base.window)!.access).toEqual(record);
  }
},timeLimit(45000));

it("retries an unheld far window when its table arrives, even with a stationary camera",()=>{
  vi.stubEnv("VITE_HIGHWAY_TOWNS","1");
  forgetWarmed();
  const world=7,w=-10,z=(w+0.5)*VH_WINDOW;
  stopsFor(world);
  dropFarWindow(world,w);
  const jobs:Slices[]=[];
  const host={pose:{x:20000,z},jobs:{
    begin(_owner:object,job:Slices){jobs.push(job);},
    cancel(){}
  }} as unknown as RenderHost;
  const stream=createVillageStream(host,{} as never,world,true,"km");
  try {
    for(let i=0;i<5;i++)Array.from(warmSlices(world,20000,z));
    stream.seen([]);
    expect(jobs).toHaveLength(1);
    Array.from(jobs.shift()!);
    expect(warmedOf(world,VH_K0+w)).toBeNull();
    expect(holdFarWindow(world,w)).not.toBeNull();
    stream.seen([]);
    expect(jobs).toHaveLength(1);
    Array.from(jobs.shift()!);
    expect(warmedOf(world,VH_K0+w)?.access?.window).toBe(w);
    stream.seen([]);
    expect(jobs).toHaveLength(0);
  } finally { stream.dispose(); forgetWarmed(); dropFarWindow(world,w); }
},timeLimit(30000));
