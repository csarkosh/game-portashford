import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import {accessStream} from "../../src/highwayTown/accessStream.js";
import {it,expect} from "vitest";
import {village} from "../villages/highwayCensus.js";
import {highwayHeld} from "../../src/sim/villages/lookup.js";
import {prepareAccess} from "../../src/sim/highwayTown/approach.js";
import {WAY_FOOT_H,WAY_FOOT_MIN} from "../../src/sim/roadside/tunables.js";
import {WAY_STAIR,WAY_PATH} from "../../src/sim/roadside/stair.js";

it("never builds the village table or treats an unheld negative window as empty",()=>{
  expect(highwayHeld(1,-40)).toBe(false);
  expect(prepareAccess(1,-40,[])).toEqual({state:"pending"});
  expect(prepareAccess(1,32768,[]).state).toBe("empty");
  expect(prepareAccess(1,-32769,[]).state).toBe("empty");
  expect(highwayHeld(1,-40)).toBe(false);
});

it("reuses the played world's real highway parking and beach crossing, respects the obstacle survey",()=>{
  const seed=20261121;
  for(const w of [0,-1]){
    const v=village(seed,w)!;
    expect(prepareAccess(seed,w,undefined)).toEqual({state:"pending"});
    const result=prepareAccess(seed,w,[]);
    expect(result.state).toBe("ready");
    if(result.state!=="ready")continue;
    const a=result.access;
    const crossing=a.steps.stands[0]!;
    expect(crossing.kind).toBe("beach crossing");
    expect(crossing.top[0]![1]).toBe(a.way.cy);
    expect(crossing.top.at(-1)![1]).toBe(a.way.hy);
    if(a.way.form===WAY_STAIR){
      expect(a.steps.stands[1]!.kind).toBe("public stair");
      expect(a.steps.bars.length).toBeGreaterThan(0);
    }
    expect(a.name).toBe(v.name);
    expect(a.way.fy).toBeGreaterThanOrEqual(WAY_FOOT_MIN);
    expect(a.way.fy).toBeLessThanOrEqual(WAY_FOOT_H);
    expect([WAY_PATH,WAY_STAIR]).toContain(a.way.form);
    expect(prepareAccess(seed,w,[])).toEqual(result);
    const blocked={x:a.way.cx,z:a.way.cz,width:0.02,depth:0.02};
    expect(prepareAccess(seed,w,[blocked])).not.toEqual(result);
    expect(prepareAccess(seed,w,[{...blocked,width:1000,depth:1000}]).state).toBe("empty");
    expect(prepareAccess(seed,w,[{...blocked,x:NaN}]).state).toBe("empty");
  }
},timeLimit(30000));

it("prepares off-frame, retries a missing survey and reuses both geometry and collision on return",()=>{
  const seed=20261121, v=village(seed,0)!;
  const z=(v.zA+v.zB)/2;
  let surveyed=false;
  const calls:string[]=[];
  const stream=accessStream(seed,w=>surveyed && w===0?[]:undefined,()=>{
    calls.push("install");
    return {show:on=>calls.push(on?"show":"hide"),release:()=>calls.push("release")};
  });
  Array.from(stream.warm(z));
  stream.frame(z,300);
  expect(calls).toEqual([]);
  surveyed=true;
  const cancelled=stream.warm(z);
  expect(cancelled.next().done).toBe(false);
  stream.dispose();
  Array.from(cancelled);
  expect(calls).toEqual([]);
  Array.from(stream.warm(z));
  stream.frame(z,300);
  stream.frame(z+10,300);
  stream.frame(z-900,300);
  Array.from(stream.warm(z-900));
  stream.frame(z,300);
  expect(calls).toEqual(["install","show","hide","show"]);
  Array.from(stream.warm(z+24000));
  stream.dispose();
  expect(calls.slice(4)).toEqual(["hide","release"]);
},timeLimit(30000));
