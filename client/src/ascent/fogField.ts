import type { AirLight } from "@csarkosh/engine/game/airLights";
import type { Building } from "../sim/town/types.js";
import { bearingU } from "../sim/town/bearings.js";

export const SPAN=384;
export const PERIOD=48;
type Point={x:number;z:number};
const sat=(x:number)=>Math.min(1,Math.max(0,x));

// Metre grid locked to town coordinates. Cache distance to either street,
// the deck level, window spill and loss of skylight close to buildings.
export function streetField(left:number,back:number,route:Point[],branch:Point[]|undefined,
  ground:(x:number,z:number)=>number,windows:readonly AirLight[],buildings:readonly Building[]) {
  const data=new Uint8Array(SPAN*SPAN*4);
  const gap=new Float32Array(SPAN*SPAN).fill(32*32);
  for(let i=0;i<data.length;i+=4) data[i]=255;
  for(const lane of branch?[route,branch]:[route]) {
    const levels=lane.map(p=>Math.max(.16,ground(p.x,p.z)));
    for(let k=1;k<lane.length;k++) {
      const a=lane[k-1]!, b=lane[k]!, dx=b.x-a.x,dz=b.z-a.z;
      const len=dx*dx+dz*dz;
      if(!len) continue;
      const x0=Math.max(left,Math.ceil(Math.min(a.x,b.x)-32)),x1=Math.min(left+SPAN-1,Math.max(a.x,b.x)+32);
      const z0=Math.max(back,Math.ceil(Math.min(a.z,b.z)-32)),z1=Math.min(back+SPAN-1,Math.max(a.z,b.z)+32);
      for(let z=z0;z<=z1;z++) for(let x=x0;x<=x1;x++){
        const t=sat(((x-a.x)*dx+(z-a.z)*dz)/len);
        const d=(x-a.x-t*dx)**2+(z-a.z-t*dz)**2, i=(z-back)*SPAN+x-left;
        if(d>=gap[i]!) continue;
        gap[i]=d;
        data[4*i]=Math.round(Math.sqrt(d)*255/32);
        data[4*i+1]=Math.min(255,Math.round((levels[k-1]!*(1-t)+levels[k]!*t)*4));
      }
    }
  }
  function stamp(p:Point,r:number,c:number,weight:(x:number,z:number)=>number){
    const x0=Math.max(left,Math.ceil(p.x-r)), z0=Math.max(back,Math.ceil(p.z-r));
    const x1=Math.min(left+SPAN-1,p.x+r),z1=Math.min(back+SPAN-1,p.z+r);
    for(let z=z0;z<=z1;z++) for(let x=x0;x<=x1;x++){
      const i=((z-back)*SPAN+x-left)*4+c;
      data[i]=Math.max(data[i]!,Math.round(255*sat(weight(x-p.x,z-p.z))));
    }
  }
  for(const w of windows) stamp(w,14,2,(x,z)=>{
    const depth=x*w.nx+z*w.nz,side=x*w.nz-z*w.nx;
    if(depth<0) return 0;
    return sat(1-depth/14)**2*sat(1-Math.abs(side)/(2.8+.44*depth))**2;
  });
  for(const b of buildings) {
    if(b.kind==="pier") continue;
    const u=bearingU(b.bearing);
    stamp(b.centre,b.halfAcross+b.halfAlong+9,3,(x,z)=>{
      const near=Math.max(Math.abs(x*u.x+z*u.z)-b.halfAlong,Math.abs(x*u.z-z*u.x)-b.halfAcross);
      return sat(1-near/9)*sat(b.height/7);
    });
  }
  return data;
}

// Tileable gradient and cellular noise. Generate once, then let the GPU
// interpolate it in all three dimensions as the wind carries it past.
export function cloudTile() {
  let seed=921;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const n=PERIOD, data=new Uint8Array(n**3*4);
  function lattice(cells:number) {
    const nodes=Float32Array.from({length:cells**3*3},random);
    const index=(x:number,y:number,z:number)=>3*((z+cells)%cells*cells*cells+(y+cells)%cells*cells+(x+cells)%cells);
    const fade=(a:number)=>a*a*a*(a*(a*6-15)+10);
    function perlin(x:number,y:number,z:number){
      const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);
      const fx=x-ix,fy=y-iy,fz=z-iz,tx=fade(fx),ty=fade(fy),tz=fade(fz);
      let s=0;
      for(let c=0;c<=1;c++) for(let b=0;b<=1;b++) for(let a=0;a<=1;a++) {
        const i=index(ix+a,iy+b,iz+c);
        const d=(nodes[i]!-.5)*(fx-a)+(nodes[i+1]!-.5)*(fy-b)+(nodes[i+2]!-.5)*(fz-c);
        s+=d*(a?tx:1-tx)*(b?ty:1-ty)*(c?tz:1-tz);
      }
      return s;
    }
    function worley(x:number,y:number,z:number){
      let d=1;
      for(let k=Math.floor(z)-1;k<=Math.floor(z)+1;k++)for(let j=Math.floor(y)-1;j<=Math.floor(y)+1;j++)for(let h=Math.floor(x)-1;h<=Math.floor(x)+1;h++){
        const i=index(h,j,k);
        d=Math.min(d,(h+nodes[i]!-x)**2+(j+nodes[i+1]!-y)**2+(k+nodes[i+2]!-z)**2);
      }
      return 1-Math.sqrt(d);
    }
    return {perlin,worley};
  }
  const a=lattice(4), b=lattice(8), c=lattice(16);
  let i=0;
  for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++) {
    const u=x*4/n,v=y*4/n,w=z*4/n;
    const wide=a.perlin(u,v,w), mid=b.perlin(u*2,v*2,w*2),fine=c.perlin(u*4,v*4,w*4);
    const cell=b.worley(u*2,v*2,w*2);
    data[i++]=Math.round(255*sat(.5+wide*1.45+mid*.82+fine*.41));
    data[i++]=Math.round(255*cell);
    data[i++]=Math.round(255*sat(.5+mid*1.65+fine*.87));
    data[i++]=Math.round(255*sat(.5+wide*2));
  }
  return data;
}
