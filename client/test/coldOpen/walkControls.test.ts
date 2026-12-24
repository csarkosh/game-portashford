import { describe, expect, it } from "vitest";
import { MoveButton } from "@csarkosh/engine/sim/core";
import { PRONE_MS, WalkControls } from "../../src/game/coldOpen/walkControls.js";
import { TOUCH_STANCE_BOTTOM } from "../../src/game/coldOpen/walkView.js";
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

  it("sprints on the touch stick's double tap as Down Below does, and lets go when the stick rests", () => {
    const c = new WalkControls();
    const stick = (held: boolean, final = false) => {
      const cmd = { seq:1, moveX:0, moveZ:1, yaw:0, pitch:0, buttons:held ? MoveButton.Sprint : 0 };
      c.move(cmd, final, held);
      return cmd;
    };
    expect(stick(false)).toMatchObject({ buttons:0, moveZ:.52 });
    expect(stick(true).buttons & MoveButton.Sprint).toBeTruthy();
    expect(c.running).toBe(true);
    expect(stick(true).moveZ).toBe(.82);
    expect(stick(true, true).moveZ).toBe(1);
    expect(stick(false)).toMatchObject({ buttons:0, moveZ:.52 });
    expect(c.running).toBe(false);
    // Without the touch flag a sampler's sprint bit is still taken off (Shift is read from the key events).
    expect(forward(c).buttons).toBe(0);
  });

  it("needs a fresh double tap after a pause, and a fresh one leaves a low stance", () => {
    const c = new WalkControls();
    const go = (held: boolean) => {
      const cmd = { seq:1, moveX:0, moveZ:1, yaw:0, pitch:0, buttons:held ? MoveButton.Sprint : 0 };
      c.move(cmd, false, held);
      return cmd;
    };
    go(true);
    c.cancel();
    expect(go(true)).toMatchObject({ buttons:0, moveZ:.52 });
    go(false);
    expect(go(true).buttons & MoveButton.Sprint).toBeTruthy();
    go(false);
    c.posture("C",true,0);
    c.posture("C",false,50);
    expect(c.stance).toBe("crouch");
    c.quickStealth = true;
    expect(go(true).buttons & MoveButton.Sprint).toBeTruthy();
    expect(c.stance).toBe("stand");
    // Held on while ducking again, it does not sprint low or pull the player back up.
    c.posture("C",true,100);
    c.posture("C",false,150);
    expect(c.stance).toBe("crouch");
    expect(go(true)).toMatchObject({ buttons:0, moveZ:.41 });
    expect(c.stance).toBe("crouch");
  });

  it("stands the touch stance button over the stick's 120 px base, which is 20 px up, and hides the engine's lamp button in the Ascent", async () => {
    expect(TOUCH_STANCE_BOTTOM).toBeGreaterThanOrEqual(20 + 120);
    const { readFileSync } = await import("node:fs");
    const hud = readFileSync(new URL("../../src/hud.ts", import.meta.url), "utf8");
    expect(hud).toMatch(/html\.ascent \.touch \.lamp[^{]*\{ display: none !important/);
    expect(hud).toContain(".walk-hud .horn.tap.large { width: 52px; height: 52px; }");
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
