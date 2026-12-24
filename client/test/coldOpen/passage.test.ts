import { describe, expect, it } from "vitest";
import { footing } from "../../src/game/coldOpen/footing.js";
import { Hunt } from "../../src/game/coldOpen/hunt.js";
import { along, crossingAt, crossingLight, crossings, DECKS, EDGE, FRESH, follow, followHome, project, type Crossing, type RoutePoint, type Trial } from "../../src/game/coldOpen/passage.js";
import type { StreetLights } from "../../src/game/town/watchLights.js";

describe("the street home", () => {
  it("reads boards, paving, sidewalk gaps and the two gravel tracks at foot contact", () => {
    const left = { curb:true, runs:[{s0:0,s1:10}], verge:1 };
    const right = { curb:false, runs:[], verge:1 };
    const kinds = ["street","wharf","alley"];
    const plan = {
      decks:[], edges:kinds.map(()=>({sides:[left,right]})),
      streets:kinds.map((kind,id)=>({kind,id,a:{x:0,z:20*id},b:{x:22,z:20*id},width:12,roadway:6,walk:1.5})),
    };
    const at = footing({ plan, anchor:{x:10,z:20}, deckAt:()=>NaN } as unknown as Parameters<typeof footing>[0]);
    expect(at(15,20)).toBe("concrete");
    expect(at(15,24)).toBe("grass");
    expect(at(15,25)).toBe("concrete");
    expect(at(25,25)).toBe("grass");
    expect(at(15,16.5)).toBe("gravel");
    expect(at(15,40)).toBe("wood");
    expect(at(15,60)).toBe("grass");
    for (const z of [59.15,60.85]) expect(at(15,z)).toBe("gravel");
  });

  it("keeps a walker on this side of a hairpin until the next light", () => {
    const route = [{ x:0, z:0, path:0 }, { x:0, z:50, path:50 },
      { x:12, z:50, path:62 }, { x:12, z:0, path:112 }];
    const across = along(route,102);
    const foot = project(route,across,0,22);
    expect(foot.path).toBe(10);
    expect(foot.gap).toBeGreaterThan(EDGE);
    expect(project(route,across,90,112).gap).toBe(0);
  });

  it("warns before a sweep, leaves a side open later and always gives time to cross", () => {
    const pane = { x:10,y:3,z:0,nx:-1,nz:0,width:1,height:1,open:0 };
    const row = { x:0,z:0,path:20,dx:0,dz:1,window:pane,leg:3,offset:0 };
    const lights: StreetLights = { windows:[], lamps:[], alarm:0 };
    const sample = (t: number, x = 0) => {
      lights.windows.length = 0;
      const result = crossingLight(row,t,{ x,z:0 },lights);
      expect(lights.focus).toBe(result.red ? 1 : 0);
      return result;
    };
    expect(sample(11.5)).toMatchObject({ warning:true,red:false });
    expect(sample(2).red).toBe(true);
    expect(sample(2,-5).red).toBe(false);
    for (let i = 0; i < 25; i++) expect(sample(8+i*.1).clear).toBe(true);
    row.leg = 0;
    expect(sample(2,-5).red).toBe(true);
    expect(crossingLight(row,2,{x:0,z:4},lights).red).toBe(false);
    expect(lights.focus).toBe(0);
  });

  it("keeps the shaft lit but turned off the path during the crossing window", () => {
    for (const side of [-1,1]) {
      const pane = { x:10*side,y:3,z:0,nx:-side,nz:0,width:1,height:1,open:0 };
      const row = { x:0,z:0,path:20,dx:0,dz:1,window:pane,leg:0,offset:0 };
      const lights: StreetLights = { windows:[], lamps:[], alarm:0 };
      const centers = new Set<number>();
      for (let i=0;i<240;i++) {
        lights.windows.length = 0;
        const result = crossingLight(row,i/20,row,lights);
        const beam = lights.crossing!;
        expect(beam.strength).toBeGreaterThan(0);
        if (result.clear) {
          expect(beam.center*side-beam.spread).toBeGreaterThan(EDGE);
          expect(result.red).toBe(false);
          expect(lights.focus).toBe(0);
        }
        if (i>=105 && i<116) centers.add(beam.center);
      }
      expect(centers.size).toBeGreaterThan(5);
    }
  });

  it("catches direct contact immediately but respects walls and safe lights", () => {
    for (const [clear,safe] of [[true,false],[false,false],[true,true]] as const) {
      const hunt = new Hunt(() => clear);
      hunt.body = { x:0,z:.6 };
      hunt.step(.016,{x:0,z:0},false,false,safe,false);
      expect(hunt.phase==="caught").toBe(clear && !safe);
    }
  });

  it("responds to sustained running, loses the player in shelter and forgets the trail after fog", () => {
    const hunt = new Hunt(() => true);
    for (let z = 0; z < 50; z++) hunt.step(.2,{x:0,z},true,false,false,false);
    expect(hunt.body).not.toBeNull();
    hunt.step(.1,{x:0,z:50},false,false,true,false);
    expect(hunt.body).toBeNull();
    hunt.reset();
    hunt.step(.1,{x:200,z:0},true,false,false,true);
    expect(hunt.body).toBeNull();
  });
});

