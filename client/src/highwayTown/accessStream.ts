import { WARM_REACH, WARM_STEP } from "../game/town/villageWarm.js";
import { VH_WINDOW } from "../sim/town/villageTuning.js";
import { prepareAccess, type Access } from "../sim/highwayTown/approach.js";
import type { Box } from "../sim/highwayTown/plan.js";

/** The owner supplies the survey and installs the returned geometry and
 * walk surfaces together. Prepared resources start hidden. One stream per
 * world, rebuilt if its survey revision changes. */
type Prepared = { show(visible:boolean):void; release():void };
type Held = { route:Access; prepared:Prepared; shown:boolean };

export function accessStream(seed:number,survey:(w:number)=>readonly Box[]|undefined,
  install:(a:Access)=>Prepared) {
  const kept=new Map<number,Held|null>();
  let generation=0;
  // Call from the preparation job, after warmSlices, never in the frame
  // callback. Empty windows can be cached. Pending windows must be retried.
  function* warm(z:number) {
    if(!Number.isFinite(z) || Math.abs(z)>32768*VH_WINDOW)return;
    const run=++generation;
    const lo=Math.floor((z-WARM_REACH)/VH_WINDOW),hi=Math.floor((z+WARM_REACH)/VH_WINDOW);
    for(const [w,item] of kept) {
      if((w+1)*VH_WINDOW >= z-WARM_REACH-WARM_STEP && w*VH_WINDOW <= z+WARM_REACH+WARM_STEP)continue;
      if(item?.shown)item.prepared.show(false);
      item?.prepared.release();
      kept.delete(w);
    }
    for(let w=lo;w<=hi;w++){
      if(run!==generation)return;
      if(kept.has(w))continue;
      const result=prepareAccess(seed,w,survey(w));
      if(result.state==="empty")kept.set(w,null);
      if(result.state==="ready"){
        yield;
        if(run!==generation)return;
        const prepared=install(result.access);
        kept.set(w,{route:result.access,prepared,shown:false});
      }
      yield;
    }
  }
  // No sampling, generation, uploads or heap allocations on the visibility path.
  const update=(item:Held|null)=>{
    if(item===null)return;
    const on=eye>=item.route.zA-reach && eye<=item.route.zB+reach;
    if(on!==item.shown){item.prepared.show(on);item.shown=on;}
  };
  let eye=0,reach=0;
  function frame(z:number,distance:number){
    eye=z;
    reach=Math.min(WARM_REACH-WARM_STEP,Math.max(0,distance));
    kept.forEach(update);
  }
  function dispose(){
    generation++;
    for(const item of kept.values()){
      if(item?.shown)item.prepared.show(false);
      item?.prepared.release();
    }
    kept.clear();
  }
  return {warm,frame,dispose};
}
