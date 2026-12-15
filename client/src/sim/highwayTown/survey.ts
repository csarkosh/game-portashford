/** An additive beach access for an existing highway village. The preview
 * streets are never pasted over a road, a railway or a village lot. Run
 * during preparation only. World coordinates throughout, including boxes. */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { flightSteps, type Steps, type Stand } from "../town/steps/field.js";
import { planWay, WAY_STAIR, WAY_OPTIONS, type WayPlan } from "../roadside/stair.js";
import { CROSS_HALF, CROSS_RAMP, CROSS_TOP, CROSS_WIDE, WAY_HALF } from "../roadside/tunables.js";
import { highwayCentreAt, ITEM_STRIDE, PARK_STRIDE, type Village } from "../villages/record.js";
import { hashSeed } from "../town/rng.js";
import type { Box, Point } from "./plan.js";

export type Access = {
  name:string; seed:number; window:number; zA:number; zB:number;
  parking:Point; road:Point; boards:Point; way:WayPlan; steps:Steps;
};
export type AccessResult = {state:"pending"} | {state:"empty";reason:string} |
  {state:"ready";access:Access};

// Slab intersection in the x,z plane. Test the whole swept strip, including
// narrow obstacles that would fall between point samples.
function clear(a:Point,b:Point,r:number,boxes:readonly Box[]) {
  for (const box of boxes) {
    let lo=0,hi=1;
    for (const axis of ["x","z"] as const) {
      const half=r+(axis==="x" ? box.width : box.depth)/2;
      const at=box[axis]-a[axis],d=b[axis]-a[axis];
      if (d===0) { if (Math.abs(at)>half) {hi=-1;break;} }
      else {
        const p=(at-half)/d,q=(at+half)/d;
        lo=Math.max(lo,Math.min(p,q));
        hi=Math.min(hi,Math.max(p,q));
      }
    }
    if (lo<=hi) return false;
  }
  return true;
}

// Same two ramp heights as the roadside crossing. Keep the collision data
// next to the visual way so a prepared window can expose both together.
function walkingSurface(way:WayPlan,boards:Point,heightAt:(x:number,z:number)=>number):Steps {
  const {dx,dz,cy,hy,hx,hz,ux,uz,length,treads}=way;
  const end=2*CROSS_HALF;
  const crossing:Stand={
    kind:"beach crossing",building:-1,
    w:{ax:boards.x,az:boards.z,tx:dz,tz:-dx,nx:dx,nz:dz},
    s0:-CROSS_WIDE,s1:CROSS_WIDE,sides:false,drawn:[0,end],
    top:[[0,cy],[CROSS_RAMP,cy+CROSS_TOP],[end-CROSS_RAMP,hy+CROSS_TOP],[end,hy]]
  };
  if(way.form!==WAY_STAIR)return {stands:[crossing],bars:[]};
  const down=flightSteps({ax:hx,az:hz,ux,uz,length,half:WAY_HALF,treads},heightAt,()=>false);
  return {stands:[crossing,...down.stands],bars:down.bars};
}

export function survey(seed:number,v:Village,boxes:readonly Box[]):AccessResult {
  const centreAt=(z:number)=>highwayCentreAt(v,z);
  const heightAt=(x:number,z:number)=>elevationSampleAt(seed,x,z).h;
  const phase=hashSeed(seed,v.window)>>>0;
  for(let i=0;i<v.parkingCount;i++){
    const k=((phase+i)%v.parkingCount)*PARK_STRIDE;
    const parking={x:v.parking[k+1]!,z:v.parking[k+2]!};
    for(let j=0;j<WAY_OPTIONS;j++){
      const way=planWay({centreAt,heightAt},parking.z,(phase+j)%WAY_OPTIONS);
      if(!way || ![way.cx,way.cz,way.cy,way.hx,way.hz,way.hy,way.fx,way.fz,way.fy,way.length].every(Number.isFinite)) continue;
      const boards={x:way.cx-way.dx*CROSS_HALF,z:way.cz-way.dz*CROSS_HALF};
      const road={x:centreAt(way.cz),z:way.cz};
      const head={x:way.hx,z:way.hz},foot={x:way.fx,z:way.fz};
      if ([boards,road,head,foot].some(p=>p.z<v.zA || p.z>v.zB)) continue;
      if(!clear(parking,road,1,boxes) || !clear(road,boards,1,boxes) ||
         !clear(boards,head,CROSS_WIDE,boxes) || !clear(head,foot,WAY_HALF,boxes)) continue;
      return {state:"ready",access:{name:v.name,seed,window:v.window,zA:v.zA,zB:v.zB,parking,road,boards,way,steps:walkingSurface(way,boards,heightAt)}};
    }
  }
  return {state:"empty",reason:"no clear crossing"};
}

/** A highway candidate has already cleared the town, bridges, valley
 * junctions and stop zones. Check actual oriented building footprints,
 * street furniture and power poles before reserving the seaward opening. */
export function fitBeachAccess(v:Village,poles:readonly Point[]):void {
  const boxes:Box[]=[];
  for(const b of v.steps.bars) {
    boxes.push({x:b.cx,z:b.cz,width:2*(Math.abs(b.ux)*b.hu+Math.abs(b.uz)*b.hv),
      depth:2*(Math.abs(b.uz)*b.hu+Math.abs(b.ux)*b.hv)});
  }
  for(let i=0;i<v.itemCount;i++){
    const o=i*ITEM_STRIDE;
    const size=2*(v.items[o+8]!+v.items[o+9]!);
    boxes.push({x:v.items[o+2]!,z:v.items[o+3]!,width:size,depth:size});
  }
  for(const pole of poles) boxes.push({x:pole.x,z:pole.z,width:1,depth:1});
  const result=survey(v.seed,v,boxes);
  if(result.state!=="ready")return;
  const a=result.access;
  v.access=a;
  // Extend the query bounds only. The existing ground function leaves
  // everything seaward of the road bed at its original elevation.
  v.xLo=Math.min(v.xLo,a.way.fx-8,a.way.hx-8);
  v.steps={stands:[...v.steps.stands,...a.steps.stands],bars:[...v.steps.bars,...a.steps.bars]};
}
