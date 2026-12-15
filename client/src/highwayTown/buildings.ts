import { cutWall, wat, wallRef, wbox, wquad, type WallRef } from "../game/town/buildingKit.js";
import { withMat } from "../game/town/materials.js";
import { type MeshBuilder, type Rgb, type Vec3, scaled } from "../game/town/meshBuilder.js";
import { signs, firstSignLayer } from "./lettering.js";
import { textPixels } from "../game/town/signFont.js";
import { wallFrame, type Surface } from "../game/town/townSurface.js";
import type { Lot } from "../sim/highwayTown/plan.js";

export const wood: Rgb = [0.19, 0.125, 0.077], iron: Rgb = [0.061, 0.078, 0.081];
export const cream: Rgb = [0.82, 0.75, 0.58], red: Rgb = [0.46, 0.081, 0.037];
const paints: Rgb[] = [[0.23,0.35,0.34],[0.42,0.31,0.21],[0.64,0.61,0.47],red,[0.21,0.26,0.29],[0.61,0.45,0.19]];
export function board(m: MeshBuilder, w: WallRef, y: number, word: string, bg: Rgb, glow = 0) {
  const k = Math.min(0.103, (w.length - 0.24) / textPixels(word));
  const index=signs.indexOf(word);
  if(index<0)throw Error("Missing board "+word);
  const span=Math.min(w.length-.18,word.length*k*6.7);
  const start=(w.length-span)/2, v=(index%8)/8;
  wbox(m,w,0,w.length,y-0.14,y+7*k+0.14,0,0.105,bg,bg,true,"boards");
  wquad(m,w,start,y-.08,start+span,y+7*k+.08,.125,cream,undefined,{
    clear:1,glow:-10,dirt:glow,seed:firstSignLayer+Math.floor(index/8),
    uvs:[[0,v+.123],[1,v+.123],[1,v+.002],[0,v+.002]],
  });
  for(const a of [y-.12,y+7*k+.12])wbox(m,w,0,w.length,a-.019,a+.019,.103,.134,scaled(cream,.68));
}
export function facade(l:Lot,level:number) {
  const shed=l.use==="net shed",bays=Math.floor(l.depth/(shed?4:3)),step=l.depth/bays;
  return Array.from({length:bays},(_,i)=>{
    const door=!level && (i===Math.floor(bays/2) || (l.use==="motor inn" && i%2===0));
    return {door,mid:(i+.5)*step,r:door?(shed?1.7:.64):Math.min(1.28,step*.38)};
  });
}

