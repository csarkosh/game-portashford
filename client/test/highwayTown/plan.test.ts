import { footpath, terrain } from "../../src/highwayTown/terrain.js";
import { it, expect } from "vitest";
import { ground, planHighwayTown, walkable } from "../../src/highwayTown/fixture.js";
import { planHighwayTown as planOn, destinations, fixture, overlaps, type Plan } from "../../src/sim/highwayTown/plan.js";
import { habitat, contacts, parked, species } from "../../src/highwayTown/habitat.js";
import { nightFixtures } from "../../src/highwayTown/night.js";
import { townMesh } from "../../src/highwayTown/coast.js";

function town(seed:number,w=0):Plan {
  const r=planHighwayTown(seed,w,fixture(seed,w));
  if(r.state!=="ready") throw Error(seed+" "+w+" "+JSON.stringify(r));
  return r.town;
}
it("keeps a missing window retryable and rejects invalid terrain",()=>{
  expect(planHighwayTown(1,0,undefined).state).toBe("pending");
  expect(planHighwayTown(1,0,null).state).toBe("empty");
  const site=fixture(1);
  expect(planHighwayTown(1,-1,site).state).toBe("empty");
  expect(planHighwayTown(1,0,{...site,sheltered:false}).state).toBe("empty");
  expect(planHighwayTown(1,0,{...site,exclusions:[{x:-20,z:0,width:3,depth:20}]}).state).toBe("empty");
});
it("keeps signed windows independent and reservations clear",()=>{
  for(let i=-64;i<64;i++) {
    const t=town(i,i%5);
    expect(t).toEqual(town(i,i%5));
    expect(t.stops).toHaveLength(2);
    expect(t.stops[0]!.kind).not.toBe(t.stops[1]!.kind);
    for(const [k,l] of t.lots.entries()) {
      expect(t.lots.slice(k+1).some(p=>overlaps(l,p))).toBe(false);
      expect(t.streets.some(p=>overlaps(l,p))).toBe(false);
      expect(walkable(t,l.x,l.z)).toBe(false);
    }
    for(const s of t.stops) {
      expect(s.signs[0]!.z).toBeLessThan(s.end.z-90);
      expect(s.signs[1]!.z).toBeGreaterThan(s.end.z+90);
      expect(s.metres).toBeGreaterThanOrEqual(35);
      for(const p of s.route)expect(walkable(t,p.x,p.z)).toBe(true);
    }
  }
});
it("covers all eleven destinations with the review seeds",()=>{
  const stops=[1,2,13,17,21,22].flatMap(seed=>town(seed).stops.map(s=>s.kind));
  for(const d of destinations)expect(stops).toContain(d);
});
it("builds finite indexed meshes inside the per-tier budgets",()=>{
  for(const seed of [1,2,13,17,21,22]) for(const low of [true,false]) {
    const m=townMesh(town(seed),low);
    const n=m.positions.length/3;
    expect(n).toBeLessThan(low?110000:240000);
    expect(m.indices.every(i=>i<n)).toBe(true);
    expect(m.surface.length).toBe(n*12);
    expect([m.positions,m.normals,m.uvs,m.surface,m.colors].every(a=>a.every(Number.isFinite))).toBe(true);
    console.log(JSON.stringify({seed,low,vertices:n,meshBytes:Object.values(m).reduce((a,b)=>a+b.byteLength,0)}));
  }
});
it("keeps sign lettering and walls inside their roof envelope",async()=>{
  const {shop}=await import("../../src/highwayTown/buildings.js");
  const {MeshBuilder}=await import("../../src/game/town/meshBuilder.js");
  const {ledgerAside}=await import("../../src/game/town/faceLedger.js");
  const {withMat}=await import("../../src/game/town/materials.js");
  for(const l of town(1).lots){
    const m=new MeshBuilder();
    ledgerAside(()=>withMat("wood",()=>shop(m,l,false)));
    const p=m.take().positions;
    expect(p.every((a,i)=>i%3!==1 || (a>=1.95 && a<=12.5))).toBe(true);
  }
});