// Row on a straight street running along +z, one window on the right.
const pane = () => ({ x:10,y:3,z:0,nx:-1,nz:0,width:1,height:1,open:0 });
const rowOf = (kind: Trial, leg = 0, offset = 0): Crossing => ({ x:0,z:0,path:20,dx:0,dz:1,window:pane(),leg,offset,kind });
// On leg 0 the clock period is 12, so time = phase - offset puts the row at `phase`.
// Later legs run on a shorter clock, so find the period the way the rule does.
const timeAt = (row: Crossing, phase: number) => {
  const period = row.leg ? 10.8+1.45*Math.sin(row.offset) : 12;
  return ((phase*period/12 - row.offset) % period + period) % period;
};
const fresh = (): StreetLights => ({ windows:[], lamps:[], alarm:0 });
// Light for a player at an absolute point (the row is at x 0, z 0; the street runs along +z).
const lightAt = (row: Crossing, phase: number, x: number, z: number) => crossingLight(row,timeAt(row,phase),{ x,z },fresh());
// Stand in the footprint's own frame: `across` from its origin, level with it along the street.
const stand = (row: Crossing, phase: number, across: number) => {
  const s = crossingAt(row,timeAt(row,phase));
  return crossingLight(row,timeAt(row,phase),{ x:s.x+across*row.dz, z:s.z-across*row.dx },fresh());
};

