import { addToScene, removeFromScene, createPbrMaterial, disposeMeshGpu, setMeshVisible,
  markMaterialUboDirty, type MaterialPlugin } from "@babylonjs/lite";
import { createPackedMesh } from "../game/town/vertexPack.js";
import { buildingLevels } from "../game/town/buildingGeometry.js";
import { townGround } from "../game/town/townGeometry.js";
import { townOpenings } from "../game/town/airWindows.js";
import { isMasonry } from "../game/town/windowGeometry.js";
import { daylightAt, litGainAt } from "../look.js";
import { upstairs, curtains } from "./upstairs.js";
import curtain from "./curtain.wgsl?raw";
import { townPartsWith } from "../game/town/townParts.js";
import { ordinaryWindows, type playLook } from "./light.js";

/** Shared by the fixed camera review and the separate playable entry. */
export function dressTown(seed:number, look:ReturnType<typeof playLook>,
  tier:"low"|"high", enabled:boolean, hour:number) {
  const town=townPartsWith({ look, windowLight: ordinaryWindows });
  const g=townGround(seed);
  const upper=enabled ? upstairs(townOpenings(seed),new Map(g.plan.buildings.map(b=>{
    const lv=buildingLevels(g,b);
    return [b.id,{front:lv.frontFloorY,floor:lv.floorY,count:b.storeys,masonry:isMasonry(b.material)}];
  })),seed) : null;
  let setHour: (hour:number)=>void=()=>{};
  const dressed: ReturnType<typeof townPartsWith> = host=>{
    const part=town(host);
    if(!upper || !upper.lit)return part;
    const {side}=part;
    let release=()=>{};
    return {...part,side:{...side,
      late(make){
        side.late(make);
        const {engine,scene}=make;
        const mesh=createPackedMesh(engine,"pearl_upstairs",curtains(upper,tier==="low"));
        const mat=createPbrMaterial({baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:1});
        let dusk=0;
        const plugin:MaterialPlugin={
          name:"PearlCurtain",priority:250,
          getCustomCode:stage=>stage==="fragment"?{CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:curtain}:{},
          getUniforms:()=>({ubo:[{name:"roomDusk",type:"f32"}]}),
          writeUbo(data,offsets){
            const offset=offsets.get("roomDusk");
            if(offset!==undefined)data[offset/4]=dusk;
          }
        };
        mat.plugins=[plugin,make.air()];
        mesh.material=mat;
        addToScene(scene,mesh);
        setHour=hour=>{
          dusk=(1-daylightAt(hour))*litGainAt(hour,look);
          setMeshVisible(mesh,dusk>0);
          markMaterialUboDirty(mat);
        };
        setHour(hour);
        release=()=>{removeFromScene(scene,mesh);disposeMeshGpu(mesh);};
      },
      releaseBodies(){release();setHour=()=>{};side.releaseBodies();}
    }};
  };
  return {dressed, upper, g, setHour:(h:number)=>setHour(h)};
}
