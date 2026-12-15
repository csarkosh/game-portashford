import { planHighwayTown, walkable, elevation } from "./fixture.js";
import { fixture, type Plan } from "../sim/highwayTown/plan.js";
import { townMesh } from "./coast.js";
import { renderer, type Camera } from "./render.js";

function cameras(t:Plan):[string,Camera][] {
  const views:[string,Camera][]=[
    ["Highway",{x:2.3,y:3.55,z:-37,yaw:0.32,pitch:0.01}],
    ["Town",{x:-47,y:18,z:-49,yaw:0.81,pitch:-0.26}],
    ["Shopfronts",{x:9.2,y:3.68,z:4.5,yaw:0.76,pitch:0.08}],
  ];
  for(const {kind,end:{x,z}} of t.stops) {
    const west=x<0, dx=west?1:-1;
    const back=kind==="lookout"?16:kind==="pier"?39:kind==="cannery"?11:kind==="pools"?1.7:kind==="wreck"?6:kind==="trail"?23:kind==="beach"?23:kind==="motel"||kind==="kites"?20:11;
    if(kind==="motel" || kind==="museum" || kind==="kites") {
      const eyeX=17.8, eyeZ=z+(kind==="kites"?-9:-3);
      views.push([kind,{x:eyeX,y:4.12,z:eyeZ,yaw:kind==="kites"?1.04:0.84,pitch:0.077}]);
      continue;
    }
    const cx=x+dx*back;
    const turn=kind==="wreck" ? 0.79 : kind==="beach" ? .29 : kind==="pier" ? -.26 : kind==="cannery" ? 0.58 : kind==="lookout" ? -0.48:0;
    views.push([kind,{x:cx,y:elevation(t,cx,z)+1.72,z,yaw:dx*(-Math.PI/2+turn),pitch:kind==="beach"?-.144:kind==="lookout"?0.28:kind==="pools"?-0.32:kind==="wreck"?-0.08:0}]);
  }
  // Fixed one-metre eye height for the material comparison.
  const trail=t.stops.find(s=>s.kind==="trail");
  if(trail){
    const {x,z}=trail.end, a=x-23;
    views.push(["Dirt",{x:a,y:elevation(t,a,z)+1,z:z+.38,yaw:1.44,pitch:-.64}]);
  }
  if(t.site.coast==="dunes"){
    const x=-23,z=-20;
    views.push(["Grass",{x,y:elevation(t,x,z)+1,z,yaw:-1.02,pitch:-.58}]);
  }
  return views;
}
const field=(name:string)=>document.querySelector<HTMLInputElement>("[name="+name+"]")!;
export async function run(){
  const query=new URLSearchParams(location.search), low=query.get("tier")==="low";
  const seed=Number(query.get("seed")??1)|0,w=Number(query.get("window")??0)|0;
  const canvas=document.querySelector("canvas")!, status=document.querySelector<HTMLElement>("#status")!;
  const shot=document.querySelector<HTMLSelectElement>("#shot")!,hour=document.querySelector<HTMLSelectElement>("#hour")!;
  field("seed").value=String(seed);field("window").value=String(w);field("tier").value=low?"low":"high";
  canvas.width=low?960:1440;canvas.height=canvas.width*9/16;
  const gpu=await renderer(canvas,low);
  window.addEventListener("pagehide",()=>gpu.dispose(),{once:true});
  const keys=new Set<string>();
  let camera:Camera,town:Plan,views:[string,Camera][];
  function load(n:number){
    const start=performance.now();
    const r=planHighwayTown(n,w,fixture(n,w));
    if(r.state!=="ready")throw Error(r.state==="empty"?r.reason:"Waiting for coast");
    town=r.town;
    const planned=performance.now();
    const mesh=townMesh(town,low);
    const allocation=gpu.install(mesh,town);
    const stats={seed:n,name:town.name,coast:town.site.coast,vertices:mesh.positions.length/3,...allocation,
      planMs:planned-start,meshAndUploadMs:performance.now()-planned};
    document.querySelector("h1")!.textContent=town.name+" · "+town.site.coast;
    field("seed").value=String(n);
    views=cameras(town);shot.replaceChildren(...views.map(([name],i)=>new Option(name,String(i))));
    shot.selectedIndex=Math.max(0,views.findIndex(([name])=>name===query.get("view")));
    camera={...views[shot.selectedIndex]![1]};
    status.textContent=town.stops.map(s=>s.kind+" · "+s.metres+" m").join("   /   ")+"\n"+stats.vertices+" vertices · "+(allocation.bytes/1048576).toFixed(2)+" MiB town GPU";
    return stats;
  }
  shot.onchange=()=>{camera={...views[shot.selectedIndex]![1]}};
  if(["12","18.6","22"].includes(query.get("hour")??""))hour.value=query.get("hour")!;
  document.onkeydown=e=>{if(e.target instanceof HTMLInputElement)return;keys.add(e.code);if(e.code==="KeyH"&&!e.repeat)document.body.classList.toggle("clean")};
  document.onkeyup=e=>keys.delete(e.code);
  window.onblur=()=>keys.clear();
  canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId))return;
    camera.yaw+=e.movementX*0.004;
    camera.pitch=Math.min(1.32,Math.max(-1.32,camera.pitch-e.movementY*0.004));
  };
  const first=load(seed);
  const step=()=>new Promise<number>(resolve=>requestAnimationFrame(resolve));
  if(import.meta.hot && query.get("review")==="1"){
    // Optional dev-only recording sink, supplied by the local review command.
    if(!query.get("sink"))throw Error("Start the review command first");
    const sink="/__town_review/"+encodeURIComponent(query.get("sink")!);
    const post=async(name:string,body:Blob|string)=>{
      const res=await fetch(sink+"/"+name,{method:"POST",body});
      if(!res.ok)throw Error("Capture failed "+res.status);
    };
    for(const n of [1,2,13,17,21,22]) {
      const record=n===1 && seed===1?first:load(n);
      const samples:number[]=[];
      for(let i=0;i<45;i++){
        const start=performance.now();
        gpu.draw(camera!,12,i/60);
        await gpu.ready();
        if(i>=5)samples.push(performance.now()-start);
      }
      const airOff:number[]=[],night:number[]=[];
      // Interleave the two states in the same night view. Skip the control
      // on low, which has no air pipeline. Keep JPEG readback out of timing.
      for(let i=-4;i<24;i++)for(const on of (low?[true]:i%2?[false,true]:[true,false])){
        const start=performance.now();
        gpu.draw(views![0]![1],22,0,on);
        await gpu.ready();
        if(i>=0)(on?night:airOff).push(performance.now()-start);
      }
      const paths:string[]=[],details:string[]=[];
      for(const h of [12,18.6,22]) for(const [label,pose] of views!) {
        const close=label==="Grass" || label==="Dirt";
        if(close && h!==12)continue;
        gpu.draw(pose,h,0);
        const jpg=await new Promise<Blob|null>(r=>canvas.toBlob(r,"image/jpeg",0.95));
        if(!jpg)throw Error("Capture unavailable");
        const path=n+"-"+h+"-"+label+".jpg";
        await post(path,jpg);
        (close?details:paths).push(path);
      }
      await post(n+".json",JSON.stringify({...record,samples,night,airOff,paths,details}));
      status.textContent="Captured seed "+n;
    }
    status.textContent="Review complete";
    return;
  }
  let prev=await step();
  while(true) {
    const now=await step(),delta=Math.min(0.05,(now-prev)/1000)*(keys.has("ShiftLeft")?9:3.5);
    prev=now;
    const f=Number(keys.has("KeyW"))-Number(keys.has("KeyS")),r=Number(keys.has("KeyD"))-Number(keys.has("KeyA"));
    const a=Math.sin(camera!.yaw),b=Math.cos(camera!.yaw);
    const x=camera!.x+(f*a+r*b)*delta,z=camera!.z+(f*b-r*a)*delta;
    if((f||r)&&walkable(town!,x,z)){
      camera!.x=x;camera!.z=z;camera!.y=elevation(town!,x,z)+1.67;
    }
    gpu.draw(camera!,Number(hour.value),now/1000);
  }
}
