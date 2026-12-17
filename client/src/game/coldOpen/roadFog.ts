import { createMeshFromData, createPbrMaterial, markMaterialUboDirty, setMeshVisible, setThinInstanceCount, setThinInstances, type MaterialPlugin } from "@babylonjs/lite";
import { FRAME_BLOCK, FRAME_PROJECTION_NAME } from "@csarkosh/engine/game/lite/frameBlock";
import type { RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { EDGE, type RoutePoint } from "./passage.js";
import source from "./shaders/roadFog.wgsl?raw";

const step = 5;
const reach = 125;
// Include the half-tile of camera travel before the next grid update.
const tiles = Math.ceil(reach/step);
const side = 2*tiles+1;
const heightScale = 1.5;

// Only visit cells within reach of each road segment. Scanning the
// entire route for every cell would make a longer view expensive.
function bankGrid() {
  const size=side*side;
  return { gap:new Float64Array(size), laneX:new Float64Array(size), laneZ:new Float64Array(size) };
}

// World-locked banks follow the route, including the dead end behind
// the start. Continue the banks across water beyond the walking lane.
// Anchor their tops to the road so the dock never looks over a sunken bank.
export function fillBanks(m: Float32Array, route: RoutePoint[], tx: number, tz: number,
  height: (x:number,z:number) => number, grid=bankGrid(), branch?:{x:number;z:number}[]) {
  const {gap,laneX,laneZ}=grid;
  const left=(tx-tiles)*step, back=(tz-tiles)*step, width=EDGE+9;
  gap.fill(Infinity);
  for(const lane of (branch ? [route,branch] : [route])) for (let k=1;k<lane.length;k++) {
    const a=lane[k-1]!, b=lane[k]!;
    const dx=b.x-a.x, dz=b.z-a.z, length2=dx*dx+dz*dz;
    if (!length2) continue;
    const x0=Math.max(0,Math.ceil((Math.min(a.x,b.x)-width-left)/step));
    const z0=Math.max(0,Math.ceil((Math.min(a.z,b.z)-width-back)/step));
    const x1=Math.min(side-1,Math.floor((Math.max(a.x,b.x)+width-left)/step));
    const z1=Math.min(side-1,Math.floor((Math.max(a.z,b.z)+width-back)/step));
    for (let j=z0;j<=z1;j++) for (let i=x0;i<=x1;i++) {
      const x=left+i*step, z=back+j*step, idx=j*side+i;
      const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/length2));
      const px=a.x+t*dx, pz=a.z+t*dz;
      const d=(px-x)**2+(pz-z)**2;
      if(d>=gap[idx]!)continue;
      gap[idx]=d;
      laneX[idx]=px;
      laneZ[idx]=pz;
    }
  }
  let count = 0;
  for (let idx=0;idx<gap.length;idx++) {
    if(gap[idx]!<(EDGE+.25)**2 || gap[idx]!>width**2) continue;
    const x=left+(idx%side)*step, z=back+Math.floor(idx/side)*step;
    if ((x-tx*step)**2+(z-tz*step)**2>(reach+step)**2) continue;
    const floor=Math.max(.16,height(x,z));
    const lane=Math.max(.16,height(laneX[idx]!,laneZ[idx]!));
    const crest=Math.max(floor,lane)+heightScale*(3.28+.65*Math.sin(x*1.9+z*.4));
    const bottom=Math.min(floor,lane)-1.8;
    m.set([5,0,0,0, 0,(crest-bottom)/2,0,0, 0,0,5,0, x,(crest+bottom)/2,z,1],16*count++);
  }
  return count;
}