// Captured from the code before footprints could move: [kind, leg, time, crossingAt numbers
// (center, spread, half, lift, twin, strength, shade, phase, active, side, open), then for the
// spots (0,0), (-5,-2), (4,3): [red, warning, clear, ahead, half, low, side]].
const OLD: [string, number, number, (number|boolean|null)[], number[][]][] = [
["watch",0,0,[0,10,3.9,0,null,1,false,1.3,5.8,0,1],[[1,1,0,0,3.9,0,0],[1,1,0,2,3.9,0,0],[1,1,0,-3,3.9,0,0]]],
["watch",0,2.5,[0,10,3.9,0,null,1,false,3.7999999999999994,5.8,0,1],[[1,1,0,0,3.9,0,0],[1,1,0,2,3.9,0,0],[1,1,0,-3,3.9,0,0]]],
["watch",0,5,[25.330337274455864,4.8,3.9,0,null,0.52,false,6.3,5.8,0,0],[[0,0,1,0,3.9,0,0],[0,0,1,2,3.9,0,0],[0,0,1,-3,3.9,0,0]]],
["watch",0,7.5,[24.833841865107363,4.8,3.9,0,null,0.52,false,8.8,5.8,0,0],[[0,0,1,0,3.9,0,0],[0,0,1,2,3.9,0,0],[0,0,1,-3,3.9,0,0]]],
["watch",0,10,[25.861199534075315,4.8,3.9,0,null,0.52,true,11.300000000000002,5.8,0,0],[[0,1,0,0,3.9,0,0],[0,1,0,2,3.9,0,0],[0,1,0,-3,3.9,0,0]]],
["watch",3,0,[4.4480173097287725,6.15,3.9,0,null,1,false,1.3,7.66,1,1],[[1,1,0,0,3.9,0,1],[0,0,0,2,3.9,0,1],[1,1,0,-3,3.9,0,1]]],
["watch",3,2.5,[1.7509547348832397,6.15,3.9,0,null,1,false,3.7999999999999994,7.66,1,1],[[1,1,0,0,3.9,0,1],[0,0,0,2,3.9,0,1],[1,1,0,-3,3.9,0,1]]],
["watch",3,5,[4.449701815073206,6.15,3.9,0,null,1,false,6.3,7.66,1,1],[[1,1,0,0,3.9,0,1],[0,0,0,2,3.9,0,1],[1,1,0,-3,3.9,0,1]]],
["watch",3,7.5,[24.833841865107363,4.8,3.9,0,null,0.52,false,8.8,7.66,1,0],[[0,0,1,0,3.9,0,1],[0,0,1,2,3.9,0,1],[0,0,1,-3,3.9,0,1]]],
["watch",3,10,[25.861199534075315,4.8,3.9,0,null,0.52,true,11.300000000000002,7.66,1,0],[[0,1,0,0,3.9,0,1],[0,1,0,2,3.9,0,1],[0,1,0,-3,3.9,0,1]]],
["duck",0,0,[0,9,2.35,1.32,null,0.92,false,1.3,5.8,0,1],[[1,1,0,0,2.35,0,0],[1,1,0,2,2.35,0,0],[0,1,0,-3,2.35,0,0]]],
["duck",0,2.5,[0,9,2.35,1.32,null,0.92,false,3.7999999999999994,5.8,0,1],[[1,1,0,0,2.35,0,0],[1,1,0,2,2.35,0,0],[0,1,0,-3,2.35,0,0]]],
["duck",0,5,[0,9,2.35,1.32,null,0.92,false,6.3,5.8,0,0],[[1,1,0,0,2.35,0,0],[1,1,0,2,2.35,0,0],[0,1,0,-3,2.35,0,0]]],
["duck",0,7.5,[0,9,2.35,1.32,null,0.92,false,8.8,5.8,0,0],[[1,1,0,0,2.35,0,0],[1,1,0,2,2.35,0,0],[0,1,0,-3,2.35,0,0]]],
["duck",0,10,[0,9,2.35,1.32,null,0.92,true,11.300000000000002,5.8,0,0],[[1,1,0,0,2.35,0,0],[1,1,0,2,2.35,0,0],[0,1,0,-3,2.35,0,0]]],
["duck",3,0,[0,9,2.35,1.32,null,0.92,false,1.2789863219983926,7.66,1,0.9838356323064558],[[1,1,0,0,2.35,0,1],[1,1,0,2,2.35,0,1],[0,1,0,-3,2.35,0,1]]],
["duck",3,2.5,[0,9,2.35,1.32,null,0.92,false,3.738575402764531,7.66,1,1],[[1,1,0,0,2.35,0,1],[1,1,0,2,2.35,0,1],[0,1,0,-3,2.35,0,1]]],
["duck",3,5,[0,9,2.35,1.32,null,0.92,false,6.198164483530671,7.66,1,1],[[1,1,0,0,2.35,0,1],[1,1,0,2,2.35,0,1],[0,1,0,-3,2.35,0,1]]],
["duck",3,7.5,[0,9,2.35,1.32,null,0.92,false,8.657753564296812,7.66,1,0],[[1,1,0,0,2.35,0,1],[1,1,0,2,2.35,0,1],[0,1,0,-3,2.35,0,1]]],
["duck",3,10,[0,9,2.35,1.32,null,0.92,true,11.117342645062951,7.66,1,0],[[1,1,0,0,2.35,0,1],[1,1,0,2,2.35,0,1],[0,1,0,-3,2.35,0,1]]],
["crawl",0,0,[0,9,2,0.74,null,0.92,false,1.3,5.8,0,1],[[1,1,0,0,2,0,0],[0,1,0,2,2,0,0],[0,1,0,-3,2,0,0]]],
["crawl",0,2.5,[0,9,2,0.74,null,0.92,false,3.7999999999999994,5.8,0,1],[[1,1,0,0,2,0,0],[0,1,0,2,2,0,0],[0,1,0,-3,2,0,0]]],
["crawl",0,5,[0,9,2,0.74,null,0.92,false,6.3,5.8,0,0],[[1,1,0,0,2,0,0],[0,1,0,2,2,0,0],[0,1,0,-3,2,0,0]]],
["crawl",0,7.5,[0,9,2,0.74,null,0.92,false,8.8,5.8,0,0],[[1,1,0,0,2,0,0],[0,1,0,2,2,0,0],[0,1,0,-3,2,0,0]]],
["crawl",0,10,[0,9,2,0.74,null,0.92,true,11.300000000000002,5.8,0,0],[[1,1,0,0,2,0,0],[0,1,0,2,2,0,0],[0,1,0,-3,2,0,0]]],
["crawl",3,0,[0,9,2,0.74,null,0.92,false,1.2789863219983926,7.66,1,0.9838356323064558],[[1,1,0,0,2,0,1],[0,1,0,2,2,0,1],[0,1,0,-3,2,0,1]]],
["crawl",3,2.5,[0,9,2,0.74,null,0.92,false,3.738575402764531,7.66,1,1],[[1,1,0,0,2,0,1],[0,1,0,2,2,0,1],[0,1,0,-3,2,0,1]]],
["crawl",3,5,[0,9,2,0.74,null,0.92,false,6.198164483530671,7.66,1,1],[[1,1,0,0,2,0,1],[0,1,0,2,2,0,1],[0,1,0,-3,2,0,1]]],
["crawl",3,7.5,[0,9,2,0.74,null,0.92,false,8.657753564296812,7.66,1,0],[[1,1,0,0,2,0,1],[0,1,0,2,2,0,1],[0,1,0,-3,2,0,1]]],
["crawl",3,10,[0,9,2,0.74,null,0.92,true,11.117342645062951,7.66,1,0],[[1,1,0,0,2,0,1],[0,1,0,2,2,0,1],[0,1,0,-3,2,0,1]]],
["search",0,0,[3.901786424508992,3.45,2.85,0,null,1,false,1.3,5.8,0,1],[[0,0,1,0,2.85,0,0],[0,0,1,2,2.85,0,0],[0,1,0,-3,2.85,0,0]]],
["search",0,2.5,[5.663981837384127,3.45,2.85,0,null,1,false,3.7999999999999994,5.8,0,1],[[0,0,1,0,2.85,0,0],[0,0,1,2,2.85,0,0],[0,1,0,-3,2.85,0,0]]],
["search",0,5,[-0.9698936832494279,3.45,2.85,0,null,0.52,false,6.3,5.8,0,0],[[1,1,0,0,2.85,0,0],[0,0,1,2,2.85,0,0],[0,0,1,-3,2.85,0,0]]],
["search",0,7.5,[-6.166035751283295,3.45,2.85,0,null,0.52,false,8.8,5.8,0,0],[[0,0,1,0,2.85,0,0],[1,1,0,2,2.85,0,0],[0,0,1,-3,2.85,0,0]]],
["search",0,10,[-2.2218812871808544,3.45,2.85,0,null,0.52,true,11.300000000000002,5.8,0,0],[[1,1,0,0,2.85,0,0],[1,1,0,2,2.85,0,0],[0,0,1,-3,2.85,0,0]]],
["search",3,0,[3.8485367832161366,4.050000000000001,2.85,0,null,0.9838356323064558,false,1.2789863219983926,7.66,1,0.9838356323064558],[[1,1,0,0,2.85,0,1],[0,0,1,2,2.85,0,1],[0,1,0,-3,2.85,0,1]]],
["search",3,2.5,[5.742143424335179,4.050000000000001,2.85,0,null,1,false,3.738575402764531,7.66,1,1],[[0,0,1,0,2.85,0,1],[0,0,1,2,2.85,0,1],[0,1,0,-3,2.85,0,1]]],
["search",3,5,[-0.6421501561410066,4.050000000000001,2.85,0,null,1,false,6.198164483530671,7.66,1,1],[[1,1,0,0,2.85,0,1],[0,0,1,2,2.85,0,1],[0,0,1,-3,2.85,0,1]]],
["search",3,7.5,[-6.100717134719838,4.050000000000001,2.85,0,null,0.52,false,8.657753564296812,7.66,1,0],[[0,0,1,0,2.85,0,1],[1,1,0,2,2.85,0,1],[0,0,1,-3,2.85,0,1]]],
["search",3,10,[-2.7644623909147175,4.050000000000001,2.85,0,null,0.52,true,11.117342645062951,7.66,1,0],[[1,1,0,0,2.85,0,1],[1,1,0,2,2.85,0,1],[0,0,1,-3,2.85,0,1]]],
["crowd",0,0,[-3.1,4.65,3.1,0,3.1,1,false,1.3,5.8,0,1],[[1,1,0,0,3.1,0,0],[1,1,0,2,3.1,0,0],[1,1,0,-3,3.1,0,0]]],
["crowd",0,2.5,[-3.1,4.65,3.1,0,3.1,1,false,3.7999999999999994,5.8,0,1],[[1,1,0,0,3.1,0,0],[1,1,0,2,3.1,0,0],[1,1,0,-3,3.1,0,0]]],
["crowd",0,5,[-8,4.65,3.1,0,8,0.52,false,6.3,5.8,0,0],[[0,0,1,0,3.1,0,0],[1,1,0,2,3.1,0,0],[1,1,0,-3,3.1,0,0]]],
["crowd",0,7.5,[-7.803999999999997,4.65,3.1,0,7.803999999999997,0.52,false,8.8,5.8,0,0],[[0,0,1,0,3.1,0,0],[1,1,0,2,3.1,0,0],[1,1,0,-3,3.1,0,0]]],
["crowd",0,10,[-3.1,4.65,3.1,0,3.1,0.52,true,11.300000000000002,5.8,0,0],[[1,1,0,0,3.1,0,0],[1,1,0,2,3.1,0,0],[1,1,0,-3,3.1,0,0]]],
["crowd",3,0,[-3.1,4.65,3.1,0,3.1,0.9838356323064558,false,1.2789863219983926,7.66,1,0.9838356323064558],[[1,1,0,0,3.1,0,1],[1,1,0,2,3.1,0,1],[1,1,0,-3,3.1,0,1]]],
["crowd",3,2.5,[-3.1,4.65,3.1,0,3.1,1,false,3.738575402764531,7.66,1,1],[[1,1,0,0,3.1,0,1],[1,1,0,2,3.1,0,1],[1,1,0,-3,3.1,0,1]]],
["crowd",3,5,[-8,4.65,3.1,0,8,1,false,6.198164483530671,7.66,1,1],[[0,0,1,0,3.1,0,1],[1,1,0,2,3.1,0,1],[1,1,0,-3,3.1,0,1]]],
["crowd",3,7.5,[-8,4.65,3.1,0,8,0.52,false,8.657753564296812,7.66,1,0],[[0,0,1,0,3.1,0,1],[1,1,0,2,3.1,0,1],[1,1,0,-3,3.1,0,1]]],
["crowd",3,10,[-3.1,4.65,3.1,0,3.1,0.52,true,11.117342645062951,7.66,1,0],[[1,1,0,0,3.1,0,1],[1,1,0,2,3.1,0,1],[1,1,0,-3,3.1,0,1]]],
["listen",0,0,[0,10,3.9,0,null,1,false,1.3,5.8,0,1],[[1,1,0,0,3.9,0,0],[1,1,0,2,3.9,0,0],[1,1,0,-3,3.9,0,0]]],
["listen",0,2.5,[0,10,3.9,0,null,1,false,3.7999999999999994,5.8,0,1],[[1,1,0,0,3.9,0,0],[1,1,0,2,3.9,0,0],[1,1,0,-3,3.9,0,0]]],
["listen",0,5,[25.330337274455864,4.8,3.9,0,null,0.52,false,6.3,5.8,0,0],[[0,0,1,0,3.9,0,0],[0,0,1,2,3.9,0,0],[0,0,1,-3,3.9,0,0]]],
["listen",0,7.5,[24.833841865107363,4.8,3.9,0,null,0.52,false,8.8,5.8,0,0],[[0,0,1,0,3.9,0,0],[0,0,1,2,3.9,0,0],[0,0,1,-3,3.9,0,0]]],
["listen",0,10,[25.861199534075315,4.8,3.9,0,null,0.52,true,11.300000000000002,5.8,0,0],[[0,0,1,0,3.9,0,0],[0,0,1,2,3.9,0,0],[0,0,1,-3,3.9,0,0]]],
["listen",3,0,[4.449473228984447,6.15,3.9,0,null,0.9838356323064558,false,1.2789863219983926,7.66,1,0.9838356323064558],[[1,1,0,0,3.9,0,1],[0,0,1,2,3.9,0,1],[1,1,0,-3,3.9,0,1]]],
["listen",3,2.5,[1.7510354981632712,6.15,3.9,0,null,1,false,3.738575402764531,7.66,1,1],[[1,1,0,0,3.9,0,1],[0,0,1,2,3.9,0,1],[1,1,0,-3,3.9,0,1]]],
["listen",3,5,[4.442383321731329,6.15,3.9,0,null,1,false,6.198164483530671,7.66,1,1],[[1,1,0,0,3.9,0,1],[0,0,1,2,3.9,0,1],[1,1,0,-3,3.9,0,1]]],
["listen",3,7.5,[24.833841865107363,4.8,3.9,0,null,0.52,false,8.657753564296812,7.66,1,0],[[0,0,1,0,3.9,0,1],[0,0,1,2,3.9,0,1],[0,0,1,-3,3.9,0,1]]],
["listen",3,10,[25.861199534075315,4.8,3.9,0,null,0.52,true,11.117342645062951,7.66,1,0],[[0,0,1,0,3.9,0,1],[0,0,1,2,3.9,0,1],[0,0,1,-3,3.9,0,1]]]
] as never;

