import { Joinery, worldMapper, type Kind } from "./joinery.js";
import type { MeshArrays, Vec3 } from "../town/meshBuilder.js";
import { actionsOf } from "./greyWorld.js";
import type { Point, Solid } from "../../wood/region.js";
import type { Action, Progress } from "../../wood/world/progress.js";
import { end } from "../../wood/world/progress.js";
import { cellCentre } from "../../wood/world/geom.js";
import { vergesOf } from "./verges.js";
import { cellAt } from "../../wood/world/walk.js";
import type { World } from "../../wood/world/types.js";

const iron=0x564740, copper=0xaa6b3f, brass=0xc49a5a, red=0x9a3427, paper=0xd3bb90;
export type Moving = { centre:Vec3; axis:Vec3; mesh:MeshArrays; travel:Vec3; angle:number; target:(p:Progress)=>number; speed?:number };
type Build = {g:Joinery; moving:Moving[]; tier:string};
const off=(p:Point,d:Point,m:number)=>({x:p.x+d.x*m,z:p.z+d.z*m});

export function mount(world:World,a:Action){
  const cell=cellAt(world,a.at);
  const area=world.areas[cell?.area??0]!;
  const c=cellCentre(area,cell?.cell??0);
  const normals=[area.ahead,area.right,{x:-area.ahead.x,z:-area.ahead.z},{x:-area.right.x,z:-area.right.z}];
  const dot=(n:Point)=>n.x*(a.at.x-c.x)+n.z*(a.at.z-c.z);
  const f=normals.sort((l,r)=>dot(r)-dot(l))[0]!;
  return {f,base:off(a.at,f,0.98)};
}

type Lot = { at:Point; f:Point; variant:number; solids:Solid[] };

// Place equipment along closed walls first, then in unused corners. Each
// bay leaves the central cross between neighbouring cells open for pursuit.
export function yardLots(world:World,site:number):Lot[] {
  const a=world.areas[site]!;
  const lots:Lot[]=[];
  if(a.cell<8)return lots;
  const reserved=actionsOf(world).filter(x=>x.area===site).flatMap(x=>[x.at,mount(world,x).base]);
  const near=(p:Point,q:Point,r:number)=>Math.hypot(p.x-q.x,p.z-q.z)<r;
  for(const [i,cell] of a.layout.cells.entries()){
    if(i===a.layout.main.at(-1))continue;
    const c=cellCentre(a,i);
    const sides=[a.ahead,a.right,{x:-a.ahead.x,z:-a.ahead.z},{x:-a.right.x,z:-a.right.z}];
    const first=(world.seed+i*3)%4;
    let placed=0;
    for(const corner of [false,true])for(let j=0;j<4 && placed<2;j++){
      const k=(first+j)%4;
      if(!corner && cell.edges[k]!=="wall")continue;
      const f=sides[k]!, right={x:f.z,z:-f.x};
      const at=off(off(c,f,a.cell/2-1.22),right,corner?1.98:0);
      const wide=lots.filter(l=>l.variant<4).length;
      const variant=corner?4+(i+j)%2:wide===0?0:1+(wide+world.seed+site)%3;
      const length=corner?0.47:1.46;
      const solids=[-length,0,length].map(d=>({...off(at,right,d),r:corner?0.73:0.97}));
      if(solids.some(s=>reserved.some(p=>near(p,s,s.r+1.34)) ||
        lots.some(l=>l.solids.some(p=>near(p,s,s.r+p.r+0.22))) ||
        world.poles.some(line=>line.some(p=>near(p,s,s.r+0.32)))))continue;
      lots.push({at,f,variant,solids});
      placed++;
    }
  }
  return lots;
}

export function machineSolids(world:World):Solid[] {
  const machines=actionsOf(world).filter(a=>a.kind!=="phone").map(a=>({...mount(world,a).base,r:a.kind==="work"?0.52:0.36}));
  return machines.concat(world.areas.flatMap(a=>yardLots(world,a.index).flatMap(l=>l.solids)));
}

