import { expect, it } from "vitest";
import { TICK_DT } from "@csarkosh/engine/sim/constants";
import { Direction } from "../../../client/src/game/redhunt/direction.ts";
import { SCENES } from "../../../client/src/game/redhunt/link.ts";
import { redMove } from "../../../client/src/game/redhunt/redWorld.ts";
import { worksOf, machineSolids } from "../../../client/src/game/redhunt/works.ts";
import { EXPEDITION_GEN, expedition } from "../../../client/src/wood/world/expedition.ts";
import { lampFrame, makeLampFrame, lampsOf, poweredLamps } from "../../../client/src/game/redhunt/lamps.ts";
import { pinScale } from "../../../client/src/game/redhunt/frame.ts";
import { end, actionsFor, actionAt, apply, newProgress } from "../../../client/src/wood/world/progress.ts";
import { Pursuit } from "../../../client/src/wood/world/pursuit.ts";
import { dist } from "../../../client/src/wood/world/rand.ts";
import { Run } from "../../../client/src/wood/world/run.ts";

it("runs the same enlarged world from the phone, a save and all three preview entrances", {timeout: 120000}, () => {
  const world=expedition(12);
  expect(world.half * 2).toBeGreaterThanOrEqual(8);
  expect(world.gen).toBe(EXPEDITION_GEN);
  const run=new Run({seed:12},undefined,world);
  expect(new Run(run.save).world.paths).toEqual(world.paths);
  const actions=actionsFor(world,run.progress);
  for(const a of actions.filter(a=>a.kind!=="phone")) expect(actionAt(world,run.progress,a.at)).toBeNull();
  const phone=actions.find(a=>a.kind==="phone");
  run.player=phone.at;
  run.progress=apply(world,run.progress,phone).progress;
  const shot=new Direction();
  shot.begin(run,phone,{yaw:0,pitch:0});
  const aim=shot.step(run,6.2);
  expect(Math.cos(aim.yaw-Math.atan2(run.target.x-run.player.x,run.target.z-run.player.z))).toBeCloseTo(1);
  expect(shot.holding).toBe(false);
  for(const a of world.areas){
    const entry=SCENES[a.theme].at(world);
    expect(entry.run.progress.read).toBe(true);
    const site=worksOf(world,"high",a.index);
    expect(site.building).toBe(true);
    expect(site.lots.length).toBeGreaterThanOrEqual(a.layout.cells.length);
    expect(new Set(site.lots.map(l=>l.variant)).size).toBeGreaterThanOrEqual(4);
    expect(site.lots.some(l=>l.variant===0)).toBe(true);
    expect(site.shell.positions.every(Number.isFinite)).toBe(true);
    expect(site.moving.length).toBeGreaterThan(1);
    for(const moving of site.moving) {
      expect(moving.mesh.positions.every(Number.isFinite)).toBe(true);
      expect(moving.target(newProgress())).toBe(0);
    }
  }
  expect(machineSolids(world).every(s=>s.r>0 && Number.isFinite(s.x+s.z))).toBe(true);
});

it("a sprint into three ranks meets a body, then a grip, then capture", {timeout: 60000}, () => {
  const world=expedition(7),doors={gates:0,done:0};
  const path=world.paths.filter(p=>p.kind==="main"&&p.site===0).sort((a,b)=>b.length-a.length)[0];
  const n=Math.floor(path.line.length/2), p=path.line[n],q=path.line[n+1];
  const yaw=Math.atan2(q.x-p.x,q.z-p.z);
  const point=(f,r=0)=>({x:p.x+f*Math.sin(yaw)+r*Math.cos(yaw),z:p.z+f*Math.cos(yaw)-r*Math.sin(yaw)});
  const hunt=new Pursuit(world,7), start=point(-5);
  let pos=start, min=Infinity, held=false, caught=false;
  hunt.crowd=Array.from({length:15},(_,i)=>({...point((Math.floor(i/5)-1)*1.42,((i%5)-2)*0.86),pace:0,area:-1}));
  for(let f=0;f<6/TICK_DT;f++){
    const hand=hunt.pulling?{at:hunt.pulling,exposure:hunt.exposure}:null;
    pos=redMove(world,doors,pos,{moveX:0,moveZ:1,buttons:8,yaw},hand,hunt.crowd);
    min=Math.min(min,...hunt.crowd.map(s=>dist(pos,s)));
    if(hunt.tick(pos,doors,TICK_DT)==="caught"){caught=true;break}
    held ||= !!hunt.pulling;
  }
  expect(dist(start,pos)).toBeLessThan(3.6);
  expect(min).toBeGreaterThan(0.6);
  expect(held && caught).toBe(true);
});

