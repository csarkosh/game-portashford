import { expect, it } from "vitest";
import { crowSky } from "../../../client/src/game/redhunt/flock.ts";
import { expedition } from "../../../client/src/wood/world/expedition.ts";
import { Bell } from "../../../client/src/wood/bell.ts";
import { Pursuit, crowdStep } from "../../../client/src/wood/world/pursuit.ts";
import { dist } from "../../../client/src/wood/world/rand.ts";
import { onGround } from "../../../client/src/wood/world/walk.ts";

it("crows occupy three tenths of the sky around every bearing on both tiers",()=>{
  for(const seed of [1,7,12,19,30])for(const low of [false,true]){
    const cells=Array.from({length:36},()=>new Set());
    for(const bird of crowSky(seed,low)){
      cells[Math.floor(bird.bearing*18/Math.PI)].add(Math.floor(bird.height*10));
    }
    expect(cells.every(rows=>rows.size===3)).toBe(true);
  }
});

it("later repairs add more shadows ahead on the same three return routes", {timeout:120000},()=>{
  const world=expedition(12),doors={gates:3,done:7};
  const numbers=[0,0,0];
  for(const area of world.areas){
    const path=world.paths.filter(p=>p.site===area.index&&p.kind==="main").sort((a,b)=>b.length-a.length)[0];
    const start=path.line[Math.floor(path.line.length/2)];
    for(let stage=1;stage<=3;stage++){
      const hunt=new Pursuit(world,12);
      let player={...start};
      hunt.start(player,0,stage,doors);
      const way=hunt.flight.slice(1);
      let cursor=0;
      for(let j=0;j<300;j++){
        const q=way[cursor];
        if(!q)break;
        const d=dist(player,q),fraction=Math.min(1,5.6/30/(d||1));
        player={x:player.x+(q.x-player.x)*fraction,z:player.z+(q.z-player.z)*fraction};
        if(fraction===1)cursor++;
        hunt.tick(player,doors,1/30);
        if(j%30===0){
          const k=hunt.closestSample(player),ahead=hunt.escape.slice(k+2,k+28);
          numbers[stage-1]+=hunt.crowd.filter(s=>dist(s,player)<22 && onGround(world,s,0.2) && ahead.some(q=>dist(s,q)<4.2)).length;
        }
      }
    }
  }
  expect(numbers[0]).toBeGreaterThan(0);
  expect(numbers[1]).toBeGreaterThan(numbers[0]);
  expect(numbers[2]).toBeGreaterThan(numbers[1]);
});

it("each repair scales threats and the bell frequency by 1.5", {timeout:60000},()=>{
  const world=expedition(12), doors={gates:3,done:7};
  const player={x:1.65,z:41};
  const hunt=new Pursuit(world,12);
  hunt.start(player,Math.PI,0,doors);
  let base;
  for(let repairs=0;repairs<=3;repairs++){
    const scale=1.5**repairs;
    hunt.setRepairs(repairs);
    hunt.tick(player,doors,1/30);
    expect(hunt.monsters).toHaveLength(Math.round(3*scale));
    const wave=new Pursuit(world,12);
    wave.start(player,0,repairs,doors);
    const ahead=wave.crowd.filter(s=>s.z-player.z>Math.abs(s.x-player.x));
    expect(ahead).toHaveLength(Math.floor(128*scale*(0.12+0.06*repairs)));
    expect(hunt.crowd).toHaveLength(128*scale);
    for(const low of [true,false])expect(crowSky(12,low,repairs)).toHaveLength(Math.round((low?108:216)*scale));
    const bell=new Bell(12);
    bell.tollIn(0);
    const input={expedition:true,repairs,read:true,dt:1/30,safe:false,partnerSafe:null};
    expect(bell.tick(input)).toContain("toll");
    bell.remaining=0;
    expect(bell.tick(input)).toContain("clear");
    base??=bell.remaining;
    expect(bell.remaining).toBeCloseTo(base/scale,8);
  }
});

it("a straight sprint is caught at every stage and a double dodge escapes the final cutoff", {timeout:60000},()=>{
  const world=expedition(12),doors={gates:3,done:7};
  function sprint(stage,dodge){
    const hunt=new Pursuit(world,12);
    let p={x:1.65,z:41};
    hunt.start(p,Math.PI,stage,doors);
    for(let i=0;i<280;i++){
      const hand=hunt.pulling?{at:hunt.pulling,exposure:hunt.exposure}:null;
      const strafe=!dodge?0:i>=48&&i<72?1:i>=105&&i<127?-1:0;
      p=crowdStep(world,doors,p,{yaw:Math.PI,forward:1,strafe,sprint:true},1/30,hand,hunt.crowd);
      if(hunt.tick(p,doors,1/30)==="caught")return "caught";
    }
    return p.z;
  }
  for(let stage=0;stage<=3;stage++)expect(sprint(stage,false)).toBe("caught");
  expect(sprint(3,true)).toBeLessThan(10);
});