describe("the old kinds of trial", () => {
  it("still read exactly as they did before footprints could move", () => {
    for (const [kind,leg,time,a,lit] of OLD) {
      const row = rowOf(kind as Trial,leg,1.3);
      const r = crossingAt(row,time);
      expect([r.center,r.spread,r.half,r.lift,r.twin ?? null,r.strength,r.shade,r.phase,r.active,r.side,r.open]).toEqual(a);
      [[0,0],[-5,-2],[4,3]].forEach(([x,z],i) => {
        const l = crossingLight(row,time,{x:x!,z:z!},fresh());
        expect([l.red?1:0,l.warning?1:0,l.clear?1:0,l.ahead,l.half,l.low?1:0,l.side]).toEqual(lit[i]);
      });
    }
  });

  it("leaves the six old kinds as they were", () => {
    for (const kind of ["watch","duck","crawl","search","listen","crowd"] as const) for (const leg of [0,2]) for (const time of [0,2.5,5,7.5,10]) {
      const row = rowOf(kind,leg,1.3), r = crossingAt(row,time);
      expect(r.slide).toBe(0);
      expect(r.shift).toBe(0);
      expect(r.armed).toBe(true);
      expect(r.x).toBe(row.x);
      expect(r.z).toBe(row.z);
    }
  });
});