// Build once in the site's axes. Static parts share a draw and moving parts
// have pivots in world space so the clock, rather than a frame count, drives them.
class Bench {
  readonly across:Vec3;
  readonly forward:Vec3;
  constructor(readonly build:Build, readonly base:Point,f:Point) {
    this.across=[f.z,0,-f.x];this.forward=[f.x,0,f.z];
  }
  pos(x:number,y:number,z:number):Vec3 {
    return [this.base.x+x*this.across[0]+z*this.forward[0],y,this.base.z+x*this.across[2]+z*this.forward[2]];
  }
  box(k:Kind,x:number,y:number,z:number,w:number,h:number,d:number,colour=iron,gain=1,angle=0) {
    const a=this.across, c=Math.cos(angle),s=Math.sin(angle);
    this.build.g.box(k,this.pos(x,y,z),[[a[0]*c,s,a[2]*c],[-a[0]*s,c,-a[2]*s],this.forward],[w,h,d],{colour,gain,bottom:true});
  }
  rod(a:Vec3,b:Vec3,r:number,colour=iron,k:Kind="iron",sides=8) {
    this.build.g.rod(k,this.pos(...a),this.pos(...b),r,r,sides,{colour});
  }
  ring(x:number,y:number,z:number,r:number,t:number,colour:number,n=16) {
    const p=(i:number):Vec3=>[x+r*Math.cos(i*Math.PI*2/n),y+r*Math.sin(i*Math.PI*2/n),z];
    for(let i=0;i<n;i++)this.rod(p(i),p(i+1),t,colour,"iron",6);
  }
  move(pivot:Vec3,angle:number,travel:Vec3,target:(p:Progress)=>number,draw:()=>void,speed=0) {
    const b=this.build, g=b.g;b.g=new Joinery(worldMapper,b.tier,0.7);
    draw();
    const mesh=b.g.mb.finish(), centre=this.pos(...pivot);
    for(let i=0;i<mesh.positions.length;i++)mesh.positions[i]=mesh.positions[i]!-centre[i%3]!;
    b.moving.push({centre,angle,axis:this.forward,mesh,travel,target,speed});
    b.g=g;
  }
  machine(world:World,a:Action){
    if(a.area===3)return;
    const index=a.area,area=world.areas[index], puzzle=area.puzzle;
    const stage=(p:Progress)=>p.stages[index];
    const finished=(p:Progress)=>Number(stage(p)===end(world,index));
    const support=a.kind==="record";
    this.box("lichen",0,0.095,0,1.08,0.2,0.76);
    for(const side of [-1,1]){
      this.box("timber",side*0.39,0.83,0.11,0.13,1.55,0.14);
      for(const y of [0.35,1.35])this.box("iron",side*0.39,y,0.11,0.15,0.09,0.16);
    }
    this.box("timber",0,0.81,0.07,1,0.14,0.48);
    if(support){
      for(let j=0;j<5;j++)this.box("timber",0,1.05+j*0.17,0.015,1.23,0.163,0.085);
      this.box("roof",0,1.86,0,1.44,0.11,0.74);
      this.box("iron",0,1.38,-0.04,0.71,0.53,0.023,paper,1.25);
      for(let j=0;j<8;j++)this.box("iron",-0.08+0.032*Math.sin(j),1.54-j*0.043,-0.056,0.33+0.11*Math.sin(j*7),0.009,0.008,iron);
      for(const x of [-0.29,0.29])this.rod([x,1.60,-0.05],[x,1.60,-0.08],0.024,copper);
      const count=puzzle.kind==="trace"?puzzle.line:puzzle.fault;
      for(let i=0;i<=count;i++)this.box("iron",0.17+i*0.043,1.39,-0.061,0.024,0.18,0.012,red);
      if(index===0){
        this.ring(-0.49,1.36,-0.076,0.113,0.025,brass);
        this.rod([-0.49,1.36,-0.085],[-0.56,1.43,-0.085],0.013,red);
      }
    } else if(a.kind==="tool"){
      this.box("iron",0,1.2,0,0.82,0.68,0.12,0x34463f);
      this.move([0,1.2,0],0,[0,-2,0],p=>Number((p.tools & (1<<a.part))!==0),()=>{
        if(a.part===0){
          for(const d of [-1,1]){
            this.rod([d*0.15,0.93,-0.13],[0,1.36,-0.12],0.035,red);
            this.rod([0,1.32,-0.12],[-d*0.07,1.46,-0.13],0.048,brass);
          }
        }else{
          this.ring(0,1.39,-0.13,0.08,0.025,brass);
          this.rod([0,1.32,-0.13],[0,1.02,-0.13],0.026,brass);
          this.box("iron",0.042,1.04,-0.13,0.10,0.05,0.05,brass);
        }
      });
    } else if(a.kind==="splice"){
      this.box("iron",0,1.22,0,0.78,0.65,0.25,0x384b49);
      for(const s of [-1,1]){
        this.rod([s*0.55,0.19,0],[s*0.28,1.26,-0.18],0.038);
        for(let j=0;j<3;j++)this.rod([s*0.26,1.25,-0.14-j*0.04],[s*0.26,1.25,-0.18-j*0.04],0.077,paper);
      }
      this.move([-0.26,1.25,-0.27],1.18,[0,0,0],finished,()=>{
        this.rod([-0.26,1.25,-0.27],[-0.07,0.77,-0.27],0.034,copper);
        this.rod([-0.07,0.77,-0.27],[-0.07,0.77,-0.42],0.058,red);
      });
    } else {
      const part=a.part;
      // Brass tally on each control matches the gauge, maintenance note or ledger.
      this.box("iron",0,1.62,0,0.55,0.18,0.10,0x29302d);
      for(let i=0;i<=part;i++)this.box("iron",(i-part/2)*0.076,1.62,-0.06,0.035,0.116,0.018,brass,1.75);
      if(puzzle.kind==="sluices"){
        const closed=(p:Progress)=>Number(stage(p)>(part===puzzle.fault?0:part<puzzle.fault?part+1:part));
        this.rod([0,1.17,-0.36],[0,1.17,0.2],0.063,copper);
        this.move([0,1.17,-0.26],4.5,[0,0,0],closed,()=>{
          this.ring(0,1.17,-0.26,0.287,0.033,red);
          for(let i=0;i<6;i++)this.rod([0,1.17,-0.26],[Math.cos(i*1.047)*0.28,1.17+Math.sin(i*1.047)*0.28,-0.26],0.021,copper);
          this.rod([0,0.88,-0.26],[0,0.88,-0.42],0.037,brass);
        });
        this.move([0,0.7,0.22],0,[0,-0.58,0],closed,()=>{
          for(let j=0;j<6;j++)this.box("timber",0,0.57+0.139*j,0.23,0.76,0.133,0.09);
          for(const x of [-0.23,0.23])this.box("iron",x,0.94,0.17,0.052,0.80,0.04);
        });
        for(const d of [-1,1])this.box("lichen",0.57*d,0.27,0.55,0.23,0.54,1.66);
        this.move([0,0,0],0,[0,-0.43,0],p=>Math.min(1,stage(p)/puzzle.gates),()=>{
          this.box("iron",0,0.41,0.8,0.94,0.035,1.11,0x304754,1.25);
          for(let j=0;j<9;j++)this.box("iron",0,0.43,0.44+j*0.09,0.62,0.008,0.015,0x758684,0.9);
        });
      }else if(puzzle.kind==="winch"){
        const drum=part===puzzle.pawls;
        this.rod([0,1.17,-0.13],[0,1.17,0.23],0.26,iron);
        this.move([0,1.17,-0.18],drum?Math.PI*1.72:-0.84,[0,0,0],p=>drum?Math.max(0,Math.min(3,stage(p)-1)):Number(stage(p)>0&&part===puzzle.fault),()=>{
          this.ring(0,1.17,-0.18,0.24,0.029,copper);
          this.rod([0,1.17,-0.19],[0.23,1.27,-0.19],0.05,brass);
          this.rod([0.23,1.27,-0.19],[0.23,1.27,-0.39],0.038,red);
        });
        if(drum)this.move([0,0,0],0,[0,0.54,0],p=>Math.min(3,Math.max(0,stage(p)-1))/3,()=>{
          this.rod([-0.16,0.06,-0.17],[-0.16,0.7,-0.17],0.022);
          this.ring(-0.16,0.09,-0.17,0.10,0.026,brass);
        });
      }else{
        this.box("timber",0,1.16,0,0.78,0.56,0.11);
        for(let j=-1;j<=1;j++)this.rod([0.24*j,1.26,0],[0.24*j,1.26,-0.16],0.071,paper);
        this.move([0,1.26,-0.19],1.54,[0,0,0],p=>Number(stage(p)>0&&part===puzzle.line),()=>{
          this.rod([0,1.26,-0.19],[0,1.02,-0.19],0.029,copper);
        });
      }
    }
  }

