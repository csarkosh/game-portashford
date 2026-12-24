import { huntScale } from "../../wood/world/threats.js";
import { setMeshDrawRange, addToScene, createMeshFromData, createPbrMaterial, setMeshVisible, updateMeshPositions,
  type EngineContext, type MaterialPlugin, type SceneContext } from "@babylonjs/lite";
import { DRAW_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import type { Point } from "../../wood/region.js";

// Divide the hemisphere into equal solid angles (azimuth × sine of elevation).
// Each of the 36 directions gets three of ten elevation cells, with jitter
// inside a cell. Both tiers have the same footprint, High adds companions.
export const crowCount = (low:boolean,repairs:number) => Math.round((low?108:216)*huntScale(repairs));

export function crowSky(seed:number,low:boolean,repairs=0){
  const birds=[];
  // Interleave directions so a partial extra flight spans the whole sky.
  for(let i=0;i<huntScale(repairs);i++){
    const group=flight(seed+Math.imul(i,0x9e3779b9),low);
    for(let j=0;j<group.length;j++)birds.push(group[(j*37)%group.length]!);
  }
  birds.length=crowCount(low,repairs);
  return birds;
}

function flight(seed:number,low:boolean){
  let state=seed>>>0;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
  const birds=[];
  for(let column=0;column<36;column++){
    for(let band=0;band<3;band++){
      const row=1+band*2+Math.floor(random()*(band===2?4:2));
      for(let mate=0;mate<(low?1:2);mate++){
        const phase=random()*Math.PI*2;
        const bearing=(column+0.16+random()*0.28+(low?0.2:mate*0.41))*Math.PI/18;
        const height=(row+0.22+0.56*random())/10;
        birds.push({bearing,height,phase,band,range:14+random()*10,scale:0.85+random()*0.52});
      }
    }
  }
  return birds;
}

export function createFlock(engine:EngineContext,scene:SceneContext,air:MaterialPlugin,low:boolean,seed:number) {
  const birds=crowSky(seed,low,3), capacity=birds.length;
  let count=0;
  const vertices = 14 * capacity;
  const xyz = new Float32Array(vertices * 3);
  const normals = new Float32Array(vertices * 3);
  const faces = new Uint32Array(capacity * 36);
  for (let i=0; i<vertices; i++) normals[3*i+1] = 1;
  for (let i=0; i<capacity*2; i++) {
    const k = i*7;
    faces.set([k,k+1,k+6, k+1,k+2,k+3, k+1,k+3,k+4, k+1,k+4,k+5, k+1,k+5,k+6, k,k+6,k+5],i*18);
  }
  const mesh = createMeshFromData(engine,"red_canopy_crows",xyz,normals,faces,new Float32Array(2*vertices));
  const material = createPbrMaterial({baseColorFactor:[0.002,0.001,0.001,1], metallicFactor:0, roughnessFactor:1,
    doubleSided:true, directIntensity:0.02, environmentIntensity:0.02});
  material.plugins=[air];
  mesh.material=material;
  mesh.renderOrder = DRAW_ORDER.scenery;
  addToScene(scene,mesh);
  setMeshVisible(mesh,false);
  let visible=false, centre: Point|undefined;
  function frame(eye:Point,t:number,dt:number,strength:number,repairs:number) {
    const on = strength > 0.06;
    if (visible !== on) {setMeshVisible(mesh,on); visible=on}
    if (!visible) {centre=undefined;return}
    const active=crowCount(low,repairs);
    if(active!==count){
      count=active;
      setMeshDrawRange(engine,mesh,{vertices:{offset:0,count:14*count},indices:{offset:0,count:36*count}});
    }
    if (!centre || Math.hypot(centre.x-eye.x,centre.z-eye.z)>23) centre={x:eye.x,z:eye.z};
    const ease=1-Math.exp(-dt*0.85);
    centre.x+=(eye.x-centre.x)*ease;
    centre.z+=(eye.z-centre.z)*ease;
    let k=0;
    for(let i=0;i<count;i++){
      const {bearing,height,phase,band,range,scale}=birds[i]!;
      const angle=bearing+(0.36+band*0.084)*t+0.019*Math.sin(t*1.17+phase);
      const co=Math.cos(angle),si=Math.sin(angle);
      const elevation=height+0.02*Math.sin(phase*2+t*1.13);
      const distance=range+1.9*Math.sin(phase+t*0.57);
      const radius=distance*Math.sqrt(1-elevation*elevation);
      const x=centre.x+co*radius,z=centre.z+si*radius;
      const y=1.62+distance*elevation;
      const flap=t*(23+3*Math.cos(phase))+phase;
      const wing=scale*Math.min(1,strength*3);
      const glide=0.57+0.42*Math.sin(phase+1.77*t);
      const wrist=Math.sin(flap)*0.21*glide,tip=Math.sin(flap-0.7)*0.49*glide;
      for(let side=-1;side<=1;side+=2) {
        const point=(span:number,h:number,along:number)=>{
          xyz[k++]=x+wing*(co*side*span-si*along);
          xyz[k++]=y+wing*(h+span*side*0.42);
          xyz[k++]=z+wing*(si*side*span+co*along);
        };
        point(0,0,0.34);point(0.29,wrist,0.12);point(0.66-Math.abs(tip)*0.32,tip,0.055);
        point(0.59,wrist*0.22+tip*0.78,-0.12);point(0.25,wrist-0.036,-0.16);
        point(0.105,wrist*0.3,-0.115);point(0.068,0,-0.32);
      }
    }
    updateMeshPositions(engine,mesh,xyz,0,14*count,0);
  }
  return {mesh,frame};
}
