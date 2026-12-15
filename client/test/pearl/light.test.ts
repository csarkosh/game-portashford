import { chooseGame } from "../../src/pearl/selection.js";
import { upstairs, curtains } from "../../src/pearl/upstairs.js";
import { expect,it } from "vitest";
import { gameLook } from "@csarkosh/engine/game/gameLook";
import { DAMP,PORTASHTON_LOOK } from "../../src/look.js";
import { practicalSpill,playLook,skyBreak,ordinaryWindows,roomEmitters,windowSpill } from "../../src/pearl/light.js";
import { hoursCode,nightCode } from "../../src/game/town/hours.js";

it("leaves off, late red protection, exposure and the night stop intact",()=>{
  const base = gameLook(PORTASHTON_LOOK), pearl=playLook(true,"high");
  expect(playLook(false,"high")).toEqual(base);
  expect(pearl.grades[0]).toEqual(base.grades[0]);
  expect(pearl.grades[3]).not.toEqual(base.grades[3]);
  for(const [i,g] of pearl.grades.entries()) {
    const {exposure,overcast,sun,palette:{keepWarm,warmSaturation}}=base.grades[i]!;
    expect([g.sun,g.exposure,g.overcast,g.palette.keepWarm,g.palette.warmSaturation]).toEqual([sun,exposure,overcast,keepWarm,warmSaturation]);
  }
  expect(skyBreak(DAMP,22,true)).toBe(DAMP);
  expect(skyBreak(DAMP,12,true).cloudCover).toBeLessThan(DAMP.cloudCover);
  expect(skyBreak(DAMP,12,false)).toBe(DAMP);
});
const eye = {x:0,z:0}, target = {x:0,z:18};
const home = {x:0,z:8,y:4,wide:1.6,tall:1.8,nx:0,nz:-1,code:nightCode(2,12),building:7,street:true};
const shop = {x:0,z:9,nx:0,nz:-1,tx:1,tz:0,r:1,g:0.74,b:0.42,code:hoursCode({open:9,close:21}),floorY:2};
it("opts out of both the play pulse and the film colour override",()=>{
  expect(ordinaryWindows).toEqual({gain:0,colour:[0,0,0]});
  expect(playLook(true,"low").air).toBeUndefined();
});
it("emits steady light out of lit windows only and leaves daylight clear",()=>{
  const lights=roomEmitters([home,{...home,dark:true},{...home,nz:1},{...home,tall:0}],[]);
  const at=(h:number)=>windowSpill(lights,h,eye,target,"high");
  expect(at(12)).toEqual([]);
  expect(at(16.5)).toEqual([]);
  expect(at(22)).toHaveLength(1);
  expect(at(22)).toEqual(at(22.1));
  expect(at(23.5)).toEqual([]);
  expect(windowSpill(lights,22,eye,target,"low")).toEqual([]);
  const [beam]=at(22);
  expect(beam!.z).toBeLessThan(home.z);
  expect(beam!.width).toBeUndefined();
  expect(beam!.height).toBeUndefined();
  expect(beam!.g).toBeGreaterThan(0.7);
  expect(beam!.radius).toBeCloseTo(.54*Math.sqrt(1.46*1.66));
});
it("follows shop hours, with separate spill for each uncovered pane",()=>{
  const panes=(["none","blinds","papered","display","bricked","boarded"] as const).map((cover,i)=>
    ({s0:i*2,s1:i*2+1.8,head:2.5,sill:0.7,cover} as const));
  const sources=roomEmitters([],[{site:shop,panes}]);
  const beams=windowSpill(sources,19,eye,target,"high");
  expect(beams).toHaveLength(2);
  expect(Math.abs(beams[1]!.x-beams[0]!.x)).toBeCloseTo(6);
  expect(beams[0]!.y).toBeCloseTo(3.6);
  expect(windowSpill(sources,22,eye,target,"high")).toEqual([]);
});

it("keeps soft directional light at live fixtures and out of daylight and low quality",()=>{
  const street={kind:"street",x:0,y:9,z:17,code:nightCode(6,16),range:24,r:1,g:.71,b:.36,strength:1} as const;
  const at=(hour:number,tier:"low"|"high")=>practicalSpill([street,{...street,z:-10},
    {...street,strength:0},{...street,kind:"boat"},{...street,kind:"pier",z:21}],hour,eye,target,tier);
  expect(at(22,"low")).toEqual([]);
  expect(at(12,"high")).toEqual([]);
  const visible=at(22,"high");
  expect(visible).toHaveLength(2);
  for(const l of visible){
    expect(l.ny).toBeLessThan(-.99);
    expect(Math.hypot(l.nx,l.ny,l.nz)).toBeCloseTo(1);
    expect(l.radius).toBeGreaterThan(.5);
    expect([l.width,l.height]).toEqual([undefined,undefined]);
    expect(l.y).toBeCloseTo(8.955);
  }
  const wire=practicalSpill([street],22,eye,target,"high",Array(10).fill({...street,z:8}));
  expect(wire).toHaveLength(5);
  expect(wire.filter(l=>l.radius<.3)).toHaveLength(4);
  expect(practicalSpill(Array(20).fill(street),22,eye,target,"high")).toHaveLength(8);
});