  // The blade plane faces the last approach. The bottom of a sail clears
  // the lintel even at its lowest point, leaving the whole door usable.
  windmill(){
    const taper=(y:number,h:number,r:number,top:number,k:Kind,n=8)=>{
      this.build.g.rod(k,this.pos(0,y,0),this.pos(0,y+h,0),r,top,n,{colour:iron,gain:0.92});
    };
    taper(3.65,0.63,4.1,3.99,"lichen");
    for(let j=0;j<20;j++){
      const y=4.26+j*0.37, r=3.88-j*0.078;
      taper(y,0.38,r,r-0.115,"roof");
    }
    for(const y of [4.29,7.42,10.21,11.63]){
      const r=3.95-(y-4.26)*0.21;
      taper(y,0.17,r,r-0.03,"timber");
    }
    taper(11.75,0.33,2.64,2.61,"timber");
    taper(12,2.64,2.85,0.33,"roof");
    taper(14.55,0.71,0.18,0.05,"iron");
    // Recessed shutters on all four aspects, with a few hinges torn out.
    for (let j=0;j<4;j++){
      const b=new Bench(this.build,this.base,{x:Math.sin(j*Math.PI/2)*this.forward[2]+Math.cos(j*Math.PI/2)*this.forward[0],z:Math.cos(j*Math.PI/2)*this.forward[2]-Math.sin(j*Math.PI/2)*this.forward[0]});
      for(const y of [5.76,8.96]){
        const z=-3.88+(y-4.26)*0.21;
        b.box("iron",0,y,z,1.14,1.5,0.35,0x090b0c);
        for(const s of [-1,1]){
          b.box("timber",s*0.61,y,z-0.18,0.123,1.63,0.25);
          b.box("timber",0,y+s*0.79,z-0.13,1.51,0.135,0.37);
        }
        b.box("timber",0,y,z-0.2,0.065,1.57,0.07);
        b.box("timber",0,y,z-0.2,1.13,0.061,0.07);
        if(j!==2)b.box("timber",0.91,y-0.035,z-0.17,0.58,1.53,0.13,red,0.58,j*0.046);
      }
    }
    this.rod([0,11.66,-2],[0,11.66,-4.72],0.36,iron,"timber",12);
    this.move([0,11.66,-4.68],0,[0,0,0],()=>0,()=>{
      this.rod([0,11.66,-4.56],[0,11.66,-4.99],0.51,copper,"iron",12);
      for(let k=0;k<4;k++){
        const a=0.89+k*Math.PI/2, c=Math.cos(a),s=Math.sin(a);
        const bar=(along:number,across:number,w:number,h:number,depth:number,z=0)=>{
          this.box("timber",along*c-across*s,11.66+along*s+across*c,-4.67+z,w,h,depth,iron,0.82,a);
        };
        bar(3.92,0,7.94,0.24,0.24);
        for(let j=1;j<=4;j++)bar(5.12,j*0.338,5.32,0.058,0.078);
        for(let j=0;j<15;j++)if((k*13+j)%17!==2)bar(2.49+j*0.377,0.68,0.079,1.54,0.088,-0.062);
        for(const t of [0.82,1.08,2.25,6.85])this.box("iron",t*c,11.66+t*s,-4.67,0.099,0.3,0.305,copper,0.68,a);
      }
    },0.19);
  }

