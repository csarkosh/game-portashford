import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { descentMaze } from "../../src/sim/forest/descent.js";
import { BANK, LANDING, PUMP, WetSteps, shore, wadePace, waterDepthAt } from "../../src/game/forest/mineInside/water.js";

function waterDepth(work: Parameters<typeof waterDepthAt>[0], s: number, d: number, drained: number) {
  return waterDepthAt(work, new Float64Array([s,d]), new Float64Array([0,drained]));
}

describe("boot contact in the workings", () => {
  const work = descentMaze(78, 236).descent!;
  it("follows the pump level back up the ramp and dries the upper approach first", () => {
    const { s, d } = work.landings[1]!;
    expect(waterDepth(work,s,d,0)).toBe(PUMP);
    expect(waterDepth(work,s,d,1)).toBeCloseTo(.02);
    expect(waterDepth(work,s-7,d,0)).toBeGreaterThan(0);
    expect(waterDepth(work,s-7,d,0)).toBeLessThan(PUMP);
    expect(waterDepth(work,s-7,d,1)).toBe(0);
    expect(waterDepth(work,s-12,d,0)).toBe(0);
    expect(waterDepth(work,s,d+7.2,0)).toBeGreaterThan(0);
    expect(waterDepth(work,s,d+7.2,.8)).toBe(0);
  });

  it("keeps the catwalk and bridge dry and follows the irregular wet edge", () => {
    const b = work.spurs[3]!;
    expect(waterDepth(work,b.s,b.d,1)).toBe(0);
    expect(waterDepth(work,b.s+1.2,b.d,1)).toBeCloseTo(.09);
    const bridge = work.vaults.find(v=>v.style==="rift")!;
    expect(waterDepth(work,bridge.s,bridge.d,1)).toBe(0);
    const { s,d } = work.landings[3]!;
    for (let i=0;i<256;i++) {
      const angle = i*Math.PI/128;
      const radius = LANDING*shore(angle,s,d);
      const sample = (k:number) => waterDepth(work,s+k*radius*Math.cos(angle),d+k*radius*Math.sin(angle),1);
      expect(sample(1.01)).toBe(0);
      expect(sample(1-BANK/2)).toBeCloseTo(.037);
      expect(sample(1-BANK)).toBeCloseTo(.074);
    }
    expect(wadePace(0)).toBe(1);
    expect(wadePace(PUMP)).toBeCloseTo(.64);
    expect(wadePace(waterDepth(work,s,d,1))).toBeGreaterThan(.94);
  });

  it("does not step on a cut, retry, pause, or while stopped against a wall", () => {
    const feet = new WetSteps();
    expect(feet.advance(1,1,PUMP,.01)).toBe(0);
    expect(feet.advance(60,10,PUMP,.03)).toBe(0);
    for (let i=0;i<90;i++) expect(feet.advance(60,10,PUMP,1/60)).toBe(0);
    expect(feet.advance(60,10.5,PUMP,0)).toBe(0);
    feet.reset();
    expect(feet.advance(2,12,PUMP,.02)).toBe(0);
  });

  it("alternates sides, carries a short wet tail, then stops at different frame rates", () => {
    for (const hz of [30,60,120]) {
      const boots = new WetSteps();
      const hits: number[] = [];
      const sides: number[] = [];
      for (let i=0;i<hz*5;i++) {
        const s=1.7*i/hz;
        const hit=boots.advance(s,0,s>=1 && s<4 ? PUMP : 0,1/hz);
        if (hit) {
          hits.push(hit);
          sides.push(boots.side);
        }
      }
      const wet=hits.filter(v=>v>0).length;
      expect(wet).toBeGreaterThanOrEqual(5);
      expect(wet).toBeLessThanOrEqual(6);
      expect(hits.length-wet).toBe(2);
      for(let i=1;i<sides.length;i++) expect(sides[i]).toBe(-sides[i-1]!);
    }
  });
});
