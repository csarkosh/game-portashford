import { startGame } from "@csarkosh/engine/app";
import { worldInputs } from "@csarkosh/engine/game/worldInputs";
import { startWorldPrep } from "@csarkosh/engine/game/worldPrep";
import { createWorldLink } from "@csarkosh/engine/game/worldLink";
import { sessionWorkers } from "@csarkosh/engine/game/sessionWorkers";
import { createFilmClock } from "@csarkosh/engine/game/film/filmClock";
import type { FilmDefinition } from "@csarkosh/engine/game/film/filmMode";
import { EMPTY_GAME, walkRenderer, walkSide, type WalkRenderer } from "../game.js";
import { dressTown } from "./dressing.js";
import { createCapeSide } from "../game/car/side.js";
import { WORLD_WORKERS } from "../worldWorkers.js";
import { playLook } from "./light.js";

// The stock film entry fixes the tier at high. Use the public session API so
// the same world, camera and fixed-step clock can run at either quality.
export async function reviewSession(canvas: HTMLCanvasElement, def: FilmDefinition,
  tier: "low" | "high", enabled: boolean) {
  const look = playLook(enabled,tier);
  const world = worldInputs(def.token,"");
  const {dressed,upper,setHour}=dressTown(world.seed,look,tier,enabled,def.hour);
  const render=walkRenderer(dressed);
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