  // Construct the repair room on the generator's actual walls. All openings
  // retain their whole navigation aperture. The floor is flush with the walk.
  room(world:World,site:number,cell:number){
    const area=world.areas[site]!,half=area.cell/2, lodge=site===2, mill=site===0;
    const edge=area.layout.cells[cell]!.edges;
    for(let j=0;j<29;j++){
      const x=area.cell*((j+0.5)/29-0.5);
      this.box("timber",x,-0.035+(j%4)*0.002,0,area.cell/29-0.009,0.118,area.cell,iron,j%5===1?0.46:0.73);
    }
    for(let s=0;s<4;s++){
      const f=s%2?area.right:area.ahead, sign=s>1?-1:1;
      const b=new Bench(this.build,this.base,{x:f.x*sign,z:f.z*sign});
      const wall=edge[s]==="wall";
      // A doorway only gets an overhead lintel. Posts stay in the corners.
      b.box("timber",0,3.52,half-0.1,area.cell,0.35,0.36);
      b.box("timber",half-0.19,1.79,half-0.19,0.36,3.6,0.36);
      for(const d of [-1,1]) {
        b.box("timber",d*(half-0.88),2.96,half-0.16,1.88,0.18,0.18,iron,0.74,d*0.67);
        if(wall)b.box("timber",d*2.66,1.7,half-0.11,0.15,3.4,0.3);
      }
      if(!wall)continue;
      for(let i=0;i<18;i++){
        const x=(i-8.5)*area.cell/18;
        const gap=Math.abs(x)<1.35;
        const h=gap?2.05:3.46;
        b.box(mill&&i<5?"lichen":"timber",x,h/2,half-0.07,area.cell/18-0.014,h,0.137,iron,0.65+i%3*0.09);
      }
      for(const y of [0.18,2.08,3.32])b.box("timber",0,y,half-0.21,area.cell,0.13,0.17);
      for(let i=-2;i<=2;i++)b.box("timber",i*0.44,2.7,half-0.09,0.051,1.24,0.108);
      if(s%2===0)b.box("timber",0.26,2.7,half-0.23,3.02,0.175,0.063,iron,0.55,0.23);
      // A single continuous service run behind the controls.
      if(mill){
        for(const y of [0.23,0.59])b.box("lichen",0,y,half-0.49,area.cell,0.33,0.81);
        b.box("iron",0,0.772,half-0.48,area.cell,0.034,0.64,0x294149);
        b.rod([-half,1.91,half-0.32],[half,1.91,half-0.32],0.094,copper);
      }else if(lodge){
        b.box("timber",0,0.81,half-0.49,area.cell,0.167,0.81);
        for(let i=0;i<11;i++){
          b.box("timber",i*0.67-3.38,0.47,half-0.49,0.64,0.63,0.64);
          b.box("iron",i*0.67-3.38,0.57,half-0.82,0.14,0.07,0.06,brass);
        }
        for(let k=0;k<3;k++)b.rod([-half,2.12+k*0.085,half-0.32],[half,2.12+k*0.085,half-0.32],0.025,copper);
      }else{
        for(const y of [0.44,1.92])b.rod([-half,y,half-0.48],[half,y,half-0.48],0.14,iron);
        for(let i=-3;i<=3;i+=2)b.rod([i,1.92,half-0.48],[i+0.15,1.92,half-0.48],0.21,copper);
      }
    }
    for(let i=-3;i<=3;i+=2)this.box("timber",0,3.56,i,area.cell,0.32,0.19);
    if(mill){
      this.box("timber",0,3.88,0,area.cell+0.3,0.41,area.cell+0.3);
      this.windmill();
    }else{
      const pitch=lodge?0.68:0.52;
      for(const d of [-1,1]){
        this.box("roof",d*(half+0.5)*0.5,3.66+(half+0.5)*0.5*Math.tan(pitch),0,(half+0.58)/Math.cos(pitch),0.22,area.cell+1.35,iron,0.76,-d*pitch);
        for(let j=-4;j<=4;j++)this.rod([d*(half+0.54),3.49,j],[0,3.49+(half+0.54)*Math.tan(pitch),j],0.116,iron,"timber");
      }
      if(lodge){
        // Deep porch, shuttered loft and external telephone drop.
        this.box("roof",0,3.38,-half-0.93,6.9,0.18,2.45);
        this.box("timber",0,3.21,-half-1.92,6.78,0.22,0.25);
        for(const sign of [-1,1]){
          this.rod([sign*3.21,3.2,-half-1.92],[sign*3.21,4.57,-half],0.052);
          this.box("timber",sign*1.03,5.22,-half-0.17,0.59,1.68,0.18,iron,0.79,sign*0.049);
          this.box("timber",sign*0.65,5.21,-half-0.19,0.13,1.89,0.16);
        }
        this.box("iron",0,5.21,-half-0.14,1.32,1.77,0.12,0x12100e);
        for(const y of [4.32,5.16,6.08])this.box("timber",0,y,-half-0.23,1.56,0.112,0.23);
        this.box("timber",0,5.21,-half-0.22,0.071,1.73,0.14);
        this.box("timber",-2.88,5.53,0.14,0.15,5.81,0.16);
        for(const y of [7.45,8.13]){
          this.box("timber",-2.88,y,0.14,2.67,0.13,0.14);
          for(const d of [-1,1]){
            this.rod([-2.88+d,y,0.14],[-2.88+d,y+0.25,0.14],0.108,paper);
            this.rod([-2.88+d,y+0.25,0.14],[-3.44,3.68,-half],0.022,copper);
          }
        }
        this.box("block",2.7,5.52,2.59,0.94,4.82,0.97);
        this.box("lichen",2.7,7.92,2.59,1.15,0.24,1.15);
        for(const z of [-half,half])for(let i=-9;i<=9;i++){
          const h=(half-Math.abs(i*0.44))*Math.tan(pitch);
          this.box("timber",i*0.44,3.55+h/2,z,0.421,h,0.19);
        }
      }else{
        // The header tank and its iron hoops stand above the pump house.
        // Cross bracing transfers the load into the four roof beams.
        for(const x of [-1.45,1.45])for(const z of [-1.45,1.45]){
          this.box("timber",x,6.45,z,0.26,3.91,0.26);
          this.rod([x,5.87,z],[-x,8.14,z],0.087,iron,"timber");
        }
        this.box("timber",0,8.28,0,4.22,0.3,4.22);
        this.rod([0,8.43,0],[0,11.74,0],2.01,iron,"timber",24);
        for(const y of [8.64,9.18,10.84,11.5])this.rod([0,y,0],[0,y+0.12,0],2.07,iron,"iron",24);
        this.build.g.rod("roof",this.pos(0,11.74,0),this.pos(0,12.75,0),2.32,0.13,16,{colour:iron});
        this.rod([-2.15,4.3,-0.83],[-2.15,10.18,-0.83],0.15,copper);
        this.rod([-2.15,10.18,-0.83],[-1.52,10.18,-0.83],0.15,copper);
        for(const x of [-0.37,0.37])this.rod([x,6.22,-2.21],[x,11.94,-2.21],0.039);
        for(let i=0;i<17;i++)this.rod([-0.37,6.48+0.32*i,-2.21],[0.37,6.48+0.32*i,-2.21],0.031);
        // Pulley overhead.
        this.rod([-half,3.14,0],[half,3.14,0],0.18,iron,"timber");
        this.ring(1.7,3.14,-0.21,0.25,0.051,copper);
      }
    }
    const lamp=(b:Bench)=>{
      b.rod([0,2.93,0],[0,3.55,0],0.025,iron);
      b.rod([0,2.98,0],[0,3.05,0],0.23,copper);
    };
    // In the pump house the central cable doubles as the lamp support.
    lamp(this);
    const record=new Bench(this.build,cellCentre(area,area.layout.record),area.ahead);
    record.rod([-half,3.55,-half],[half,3.55,half],0.086,iron,"timber");
    for(const side of [-1,1])record.rod([half*side,0,half*side],[half*side,3.55,half*side],0.11,iron,"timber");
    lamp(record);
    // Old feed lines descend from overhead to their own circuit.
    for(const a of actionsOf(world)){
      if(a.area!==site || (a.kind!=="splice"&&a.kind!=="work"))continue;
      const {base,f}=mount(world,a);
      const t=new Bench(this.build,base,f);
      const h=a.kind==="splice"?1.38:1.75;
      t.rod([0,h,0.08],[0,3.48,0.08],mill?0.072:0.038,copper);
      this.build.g.rod("iron",t.pos(0,3.35,0.08),this.pos(0,3.35,0.15),0.031,0.031,6,{colour:iron});
      if(site===1 && a.kind==="work" && area.puzzle.kind==="winch" && a.part===area.puzzle.pawls){
        for(let j=0;j<15;j++){
          const a=j*2*Math.PI/15;
          t.box("lichen",Math.cos(a)*0.71,0.31,0.14+Math.sin(a)*0.71,0.31,0.62,0.24,iron,0.84,a);
        }
        t.rod([0,0.45,0.14],[0,0.476,0.14],0.63,0x080d10,"iron",20);
        t.rod([0,0.47,0.14],[0,1.21,0.14],0.024,copper);
      }
    }
  }

