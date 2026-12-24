import type {Point} from "../../wood/region.js";
import type {World} from "../../wood/world/types.js";
import {onGround} from "../../wood/world/walk.js";

type Verge=Point & {normal:Point};
const layouts=new WeakMap<World,Map<number,Verge[]>>();

// Tree placement and the site meshes share these footprints.
export function vergesOf(world:World,tier:string,site:number) {
  let plans=layouts.get(world);
  if(!plans){ plans=new Map(); layouts.set(world,plans); }
  const key=site+(tier==="low"?3:0);
  const known=plans.get(key);
  if(known)return known;
  const verges:Verge[]=[];
  for(const path of world.paths){
    if(path.site!==site || path.kind==="road" || path.length<9)continue;
    let distance=0,next=7+path.id%4;
    for(let j=1;j<path.line.length;j++){
      const p=path.line[j-1]!,q=path.line[j]!;
      const len=Math.hypot(q.x-p.x,q.z-p.z);
      distance+=len;
      if(distance<next||distance>path.length-2||len<0.01)continue;
      const sign=(verges.length+world.seed+site)%2===0?1:-1;
      for(const s of [sign,-sign]){
        const normal={x:(q.z-p.z)*s/len,z:-(q.x-p.x)*s/len};
        const base={x:p.x+normal.x*(world.half+0.32),z:p.z+normal.z*(world.half+0.32)};
        if(verges.some(h=>Math.hypot(h.x-base.x,h.z-base.z)<10))continue;

        let clear=true;
        for(let x=-2.6;x<2.7;x+=0.52)for(const z of [-0.16,0.6,1.5]){
          const at={x:base.x+x*normal.z+z*normal.x,z:base.z-x*normal.x+z*normal.z};
          if(onGround(world,at,0))clear=false;
        }
        if(!clear)continue;
        verges.push({...base,normal});next=distance+(tier==="low"?26:18);break;
      }
    }
  }
  plans.set(key,verges);
  return verges;
}
