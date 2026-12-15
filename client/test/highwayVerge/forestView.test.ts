import { expect, it } from "vitest";
import { forestCard } from "../../src/highwayVerge/forestCard.js";
import { forestView } from "../../src/highwayVerge/forestView.js";

it("culls whole trees, keeps overhanging branches and reuses the original rows on a turn", () => {
  const matrices = new Float32Array(16*5);
  const grads = new Float32Array(2*5);
  const bands = new Float32Array(4*5);
  [100,-120,-12,190,80].forEach((z,i) => {
    matrices[16*i+14] = z;
    grads.set([i,-i],2*i);
    bands.set([i===4 ? 100 : -2, i===4 ? 110 : -1, 125+i, 150],4*i);
  });
  const rows: number[][] = [];
  const view = forestView((_key, m, attrs) => {
    rows.length=0;
    for (let i=0;i<m.length/16;i++) rows.push([m[16*i+14]!,attrs.groundGrad![2*i]!,attrs.fadeBands[4*i+2]!]);
  });
  const pose={x:0,z:0,yaw:0,pitch:0,fov:1.1,aspect:1.5};
  view.look(pose);
  view.replace(1,matrices,{groundGrad:grads,fadeBands:bands});
  expect(rows).toEqual([[100,0,125],[-12,2,127]]);
  view.look({...pose,yaw:Math.PI});
  expect(rows).toEqual([[-120,1,126],[-12,2,127]]);
  view.look({...pose,z:50});
  expect(rows).toEqual([[100,0,125],[190,3,128]]);
});

it("trims transparent sides without clipping a single asymmetric branch or moving its UVs", () => {
  const size=64;
  const pixels=new Uint8Array(size*size*4);
  const quad={width:10,height:30};
  expect(forestCard(quad,pixels,size)).toBeNull();
  for(let y=0;y<size;y++){
    pixels[(size*y+32)*4+3]=255;
    if(y===42) pixels[(size*y+6)*4+3]=128;
  }
  const {uvs,positions}=forestCard(quad,pixels,size)!;
  let area=0;
  for(let i=0;i<uvs.length;i+=8){
    const left=uvs[i]!, right=uvs[i+2]!, bottom=uvs[i+1]!, top=uvs[i+5]!;
    expect(left*size).toBeLessThan(32);
    expect(right*size).toBeGreaterThan(32);
    if(bottom*size<=42 && top*size>42) expect(left*size).toBeLessThanOrEqual(6);
    area+=(right-left)*(top-bottom);
    expect(positions[i*3/2]).toBeCloseTo((left-0.5)*quad.width);
    expect(positions[i*3/2+1]).toBeCloseTo((bottom-0.5)*quad.height);
  }
  expect(area).toBeLessThan(0.4);
});