  // Each lot uses the same weathered surfaces and static batch as its building.
  equipment(site:number,variant:number){
    const fine=this.build.tier==="low"?8:14;
    const drum=(x:number,z:number,y:number,r:number,h:number,colour:number)=>{
      this.rod([x,y,z],[x,y+h,z],r,colour,"iron",fine);
      for(const t of [0.04,h*0.7,h-0.04])this.rod([x,y+t,z],[x,y+t+0.035,z],r+0.018,iron,"iron",fine);
      this.rod([x+r*0.54,y+h,z],[x+r*0.54,y+h+0.055,z],r*0.15,brass);
    };
    const crate=(x:number,y:number,z:number)=>{
      for(let i=0;i<4;i++)this.box("timber",x,y+0.09+i*0.176,z,0.86,0.165,0.76,iron,0.7+i*0.06);
      for(const s of [-1,1])this.box("timber",x+s*0.36,y+0.36,z-0.395,0.09,0.73,0.06);
      this.box("timber",x,y+0.36,z-0.43,0.88,0.083,0.05,iron,0.74,0.68);
    };
    if(variant>=4){
      if(site===1){
        drum(-0.39,0.16,0,0.37,1.22,0x424e4c);
        drum(0.4,-0.12,0,0.34,0.98,variant===4?red:copper);
        this.rod([-0.39,1.22,0.16],[-0.39,1.53,0.16],0.055);
      }else if(site===2 && variant===5){
        this.box("lichen",0,0.15,0,1.34,0.3,0.9);
        this.box("block",0,0.86,0,0.77,1.2,0.36);
        this.box("lichen",0,1.5,0,0.94,0.16,0.46);
        this.box("iron",0,1.94,0,0.09,0.87,0.1);
        this.box("iron",0,2.08,0,0.56,0.1,0.1);
      }else{
        crate(-0.45,0,0.12);crate(0.44,0,-0.06);
        if(variant===4)crate(-0.28,0.71,0.06);
        else drum(0.45,0,0.72,0.28,0.46,copper);
      }
      return;
    }
    if(variant===0){
      // Abandoned flatbed with a split windscreen, corrugated grille and drop sides.
      const paint=[0x693427,0x25494b,0x303d2e][site]!;
      for(const x of [-1.24,1.28])for(const s of [-1,1]){
        const z=s*0.7;
        this.rod([x,0.4,z*0.74],[x,0.4,z*1.19],0.406,0x101114,"iron",fine);
        this.rod([x,0.4,z*1.19],[x,0.4,z*1.22],0.237,iron,"iron",fine);
        this.rod([x,0.4,z*1.22],[x,0.4,z*1.26],0.086,copper);
      }
      this.box("iron",0,0.63,0,4.15,0.21,1.38);
      this.box("iron",-1.58,0.98,0,1.04,0.54,1.51,paint);
      this.box("iron",-0.61,1.01,0,1.12,0.72,1.58,paint);
      this.box("iron",-0.61,1.68,0,1,0.59,1.43,0x111b1d);
      for(const z of [-0.76,0,0.76])for(const x of [-1.15,-0.07])this.box("iron",x,1.67,z,0.07,0.73,0.06,paint);
      this.box("iron",-0.61,2.04,0,1.29,0.1,1.76,paint);
      this.box("iron",-2.16,0.61,0,0.12,0.16,1.84);
      for(let i=-4;i<=4;i++)this.box("iron",-2.112,0.98,i*0.074,0.046,0.39,0.038,0x15181a);
      for(const s of [-1,1]){
        this.rod([-2.09,1.1,s*0.56],[-2.16,1.1,s*0.56],0.117,0x918267);
        this.box("iron",-0.28,1.26,s*0.808,0.18,0.035,0.038,brass);
        for(let j=0;j<3;j++)this.box("timber",1.03,0.87+j*0.16,s*0.78,2.1,0.135,0.065);
        for(const x of [0.12,1.95])this.box("iron",x,1.04,s*0.82,0.07,0.62,0.06);
      }
      if(site===1)drum(0.68,0,0.74,0.4,1.03,paint);
      else crate(0.68,0.74,0);
    }else if(variant===1){
      // A hoist over a millstone, a pump motor or a stoneworker's pallet.
      for(const x of [-1.66,1.66]){
        this.box("timber",x,1.57,0,0.21,3.14,0.24);
        this.box("timber",x,0.14,0,0.33,0.28,1.64);
        this.rod([x,0.17,-0.72],[x,1.32,0],0.065,iron,"timber");
        this.box("timber",x*0.8,2.61,0,1.26,0.16,0.2,iron,0.82,x>0?-0.78:0.78);
      }
      this.box("timber",0,3.04,0,4.16,0.3,0.32);
      this.ring(0.1,2.77,-0.22,0.24,0.052,copper,10);
      for(const x of [-0.12,0.32])this.rod([x,2.79,-0.22],[x,1.49,-0.22],0.024);
      if(site===0){
        this.rod([0,0.83,-0.21],[0,0.83,0.26],0.82,iron,"lichen",fine);
        this.rod([0,0.83,-0.27],[0,0.83,-0.2],0.16,0x161312);
        this.ring(0,0.83,-0.24,0.75,0.038,iron,fine);
      }else if(site===1){
        drum(0,0,0,0.64,1.49,0x374544);
        this.ring(0,1.06,-0.7,0.26,0.035,red,10);
      }else for(let i=0;i<5;i++)this.box("lichen",0,0.14+0.288*i,0,1.8,0.26,1.22);
    }else if(variant===2){
      const offset=site===0?0.98:0.4;
      new Bench(this.build,off(this.base,{x:this.forward[0],z:this.forward[2]},-offset),{x:this.forward[0],z:this.forward[2]}).trail(site,variant);
    }else if(site===1){
      for(const x of [-1.22,0,1.22]){
        drum(x,0,0,0.54,2.35,0x394c4e);
        this.rod([x,2.35,0],[x,2.71,0],0.089,copper);
      }
      this.rod([-1.22,2.71,0],[1.22,2.71,0],0.09,copper);
    }else{
      for(let x=-1.5;x<=1.5;x++)for(const z of [-0.4,0.4])crate(x,0,z);
      if(site===0){
        for(const x of [-1,0,1])drum(x,0,0.72,0.42,1.17,0x68452f);
      }else{
        for(let i=0;i<5;i++)this.box("timber",0,0.81+0.19*i,0,3.96,0.17,1.04,iron,0.68+i*0.07);
      }
    }
  }