describe("the five new kinds of trial", () => {
  it("runs the wave down the street and rests it", () => {
    const row = rowOf("wave");
    const at = (phase: number) => crossingAt(row,timeAt(row,phase));
    const [a,b,c,d] = [0,4.8,9.59,9.7].map(at);
    expect([a!.slide,b!.slide,d!.slide].map(v => Math.round(v*100)/100)).toEqual([-16,-6.4,-16]);
    expect(c!.slide).toBeCloseTo(3.18,2);
    // Armed (it can strike) only once the fade-in is complete and until the fade-out begins; live (it can warn) from its first moment to its last.
    expect([a!.armed,b!.armed,c!.armed,d!.armed]).toEqual([false,true,false,false]);
    expect([a!.live,b!.live,c!.live,d!.live]).toEqual([true,true,true,false]);
    expect(a!.open).toBe(0);
    expect(b!.open).toBe(1);
    expect(c!.open).toBeLessThan(.02);
    expect(d!.open).toBe(0);
    expect([a!.center,a!.spread,a!.half,a!.lift]).toEqual([0,9,2.6,0]);
    expect(a!.x).toBe(0);
    expect(b!.z).toBeCloseTo(-6.4,9);
    expect(d!.strength).toBe(0);
    expect(b!.strength).toBe(1);
    expect(a!.strength).toBe(0);
  });

  it("fades the light of every new kind in and out over a second, and arms a band only once it is lit", () => {
    for (const kind of FRESH) for (const leg of [0,1,2,3]) for (const offset of [0,1.3,Math.PI/2,3*Math.PI/2]) {
      const row = rowOf(kind,leg,offset), period = leg ? 10.8+1.45*Math.sin(offset) : 12;
      // The strength the window mist draws: the crossing's own, or the shade's floor.
      const drawn: number[] = [];
      for (let t = 0; t <= 2*period; t += .05) {
        const r = crossingAt(row,t);
        drawn.push(Math.max(r.strength,r.shade ? .12 : 0));
        // Never armed under its floor, and a footprint that can strike is a lit one.
        if (r.armed) expect(r.strength).toBeGreaterThanOrEqual(.52);
        const where = crossingLight(row,t,{ x:r.x,z:r.z },fresh());
        if (where.red) expect(r.strength).toBeGreaterThanOrEqual(.52);
      }
      const peak = Math.max(...drawn);
      for (let i = 1; i < drawn.length; i++) expect(Math.abs(drawn[i]!-drawn[i-1]!),`${kind} leg ${leg} offset ${offset} sample ${i}`).toBeLessThanOrEqual(.05*peak+1e-9);
      if (kind === "wave" || kind === "tower") {
        expect(peak).toBeCloseTo(1,9);
        // It rests dark between runs.
        expect(Math.min(...drawn)).toBe(0);
      }
    }
  });


  it("does not strike while a band fades in", () => {
    const row = rowOf("wave");
    const early = stand(row,.6,0), live = stand(row,2,0);
    expect(early.red).toBe(false);
    expect(early.warning).toBe(true);
    expect(live.red).toBe(true);
    expect(stand(row,9.7,0)).toMatchObject({ red:false, warning:false, clear:true });
  });

  it("warns only inside an armed footprint, on both axes", () => {
    const row = rowOf("wave");
    // Phase 0: the band is 16 m up the street; a player at the row's point is far outside it.
    expect(lightAt(row,0,0,0)).toMatchObject({ red:false, warning:false, clear:true });
    expect(lightAt(row,0,0,-16).warning).toBe(true);
    // A player beyond half from the moved footprint never warns or strikes, whatever the lane.
    expect(lightAt(row,4.8,0,0)).toMatchObject({ red:false, warning:false, clear:true });
    expect(lightAt(row,4.8,0,-6.4)).toMatchObject({ red:true, warning:true, clear:false });
    expect(lightAt(row,4.8,0,-6.4+2.5).red).toBe(true);
    expect(lightAt(row,4.8,0,-6.4+2.7).red).toBe(false);
    // A resting wave warns nobody.
    expect(lightAt(row,9.7,0,-16)).toMatchObject({ red:false, warning:false, clear:true });
  });

  it("measures red from the moved footprint and `ahead` from the row's point", () => {
    const wave = rowOf("wave"), tower = rowOf("tower");
    // `ahead` is the distance to the row's point whatever the footprint does.
    for (const [row,phase] of [[wave,0],[wave,4.8],[wave,8],[tower,2],[tower,3],[tower,7.9]] as const) {
      for (const z of [-20,-7,0,3]) expect(lightAt(row,phase,0,z).ahead).toBe(0-z);
    }
    // Wave: red where the footprint is, not at the row's point, until the footprint reaches it.
    expect(lightAt(wave,2,0,-12)).toMatchObject({ red:true, ahead:12 });
    expect(lightAt(wave,2,0,0).red).toBe(false);
    expect(lightAt(wave,4.8,0,0).red).toBe(false);
    expect(lightAt(wave,8,0,0).red).toBe(true);
    expect(lightAt(wave,8,0,-7).red).toBe(false);
    // Tower: the footprint is 5.5 m deep and comes up the street toward the row's point.
    expect(lightAt(tower,3,0,-6.75)).toMatchObject({ red:true, ahead:6.75 });
    expect(lightAt(tower,3,0,0).red).toBe(false);
    expect(lightAt(tower,2,0,0).red).toBe(true);
    expect(lightAt(tower,2,0,-12).red).toBe(false);
  });

  it("does not strike while the tower fades in, even on the shortest later clock", () => {
    // sin(offset) = -1 gives the shortest period, 9.35 s, so the fade-in is the shortest too.
    const row = rowOf("tower",2,3*Math.PI/2);
    expect(1.3*(10.8+1.45*Math.sin(row.offset))/12).toBeGreaterThanOrEqual(1);
    expect(crossingAt(row,timeAt(row,.6)).open).toBeLessThan(1);
    const early = stand(row,.6,0), live = stand(row,2,0);
    expect(early).toMatchObject({ red:false, warning:true });
    expect(live.red).toBe(true);
  });

  it("keeps a dark lane in the shadow trial", () => {
    const row = rowOf("shadow");
    for (let i = 0; i < 10; i++) {
      const phase = i*1.2 + .3, shift = crossingAt(row,timeAt(row,phase)).shift;
      expect(shift).toBeCloseTo(2.2*Math.sin(phase*Math.PI/6),9);
      expect(stand(row,phase,0).red).toBe(false);
      expect(stand(row,phase,1.4).red).toBe(true);
      expect(stand(row,phase,-1.4).red).toBe(true);
      expect(stand(row,phase,.9).red).toBe(false);
    }
  });

  it("leaves the street's edges dark under the tower", () => {
    const row = rowOf("tower");
    expect(stand(row,3,0).red).toBe(true);
    expect(stand(row,3,4.2).red).toBe(false);
    expect(stand(row,3,-4.2).red).toBe(false);
    expect(crossingAt(row,timeAt(row,3)).slide).toBeCloseTo(-6.75,9);
    const rest = crossingAt(row,timeAt(row,8.5));
    expect([rest.armed,rest.open,rest.slide,rest.strength]).toEqual([false,0,0,0]);
  });

  it("parts the crossfire", () => {
    const row = rowOf("cross",0,.7);
    const wide = stand(row,1.5,0), shut = stand(row,4.5,0);
    expect(crossingAt(row,timeAt(row,1.5)).center).toBeCloseTo(-6.6,9);
    expect(crossingAt(row,timeAt(row,4.5)).center).toBeCloseTo(0,9);
    expect(wide.red).toBe(false);
    expect(shut.red).toBe(true);
    expect(stand(row,4.5,3.2).red).toBe(false);
    expect(stand(row,4.5,-3.2).red).toBe(false);
    expect(stand(row,1.5,6.6).red).toBe(true);
    expect(crossingAt(row,timeAt(row,4.5)).shift).toBeCloseTo(2.2*Math.cos(.7),9);
  });

  it("turns the follower toward a target and lets it drift home", () => {
    const row = rowOf("follow");
    const start = followHome(row,0);
    expect(start).toEqual({ across:0, slide:-3 });
    const target = { across:5, slide:-10 };
    let aim = start;
    for (let i = 0; i < 10; i++) aim = follow(row,0,aim,target,.1);
    const left = Math.hypot(target.across-start.across,target.slide-start.slide);
    expect(Math.hypot(target.across-aim.across,target.slide-aim.slide)).toBeCloseTo(left-4.2,2);
    // The footprint follows its aim, and no kind but this one remembers anything.
    const seen = crossingAt({ ...row,aim },0);
    expect([seen.center,seen.slide,seen.spread,seen.half,seen.open,seen.strength]).toEqual([aim.across,aim.slide,2.3,2.3,1,.92]);
    expect(row.aim).toBeUndefined();
    expect(crossingAt(row,0).center).toBe(0);
    // Home sweeps at up to 1.78 m/s; the drift is faster, so the aim settles from any start.
    for (const t0 of [0,3]) {
      let drift = aim, t = t0;
      for (let i = 0; i < 60; i++) { t += .1; drift = follow(row,t,drift,null,.1); }
      const home = followHome(row,t);
      expect(Math.abs(drift.across-home.across)).toBeLessThan(.05);
      expect(Math.abs(drift.slide-home.slide)).toBeLessThan(.05);
    }
    const t = 9;
    expect(follow(row,t,aim,target,0)).toEqual(aim);
    expect(follow(row,t,undefined,target,-1)).toEqual(followHome(row,t));
    expect(follow(row,t,{ across:7,slide:3.5 },{ across:30,slide:30 },1)).toEqual({ across:7,slide:3.5 });
    expect(follow(row,t,{ across:-7,slide:-10 },{ across:-30,slide:-30 },1)).toEqual({ across:-7,slide:-10 });
  });

  it("never puts a footprint past where the row is live", () => {
    for (const kind of ["wave","follow","shadow","tower","cross"] as const) {
      const row = rowOf(kind,0,.4);
      for (let i = 0; i < 200; i++) {
        const r = crossingAt(row,timeAt(row,i*12/200));
        expect(r.slide+r.half).toBeLessThanOrEqual(5.8+1e-9);
        expect(r.slide-r.half).toBeGreaterThanOrEqual(-24);
        expect(r.lift).toBe(0);
      }
    }
    // Even the follower, driven to every corner of its range.
    const row = rowOf("follow");
    for (const aim of [{across:7,slide:3.5},{across:-7,slide:-10}]) {
      const r = crossingAt({ ...row,aim },0);
      expect(r.slide+r.half).toBeLessThanOrEqual(5.8+1e-9);
      expect(r.slide-r.half).toBeGreaterThanOrEqual(-24);
    }
  });
});

