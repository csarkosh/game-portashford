import { ground, tussock } from "./fixture.js";
import { type Site, type Plan } from "../sim/highwayTown/plan.js";
import type { Vec3 } from "../game/town/meshBuilder.js";

function cell(axis:number[],p:number) {
  let a=0,b=axis.length-1;
  while(b-a>1){
    const i=(a+b)>>1;
    if(axis[i]!<=p)a=i;
    else b=i;
  }
  return a;
}

// Both the ground and its dressing use the same split along a–c.
function surface(X:number[],Z:number[],rows:Vec3[][]){
  function height(x:number,z:number){
    const i=cell(X,x),j=cell(Z,z);
    const u=(x-X[i]!)/(X[i+1]!-X[i]!),v=(z-Z[j]!)/(Z[j+1]!-Z[j]!);
    const a=rows[i]![j]![1], c=rows[i+1]![j+1]![1];
    return u>v ? a*(1-u)+rows[i+1]![j]![1]*(u-v)+c*v
      : a*(1-v)+rows[i]![j+1]![1]*(v-u)+c*u;
  }
  return {rows,height};
}

export function footpath(t:Plan,to:number,z:number,low:boolean){
  const start=34,n=Math.ceil((to-start)/(low?.55:.32));
  const X=Array.from({length:n+1},(_,i)=>start+i*(to-start)/n);
  const Z=[-1.36,-.96,-.65,-.4,-.18,.14,.38,.64,.94,1.36].map(a=>a+z);
  const rows=X.map(a=>Z.map((q):Vec3=>{
    const offset=q-z;
    const edge=Math.min(1,Math.abs(offset)/1.12);
    const rut=Math.max(0,1-Math.abs(Math.abs(offset+.09*Math.sin(.86*a))-.39)*3.2);
    const rough=tussock(t.site,a*1.55,q*1.55)*.023+tussock(t.site,a*3,q*3)*.012;
    return [a,ground(t.site,a,q)+.049+edge*edge*.035+rough-.012*rut,q];
  }));
  return surface(X,Z,rows);
}

function build(site:Site,low:boolean){
  const coast=site.coast;
  const xs=new Set([-205,-135,-110,-site.shore-3,-site.shore,-site.shore+4,
    -38,-36,-34,-32,-30,-28,-25,-22,-19,-16,-15,-12,-9,-7,-6,0,7,15,27,35,
    38,42,46,50,55,60,65,70,75,80,85,90,97,105,115,125,148,180,217,255,294,330,410]);
  if(coast!=="inlet")for(let x=-40;x>=-site.shore-6;x-=low?2.5:1.75)xs.add(x);
  const zs=new Set([-430,-340,...Array.from({length:101},(_,i)=>i*5-250),340,430]);
  for(const sign of [-1,1]){
    for(const z of [1.4,3.6,7,12,17,22,33,38,40.5,42,43.5,46,48,52,
      site.length/2-23,site.length/2-5])zs.add(z*sign);
  }
  const range=coast==="dunes"?46:20;
  for(let z=-range;z<=range;z+=low?2:1)zs.add(z);
  // Densify the walkable verge, keeping the same coarse grid in the distance.
  for(let x=-35;x< -7;x+=low?1.5:1)xs.add(x);
  for(let z=-82;z<=82;z+=low?2:1)zs.add(z);
  const X=[...xs].sort((a,b)=>a-b),Z=[...zs].sort((a,b)=>a-b);
  const rows=X.map(x=>Z.map((z):Vec3=>[x,ground(site,x,z),z]));
  return surface(X,Z,rows);
}

const grids=new WeakMap<Site,{low:boolean;grid:ReturnType<typeof build>}>();
export function terrain(site:Site,low:boolean){
  const found=grids.get(site);
  if(found?.low===low)return found.grid;
  const grid=build(site,low);
  grids.set(site,{low,grid});
  return grid;
}
