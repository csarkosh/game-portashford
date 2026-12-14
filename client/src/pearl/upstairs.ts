import { nightCode, UNTIL_DAWN } from "../game/town/hours.js";
import { hashN } from "../game/town/groundNoise.js";
import { MeshBuilder, type Vec3 } from "../game/town/meshBuilder.js";
import { glassOffOf, type LitOpening } from "../game/town/windowGeometry.js";

export type Storeys = { front:number; floor:number; count:number; masonry:boolean };

// Rank whole openings, before any camera culling. Street openings use the
// front floor as the datum because the building can step up from the street.
export function upstairs(openings:readonly LitOpening[],levels:ReadonlyMap<number,Storeys>,seed:number){
  const homes:LitOpening[]=[];
  const upper=[];
  for(const w of openings){
    const lv=levels.get(w.building);
    if(!lv || lv.count<2 || w.y-w.tall/2 < (w.street?lv.front:lv.floor)+2.45){
      homes.push(w);
      continue;
    }
    const rank=hashN(w.building^seed,Math.round(w.x*100),Math.round(w.z*100),Math.round(w.y*100));
    upper.push({w,masonry:lv.masonry,rank});
  }
  upper.sort((a,b)=>a.rank-b.rank || a.w.building-b.w.building || a.w.x-b.w.x || a.w.z-b.w.z || a.w.y-b.w.y);
  const lit=Math.round(upper.length*.30);
  const panes=upper.map(({w,masonry,rank},i)=>{
    const on=i<lit;
    if(on)homes.push({...w,code:nightCode(0,UNTIL_DAWN),dark:undefined});
    return {w,masonry,on,variant:Math.floor(rank*7919)%32};
  });
  return {panes,homes,lit};
}

export function curtains(plan:ReturnType<typeof upstairs>,low:boolean){
  const mesh=new MeshBuilder();
  for(const {w,masonry,on,variant} of plan.panes){
    // Leave the town's already dark, unselected windows entirely alone.
    if(!on && w.dark)continue;
    const {x,y,z,nx,nz,wide,tall}=w;
    const depth=glassOffOf(!low && w.street,masonry)-.014;
    const at=(a:number,b:number):Vec3=>[x+nx*depth+nz*a*wide,y+b*tall,z+nz*depth-nx*a*wide];
    // Separate the UV intervals so interpolation cannot cross a variant boundary.
    const u=on?2*variant:-2;
    mesh.polyUv([at(-.5,-.5),at(.5,-.5),at(.5,.5),at(-.5,.5)],
      [[u,0],[u+1,0],[u+1,1],[u,1]],[nx,0,nz],[1,1,1]);
  }
  return mesh.take();
}