describe("which trials stand where, by lanterns lit", () => {
  const route: RoutePoint[] = Array.from({ length: 226 }, (_, i) => ({ x: 0, z: i * 4, path: i * 4 }));   // 900 m, straight
  const lamps = [243, 477, 693].map(p => ({ x: 0, z: p, path: p }));
  const glass = Array.from({ length: 44 }, (_, i) => { const side = i % 2 ? 1 : -1; return { x: 6 * side, y: 3, z: 20 + i * 20, nx: -side, nz: 0, width: 1.6, height: 1.6, open: 0 }; });
  const onLeg = (rows: Crossing[], leg: number) => rows.filter(r => r.leg === leg);

  it("gives each leg its new kinds first", () => {
    for (let layout = 0; layout < 40; layout++) {
      const rows = crossings(route, glass, lamps, 20, layout);
      DECKS.forEach((deck, leg) => {
        const mine = onLeg(rows, leg), kinds = mine.map(r => r.kind);
        // Leg 0's first row is the plain watch; the deal starts at its second.
        const dealt = leg ? kinds : kinds.slice(1);
        if (!leg) expect(kinds[0]).toBe("watch");
        if (dealt.length >= deck.fresh.length) expect([...dealt.slice(0, deck.fresh.length)].sort()).toEqual([...deck.fresh].sort());
        for (const k of dealt) expect([...deck.fresh, ...deck.known]).toContain(k);
      });
      for (const leg of [0, 1, 2, 3]) expect(onLeg(rows, leg).length).toBeGreaterThanOrEqual(leg ? 1 : 2);
    }
  });
  it("deals round after round: a round is the new kinds, then the known ones, and a second round begins with the new kinds again", () => {
    // Leg 1 is 400 m long: seven rows, so its first round (3 new + 4 known, capped by the rows) is followed by the start of a second.
    const longLeg = [100, 500, 600].map(p => ({ x: 0, z: p, path: p }));
    for (let layout = 0; layout < 40; layout++) {
      const mine = onLeg(crossings(route, glass, longLeg, 20, layout), 1).map(r => r.kind!);
      expect(mine.length).toBe(7);
      const deck = DECKS[1]!, round = deck.fresh.length + deck.known.length;
      expect([...mine.slice(0, 3)].sort()).toEqual([...deck.fresh].sort());
      expect([...mine.slice(3, 6)].every(k => deck.known.includes(k))).toBe(true);
      expect(new Set(mine.slice(0, round)).size).toBe(Math.min(round, mine.length));
      expect([...deck.fresh, ...deck.known]).toContain(mine[6]);
    }
    // Leg 0 knows nothing yet: every round of it is the two new kinds.
    for (let layout = 0; layout < 40; layout++) {
      const kinds = onLeg(crossings(route, glass, lamps, 20, layout), 0).map(r => r.kind!);
      expect(kinds.length).toBe(4);
      expect([...kinds.slice(1, 3)].sort()).toEqual(["duck", "wave"]);
      expect(["duck", "wave"]).toContain(kinds[3]);
    }
  });
  it("deals kinds after the grounds have taken their rows", () => {
    for (let layout = 0; layout < 40; layout++) {
      const mine = onLeg(crossings(route, glass, lamps, 20, layout, [{ from: 565, to: 605 }]), 2);
      expect(mine.some(r => r.path >= 559 && r.path <= 611)).toBe(false);
      expect(mine.length).toBeGreaterThanOrEqual(3);
      expect(mine.slice(0, 3).map(r => r.kind).sort()).toEqual([...DECKS[2]!.fresh].sort());
    }
  });
  it("is unchanged without a layout", () => {
    const rows = crossings(route, glass, lamps, 20);
    expect(rows.map(r => [r.kind, r.path, r.offset, r.leg, r.dx, r.dz, glass.indexOf(r.window)])).toEqual(
      [["watch",100,0,0,0,1,4],["watch",160,4.7,0,0,1,7],["watch",320,9.4,1,0,1,15],["watch",400,14.100000000000001,1,0,1,19],["watch",540,18.8,2,0,1,26],["watch",580,23.5,2,0,1,28],["watch",640,28.200000000000003,2,0,1,31],["watch",740,32.9,3,0,1,36],["watch",780,37.6,3,0,1,38],["watch",820,42.300000000000004,3,0,1,40]]);
  });
});
