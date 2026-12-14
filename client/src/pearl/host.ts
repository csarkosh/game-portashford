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
import { startGame } from "@csarkosh/engine/app";
import { worldInputs } from "@csarkosh/engine/game/worldInputs";
import { startWorldPrep } from "@csarkosh/engine/game/worldPrep";
import { createWorldLink } from "@csarkosh/engine/game/worldLink";
import { sessionWorkers } from "@csarkosh/engine/game/sessionWorkers";
import { createFilmClock } from "@csarkosh/engine/game/film/filmClock";
import type { FilmDefinition } from "@csarkosh/engine/game/film/filmMode";
import { EMPTY_GAME, walkRenderer, walkSide, type WalkRenderer } from "../game.js";
import { townPartsWith } from "../game/town/townParts.js";
import { createCapeSide } from "../game/car/side.js";
import { WORLD_WORKERS } from "../worldWorkers.js";
import { ordinaryWindows, playLook } from "./light.js";

// The stock film entry fixes the tier at high. Use the public session API so
// the same world, camera and fixed-step clock can run at either quality.
export async function reviewSession(canvas: HTMLCanvasElement, def: FilmDefinition,
  tier: "low" | "high", enabled: boolean) {
  const look = playLook(enabled,tier);
  const world = worldInputs(def.token,"");
  const town=townPartsWith({ look, windowLight: ordinaryWindows });
  const g=townGround(world.seed);
  const upper=enabled ? upstairs(townOpenings(world.seed),new Map(g.plan.buildings.map(b=>{
    const lv=buildingLevels(g,b);
    return [b.id,{front:lv.frontFloorY,floor:lv.floorY,count:b.storeys,masonry:isMasonry(b.material)}];
  })),world.seed) : null;
  let setHour: (hour:number)=>void=()=>{};
  const render = walkRenderer(host=>{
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
        setHour(def.hour);
        release=()=>{removeFromScene(scene,mesh);disposeMeshGpu(mesh);};
      },
      releaseBodies(){release();side.releaseBodies();}
    }};
  });
  let view: WalkRenderer | undefined;
  const game: typeof EMPTY_GAME = {
    ...EMPTY_GAME, look,
    // startGame forces film sessions to high. Override the actual renderer too,
    // so its feature set and hardware scaling agree with the prepared scene.
    renderer: (surface,level,forest,options) =>
      (view = render(surface,level,forest,{...options,tier})),
    side: host => createCapeSide(host, walkSide(host,true)),
  };
  const prep = startWorldPrep(world,WORLD_WORKERS.worldWorker);
  try {
    const [,scene] = await Promise.all([prep.ready,prep.scene(tier)]);
    let first = scene;
    const worker = prep.handOver();
    const clients = sessionWorkers([worker && createWorldLink(worker)],world,()=>null);
    const noop = () => {};
    const handle = startGame(canvas,def.token,{
      ...clients, film:{clock:createFilmClock(def.fps),def}, lobby:null, peerId:"film",
      onExit:noop,onContinueOffline:noop,onPauseChange:noop,
      takePrepared:()=>{ const s=first; first=null; return s; },
      engineFor:()=>({canvas:document.createElement("canvas")}),
      engineFailed:reason=>{throw Error(reason)},
      losses:{note:()=>({losses:1,recent:1,sinceMs:null,end:true}),ended:noop},
      tier,tierSource:"override",fallbackTiers:[],onTierFallback:noop,onGovernorDrop:noop,
      quality:{choice:()=>tier,stored:()=>false,auto:()=>null,override:tier,notice:()=>null,save:noop},
      mode:{choice:()=>game.modes.initial,save:noop},
      mute:{bind:apply=>{apply(true);return noop}},
    },game);
    await handle.ready;
    if (!view || !handle.film) throw Error("Film session unavailable");
    return { handle, view, film:handle.film, seed:world.seed, upper, setHour };
  } finally { prep.dispose(); }
}
