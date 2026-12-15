import { facade } from "./buildings.js";
import type { Plan } from "../sim/highwayTown/plan.js";

/** Local rectangular apertures, in the same coordinates as the mesh.
 * Build once at install time and project only the visible rectangles at night. */
export function nightFixtures(t:Plan){
  const rows:number[]=[];
  const down=(x:number,y:number,z:number,width:number,depth:number,reach:number,gain:number)=>{
    rows.push(x,y,z,reach, 0,-1,0,.255, width*.5,depth*.5,gain,.76);
  };
  for(let z=-175;z<=175;z+=32)down(5.5,9.08,z,.88,.45,7.04,.215);
  for(const l of t.lots){
    if(l.use==="motel" || l.use==="net shed" || l.use==="fuel")continue;
    const x=l.x+l.face*(l.width/2+.08);
    for(let level=0;level<l.floors;level++)for(const {door,mid,r} of facade(l,level)){
      const z=l.z+l.face*(mid-l.depth/2);
      rows.push(x,3.63+3.2*level,z,3.55,l.face,0,0,.155,r-.12,door?.64:.78,door?.028:.052,.69);
    }
    if(["chowder","kites","bait","museum"].includes(l.use)){
      for(const at of [.18,l.depth/2,l.depth-.18])down(x+l.face*.55,5.95,l.z+l.face*(at-l.depth/2),.22,.22,1.08,.11);
    }
  }
  for(const {kind,end} of t.stops)if(kind==="pier" || kind==="cannery")
    for(let i=end.x+2;i< -t.site.shore;i+=12)down(i,5.51,end.z+.84,.38,.38,3.4,.245);
  return new Float32Array(rows);
}
