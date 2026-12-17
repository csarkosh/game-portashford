import { describe, expect, it } from "vitest";
import { footing } from "../../src/game/coldOpen/footing.js";
import { Hunt } from "../../src/game/coldOpen/hunt.js";
import { along, crossingLight, EDGE, project } from "../../src/game/coldOpen/passage.js";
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