  roadside(site:number,n:number){
    if(n%3===0){this.trail(site,n);return}
    if(site===0){
      if(n%3===1){
        // Two-wheeled mill cart with an open grain hopper.
        for(const z of [0,1.15]){
          this.ring(0,0.65,z,0.63,0.062,iron,12);
          for(let k=0;k<6;k++)this.rod([0,0.65,z],[0.62*Math.sin(k*1.047),0.65+0.62*Math.cos(k*1.047),z],0.037,iron,"timber",5);
        }
        for(let i=0;i<3;i++)for(const side of [0.14,1.01])this.box("timber",0,0.92+i*0.21,side,2.16,0.19,0.07);
        for(const s of [-1,1]){
          this.box("timber",s*1.04,1.08,0.58,0.12,0.72,0.93);
          this.box("timber",1.41,0.64,0.54+s*0.32,2.45,0.096,0.08,iron,0.83,-0.21);
        }
        this.rod([0,0.65,-0.1],[0,0.65,1.25],0.1);
      }else{
        // Weathered feed flume up on timber trestles.
        for(const x of [-1.74,1.74]){
          for(const z of [0,1.12])this.box("timber",x,0.98,z,0.22,2,0.22);
          this.rod([x,0,0],[x,1.65,1.12],0.08,iron,"timber");
          this.box("timber",x,1.62,0.56,0.23,0.22,1.77);
        }
        this.box("timber",0,1.81,0.55,5.32,0.16,1.31);
        for(const z of [0,1.12])this.box("timber",0,2.04,z,5.31,0.51,0.09);
        this.box("iron",0,1.92,0.55,5.32,0.04,0.99,0x263d41);
      }
    }else if(site===1){
      for(const x of [-1.14,1.14]){
        this.rod([x,0,0.67],[x,1.88,0.67],0.22,iron,"iron",9);
        this.rod([x,1.88,0.67],[x,1.88,-0.09],0.22);
        this.rod([x,1.88,-0.09],[x,1.88,-0.13],0.17,0x08090b);
        for(const h of [0.36,1.37])this.rod([x,h,0.67],[x,h+0.11,0.67],0.28,copper);
      }
      for(const z of [0,1])this.box("lichen",0,0.27,z,3.81,0.55,0.27);
      this.box("iron",0,0.31,0.5,3.73,0.06,1.1,0x293b46);
      if(n%3===1)this.rod([-1.14,1.29,0.67],[1.14,1.29,0.67],0.11,copper);
    }else{
      for(const x of [-1.86,1.86]){
        this.box("lichen",x,0.67,0.42,0.63,1.34,0.66);
        this.box("block",x,1.41,0.42,0.81,0.17,0.83);
        this.rod([x,1.48,0.42],[x,1.79,0.42],0.15,iron);
      }
      for(let i=-6;i<=6;i++)this.rod([i*0.24,0,0.42],[i*0.24,1.22+Math.sin(i)*0.15,0.42],0.029);
      for(const y of [0.16,0.96])this.rod([-1.93,y,0.42],[1.93,y,0.42],0.045);
      if(n%3===2){
        this.box("timber",0,1.31,0.24,1.45,0.86,0.14);
        for(let i=0;i<4;i++)this.box("iron",i*0.31-0.48,1.36+Math.sin(i)*0.095,0.14,0.26,0.34,0.04,paper);
      }
    }
  }

