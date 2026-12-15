import { footpath, terrain } from "./terrain.js";
import { trailerGeometry } from "../game/town/props/trailerGeometry.js";
import type { TownGround } from "../game/town/townTypes.js";
import { ledgerAside } from "../game/town/faceLedger.js";
import { wallRef } from "../game/town/buildingKit.js";
import { withMat } from "../game/town/materials.js";
import { MeshBuilder, scaled, type Rgb, type Vec3 } from "../game/town/meshBuilder.js";
import { groundSurface } from "../game/town/townSurface.js";
import { ground } from "./fixture.js";
import { type Stop, type Plan } from "../sim/highwayTown/plan.js";
import { next, seededRng } from "../sim/town/rng.js";
import { board, shop, wood, cream, red, iron } from "./buildings.js";

const pine:Rgb=[0.041,0.095,0.068], zinc:Rgb=[0.21,0.255,0.25], sand:Rgb=[0.57,0.48,0.33];
function fishingBoat(m:MeshBuilder,x:number,y:number,z:number) {
  const at=(i:number,j:number,k:number):Vec3=>[x+i,y+j,z+k];
  for(const d of [-1,1]){
    m.poly([at(-3,0,0),at(3,0,0),at(3.6,1.23,0),at(2,0.98,d*1.32),at(-3,1,d*1.32)],[0,0,d],cream,"steel");
    m.prism(at(-3,1,d*1.32),at(2,0.98,d*1.32),0.09,5,red);
  }
  m.box(x-0.4,z,y+0.8,1,0,2.53,1.22,0.15,wood,wood);
  m.box(x+0.52,z,y+0.94,1,0,1,0.92,1.36,cream,cream);
  m.box(x+0.52,z,y+1.46,1,0,1.04,0.97,0.64,iron,iron);
  m.box(x+0.52,z,y+2.34,1,0,1.19,1.05,0.13,red,red);
  m.cylinder(x,z,y+2.46,0.046,3.3,5,iron,iron);
  m.prism(at(-2.9,1,0),at(0,5.4,0),0.019,4,iron);
}
type TrailRange={first:number;end:number;distance:number};
function destination(m:MeshBuilder,t:Plan,s:Stop,low:boolean,trails:TrailRange[]) {
  const {x,z}=s.end, kind=s.kind;
  const at=(a:number,b:number)=>ground(t.site,a,b);
  const y=at(x,z);
  for(const p of s.signs) {
    const d=p.z>z?1:-1;
    m.cylinder(p.x,p.z,2,0.088,3.3,6,wood,wood);
    board(m,wallRef(p.x+d*1.86,p.z+d*0.13,p.x-d*1.86,p.z+d*0.13,0,d),4.3,kind.toUpperCase(),[0.038,0.14,0.102],0.21);
  }
  const dir=x>0?1:-1;
  m.cylinder(dir*13,z+4.3,2,0.1,3.1,6,wood,wood);
  board(m,wallRef(dir*12.8,z+4.3+dir*1.85,dir*12.8,z+4.3-dir*1.85,-dir,0),4,kind.toUpperCase(),iron,0.4);
  const to=kind==="pier"||kind==="cannery"? -t.site.shore+2:x;
  if(kind==="beach"){
    // Transverse grey cedar boards stop at the foredune. The final stretch
    // crosses bare sand. Each plank follows the prepared access grade.
    const r=seededRng(t.dressing^0x424f4152);
    for(let i=-33;i>x+15;i-=.29){
      const h=at(i,z),w=.88+next(r)*.035;
      const c:Rgb=[.22,.195,.16];
      withMat("wood",()=>m.box(i,z,h+.042,0,1,w,.138,.074,c,scaled(c,.77+next(r)*.49)));
      for(const side of [-1,1]){
        const b=z+side*.69;
        m.box(i,b,h-.055,1,0,.148,.09,.104,wood,wood);
        if(!low)m.cylinder(i,b,h+.115,.015,.004,5,iron,iron);
      }
    }
    for(const side of [-1,1]){
      let previous:Vec3|undefined;
      for(let i=-43;i>x+17;i-=3.85){
        const b=z+side*1.07,h=at(i,b),top:Vec3=[i,h+.87,b];
        m.cylinder(i,b,h-.23,.084,1.22,8,wood,wood,.075);
        if(previous){
          const point=(a:number):Vec3=>[previous![0]-a*3.85,previous![1]*(1-a)+a*top[1]-.88*a*(1-a),b];
          for(let k=0;k<6;k++)m.prism(point(k/6),point((k+1)/6),.021,5,wood);
        }
        previous=top;
      }
    }
    return;
  }
  if(kind==="trail" || kind==="cemetery"){
    // The compacted walking strip is lower and smoother than its shoulders.
    const first=m.vertices;
    const {rows}=footpath(t,to,z,low);
    m.grid(rows,[0,-10000,0],{colour:sand,layer:"gravel",uv:(i,j)=>[rows[i]![j]![0],rows[i]![j]![2]]});
    trails.push({first,end:m.vertices,distance:Math.abs(to)});
  }else for(let i=dir*16;dir*i<dir*to;i+=dir*2) {
    if(kind==="wreck" && i< -37)break;
    const q=(a:number,b:number):Vec3=>[a,at(a,b)+0.047,b];
    m.poly([q(i,z-1.3),q(i,z+1.3),q(i+dir*2,z+1.3),q(i+dir*2,z-1.3)],[0,1,0],sand,"gravel",{glow:-7,rank:kind==="wreck"?-1:Math.abs(to)});
  }
  switch(kind) {
    case "pier": case "cannery": {
      const land=-t.site.shore+2;
      m.box((x-2+land)/2,z,1.79,1,0,(land-x+2)/2,2,0.31,wood,wood);
      for(const d of [-1,1]){
        for(let i=x-1;i<land;i+=4){
          m.cylinder(i,z+d*1.83,-1,0.165,4.13,7,wood,iron);
          m.cylinder(i,z+d*1.83,-0.15,0.176,0.74,7,pine,pine);
        }
        m.prism([x-1,3.12,z+d*1.83],[land,3.12,z+d*1.83],0.079,5,wood);
      }
      for(let i=x+2;i<land-2;i+=12){
        m.cylinder(i,z+1.82,2.07,.082,3.68,7,zinc,zinc);
        m.prism([i,5.7,z+1.82],[i,5.79,z+.84],.045,5,iron);
        m.cylinder(i,z+.84,5.56,.31,.22,9,iron,iron,.089);
        m.withGlow(.95,()=>m.cylinder(i,z+.84,5.52,.19,.039,8,cream,cream));
        for(const d of [-1,1]){
          m.cylinder(i-1,z+d*1.54,2.09,.088,.3,7,iron,iron);
          m.prism([i-1.22,2.39,z+d*1.54],[i-.78,2.39,z+d*1.54],.065,5,iron);
        }
      }
      for(let i=0;i<3;i++) fishingBoat(m,land-11-i*10,-0.34,z-7-i%2*3);
      if(kind==="cannery") {
        for(let j=0;j<7;j++) for(const d of [4,11]) {
          const u=x-14+j*5;
          m.cylinder(u,z+d,-1,0.22,j<3?2.7:8.1,7,wood,wood);
          if(j>=3) m.prism([u,7,z+d],[u,9.2,z+7.5],0.17,5,wood);
          if(j>=3 && j<6 && d===11) m.wall(u,z+d,u+4.96,z+d,2,7,[0,0,-1],red,"ribbed");
        }
        m.box(x+1,z+7.5,1.56,1,0,15.4,3.62,.48,wood,wood);
        for(let j=0;j<6;j++) {
          const u=x-14+j*5;
          for(const d of [4,11]){
            m.prism([u,1.84,z+d],[u+5,.19,z+d],.11,5,wood);
            if(j>=3)m.prism([u,6.96,z+d],[u+5,6.96,z+d],.16,5,wood);
          }
          if(j>=3)m.prism([u,9.2,z+7.5],[u+5,9.2,z+7.5],.14,5,wood);
        }
        m.poly([[x+6,7,z+11],[x+16,7,z+11],[x+16,9.2,z+7.5],[x+6,9.2,z+7.5]],[0,1,0],zinc,"sheet");
      } else {
        m.box(x+9,z+6,0.37,1,0,8,1.08,0.36,wood,zinc);
        fishingBoat(m,x+9,-0.3,z+9);
      }
      break;
    }
    case "lookout":
      withMat("stone",()=>m.cylinder(x,z-7,y-.42,2.96,.75,20,zinc,zinc,2.84));
      withMat("steel",()=>{for(let i=0;i<20;i++){
        const rail=(k:number,h:number):Vec3=>[x+2.16*Math.cos(k*Math.PI/10),y+h,z-7+2.16*Math.sin(k*Math.PI/10)];
        m.prism(rail(i,12),rail(i,13.12),.041,5,iron);
        for(const h of [12.62,13.12])m.prism(rail(i,h),rail(i+1,h),.042,5,iron);
      }});
      m.box(x+2.53,z-7,y+.32,1,0,.16,.67,2.2,iron,iron);
      for(const h of [4.7,8.4])m.box(x+(h>6?1.97:2.3),z-7,y+h,1,0,.14,.31,.87,iron,iron);
      withMat("plaster",()=>m.cylinder(x,z-7,y-0.25,2.65,12,16,cream,cream,1.6));
      m.cylinder(x,z-7,y+11.75,2.24,0.43,16,iron,iron);
      m.withGlow(0.86,()=>m.cylinder(x,z-7,y+12.2,1.36,1.9,12,cream,cream));
      for(let i=-1;i<=1;i++) m.cylinder(x+i,z-5.67,y+12.1,0.068,2.1,6,iron,iron);
      m.cylinder(x,z-7,y+14.1,1.95,1.4,12,red,red,0.09);
      break;
    case "wreck":
      for(let i=0;i<10;i++) for(const d of [-1,1]) {
        const b=z+4+i*1.25;
        m.prism([x-3,0.1,b],[x-3+d*(2.2-i*0.12),1.4+0.75*Math.cos(i),b],0.16,5,wood);
      }
      for(const d of [-1,1]) for(let i=0;i<9;i++){
        const u=z+4+i*1.25;
        for(let k=1;k<=3;k++){
          if((i+k)%6===0)continue;
          const rail=(j:number):Vec3=>[x-3+d*(2.2-(i+j)*.12)*k/4,.18+(.31+.15*Math.cos(i+j))*k,u+j*1.25];
          m.prism(rail(0),rail(1),.128,5,wood);
        }
      }
      m.prism([x-3,0.18,z+4],[x-3,0.18,z+17],0.3,7,wood);
      for(const d of [-1,1])for(let i=0;i<9;i++){
        const u=z+4+i*1.25;
        m.prism([x-3+d*.49,.22,u],[x-3+d*.43,.22,u+1.28],.24,5,wood);
        if((i+d)%3===0)m.prism([x-3+d*.45,.16,u],[x-3+d*1.82,.08,u+1.85],.094,5,wood);
      }
      break;
    case "pools": {
      // Water caught on two shelves just above low tide. Follow the slope
      // with the rocks, leaving a horizontal surface inside each rim.
      for(const [u,v,r] of [[x-4.6,z,1.64],[x-4.2,z+4.2,.93]] as const) {
        const h=at(u,v)+.117;
        const ring=(i:number):Vec3=>[u+.69*r*Math.sin(i*Math.PI/10),h,v+1.27*r*Math.cos(i*Math.PI/10)];
        for(let i=0;i<20;i++) {
          const a=ring(i),b=ring(i+1);
          m.poly([[u,h,v],a,b],[0,1,0],zinc,"steel",{glow:-1});
          withMat("stone",()=>m.cylinder(a[0],a[2],h-.37,.2+(i%4)*.064,.43+(i%3)*.041,6,iron,zinc,.19));
        }
      }
      break;
    }
    case "trail":
      // The beach wrack, rocks and trail trees are instanced in habitat.ts.
      break;
    case "cemetery":
      for(let i=0;i<20;i++) {
        const u=x-7+i%5*3.7,v=z+(i<10?1:-1)*(4+Math.floor(i%10/5)*4);
        const base=at(u,v),height=.59+(i%4)*.17;
        withMat("plaster",()=>{
          m.box(u,v,base-.13,1,0,.23,.47,.26,iron,zinc);
          m.box(u,v,base+.08,1,0,.104,.34,height,zinc,zinc);
          m.box(u,v,base+.07+height,1,0,.126,.37,.074,zinc,zinc);
          for(let k=0;k<3;k++)m.box(u-.109,v,base+height-.098*k,1,0,.009,.13+.045*(k%2),.031,iron,iron);
        });
      }
      break;
    case "museum":
      m.box(x,z+3.8,y,1,0,1.52,0.75,0.94,wood,cream);
      for(let i=0;i<9;i++) m.box(x-1+i*0.24,z+3.8+0.2*Math.sin(i),y+0.94,1,0,0.08,0.15,0.1+i%3*0.1,red,cream);
      fishingBoat(m,x-3,y+0.12,z-5);
      break;
    case "kites":
      for(let i=0;i<8;i++) {
        const q=x-2*i,h=5+i%3*1.6;
        m.prism([q,at(q,z-3),z-3],[q+1,h+2,z-3],0.035,5,iron);
        m.poly([[q+1,h+2,z-3],[q+2,h+1,z-3],[q+1,h-0.45,z-3],[q,h+1,z-3]],[0,0,1],i%2?red:cream,"cloth");
        m.prism([q+1,h-0.45,z-3],[q-0.2,h-1.5,z-3],0.039,4,cream);
      }
      break;
    case "motel":
      m.box(x-7,z-4.8,2.05,1,0,4.4,2.5,0.18,cream,cream);
      m.box(x-7,z-4.8,2.24,1,0,4,2.1,0.045,wood,[0.24,0.39,0.36]);
      for(const u of [x-8,x-7.5]) m.prism([u,2.2,z-2.9],[u,3.3,z-2.9],0.055,5,zinc);
  }
}

