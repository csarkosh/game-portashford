import { describe, expect, it } from "vitest";
import { MoveButton } from "@csarkosh/engine/sim/core";
import { PRONE_MS, WalkControls } from "../../src/game/coldOpen/walkControls.js";
import { fillBanks } from "../../src/game/coldOpen/roadFog.js";

function forward(controls: WalkControls, final = false) {
  const cmd = { seq:1, moveX:0, moveZ:1, yaw:0, pitch:0, buttons:MoveButton.Sprint };
  controls.move(cmd,final);
  return cmd;
}

describe("walking home", () => {
  it("requires a fresh hold after pause, even on a stale sprint sample or the last stretch", () => {
    const controls = new WalkControls();
    for (const key of ["ShiftLeft", "ShiftRight", "touch"]) {
      controls.run(key,true);
      expect(forward(controls).buttons & MoveButton.Sprint).toBeTruthy();
      controls.cancel();
      expect(forward(controls)).toMatchObject({ buttons:0, moveZ:.52 });
      expect(forward(controls,true)).toMatchObject({ buttons:0, moveZ:.52 });
      controls.run(key,true);
      expect(forward(controls,true).moveZ).toBe(1);
      controls.run(key,false);
      expect(forward(controls).buttons).toBe(0);
    }
  });

  it("cancels a pending tap, lowers on a hold and never sprints while low", () => {
    const c = new WalkControls();
    c.posture("C",true,0);
    c.cancel();
    c.posture("C",false,40);
    expect(c.stance).toBe("stand");
    c.posture("C",true,50);
    c.posture("C",false,100);
    c.run("ShiftLeft",true);
    expect(c.stance).toBe("crouch");
    expect(forward(c)).toMatchObject({buttons:0,moveZ:.25});
    c.posture("touch",true,200);
    c.step(1,200+PRONE_MS);
    expect(c.stance).toBe("prone");
    expect(c.drop).toBe(1.15);
    c.posture("touch",false,800);
    expect(forward(c,true)).toMatchObject({buttons:0,moveZ:.125});
  });

  it("keeps distant banks fixed across a grid change and clear of an approaching turn", () => {
    const route = [{x:0,z:0,path:0}, {x:0,z:100,path:100}, {x:60,z:100,path:160}];
    const centres = (tile:number) => {
      const m = new Float32Array(16*512);
      const count = fillBanks(m,route,0,tile,() => 2);
      return Array.from({length:count}, (_,i) => [m[16*i+12],m[16*i+14]]);
    };
    for (const tile of [0,1]) {
      const banks = centres(tile);
      expect(banks).toContainEqual([10,75]);
      expect(banks).toContainEqual([25,110]);
      expect(banks).not.toContainEqual([10,100]);
    }
  });

  it("closes the banks across the channel beside the dock, leaving the route clear", () => {
    const route = [{ x:0, z:0, path:0 }, { x:0, z:80, path:80 }];
    const m = new Float32Array(16*289);
    const count = fillBanks(m,route,0,0,x => x < -2 ? -3 : 2.6);
    const centres = Array.from({ length: count }, (_,i) => [m[16*i+12], m[16*i+14]]);
    expect(centres).toContainEqual([0,-10]);
    expect(centres).toContainEqual([10,15]);
    expect(centres).toContainEqual([-10,15]);
    expect(centres).not.toContainEqual([0,10]);
    // The tide must never pull a bank below the deck.
    for (let i=0; i<count; i++) {
      const x=m[16*i+12]!, z=m[16*i+14]!;
      const crest=m[16*i+13]! + m[16*i+5]! - 2.6;
      expect(crest).toBeCloseTo(1.5*(.48+2.8+.65*Math.sin(x*1.9+z*.4)), 5);
      if (x<0 && z>=0) {
        const eyeHeight=(2.6+1.6-m[16*i+13]!)/m[16*i+5]!;
        // Even at the lowest point of a rolling crest, the viewer sees
        // solid fog at eye height.
        expect(eyeHeight+.15).toBeLessThan(.6);
      }
    }
  });
});