  trail(site:number,variant:number) {
    if(site===0) {
      // A timber skidway, its sawn ends bound with iron.
      for(let j=0;j<3;j++)for(let i=0;i<4-j;i++){
        const y=0.28+j*0.413,z=0.28+(i+j*0.5)*0.484;
        const len=1.94+0.21*Math.sin(variant+i+j);
        this.rod([-len,y,z],[len,y,z],0.239,iron,"timber",10);
        for(const s of [-1,1])this.rod([len*s,y,z],[(len+0.019)*s,y,z],0.206,copper);
      }
      for(const x of [-1.41,1.41])this.rod([x,0,0],[x,1.5,0.72],0.036);
    }else if(site===1){
      for(const x of [-1.86,1.86])this.box("lichen",x,0.48,0.4,0.55,0.95,1.05);
      this.rod([-2.31,1.05,0.4],[2.31,1.05,0.4],0.34,0x394947,"iron",12);
      for(let j=-2;j<3;j++)this.rod([j,1.05,0.4],[j+0.15,1.05,0.4],0.395,copper);
      this.ring(0,1.6,0.4,0.29,0.045,red);
      this.rod([0,1.05,0.4],[0,1.6,0.4],0.043,brass);
    }else{
      for(let j=-2;j<=2;j++) {
        const y=0.83+Math.sin(variant+j*7)*0.22,x=j*0.91;
        this.box("lichen",x,y/2,0.36,0.77,y,0.49);
        this.box("block",x,y+0.07,0.36,0.82,0.13,0.56);
        if(j%2===0){
          this.rod([x,y,0.36],[x,y+1.3,0.36],0.058);
          this.rod([x-0.36,y+0.99,0.36],[x+0.36,y+0.99,0.36],0.052);
        }
      }
    }
  }
}