it("anchors vehicles, buildings and power poles with local contact shade on both tiers",()=>{
  const t=town(2);
  for(const low of [true,false]){
    const stands=habitat(t,low),{pixels,width,height}=contacts(t,stands,low);
    const sample=(x:number,z:number)=>pixels[2*(Math.floor((z+160)*height/320)*width+Math.floor((x+112)*width/208))]!;
    expect(sample(0,0)).toBe(0);
    expect(sample(8.5,-15)).toBeGreaterThan(sample(9.4,-15));
    for(const z of parked(t))expect(sample(12.3,z)).toBeGreaterThan(210);
    for(const l of t.lots)if(l.use!=="fuel")expect(sample(l.x+l.width/2,l.z)).toBeGreaterThan(180);
    expect(stands.slice(species.length).flat().map(v=>v.z).sort()).toEqual(parked(t).sort());
  }
});
it("rebuilds the same landscape and keeps the centre of signed walks clear",()=>{
  const t=town(1),a=habitat(t,true);
  expect(a).toEqual(habitat(t,true));
  for(const s of t.stops){
    const {x,z}=s.end;
    const blocked=species.some((name,i)=>a[i]!.some(p=>{
      if(Math.abs(p.z-z)>=1 || p.x*Math.sign(x)<11 || Math.abs(p.x)>Math.abs(x))return false;
      // Only low, walkable fragments on the path itself can enter this strip.
      if(s.kind!=="trail" && s.kind!=="cemetery")return true;
      if(name==="shingle")return p.scale*.47>.035;
      if(name==="bark")return p.scale*.16>.025;
      return true;
    }));
    expect(blocked).toBe(false);
  }
});

it("casts warm light at the open shop and leaves the shuttered motel dark",()=>{
  for(const seed of [2,21]){
    const t=town(seed),{pixels,width,height}=contacts(t,[],false);
    const l=t.lots.find(p=>p.use===(seed===2?"chowder":"motel"))!;
    const x=l.x+l.face*(l.width/2+1);
    // The first bay holds glass in the cafe and boards at the motel.
    const z=l.z+l.face*(l.depth/Math.floor(l.depth/3)-l.depth)/2;
    const v=Math.floor((z+160)*height/320),u=Math.floor((x+112)*width/208);
    const light=pixels[2*(v*width+u)+1]!;
    if(seed===2)expect(light).toBeGreaterThan(0);
    else expect(light).toBe(0);
  }
});

it("keeps coastal grass above the wet strand and clear of the boardwalk",()=>{
  for(const low of [true,false]){
    const t=town(2),clumps=habitat(t,low)[12]!.filter(p=>p.x< -40);
    expect(clumps.length).toBeGreaterThan(700);
    expect(clumps.every(p=>ground(t.site,p.x,p.z)>=.62 && Math.abs(p.z)>1.21)).toBe(true);
    expect(ground(t.site,-65,5)).toBeGreaterThan(ground(t.site,-65,0));
  }
});
it("uses finite directed apertures, with no light through the boarded motel",()=>{
  const t=town(21),l=t.lots.find(a=>a.use==="motel")!,rows=nightFixtures(t);
  expect(rows.length%12).toBe(0);
  expect(rows.every(Number.isFinite)).toBe(true);
  for(let i=0;i<rows.length;i+=12){
    expect(Math.hypot(rows[i+4]!,rows[i+5]!,rows[i+6]!)).toBeCloseTo(1);
    expect(rows[i+8]!*rows[i+9]!).toBeGreaterThan(0);
    expect(Math.abs(rows[i]!-l.x)<l.width/2+.2 && Math.abs(rows[i+2]!-l.z)<l.depth/2).toBe(false);
  }
});

