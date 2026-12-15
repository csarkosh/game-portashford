import { detectTier } from "@csarkosh/engine/game/quality";
import { EMPTY_GAME, walkRenderer, type WalkRenderer } from "../game.js";
import { holdStops } from "../worldStops.js";
import { paceLowLoop } from "../game/lowPace.js";
import type { PORTASHTON_PAGE } from "../page.js";
import { whereOf } from "../game/town/insideParts.js";
import { poolSites } from "../game/town/poolLight.js";
import { festoonsFor } from "../game/town/festoonGeometry.js";
import { lampSites } from "../game/town/props/lamps.js";
import { daylightAt } from "../look.js";
import { dressTown } from "./dressing.js";
import { practicalSpill, roomEmitters, skyBreak, windowSpill, playLook } from "./light.js";
import { chooseGame } from "./selection.js";

// No changes to the shell's clock, input, save side, title, or transitions.
// One instance per renderer so a quality restart drops all previous scene data.
const playable: typeof EMPTY_GAME = {
  ...EMPTY_GAME,
  renderer(canvas,level,forest,options) {
    if (!forest) return EMPTY_GAME.renderer(canvas,level,forest,options);
    holdStops(forest);
    const tier=(options?.tier ?? detectTier(globalThis.navigator))==="high" ? "high" : "low";
    const look=playLook(true,tier);
    const {dressed,g,upper,setHour}=dressTown(forest.seed,look,tier,true,look.hour);
    const lamps=tier==="high" ? lampSites(g) : [];
    const bulbs=lamps.length ? festoonsFor(g).bulbs : [];
    const rooms=tier==="high" && upper ? roomEmitters(upper.homes,poolSites(g).map(site=>{
      const unit=g.plan.uses[site.building]?.units.find(u=>u.id===site.unit);
      return {site,panes:unit?.openings ?? [],door:unit?.door};
    })) : [];
    const binding:{view?:WalkRenderer}={};
    let inside=false, lastDark=false, lastHour=-1, prevX=Infinity, prevZ=Infinity, prevYaw=Infinity, prevHour=-1;
    const render=walkRenderer(host=>{
      const part=dressed(host);
      const {side}=part;
      return {...part,side:{...side,
        begin(state,id,alpha,dt){
          side.begin(state,id,alpha,dt);
          const player=state.players.get(id) as {inside?:Parameters<typeof whereOf>[0]} | undefined;
          inside=whereOf(player?.inside)!==0;
        },
        wildlife:{...side.wildlife,
          look(state,x,y,z,yaw,pitch,fov,aspect,hour,mist){
            side.wildlife.look(state,x,y,z,yaw,pitch,fov,aspect,hour,mist);
            if (hour!==lastHour) { setHour(hour); lastHour=hour; }
            const view=binding.view;
            if (!view || tier!=="high") return;
            if (inside || daylightAt(hour)>=1) {
              if (lastDark) view.setAirLights(null);
              lastDark=false;
              return;
            }
            // Retain the selected emitters while the view stays close. The
            // engine still projects and clips the rectangles on every frame.
            if (lastDark && (x-prevX)**2+(z-prevZ)**2<0.25 && Math.abs(yaw-prevYaw)<0.05 &&
                Math.abs(hour-prevHour)<0.01) return;
            prevX=x; prevZ=z; prevYaw=yaw; prevHour=hour; lastDark=true;
            const eye={x,z}, target={x:x+Math.sin(yaw),z:z+Math.cos(yaw)};
            const lights=[...windowSpill(rooms,hour,eye,target,tier),...practicalSpill(lamps,hour,eye,target,tier,bulbs)];
            view.setAirLights(lights.length ? lights : null);
          }
        }
      }};
    }, true);
    // The normal mobile loop and the engine must never both throttle this view.
    const paced=options.paced===true && options.tier==="low";
    const view=render(canvas,level,forest,{...options,...(paced?{paced:false}:{}),look:{...look,weather:skyBreak(look.weather,look.hour,true,tier)}});
    binding.view=view;
    const setView=view.setView.bind(view);
    view.setView=(hour,weather)=>setView(hour,skyBreak(weather,hour,true,tier));
    if (!paced) return view;
    return paceLowLoop(view,()=>{
      const t=canvas.ownerDocument.timeline?.currentTime;
      return typeof t==="number" ? t : performance.now();
    });
  }
};

/** The shell rereads this getter for each launch, including the transition
 * from the opening into the drive-in and then the detective's session. */
export function pearlPage(page:typeof PORTASHTON_PAGE):typeof PORTASHTON_PAGE {
  return {
    ...page,
    get game(){return chooseGame(page.game,EMPTY_GAME,playable,true);}
  };
}