export function worksOf(world:World,tier:string,site:number) {
  const b:Build={g:new Joinery(worldMapper,tier,0.79),tier,moving:[]};
  const area=world.areas[site]!;
  for(const a of actionsOf(world)){
    if(a.area!==site)continue;
    const {base,f}=mount(world,a);
    new Bench(b,base,f).machine(world,a);
  }
  const last=area.layout.main.at(-1)!, centre=cellCentre(area,last);
  const entry=cellCentre(area,area.layout.main.at(-2)!);
  const f={x:(centre.x-entry.x)/area.cell,z:(centre.z-entry.z)/area.cell};
  new Bench(b,centre,f).room(world,site,last);
  // Give the record and tool the context of the yard even before a
  // visitor sees the door. Mark their shelter with roof and bracing.
  for(const a of actionsOf(world)){
    if(a.area!==site || (a.kind!=="record"&&a.kind!=="tool"))continue;
    const {base,f}=mount(world,a);
    const shed=new Bench(b,base,f);
    for(const x of [-0.65,0.65]){
      shed.box("timber",x,1.22,0.12,0.15,2.48,0.14);
      shed.rod([x,1.97,0.09],[x,2.47,-0.68],0.075,iron,"timber");
    }
    shed.box("roof",0,2.52,-0.28,2.56,0.16,1.77);
    if(a.kind==="record")shed.box("timber",0,2.22,0.18,1.51,0.33,0.12);
  }
  const lots=yardLots(world,site);
  for(const lot of lots)new Bench(b,lot.at,lot.f).equipment(site,lot.variant);
  const verges=vergesOf(world,tier,site);
  const shell=b.g.mb.finish();
  // Batch each group separately so a distant trail can be hidden independently.
  const shoulders:{at:Point; mesh:MeshArrays}[]=[];
  for(const [j,p] of verges.entries()){
    b.g=new Joinery(worldMapper,tier,0.79);
    new Bench(b,p,p.normal).roadside(site,j+world.seed%3);
    shoulders.push({at:p,mesh:b.g.mb.finish()});
  }
  return {shell,moving:b.moving,building:true,centre,lots,verges,shoulders};
}