it("an outrun Sexton blocks the actual heading with room to dodge outside the church", {timeout: 60000},()=>{
  const world=expedition(12), hunt=new Pursuit(world,12), doors={gates:3,done:7};
  const player={x:0,z:41};
  hunt.start(player,Math.PI,2,doors);
  hunt.monsters=Array.from({length:7},(_,i)=>({x:(i-3)*8,z:70,age:4,waiting:false}));
  const old=hunt.monsters.slice();
  hunt.since=4;
  player.z-=5.6/30;
  hunt.tick(player,doors,1/30);
  const arrived=hunt.monsters.filter(m=>!old.includes(m));
  expect(arrived).toHaveLength(1);
  const m=arrived[0];
  expect(m.z).toBeLessThan(player.z);
  expect(Math.abs(m.x)).toBeLessThan(1);
  expect(dist(m,player)).toBeGreaterThanOrEqual(11);
  expect(dist(m,world.tower)).toBeGreaterThan(world.wall+2);
  expect(hunt.monsters).toHaveLength(7);
  for(let i=0;i<30;i++){
    player.z-=5.6/30;
    hunt.tick(player,doors,1/30);
  }
  expect(hunt.monsters.filter(m=>!old.includes(m))).toHaveLength(1);
});

it("keeps the mill dark and quiet until the splice, even on entry during a hunt", {timeout:60000},()=>{
  const w=expedition(12),run=SCENES.mill.at(w).run;
  const idle={forward:0,strafe:0,yaw:0,sprint:false,use:false};
  const mill=run.player;
  run.bell.tollIn(0);
  run.tick(idle,1/30,w.start);
  expect(run.bell.active).toBe(true);
  run.tick(idle,1/30,mill);
  expect(run.bell.active).toBe(false);
  expect(run.bell.hell).toBe(0);
  expect(run.monsters).toHaveLength(0);
  expect(run.crowd).toHaveLength(0);
  for(let i=0;i<500;i++)run.tick(idle,0.25,mill);
  expect(run.bell.active).toBe(false);
  expect(run.bell.warned).toBe(false);
  const lamps=lampsOf(w),light=lamps.findLast(l=>l.circuit===0);
  const index=lamps.indexOf(light);
  const frame=()=>lampFrame(run,19.5,1,light,"high",w,makeLampFrame(w,"high"));
  expect(frame().lenses[index-4].size).toBe(0);
  expect(frame().halos[index+1].opacity).toBe(0);
  expect(frame().poolAt).not.toContain(index);
  expect(poweredLamps(w,0)).not.toContain(light);
  run.progress.records=7;
  run.progress.stages[0]=end(w,0)-1;
  const splice=actionsFor(w,run.progress).find(a=>a.kind==="splice"&&a.area===0);
  for(let i=0;i<30;i++)run.tick({...idle,use:true},1/30,splice.at);
  expect(run.repairs).toBe(1);
  expect(frame().lenses[index-4].size).toBe(1);
  expect(frame().halos[index+1].opacity).toBeGreaterThan(0);
  expect(frame().poolAt).toContain(index);
  expect(poweredLamps(w,1)).toContain(light);
  expect(poweredLamps(w,1).some(l=>l.circuit===2)).toBe(false);
  for(let i=0;i<150;i++)run.tick(idle,1/30,splice.at);
  expect(run.bell.active).toBe(true);
  expect(run.monsters.length).toBeGreaterThan(0);
});

it("anchors the pin to the final action while walking, and scales it by distance",()=>{
  const world=expedition(12),run=new Run({seed:12},undefined,world);
  const phone=actionsFor(world,run.progress).find(a=>a.kind==="phone");
  expect(run.destination).toEqual(phone.at);
  run.progress=apply(world,run.progress,phone).progress;
  const site=run.destination;
  expect(actionsFor(world,run.progress).some(a=>dist(a.at,site)<0.1)).toBe(true);
  for(const p of world.gates){run.player=p.at;expect(run.destination).toEqual(site)}
  expect(pinScale(4)).toBeGreaterThan(pinScale(24));
  expect(pinScale(24)).toBeGreaterThan(pinScale(100));
});