it("fits the glazed entrance between its rails and follows the shop clock",()=>{
  const door={s:5,width:1.1,recess:.6};
  const panes=[{s0:1,s1:3,cover:"none",sill:.4,head:2.6} as const];
  const sources=roomEmitters([], [{site:shop,panes,door}]);
  const at=(hour:number)=>windowSpill(sources,hour,eye,target,"high");
  const [leaf]=at(19);
  expect(leaf).toMatchObject({x:3,nz:-1,entrance:true});
  expect(leaf!.y).toBeCloseTo(3.425);
  expect(leaf!.radius).toBeCloseTo(.54*Math.sqrt(.9*1.05));
  expect(leaf!.width).toBeUndefined();
  expect(leaf!.z).toBeCloseTo(9.54);
  expect(at(22)).toEqual([]);
  expect(at(12)).toEqual([]);
  expect(roomEmitters([], [{site:shop,panes:[],door}])).toEqual([]);
  const pair=roomEmitters([], [{site:shop,panes,door:{...door,width:2.4}}]);
  expect(pair.filter(p=>p.light.entrance)).toHaveLength(2);
  expect(windowSpill([...Array(12).fill(sources[1]),...pair],19,eye,target,"high")).toHaveLength(8);
});
it("only varies existing line and daytime weather values on low",()=>{
  const base=playLook(false,"low"), low=playLook(true,"low");
  expect({...low,finish:base.finish}).toEqual(base);
  expect(low.paletteOnLow).toBeFalsy();
  expect(low.finish.line).toBeGreaterThan(0);
  expect(low.finish.lineFarWeight).toBeLessThan(base.finish.lineFarWeight!);
  expect(skyBreak(DAMP,12,true,"low").mist).toBeGreaterThan(skyBreak(DAMP,12,true).mist);
  expect(skyBreak(DAMP,22,true,"low")).toBe(DAMP);
});

it("selects three of ten upstairs windows independent of camera order and floor elevation",()=>{
  const levels=new Map([[7,{floor:13,front:11,count:3,masonry:true}],[9,{floor:0,front:0,count:1,masonry:false}]]);
  const windows=Array.from({length:10},(_,i)=>({...home,x:i*2,y:i%2?16:19,dark:true as const}));
  const ground=[{...home,y:12.5},{...home,y:15,street:false},{...home,building:9,y:5}];
  const plan=upstairs([...ground,...windows],levels,12);
  expect(plan.lit).toBe(3);
  expect(plan.panes).toHaveLength(10);
  expect(plan.panes).toEqual(upstairs(windows.reverse(),levels,12).panes);
  expect(plan.homes.slice(0,3)).toEqual(ground);
  expect(plan.homes).toHaveLength(6);
  expect(windowSpill(roomEmitters(plan.homes.slice(3),[]),22,eye,target,"high")).toHaveLength(3);
  expect(curtains(plan,false).positions[2]).toBeCloseTo(8.164);
  expect(curtains(plan,true).positions[2]).toBeCloseTo(8.084);
});
it("counts already lit upstairs rooms within the same quota",()=>{
  const homes=Array.from({length:12},(_,i)=>({...home,y:5,x:i}));
  const plan=upstairs(homes,new Map([[7,{floor:0,front:0,count:2,masonry:false}]]),44);
  expect(plan.lit).toBe(4);
  expect(plan.homes).toHaveLength(4);
  expect(curtains(plan,false).indices).toHaveLength(12*6);
});


it("keeps disabled play, the cold open and the drive-in on their original definitions",()=>{
  const normal={name:"game"}, cold={...normal}, drive={...normal}, pearl={name:"Pearl"};
  expect(chooseGame(normal,normal,pearl,false)).toBe(normal);
  expect(chooseGame(normal,normal,pearl,true)).toBe(pearl);
  for(const other of [cold,drive])expect(chooseGame(other,normal,pearl,true)).toBe(other);
});
