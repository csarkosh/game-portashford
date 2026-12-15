import { expect, it } from "vitest";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { COHORT_GIANT, COHORT_SAPLING, COHORT_SNAG, type TreeInstance } from "@csarkosh/engine/sim/vegetation";
import { roadsideTrees } from "../../src/highwayVerge/roadTrees.js";

const seed = 791, z = 3820;
const x = roadCenterX(seed,z);
function tree(offset: number, cohort = COHORT_GIANT): TreeInstance {
  return { x: x+offset, z, groundH: 12, groundDx: 0, groundDz: 0, species: 0, scale: 1, cohort, hash: 0.43, variant: 0 };
}

it.each([true,false])("keeps a single roadside mesh through the approach, low=%s", low => {
  const pine = tree(-15);
  const alder = tree(18,COHORT_SAPLING);
  const snag = tree(10,COHORT_SNAG);
  const forest = tree(185);
  for (const d of [221,120,75,50,25,5]) {
    const bands = {
      near: d > 150 ? [[],[],[]] : [[pine],[pine],[pine,forest]],
      saplings: [[],[],[]] as TreeInstance[][],
      impostors: [pine], impostorsFill: [snag,alder,forest],
    };
    const draw = roadsideTrees(bands,seed,x,z-d,low);
    expect(bands.near.flat().filter(t => t === pine)).toHaveLength(1);
    expect(bands.near[1]![0]).toBe(pine);
    expect(bands.saplings[1]).toEqual([alder]);
    const mesh = draw.mesh([pine],new Float32Array(4));
    expect(mesh[2]).toBeGreaterThan(d);
    expect(mesh[1]).toBeLessThan(0);
    const cards = new Float32Array(16);
    draw.cards(bands.impostors,bands.impostorsFill,cards);
    expect(cards.slice(0,2)).toEqual(mesh.slice(2));
    expect(cards.slice(8,10)).toEqual(mesh.slice(2));
    expect(cards[4]).toBe(0);
    expect(cards[12]).toBe(0);
  }
});

it.each([true,false])("holds hillside silhouettes beyond the shoulder, low=%s", low => {
  for (const offset of [36,56,87,105]) {
    const hill = tree(offset);
    for (const distance of [0,45,75,110]) {
      const bands = {
        near: [[hill],[hill],[hill]], saplings: [[],[],[]],
        impostors: [], impostorsFill: [hill],
      };
      const draw = roadsideTrees(bands,seed,x,z-distance,low);
      expect(bands.near).toEqual([[],[hill],[]]);
      const mesh = draw.mesh([hill],new Float32Array(4));
      const card = new Float32Array(4);
      draw.cards([],bands.impostorsFill,card);
      expect(card[0]).toBeGreaterThan(Math.hypot(distance,offset));
      expect(card.slice(0,2)).toEqual(mesh.slice(2));
    }
  }
});

it("keeps Medium's full distant tree layer across the handoff on both sides of the road", () => {
  for (const offset of [-20,25,92,142]) {
    const t=tree(offset);
    const bands={ near:[[t],[t],[t]], saplings:[[],[],[]], impostors:[t], impostorsFill:[] };
    const draw=roadsideTrees(bands,seed,x,z-80,false,true);
    const mesh=draw.mesh([t],new Float32Array(4));
    const cards=new Float32Array(8);
    draw.cards([t],[t],cards);
    for(const start of [0,4]){
      expect(cards.slice(start,start+2)).toEqual(mesh.slice(2));
      expect(cards[start+2]).toBeGreaterThanOrEqual(mesh[3]!);
      expect(cards[start+3]).toBeGreaterThan(cards[start+2]!);
    }
    expect(bands.near).toEqual([[],[t],[]]);
  }
});