it("rolls the turf between graded streets while keeping pads and paths clear",()=>{
  for(const seed of [1,2,13,17,21,22]){
    const t=town(seed);
    for(const low of [true,false]){
      const {height}=terrain(t.site,low);
      for(const l of t.lots)for(const x of [l.x-l.width/2,l.x+l.width/2])
        for(const z of [l.z-l.depth/2,l.z,l.z+l.depth/2])expect(height(x,z)).toBeCloseTo(2,4);
      for(let z=-120;z<=120;z+=3)for(const x of [-5,0,5,8.5,14])expect(height(x,z)).toBeCloseTo(2,4);
      const y=Array.from({length:46},(_,k)=>height(-22,-12-k));
      expect(Math.max(...y)-Math.min(...y)).toBeGreaterThan(.22);
      for(const stop of t.stops)expect(height(stop.parking.x,stop.parking.z)).toBeCloseTo(2);
    }
  }
});
it("joins sand and turf on a shared grid with sloping normals and rooted sedges",()=>{
  for(const low of [true,false]){
    const t=town(2),m=townMesh(t,low),{height,rows}=terrain(t.site,low);
    const j=rows.findIndex(row=>row[0]![0]===-32);
    const k=rows[j]!.findIndex(p=>p[2]===-20);
    const idx=j*rows[0]!.length+k;
    for(const i of [idx-rows[0]!.length,idx,idx+rows[0]!.length]){
      expect(m.surface[12*i+3]).toBe(-3);
      expect(m.normals[i*3+1]).toBeGreaterThan(.8);
    }
    expect(Math.abs(m.normals[idx*3]!)+Math.abs(m.normals[idx*3+2]!)).toBeGreaterThan(.002);
    const clumps=habitat(t,low)[12]!.filter(p=>p.x> -46 && p.x< -26);
    expect(clumps.length).toBeGreaterThan(90);
    expect(clumps.every(p=>Math.abs(p.y+.022*p.scale-height(p.x,p.z))<1e-5)).toBe(true);
  }
});

it("beds the small trail fragments on the drawn triangles and keeps rut relief shallow",()=>{
  const t=town(17),{x,z}=t.stops.find(s=>s.kind==="trail")!.end;
  for(const low of [false,true]){
    const path=footpath(t,x,z,low),plants=habitat(t,low);
    const chips=(["bark","shingle"] as const).flatMap(name=>plants[species.indexOf(name)]!).filter(p=>p.x>35);
    expect(chips.length).toBeGreaterThan(450);
    expect(chips.every(p=>Math.abs(p.y-path.height(p.x,p.z))<1e-6)).toBe(true);
    const depth=path.rows.flat().map(([a,h,b])=>h-ground(t.site,a,b));
    expect(Math.min(...depth)).toBeGreaterThan(0);
    expect(Math.max(...depth)).toBeLessThan(.13);
    expect(Math.max(...depth)-Math.min(...depth)).toBeGreaterThan(.05);
  }
});
it("roots short grass outside pavement and building pads",()=>{
  const t=town(2);
  for(const low of [false,true]){
    const turf=habitat(t,low)[species.indexOf("tuft")]!;
    expect(turf.length).toBeGreaterThan(700);
    const {height}=terrain(t.site,low);
    expect(turf.every(p=>Math.abs(height(p.x,p.z)-.008-p.y)<1e-6 &&
      [...t.streets,...t.lots].every(r=>!overlaps({...p,width:.5,depth:.5},r)))).toBe(true);
  }
});

it("checks the supplied terrain and rejects a missing or submerged route",()=>{
  const site=fixture(2);
  for(const y of [Number.NaN, Number.POSITIVE_INFINITY, -1]){
    expect(planOn(()=>y,2,0,site).state).toBe("empty");
  }
  expect(planOn(ground,2,0,site)).toEqual(planHighwayTown(2,0,site));
});