function landscape(m:MeshBuilder,t:Plan,low:boolean) {
  const r=seededRng(t.dressing), site=t.site;
  // The first shared grid gets one sandbox tag after packing. The same
  // normals and texture coordinates continue across the entire shore.
  const {rows}=terrain(site,low);
  m.grid(rows,[0,-10000,0],{colour:pine,layer:"mud",
    uv:(i,j)=>[rows[i]![j]![0],rows[i]![j]![2]]});
  // This separate surface tag is consumed by the sandbox water branch only.
  m.poly([[-720,0,-720],[-720,0,720],[0,0,720],[0,0,-720]],[0,1,0],[0.05,0.166,0.19],"steel",{glow:-1,rank:site.coast==="dunes"?site.shore:0});
  // Separate weathered, wooded headlands across the inlet with low saddles.
  for(let j=0;j<2;j++) {
    let prev:Vec3|undefined;
    for(let z=-625;z<=625;z+=low?6:3){
      const q=z+j*224;
      const x=-288-j*152+Math.sin(q*.006)*17;
      const aperture=site.coast==="dunes"?Math.min(1,Math.max(0,(Math.abs(z+64)-193)/114)):1;
      const h=aperture*(21+j*26+17*Math.sin(.018*q)+6*Math.sin(.042*q)+1.6*Math.sin(.15*q)+next(r)*3)*Math.min(1,(625-Math.abs(z))*.01);
      const crest:Vec3=[x,h-(1-aperture)*5,z];
      if(prev)m.poly([[prev[0],-3,prev[2]],prev,crest,[x,-3,z]],[1,0,0],pine,"soil");
      prev=crest;
    }
  }
  for(let i=0;i<t.streets.length;i++) {
    const {x,z,width,depth}=t.streets[i]!, y=2.042-i*0.004;
    m.poly([[x-width/2,y,z-depth/2],[x-width/2,y,z+depth/2],[x+width/2,y,z+depth/2],[x+width/2,y,z-depth/2]],
      [0,1,0],iron,groundSurface("asphalt_dark",{x,z}),{glow:i?-5:-6,rank:i});
  }
  for(const d of [-1,1]) for(const x of [d*0.105,d*4.56]) {
    const c:Rgb=Math.abs(x)>1?cream:[0.67,0.44,0.08];
    m.poly([[x-0.062,2.06,-245],[x-0.062,2.06,245],[x+0.062,2.06,245],[x+0.062,2.06,-245]],[0,1,0],c,"painted",{glow:-8});
  }
  for(let z=-175;z<=175;z+=32) {
    const x=8.5;
    m.prism([x,2,z],[x+0.32,12,z],0.165,7,wood);
    withMat("concrete",()=>m.cylinder(x,z,1.96,.204,.33,9,zinc,zinc));
    if(!low) {
      if((z+175)%64===0)withMat("steel",()=>{
        m.cylinder(x+.55,z,9.44,.31,1.12,10,zinc,zinc);
        for(const y of [9.48,10.52])m.cylinder(x+.55,z,y,.34,.065,10,iron,iron);
      });
      for(const a of [-1.2,0,1.2])m.cylinder(x+a,z,11.54,.083,.21,6,iron,iron);
      m.prism([x+.3,10.35,z],[x-1.1,11.5,z],.043,5,zinc);
      m.prism([x+.3,10.35,z],[x+1.1,11.5,z],.043,5,zinc);
    }
    m.box(x,z,11.46,1,0,1.5,0.08,0.1,wood,wood);
    for(const a of [-1.2,0,1.2]) for(let k=0;k<5;k++) {
      const p=(u:number):Vec3=>[x+a,11.6-3.3*u*(1-u),z+32*u];
      m.prism(p(k/5),p((k+1)/5),0.024,3,iron);
    }
    m.prism([x,9,z],[x-3,9.3,z],0.068,5,zinc);
    m.withGlow(2,()=>m.box(x-3,z,9.1,1,0,0.47,0.25,0.18,cream,cream));
  }
  // Individual poured slabs stop at the shop access roads.
  for (const lot of t.lots) {
    const x=lot.x + lot.face*(lot.width/2+1.02);
    if(lot.use==="fuel"||lot.use==="net shed") continue;
    const n=Math.ceil(lot.depth/2);
    for(let i=0;i<n;i++){
      const z=lot.z-lot.depth/2+(i+0.5)*lot.depth/n;
      withMat("concrete",()=>{
        m.box(x,z,1.935,1,0,1.02,lot.depth/(2*n)-.007,.203,zinc,[.34,.34,.32]);
        m.box(x+lot.face*1.045,z,1.97,1,0,.069,lot.depth/(2*n)-.009,.172,zinc,[.42,.41,.39]);
      });
    }
    if(low || (lot.key&3)!==1) continue;
    for(const sign of [-1,1]){
      const z=lot.z+sign*(lot.depth/2-.55);
      m.cylinder(x,z,2.11,.32,.54,8,wood,iron,.43);
      for(let k=0;k<15;k++) {
        const a=k*2.4,h=2.8+.43*next(r);
        m.poly([[x-.07,2.6,z],[x+.07,2.6,z],[x+.56*Math.cos(a),h,z+.56*Math.sin(a)]],[0,1,0],pine,"plant");
      }
    }
  }
  // Short chain-link return at the service yard. Keep the mesh away from paths.
  const yard = t.lots.find(l=>l.use==="fuel" || l.use==="net shed");
  if (yard) {
    const x=yard.x-yard.face*(yard.width/2+1), z=yard.z;
    for (const d of [-4,0,4]) m.cylinder(x,z+d,2,.052,1.92,6,zinc,zinc);
    for (const y of [2.15,3.8]) m.prism([x,y,z-4],[x,y,z+4],.04,5,zinc);
    if (!low) for (let i=-20;i<=20;i++) for (const d of [-1,1]) {
      const a=z+i*.2, h=Math.min(1.65,4-d*i*.2);
      if (h>.01) m.prism([x,2.15,a],[x,2.15+h,a+d*h],.009,3,zinc);
    }
  }
  // The trailer builder only queries anchor, height and deck in this isolated scene.
  const slab: Pick<TownGround,"anchor"|"heightAt"|"deckAt"> = {anchor:{x:0,z:0},heightAt:()=>2.028,deckAt:()=>-Infinity};
  const sinks = {solid:()=>m,glass:()=>m};
  if(site.coast==="inlet") {
    trailerGeometry(slab as TownGround,sinks,{id:1,x:-22,z:25,hx:1,hz:0,boat:"skiff",colour:2,tarp:false,weeds:0.3,lot:-1,seed:t.dressing,length:7,width:2.3},low?"low":"full");

    for(let i=0;i<15;i++) {
      const u=-24+i%5*1.28,y=2+Math.floor(i/5)*0.67;
      for(const h of [0.04,0.62]) m.cylinder(u,31,y+h,0.59,0.054,10,iron,zinc);
      for(let j=0;j<8;j++) m.cylinder(u+0.56*Math.cos(j*0.785),31+0.56*Math.sin(j*0.785),y,0.023,0.65,4,iron,iron);
    }
  }
}

export function townMesh(t:Plan,low=false) {
  return ledgerAside(()=>withMat("wood",()=>{
    const m=new MeshBuilder();
    landscape(m,t,low);
    for(const l of t.lots) shop(m,l,low);
    const trails:TrailRange[]=[];
    for(const s of t.stops) destination(m,t,s,low,trails);
    const mesh=m.take();
    const {rows}=terrain(t.site,low);
    const vertices=rows.length*rows[0]!.length;
    const tag=t.site.coast==="dunes"?-3:-2;
    for(let i=0;i<vertices;i++)mesh.surface[12*i+3]=tag;
    for(const range of trails)for(let i=range.first;i<range.end;i++){
      mesh.surface[12*i+3]=-7;
      mesh.surface[12*i+11]=range.distance;
    }
    return mesh;
  }));
}
