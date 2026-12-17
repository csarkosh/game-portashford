import { legClear } from "./home.js";
import { distance } from "./hunt.js";
import { along, project, type Crossing, type RoutePoint } from "./passage.js";

export type Detour = { from:number; to:number; lane:RoutePoint[]; length:number; left:boolean };

// Find a clear way round one crossing through a verge, yard or side road.
// Check the player's collision hull along the entire shortcut before opening
// the fog. The way out rejoins the same street before the next checkpoint.
export function backstreet(seed:number, route:RoutePoint[], lamps:RoutePoint[], rows:Crossing[], layout:number): Detour | undefined {
  const options=rows.filter(r=>r.leg>0 && r.leg<3 && r.kind!=="listen" &&
    lamps.every(l=>Math.abs(l.path-r.path)>28));
  for(let i=0;i<options.length;i++) {
    const r=options[(layout+i)%options.length]!;
    const from=r.path-19, to=r.path+19;
    for (const sign of (layout&1 ? [1,-1] : [-1,1])) for(const width of [18,14,11]) {
      const offset=(d:number)=>({ x:r.x+r.dx*d+r.dz*width*sign,z:r.z+r.dz*d-r.dx*width*sign });
      const pts=[along(route,from),offset(-8),offset(8),along(route,to)];
      if(project(route,offset(0),0,route.at(-1)!.path).gap<10) continue;
      let length=0;
      const lane:RoutePoint[]=[{...pts[0]!,path:0}];
      for(const b of pts.slice(1)) {
        const a=lane.at(-1)!;
        if(!legClear(seed,a.x,a.z,b.x,b.z)) break;
        length+=distance(a,b);
        lane.push({...b,path:length});
      }
      if(lane.length===4) return {from,to,lane,length,left:sign<0};
    }
  }
  return undefined;
}
