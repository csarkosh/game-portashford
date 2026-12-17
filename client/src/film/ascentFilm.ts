// Development only. Use the title film's empty town, mist and window lights.
import { startFilm, filmGroundAt, type FilmDefinition } from "@csarkosh/engine/game/film/filmMode";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { setGameIdentity } from "@csarkosh/engine/identity";
import { WORLD_WORKERS } from "../worldWorkers.js";
import { walkRenderer } from "../game.js";
import { townPartsWith } from "../game/town/townParts.js";
import { streetPartsWith, type TownPart } from "./streetParts.js";
import { poolLamp, glowCard } from "./streetStage.js";
import { ascentFigure, rainLight } from "./ascentFigure.js";
import { placeCreature } from "../game/coldOpen/creature.js";
import { harbourMesh } from "../game/coldOpen/harbour.js";
import { addToScene, removeFromScene, disposeMeshGpu, markMaterialUboDirty } from "@babylonjs/lite";
import { shaftHull, WINDOW_DROP } from "../game/coldOpen/windowMist.js";
import { ascentMist } from "./ascentMist.js";
import { wetLight, paneLight } from "./wetLight.js";
import { poolSites, flankPoolSites } from "../game/town/poolLight.js";
import { townGround } from "../game/town/townGeometry.js";
import { redWindowLights } from "../game/town/airWindows.js";
import { gameOf, tunedOf } from "./titleFilm.js";

const params = new URLSearchParams(location.search);
const token="849fc92", seed=seedFromToken(token);

const street=params.get("shot") !== "dock";
const preset = {
  look: {
    exposure: 1.68, finish: { grain: .010, bands: 0 },
    air: { fog: street ? 1.52 : 1.16, scatter: .026 },
    rain: { length: 1.45, width: .33, lens: .12, lensFloor: .03 },
    weather: { mist: street ? .29 : .22 },
    palette: {
      midtones: { r: .105, g: .18, b: .225 }, shadows: { r: .012, g: .016, b: .023 },
      contrast: 2.26, warmSaturation: 1.6, keepRed: .96,
    },
    glow: { strength: 1.8, threshold: .46 },
  },
  windows: { darkWindows: street ? .35 : .4, gain: 1.12, lightsHour: 20.55, rooms: 1, shops: 0,
    litSteps: 16, colour: [1, .005, .003] },
};
if (!params.has("tune")) params.set("tune", JSON.stringify(preset));
const {look,windows}=tunedOf(params.toString());
const start = street ? [276,4.85,-181,2.88,-.054,.62] : [268,2.17,-115,2.986,-.014,.61];
function track() {
  const [x,y,z,yaw,pitch,fov]=start.map((v,i)=>{
    const key=["x","y","z","yaw","pitch","fov"][i]!;
    return Number(params.get(key) ?? v);
  }) as [number,number,number,number,number,number];
  return Array.from({length:13},(_,i)=>{
    const u=i/12, f=.5-.5*Math.cos(u*2*Math.PI);
    const at=[x+Math.sin(yaw)*1.1*f,y+.04*f,z+Math.cos(yaw)*1.1*f] as const;
    const look=[x+Math.sin(yaw)*50,y-Math.tan(pitch)*50,z+Math.cos(yaw)*50] as const;
    return {t:u*10,at,look,fov:fov};
  });
}
const path={keys:track()};
const def:FilmDefinition={
  name:street ? "street" : "dock", token, fps:30, width:1280,height:720,
  seconds:9,loop:{blend:1},hour:look.hour,weather:look.weather,path,
};
setGameIdentity({title:"The Ascent from Darkness",name:"The Ascent from Darkness",session:"Journey",storage:"ascentfromdarkness",player:"Walker",desktop:"AscentFromDarkness"});
// Use the same sources for glass, fog and reflected light. Lit homes
// have 30 on-steps packed in pairs. At this seed, 35% of the ranked
// backings leaves seven of the fourteen visible street windows on.
const [eyeX,,eyeZ]=path.keys[0]!.at;
const ground=townGround(seed);
const facesCamera=(p:{x:number;z:number;nx:number;nz:number})=>{
  const dx=p.x-eyeX,dz=p.z-eyeZ;
  return dz<0 && dz>-108 && Math.abs(dx)<34-dz*.84 && dx*p.nx+dz*p.nz<0;
};
const shops=[...poolSites(ground),...flankPoolSites(ground)].filter(facesCamera).filter((_,i)=>i%2===0);
const lights=[...redWindowLights(seed,windows,null),...shops.map(p=>({
  x:p.x+.06*p.nx,y:p.floorY+p.windowHeight/2,z:p.z+.06*p.nz,nx:p.nx,nz:p.nz,
  width:2*p.halfAlong,height:p.windowHeight,
}))];
const town=townPartsWith({windowLight:windows,look,people:false,paneLight:paneLight(shops),...(street ? {roadLight:wetLight(lights,false)} : {})});
const place={x:278.6,y:filmGroundAt(seed)(278.6,-278),z:-278,facing:{x:-.135,z:1}};
const light={glow:.93,tint:"cold",pool:true} as const;
const staging={creature:placeCreature(ascentFigure(),place,place.facing),
  card:glowCard(path.keys[0]!.at,place,9.1,light),pool:poolLamp(place,light)};
const scene = street ? streetPartsWith(town,staging,rainLight) : town;
const harbour: TownPart = host => {
  const part=scene(host);
  let mist: ReturnType<typeof ascentMist>;
  const time=()=>(window as Window & {engineFilm?:{time():number}}).engineFilm?.time() ?? 0;
  let release=()=>{}, update=()=>{};
  return {...part, side:{...part.side,
    late(make){
      part.side.late(make);
      mist=ascentMist(make,street,time);
      if(make.behind){
        const panes=lights.filter(facesCamera);
        const matrices=new Float32Array(16*panes.length);
        panes.forEach((p,i)=>{
          const w=Math.min(3.8,p.width??1.6)/1.88,h=(p.height??1.8)/2.24;
          const reach=(p.width??0)>2.4 ? .24 : street ? .44 : .52;
          matrices.set([p.nz*w,0,-p.nx*w,0,0,h,0,0,p.nx*reach,-WINDOW_DROP*reach,p.nz*reach,0,p.x,p.y,p.z,1],16*i);
        });
        const {mesh,material}=shaftHull(make,matrices,time,()=>0,()=>street ? .38 : .31,true);
        addToScene(make.scene,mesh);
        update=()=>markMaterialUboDirty(material);
        release=()=>{removeFromScene(make.scene,mesh);disposeMeshGpu(mesh);};
      }
      if(street)return;
      const held={x:265,z:-123,time:0,rain:1};
      const water=harbourMesh(make,held,false);
      if (!water) return;
      water.material.plugins!.push(wetLight(lights,true));
      addToScene(make.scene,water.mesh);
      const tickLights=update,removeLights=release;
      update=()=>{
        tickLights();
        held.time=time();
        markMaterialUboDirty(water.material);
      };
      release=()=>{removeLights();removeFromScene(make.scene,water.mesh);disposeMeshGpu(water.mesh);};
    },
    begin(...args){part.side.begin(...args);mist?.tick();update();},
    releaseBodies(){mist?.dispose();release();part.side.releaseBodies();},
  }};
};
const game=gameOf(look,windows,path,path.keys[0]!.fov);
game.renderer=walkRenderer(harbour);
void startFilm(document.querySelector("canvas")!,def,game,WORLD_WORKERS);
