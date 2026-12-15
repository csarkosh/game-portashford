import "../assets.js";
import "../terrain.js";
import { reviewSession } from "./host.js";
import { setGameIdentity } from "@csarkosh/engine/identity";
import type { FilmDefinition } from "@csarkosh/engine/game/film/filmMode";
import type { CameraKey } from "@csarkosh/engine/game/film/cameraPath";
import { PORTASHTON_IDENTITY } from "../identity.js";
import { townGround } from "../game/town/townGeometry.js";
import { DAMP } from "../look.js";
import { poolSites } from "../game/town/poolLight.js";
import { festoonsFor } from "../game/town/festoonGeometry.js";
import { lampSites } from "../game/town/props/lamps.js";
import { practicalSpill, roomEmitters, skyBreak, windowSpill } from "./light.js";

const canvas = document.querySelector("canvas")!;
const button = document.querySelector("button")!;
const status = (message:string) => { document.querySelector("output")!.textContent = message; };
const query = new URLSearchParams(location.search);
const enabled = query.get("pearl")==="1";
const tier = query.get("tier")==="low"?"low":"high";
const tag = tier + (enabled?"-pearl":"-harbour");
const key = query.get("sink");
async function save(name:string, body:Blob|string) {
  if (!key || !/^[a-f0-9]{32}$/.test(key)) return;
  const res = await fetch("/__pearl/"+key+"/"+tag+"-"+name,{method:"POST",body});
  if (!res.ok) throw Error("Capture rejected "+name);
}
async function photograph(name:string) {
  const jpg = await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Canvas unavailable")),"image/jpeg",0.95));
  await save(name+".jpg",jpg);
}
const views = [
  [363.30,-155.02,463.30,4.15,-155.02],
  [483.30,-145.52,483.30,6.04,-245.44],
  [438.30,-86.02,438.30,0.8,-185.97],
  [348.30,-164,348.30,5.60,-300],
  [343.3,-148,350,7,-182],
] as const;

async function run() {
  setGameIdentity(PORTASHTON_IDENTITY);
  button.hidden = true;
  status(tag+" · Preparing the coast…");
  const keys:CameraKey[] = [0,3].map(t=>({t,at:[363.30,4,-155.02],look:[463.30,4.15,-155.02],fov:1.14}));
  const def:FilmDefinition = {name:"pearl",token:"qabtrmqem",fps:24,width:960,height:540,
    seconds:3,loop:null,hour:12,weather:DAMP,path:{keys}};
  const {handle,view,film,seed,upper,setHour} = await reviewSession(canvas,def,tier,enabled);
  const g = townGround(seed);
  const lamps = enabled && tier==="high" ? lampSites(g) : [];
  const bulbs=lamps.length ? festoonsFor(g).bulbs : [];
  const sources = enabled && tier === "high" ? roomEmitters(upper!.homes,
    poolSites(g).map(site => {
      const unit=g.plan.uses[site.building]?.units.find(u=>u.id===site.unit);
      return { site, panes:unit?.openings ?? [], door:unit?.door };
    })) : [];
  const shots = views.map(([x,z,tx,ty,tz],index)=>{
    const eye = {x,z};
    const y = Math.max(g.heightAt(x,z),g.deckAt(x,z))+1.62;
    const path = [0,3].map((t):CameraKey=>({t,at:[x+(index===0?t:t*0.45),y,z-(index===0?0:t*0.72)],look:[tx,ty,tz],fov:1.14}));
    return {eye,y,path,target:{x:tx,z:tz}};
  });
  const results = [];
  for(const hour of [12,16.5,18.6,22]) {
    def.hour = hour;
    setHour(hour);
    def.weather = skyBreak(DAMP,hour,enabled,tier);
    for(const [index,shot] of shots.entries()) {
      status(tag+" · "+hour+" h · shot "+(index+1));
      keys.splice(0,keys.length,...shot.path);
      const lights = [...windowSpill(sources,hour,shot.eye,shot.target,tier),
        ...practicalSpill(lamps,hour,shot.eye,shot.target,tier,bulbs)];
      if(enabled && tier==="high") view.setAirLights(lights.length ? lights : null);
      film.seek(0);
      const frame = await film.frame();
      view.drawFrame();
      if (key) await photograph(hour+"-"+index);
      else {
        status(tag+" · "+hour+" h · shot "+(index+1)+" of 5 · Space for next");
        await new Promise<void>(resolve=>{
          const next = (e:KeyboardEvent) => {
            if(e.code!=="Space")return;
            window.removeEventListener("keydown",next); resolve();
          };
          window.addEventListener("keydown",next);
        });
      }
      const samples = [];
      if(key && query.get("video")!=="1" && (index===0 || index===1 || index===4)) {
        for(let n=-6;n<36;n++) {
          const start = performance.now();
          view.drawFrame();
          await view.gpuDone();
          if(n>=0) samples.push(performance.now()-start);
        }
      }
      // Low has no temporal accumulation or shaft pass. Compare the extra
      // curtain mesh on/off in the same settled view, alternating order.
      const withCurtains:number[]=[],withoutCurtains:number[]=[];
      if(tier==="low" && upper && hour>=18 && samples.length){
        for(let i=-4;i<24;i++)for(const on of (i%2?[false,true]:[true,false])){
          setHour(on?hour:12);
          const start=performance.now();
          view.drawFrame();
          await view.gpuDone();
          if(i>=0)(on?withCurtains:withoutCurtains).push(performance.now()-start);
        }
        setHour(hour);
      }
      results.push({hour,index,width:canvas.width,height:canvas.height,y:shot.y,frame,lights,samples,
        withCurtains,withoutCurtains});
      if(query.get("video")==="1" && index===(hour===12?4:hour===16.5?1:hour===22?0:2)) {
        for(let f=0;f<48;f++) {
          if(f%12===0) status(tag+" · "+hour+" h · frame "+f);
          if(!(await film.frame()).settled) throw Error("Unsettled frame "+f);
          view.drawFrame();
          await photograph(hour+"-f"+String(f).padStart(3,"0"));
        }
      }
    }
  }
  await save("data.json",JSON.stringify({seed,tag,upstairs:upper && {eligible:upper.panes.length,lit:upper.lit},width:canvas.width,height:canvas.height,results}));
  handle.dispose();
  status(tag+" · Review complete");
}
if (import.meta.env.DEV) {
  status(tag+" · Play lighting study");
  button.disabled=false;
  button.onclick=()=>void run().catch(e=>status(String(e)+" "+String(e.stack).slice(0,450)));
  window.addEventListener("error",e=>status(e.message));
  window.addEventListener("unhandledrejection",e=>status(String(e.reason.stack ?? e.reason).slice(0,580)));
}