export function shop(m: MeshBuilder, l: Lot, low: boolean) {
  const { x, z, use, depth: d, width, face: f } = l;
  const a = x + f*width/2, b = x - f*width/2, lo = z-d/2, hi = z+d/2;
  const h = 2 + 3.95 + (l.floors-1)*3.2 + (use === "grange" ? 1.4 : 0);
  const color = paints[(l.key >>> 0) % paints.length]!;
  const front = wallRef(a,z-f*d/2,a,z+f*d/2,f,0);
  if (use === "fuel") {
    for (const i of [-1,1]) for(const j of [-1,1]) m.cylinder(x+i*3,z+j*3,2,0.12,4.3,8,cream,cream);
    m.box(x,z,6.25,1,0,width/2,d/2,0.38,red,iron);
    board(m,front,5.97,"GAS",red,0.45);
    for(const u of [-2,2]) {
      m.box(x,z+u,2,1,0,0.55,0.46,1.65,red,cream);
      m.box(x+f*0.53,z+u,2.95,1,0,0.08,0.34,0.45,cream,cream);
      m.prism([x,3.4,z+u+0.52],[x+0.5,2.18,z+u+0.83],0.047,6,iron);
    }
    return;
  }
  const closed = use === "motel", shed = use === "net shed";
  const parapet = use === "chowder" || use === "kites" || use === "bait" || use === "museum";
  const wall = (w: WallRef): Surface => ({ layer: shed ? "planks_weathered" : parapet ? "siding_painted" : "shingle_siding",
    frame:wallFrame(w.ax,w.az,w.tx,w.tz,2), tint:scaled(color,1.85), wearKind:"peel",
    wear:p=>Math.min(0.92, (closed ? 0.52 : 0.1) + Math.max(0,3.3-p[1])*0.3) });
  const openings = [];
  for(let level=0;level<l.floors;level++) for(const {door,mid,r} of facade(l,level)){
    const s = mid-r, e = mid+r, bottom = 2 + level*3.2 + (door ? 0.04 : 0.79), top = 4.46+level*3.2;
    openings.push({s0:s,s1:e,y0:bottom,y1:top});
    const dark = door || closed || shed;
    wquad(m,front,s,bottom,e,top,-0.14,dark ? wood : [0.085,0.145,0.18],dark ? "boards":"painted",{glow:dark?0:-9});
    for(const u of [s,e]) wbox(m,front,u-0.054,u+0.054,bottom-0.06,top+0.09,-0.16,0.075,cream);
    for(const y of [bottom,top]) wbox(m,front,s,e,y-0.052,y+0.052,-0.16,0.13,cream);
    if(door && !shed){
      wquad(m,front,s+.14,bottom+.87,e-.14,top-.17,-.106,iron,"painted",{glow:closed?0:-9});
      wbox(m,front,s+.07,e-.07,bottom+.08,bottom+.26,-.13,-.095,iron,iron,true,"steel");
      wbox(m,front,e-.135,e-.09,bottom+.73,bottom+1.19,-.14,-.012,cream);
    }
    if(!dark) {
      wbox(m,front,s-.12,e+.12,bottom-.125,bottom-.047,-.04,.18,cream);
      wbox(m,front,s-.13,e+.13,top+.08,top+.155,0,.17,iron);
      if(!low && !level)for(const j of [s+r*.5,e-r*.5])wbox(m,front,j-.016,j+.016,top-.38,top,-.12,-.02,cream);
      wbox(m,front,mid-0.035,mid+0.035,bottom,top,-0.13,0,cream);
      wbox(m,front,s,e,top-0.39,top-0.34,-0.135,0,iron);
    }
  }
  cutWall(m,front,2,h,h,openings,color,()=>wall(front));
  for(const j of [.14,d-.14])wbox(m,front,j-.105,j+.105,2.12,h,.01,.14,cream);
  for(const j of [-1,1]){
    const v=z+j*(d/2-.25);
    m.cylinder(a+f*.19,v,2.12,.063,h-2.2,7,iron,iron);
    m.prism([a+f*.19,2.32,v],[a+f*.48,2.13,v],.063,6,iron);
  }
  const rear = wallRef(b,lo,b,hi,-f,0);
  wquad(m,rear,0,2,d,h,0,color,wall(rear));
  for(const j of [-1,1]) {
    const end = z+j*d/2, w = wallRef(x-width/2,end,x+width/2,end,0,j);
    wquad(m,w,0,2,width,h,0,color,wall(w));
    wbox(m,w,0,width,2,2.34,0,.08,iron,iron,true,"plaster");
    if(!low && !shed){
      wbox(m,w,width*.55,width*.55+.38,3.1,3.65,0,.18,iron,iron,true,"steel");
      wbox(m,w,width*.55+.13,width*.55+.18,2.25,h-.2,0,.09,iron);
    }
    if(!low && shed) for(let i=0.2;i<width;i+=0.53) wbox(m,w,i,i+0.045,2,h,0,0.045,wood);
    if(!parapet) m.poly([[a,h,end],[x,h+1.95,end],[b,h,end]],[0,0,j],color,"boards");
    if (!low && !shed) for (const u of [2,width-2]) {
      wbox(m,w,u-0.82,u+0.82,2.96,4.53,0,0.07,cream);
      wquad(m,w,u-0.73,3.05,u+0.73,4.44,0.11,closed?wood:iron,closed?"boards":"painted",{glow:closed?0:-9});
    }
  }
  if(parapet) {
    m.box(x,z,h,1,0,width/2+0.19,d/2+0.17,0.2,iron,iron);
    wbox(m,front,0,d,h-0.08,h+0.72,-0.23,0.08,color);
    wbox(m,front,-0.14,d+0.14,h+0.73,h+0.88,-0.29,0.19,cream);
    const canvas:Rgb=use==="bait"?[.085,.21,.16]:[.34,.069,.042];
    const strips=Math.ceil(d/.42);
    for(let i=0;i<strips;i++){
      const s=i*d/strips,e=(i+1)*d/strips,c=i%4===0?scaled(cream,.59):canvas;
      m.poly([wat(front,s,4.91,.13),wat(front,s,4.48,1.63),wat(front,e,4.48,1.63),wat(front,e,4.91,.13)],[0,1,0],c,"cloth");
      wquad(m,front,s,4.32,e,4.49,1.63,c,"cloth");
    }
    for(const u of [.18,d*.5,d-.18]){
      m.prism(wat(front,u,4.04,.1),wat(front,u,4.46,1.61),.026,5,iron);
      m.prism(wat(front,u,4.85,.1),wat(front,u,4.46,1.61),.032,5,iron);
      if(!low){
        m.prism(wat(front,u,5.98,0),wat(front,u,6.11,.63),.036,5,iron);
        m.cylinder(a+f*.63,z+f*(u-d/2),5.98,.18,.15,8,iron,iron,.059);
        m.withGlow(.56,()=>m.cylinder(a+f*.63,z+f*(u-d/2),5.965,.109,.029,8,cream,cream));
      }
    }
  } else for (const j of [-1,1]) {
    const edge = x+j*(width/2+0.43);
    const p:Vec3[]=[[edge,h-0.18,lo-0.38],[edge,h-0.18,hi+0.38],[x,h+1.95,hi+0.38],[x,h+1.95,lo-0.38]];
    m.poly(p,[0,1,0],iron,{mat:shed?"sheet":"shingle",wear: j===1 ? 0.46:0.18,wearKind:"moss"});
    m.box(edge,z,h-0.3,1,0,0.074,d/2+0.4,0.16,cream,cream);
  }
  withMat("brick",()=>m.box(x-1.4,z+1.7,h+0.12,1,0,0.31,0.4,2.15,wood,iron));
  withMat("steel",()=>m.box(x-1.4,z+1.7,h+2.27,1,0,.36,.45,.106,iron,iron));
  if(use!=="cabins" && !shed) board(m,wallRef(a+f*0.12,z-f*d*0.35,a+f*0.12,z+f*d*0.35,f,0),5.01,use.toUpperCase(),closed?wood:[0.028,0.14,0.135],closed?0:0.55);
  if(use==="motor inn" || closed) {
    const u = a + f*2.9;
    withMat("steel",()=>m.cylinder(u,lo,2,0.12,6,8,iron,iron));
    for(const k of [-1,1]) board(m,wallRef(u+2*k,lo+k*0.06,u-2*k,lo+k*0.06,0,k),7,closed?"CLOSED":"VACANCY",closed?wood:red,closed?0:2);
  }
}