export function roadFogPlugin(make: RenderMakeLate, time: () => number, reveal: () => number, warmth = () => 0): MaterialPlugin {
  const [noise,body]=source.split("/*@body*/");
  return {
    name:"ColdRoadFog", priority:200,
    getUniformBlocks: () => [make.shared],
    getUniforms: () => ({ubo:[{name:"bankTime",type:"f32",visibility:"vertex-fragment" as const},{name:"streetReveal",type:"f32"},{name:"bankWarmth",type:"f32"}]}),
    writeUbo(data,offsets) {
      const at=offsets.get("bankTime");
      if (at!==undefined) data[at/4]=time();
      const safe=offsets.get("bankWarmth");
      if (safe!==undefined) data[safe/4]=warmth();
      const opacity=offsets.get("streetReveal");
      if (opacity!==undefined) data[opacity/4]=reveal();
    },
    getSamplers: () => [{ texture:"bankDepth", sampleType:"unfilterable-float" as const }],
    bindTextures(out) { out.push({ texture:make.behind!.depth(),sampler:false }); },
    getVaryings: () => [{name:"vBank",type:"vec4<f32>"}],
    getCustomCode: stage => stage==="vertex" ? {
      CUSTOM_VERTEX_MAIN_END:`
        // Two slow swells travel across the banks. Lift only the crest,
        // keeping the base fixed and the ray intersection inside the mesh.
        let bankOrigin=finalWorld[3].xyz;
        let swell=sin(dot(bankOrigin.xz,vec2<f32>(0.29,0.16))+material.bankTime*0.76);
        let eddy=sin(dot(bankOrigin.xz,vec2<f32>(-0.18,0.37))+material.bankTime*1.13);
        let lift=0.19+0.12*swell+0.07*eddy;
        out.vBank=vec4<f32>(bankOrigin+vec3<f32>(0.0,lift,0.0),finalWorld[1].y+lift);
        out.worldPos.y+=lift*(position.y+1.0);
        out.clipPos=scene.viewProjection*vec4<f32>(out.worldPos,1.0);
        out.clipPos.z=0.5*out.clipPos.w;`,
    } : {
      CUSTOM_FRAGMENT_DEFINITIONS:noise!,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS:body!.replaceAll("__PROJ__", FRAME_BLOCK+"."+FRAME_PROJECTION_NAME).replaceAll("__REACH__",reach.toFixed(1)),
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:"color=bankColour;",
    },
  };
}

export function roadFog(make: RenderMakeLate, height: (x:number,z:number) => number) {
  if (!make.behind) return null;
  // Inward faces give the far end of each ray, including from inside.
  const pos=new Float32Array([-1,-1,-1, 1,-1,-1, 1,1,-1, -1,1,-1, -1,-1,1, 1,-1,1, 1,1,1, -1,1,1]);
  const indices=new Uint32Array([2,1,0,3,2,0, 5,6,4,6,7,4, 5,4,0,1,5,0, 6,5,1,2,6,1, 7,6,2,3,7,2, 4,7,3,0,4,3]);
  const mesh=createMeshFromData(make.engine,"coldopen.roadFog",pos,pos.slice(),indices,new Float32Array(16));
  const material=createPbrMaterial({baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:1,alphaBlend:true,directIntensity:0,environmentIntensity:0});
  let clock=0,opacity=0,warmth=0,tx=Infinity,tz=Infinity;
  const air=make.air();
  material.plugins=[roadFogPlugin(make,()=>clock,()=>opacity,()=>warmth),air,{
    name:"ColdRoadOpacity",priority:(air.priority??500)+1,
    getCustomCode: stage => stage==="fragment" ? {
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR:"if(bankAlpha<1.0){return vec4<f32>(color,bankAlpha);}",
    } : null,
  }];
  mesh.material=material;
  mesh.afterBreak=true;
  // Composite over the panes, signs and shafts, keeping nearby solids
  // in front via the scene depth in the fragment shader.
  mesh.renderOrder=SEE_THROUGH_ORDER.spray-.5;
  const grid=bankGrid();
  const matrices=new Float32Array(16*(side*side+8));
  let base=0, hadWall=false;
  setThinInstances(mesh,matrices,side*side+8);
  setMeshVisible(mesh,false);
  return {mesh,bytes:pos.byteLength*2+indices.byteLength+64+matrices.byteLength,
    frame(eye:{x:number;z:number}, route: RoutePoint[] | undefined, time:number, reveal=1, safe=0, branch?:{x:number;z:number}[], wall?:{x:number;z:number}) {
      if (!route || reveal <= 0) { setMeshVisible(mesh,false); tx=Infinity; return; }
      warmth=safe;
      opacity=reveal;
      clock=time;
      markMaterialUboDirty(material);
      const x=Math.round(eye.x/step), z=Math.round(eye.z/step);
      if(x===tx && z===tz && !wall && !hadWall) return;
      hadWall=!!wall;
      if (x!==tx || z!==tz) {
        tx=x; tz=z;
        base=fillBanks(matrices,route,tx,tz,height,grid,branch);
      }
      let count=base;
      if(wall) {
        // Overlap the same volumetric banks as the street edges.
        const y=height(wall.x,wall.z);
        for(let i=0;i<8;i++) {
          const a=i*Math.PI/4;
          matrices.set([5,0,0,0,0,4,0,0,0,0,5,0,wall.x+4*Math.cos(a),y+1.4,wall.z+4*Math.sin(a),1],16*count++);
        }
      }
      setThinInstanceCount(mesh,count);
      setMeshVisible(mesh,count>0);
    },
  };
}
