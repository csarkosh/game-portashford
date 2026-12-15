import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { COHORT_GIANT, type TreeInstance } from "@csarkosh/engine/sim/vegetation";
import { hashN } from "../game/town/groundNoise.js";

export const groveNames = ["shelves","garden"] as const;
type Point = [number,number,number];

// The same tree can be in both mesh rings during a hand-off. Use its
// original placement for both the choice of landmark and its orientation.
export function groveLists(seed:number, rings:readonly (readonly TreeInstance[])[], x:number, z:number) {
  const groups=groveNames.map(()=>[] as TreeInstance[]);
  const seen=new Set<TreeInstance>();
  for(const ring of rings) for(const t of ring) {
    if(t.cohort!==COHORT_GIANT || seen.has(t) || (t.x-x)**2+(t.z-z)**2>76**2) continue;
    const p=hashN(seed,Math.floor(t.x),Math.floor(t.z),387);
    if(p<0.045 || p>=0.32 || t.x-roadCenterX(seed,t.z)<34) continue;
    seen.add(t);
    groups[p<0.18 ? 0 : 1]!.push(t);
  }
  return groups;
}

// Vary the vertical reach and spread of each colony around its host.
// Keep the base of the lowest bracket embedded in the bark.
export function varyColony(list:readonly TreeInstance[], matrices:Float32Array) {
  list.forEach((t,i)=>{
    const spread=0.84+0.34*hashN(615,Math.floor(t.x),Math.floor(t.z));
    matrices[16*i+5]=t.scale*spread;
    matrices[16*i+13]=t.groundH+t.scale*(0.29*(1-spread)+0.115*hashN(841,Math.floor(t.x),Math.floor(t.z)));
  });
}

// Model space of a mature conifer, local +Z out from the bark. Build once
// per style. The host matrix supplies scale, orientation and the ground datum.
export function groveGeometry(kind:typeof groveNames[number]) {
  const positions:number[]=[], normals:number[]=[], colors:number[]=[], indices:number[]=[];
  function tri(a:Point,b:Point,c:Point,color:Point) {
    const [x,y,z]=a, u=b[0]-x,v=b[1]-y,w=b[2]-z, r=c[0]-x,s=c[1]-y,t=c[2]-z;
    const nx=v*t-w*s, ny=w*r-u*t, nz=u*s-v*r, len=Math.hypot(nx,ny,nz);
    const i=positions.length/3;
    positions.push(...a,...b,...c);
    for(let j=0;j<3;j++) {
      normals.push(nx/len,ny/len,nz/len);
      colors.push(...color,1);
    }
    indices.push(i,i+1,i+2);
  }
  function quad(a:Point,b:Point,c:Point,d:Point,color:Point) {
    tri(a,b,c,color); tri(a,c,d,color);
  }
  if(kind==="shelves") {
    // Overlapping hoof-shaped brackets with growth zones and pale pores.
    for(let k=0;k<7;k++) {
      const yaw=0.87*Math.sin(k*2.25), height=0.29+0.073*k+0.046*(hashN(832,k)-0.5);
      const width=0.052+0.066*hashN(613,k);
      const sector=(i:number,r:number,h:number):Point=>{
        const a=(i-5)*0.31;
        const x=width*r*Math.sin(a), z=(height<0.5 ? 0.136 : 0.11)+width*r*0.87*Math.cos(a);
        return [-0.026+x*Math.cos(yaw)+z*Math.sin(yaw),
          height+width*(h+0.048*Math.sin(a*4+k)),z*Math.cos(yaw)-x*Math.sin(yaw)];
      };
      for(let i=0;i<10;i++) {
        function ring(r:number,h:number,R:number,H:number,color:Point) {
          quad(sector(i,r,h),sector(i,R,H),sector(i+1,R,H),sector(i+1,r,h),color);
        }
        tri(sector(i,0,0.29),sector(i,0.62,0.16),sector(i+1,0.62,0.16),[0.076,0.028,0.011]);
        ring(0.62,0.16,0.81,0.10,[0.18,0.048,0.016]);
        ring(0.81,0.10,0.93,0.036,[0.37,0.126,0.037]);
        ring(0.93,0.036,1,-0.069,[0.74,0.55,0.30]);
        tri(sector(i,0,-0.24),sector(i+1,1,-0.069),sector(i,1,-0.069),[0.38,0.26,0.136]);
      }
    }
  }
  if(kind==="garden") {
    // Licorice ferns spill over the moss along a broken limb.
    const moss:Point=[0.068,0.092,0.019];
    for(let j=0;j<3;j++) {
      const angle=(j-1)*1.22, y=0.66+0.14*j;
      const at=(x:number,h:number,r:number):Point=>[-0.03+x*Math.cos(angle)+r*Math.sin(angle),y+h,r*Math.cos(angle)-x*Math.sin(angle)];
      quad(at(-0.043,0,0.05),at(0.043,0,0.05),at(0.027,0.065,0.34),at(-0.027,0.065,0.34),moss);
      for(const side of [-1,1]) {
        quad(at(side*0.043,0,0.05),at(side*0.027,0.065,0.34),at(0,0.025,0.34),at(0,-0.075,0.05),[0.046,0.037,0.012]);
      }
      for(let k=0;k<11;k++) {
        const s=(k%2 ? 1 : -1), r=0.145+k*0.019;
        const x=s*(0.038-k*0.001), h=0.016+k*0.0046;
        // Ragged curtains. Each tuft breaks into two finer, unequal
        // strands instead of tapering to one long triangular spike.
        const length=0.065+0.26*hashN(134,j,k);
        const a=at(x-0.008,h-length*0.26,r+0.009), b=at(x+0.008,h-length*0.28,r-0.005);
        quad(at(x-0.018,h,r-0.022),at(x+0.018,h,r+0.022),b,a,moss);
        for(const side of [-1,1]) {
          const dx=x+side*(0.008+0.018*hashN(912,j,k,side));
          const dy=h-length*(side===1 ? 0.61 : 0.48);
          const c=at(dx-0.004,dy,r-0.004), d=at(dx+0.004,dy,r+0.006);
          quad(a,b,d,c,[0.104,0.138,0.034]);
          tri(c,d,at(dx+0.013,h-length*(side===1 ? 1 : 0.71),r+0.002),[0.166,0.201,0.077]);
        }
        if(k%3!==1) continue;
        const sweep=0.11+0.13*hashN(901,j,k);
        const frond=(t:number,w:number):Point=>at(x+s*t*sweep,h+0.33*t-0.47*t*t+0.27*w,r+w+(k-4)*0.018*t);
        for(let n=0;n<8;n++) {
          const t=n/8;
          quad(frond(t,-0.002),frond(t,0.002),frond(t+1/8,0.002),frond(t+1/8,-0.002),moss);
          for(const side of [-1,1]){
            const w=side*(0.038-0.025*t);
            quad(frond(t,0),frond(t+0.053,w*0.74),frond(t+0.124,w),frond(t+0.077,0),[0.066,0.15+0.056*t,0.028]);
          }
        }
      }
    }
  }
  return {positions:new Float32Array(positions),normals:new Float32Array(normals),
    colors:new Float32Array(colors),indices:new Uint32Array(indices)};
}
