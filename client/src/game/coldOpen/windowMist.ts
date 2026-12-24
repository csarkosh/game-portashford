import { createMeshFromData, createPbrMaterial, markMaterialUboDirty, setMeshVisible, setThinInstanceCount, setThinInstances, type MaterialPlugin, type PluginTextureBinding } from "@babylonjs/lite";
import { FRAME_BLOCK, FRAME_PROJECTION_NAME } from "@csarkosh/engine/game/lite/frameBlock";
import type { AirLight } from "@csarkosh/engine/game/airLights";
import type { RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import source from "./shaders/windowMist.wgsl?raw";
import inkSource from "./shaders/windowMistInk.wgsl?raw";
import frontSource from "./shaders/windowMistFront.wgsl?raw";
import frontDefs from "./shaders/windowMistFrontDefs.wgsl?raw";
import type { StreetLights, Watch } from "../town/watchLights.js";
import { along, project, type RoutePoint } from "./passage.js";
import { watcher } from "./watcher.js";

// Scenery only. Keep even the widest part of each shaft away from
// every leg of the walk, including roads that double back.
export function sideStreetEyes(route: RoutePoint[], ground: (x:number,z:number)=>number) {
  const eyes: Float32Array[]=[];
  const end=route.at(-1)?.path ?? 0;
  for (let i=0, d=40; d<end-24; i++,d+=43) {
    const p=along(route,d), a=along(route,d-5), b=along(route,d+5);
    const len=Math.hypot(b.x-a.x,b.z-a.z);
    if (len<1) continue;
    const dx=(b.x-a.x)/len, dz=(b.z-a.z)/len;
    const side=i%2 ? -1 : 1;
    for (const sign of [side,-side]) {
      const lateral=sign*(29+5*Math.sin(i*3.7));
      const x=p.x+dz*lateral, z=p.z-dx*lateral;
      const sx=dz*sign*14+dx*15, sz=-dx*sign*14+dz*15;
      if (eyes.some(m=>Math.hypot(m[12]!-x-sx,m[14]!-z-sz)<26)) continue;
      if ([-.15,0,.5,1].some(t=>project(route,{x:x+sx*t,z:z+sz*t},0,end).gap<22)) continue;
      const rise=33+4*Math.cos(i*2.5);
      const y=Math.max(ground(x,z),ground(p.x,p.z))+rise;
      eyes.push(new Float32Array([dz,0,-dx,0, dx,0,dz,0,
        -sx/28,-rise/28,-sz/28,0, x+sx,y,z+sz,1]));
      break;
    }
  }
  return eyes;
}

/** How much of the mist's floor a new kind's beam keeps at a flat distance `d` from its origin: 1 within 30 m, 0 from 45 m. */
export const seeNear = (d: number): number => Math.max(0, Math.min(1, (45 - d) / 15));

// Shear along the outward normal, leaving the pane vertical at the source.
export const WINDOW_DROP = Math.tan(7*Math.PI/180);
const volume = source.replaceAll("__PROJ__",FRAME_BLOCK+"."+FRAME_PROJECTION_NAME);
// The Ascent's crossing beam is one even volume: no march, the chord through the hull is the whole density (`windowMistInk.wgsl`).
export const RIGID_VOLUME = volume.replace("const wmSteps=select(6,24,wmFilm);","const wmSteps=0;");

/** The Ascent's inked light. `rigid` is the crossing's own hull (an even volume, drawn after the mist); `ink` is the flag the walk raises (0 or 1); `atlas` is the mist's integral, so the beam can be faded by the mist in front of it. */
export type MistAtlas = { integral: PluginTextureBinding["texture"]; lookup: PluginTextureBinding["texture"]; width: number; height: number };
export type InkOptions = { rigid: boolean; ink: () => number; atlas?: MistAtlas; over?: boolean; see?: () => number };
// The original hull widens along local +Z. On the crossing its slices
// run parallel to the road. Put the z=28 slice on the pavement so the
// last four units can extend into a sloping street without a hard seam.
export function placeCrossing(m: Float32Array, at: number, c: NonNullable<StreetLights["crossing"]>, pane: Watch, ground: number, mirror=false) {
  const side = Math.sign((pane.x-c.x)*c.dz - (pane.z-c.z)*c.dx) || 1;
  const along = Math.max(-6, Math.min(6, (pane.x-c.x)*c.dx + (pane.z-c.z)*c.dz));
  // The watcher hangs above the near verge. Only the foot of its
  // beam sweeps across the road, keeping the eye anchored in the sky.
  const lateral = (mirror ? -side : side) * 11.5 - c.center;
  // Elevated bands end at the far face of the hull instead of sinking
  // through the pavement. Hold the source at the same world height.
  const depthEnd=c.lift?32:28;
  const rise = 14-(c.lift ?? 0);
  const x = c.x + c.dz*c.center, z = c.z - c.dx*c.center;
  const sx = c.dz*lateral + c.dx*along, sz = -c.dx*lateral + c.dz*along;
  const width = c.spread / (.94 + .235*depthEnd);
  const depth = c.half / (1.12 + .13*depthEnd);
  m.set([
    c.dz*width, 0, -c.dx*width, 0,
    c.dx*depth, 0, c.dz*depth, 0,
    -sx/depthEnd, -rise/depthEnd, -sz/depthEnd, 0,
    x+sx, ground+14, z+sz, 1,
  ], at);
}

export function windowMistPlugin(make: RenderMakeLate, time: () => number, crossing: () => number, reveal: () => number, film=false, rest: () => number = () => 0, inked?: InkOptions): MaterialPlugin {
  const atlas=inked?.atlas;
  return {
    name:"ColdWindowMist", priority:200,
    getUniformBlocks: () => [make.shared],
    getUniforms: () => ({ ubo:[{ name:"windowTime", type:"f32" },{ name:"crossLight", type:"f32" },{ name:"streetReveal", type:"f32" },{ name:"windowRest", type:"f32" },...(inked ? [{ name:"windowInk", type:"f32" as const },{ name:"windowSee", type:"f32" as const }] : [])] }),
    writeUbo(data, offsets) {
      const at = offsets.get("windowTime");
      if (at !== undefined) data[at/4] = time();
      const strength = offsets.get("crossLight");
      if (strength !== undefined) data[strength/4] = crossing();
      const opacity = offsets.get("streetReveal");
      if (opacity !== undefined) data[opacity/4] = reveal();
      const calm = offsets.get("windowRest");
      if (calm !== undefined) data[calm/4] = rest();
      const flag = offsets.get("windowInk");
      if (flag !== undefined && inked) data[flag/4] = inked.ink();
      const see = offsets.get("windowSee");
      if (see !== undefined && inked) data[see/4] = inked.see?.() ?? 0;
    },
    getSamplers: () => [{ texture:"windowDepth", sampleType:"unfilterable-float" as const },
      ...(atlas ? [{ texture:"mistIntegral" },{ texture:"mistLookup", sampler:"mistLinear" }] : [])],
    bindTextures(out) {
      out.push({ texture:make.behind!.depth(), sampler:false });
      if (atlas) out.push({ texture:atlas.integral, sampler:false },{ texture:atlas.lookup });
    },
    getVaryings: () => [{ name:"vShaft", type:"vec4<f32>" },{ name:"vShaftEye", type:"vec4<f32>" },{ name:"vToSource", type:"vec3<f32>" }],
    getCustomCode: stage => stage === "vertex" ? {
      CUSTOM_VERTEX_MAIN_END: `
        let wmEye=scene.vEyePosition.xyz-finalWorld[3].xyz;
        let wmRight=finalWorld[0].xyz;
        let wmUp=finalWorld[1].xyz;
        let wmForward=finalWorld[2].xyz;
        // Crossings have a horizontal footprint. Window height stays vertical.
        let wmCross=abs(wmUp.y)<0.0001;
        // Side streets have a much taller drop than the 14 m live crossing.
        let wmSide=wmForward.y < -0.9;
        let wmFade=clamp((135.0-length(wmEye.xz))/42.0,0.0,1.0);
        // Undo the shear along the axis perpendicular to the opening.
        var wmZ=0.0;
        if(wmCross){wmZ=wmEye.y/wmForward.y;}
        else{wmZ=dot(wmEye.xz,wmForward.xz)/dot(wmForward.xz,wmForward.xz);}
        let wmPlane=wmEye-wmForward*wmZ;
        let wmGain=(1.0-smoothstep(145.0,220.0,length(wmEye)))*length(wmForward);
        var wmPoint=position;
        if(wmCross){
          // Draw the exit faces so the shaft stays visible from inside.
          // The actual wall/road depth is applied to the ray per pixel.
          wmPoint.x=-wmPoint.x;
          out.worldPos=(finalWorld*vec4<f32>(wmPoint,1.0)).xyz;
          out.clipPos=scene.viewProjection*vec4<f32>(out.worldPos,1.0);
          out.clipPos.z=0.5*out.clipPos.w;
        }
        out.vToSource=-wmEye;
        out.vShaft=vec4<f32>(wmPoint,select(wmGain,select(1.0,0.56*wmFade,wmSide),wmCross));
        out.vShaftEye=vec4<f32>(dot(wmPlane,wmRight)/dot(wmRight,wmRight),dot(wmPlane,wmUp)/dot(wmUp,wmUp),wmZ,select(0.0,select(1.0,2.0,wmSide),wmCross));`+(inked?.rigid ? `
        // The rigid beam's full width at its footprint, in metres.
        out.vShaft.w=length(wmRight)*8.0;` : ""),
    } : {
      ...(atlas ? { CUSTOM_FRAGMENT_DEFINITIONS:frontDefs.replaceAll("__WIDTH__",String(atlas.width)).replaceAll("__HEIGHT__",String(atlas.height)) } : {}),
      CUSTOM_FRAGMENT_BEFORE_LIGHTS:"const wmFilm="+film+";\n"+(inked?.rigid ? RIGID_VOLUME : volume)
        +(inked ? "const wmRigid="+inked.rigid+";\nconst wmMistTake="+(inked.over ? "0.6" : "0.3")+";\nconst wmFadeLines="+!!inked.over+";\n"+(atlas ? frontSource : "let wmFront=0.0;\nlet mfNear=0.0;\n")+inkSource : ""),
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:"color=mix("+(inked?.rigid ? "vec3<f32>(1.0,0.02,0.01)" : "vec3<f32>(1.3,0.006,0.002)")+",vec3<f32>(1.0,0.62,0.28),material.windowRest);"+(inked ? "color=mix(color,wmInkColour,wmInkMix);" : ""),
    },
  };
}

// Lite adds specular highlights to alpha after material shading. Keep the
// hull transparent even when a street light catches one of its faces.
export function mistOutput(air: MaterialPlugin, inked=false): MaterialPlugin {
  return {
    name:"ColdMistOpacity", priority:(air.priority ?? 500)+1,
    getCustomCode: stage => stage === "fragment" ? {
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR:inked ? "if (wmShown<1.0) { return vec4<f32>(color,wmShown); }" : "if (wmOpacity<1.0) { return vec4<f32>(color,wmOpacity); }",
    } : null,
  };
}

// One instanced draw even on low, where the engine has no post-process
// shafts. Keep the active crossing and favor distinct windows in view.
export function windowMist(make: RenderMakeLate, sources: readonly AirLight[], low: boolean, groundAt: (x: number, z: number) => number, inked?: { atlas?: MistAtlas }) {
  if (!make.behind) return null;
  const globe = watcher(make,low);
  const distant=Array.from({length:low ? 5 : 7},(_,i)=>watcher(make,true,"coldopen.distant."+i));
  let streetRoute: RoutePoint[] | undefined;
  let sites: Float32Array[]=[];
  const cap = low ? 6 : 12;
  const matrices = new Float32Array(16*(cap+1+distant.length));
  let clock=0, strength=0, opacity=0, warm=0, inkFlag=0, seeFlag=0, air=1;
  const {mesh,material,bytes}=shaftHull(make,matrices,()=>clock,()=>strength,()=>opacity,false,()=>warm,inked && {rigid:false,ink:()=>inkFlag,atlas:inked.atlas,over:!!inked.atlas});
  setThinInstanceCount(mesh,0);
  setMeshVisible(mesh,false);
  // The Ascent's crossing beam (and its twin) is its own draw, laid over the mist; everything else keeps the first one.
  const crossMatrices=new Float32Array(32);
  const rigid=inked ? shaftHull(make,crossMatrices,()=>clock,()=>strength*air,()=>opacity,false,()=>warm,{rigid:true,ink:()=>inkFlag,atlas:inked.atlas,see:()=>seeFlag}) : null;
  if (rigid) { setThinInstanceCount(rigid.mesh,0); setMeshVisible(rigid.mesh,false); }
  const candidates: AirLight[]=[];
  let lastX=Infinity,lastZ=Infinity;
  let lastYaw=Infinity;
  const picked: AirLight[]=[];
  const same=(a:AirLight,b:Watch)=>a.x===b.x && a.y===b.y && a.z===b.z;
  let lastPane: Watch | undefined, lastOwn=false;
  return {mesh, globe, distant, bytes, ink:rigid,
    frame(eye:{x:number;z:number;yaw:number},seconds:number,street?:StreetLights,reveal=1,route?:RoutePoint[]) {
      if (reveal <= 0) {
        setMeshVisible(mesh,false);
        setMeshVisible(globe.mesh,false);
        for (const other of distant) setMeshVisible(other.mesh,false);
        if (rigid) setMeshVisible(rigid.mesh,false);
        return;
      }
      opacity=reveal;
      clock=seconds;
      // The Ascent's light turns the shafts warm and shuts the eyes (0 anywhere else).
      warm=street?.rest ?? 0;
      inkFlag=rigid ? street?.ink ?? 0 : 0;
      markMaterialUboDirty(material);
      const pane=street?.crossing ? street.windows[0] : undefined;
      // One value of the sweep says how much of its beam shows in the air; and with the Ascent's flag the crossing's pane is drawn by its own hull alone, not also as a window's shaft.
      air=inkFlag>0 ? street?.crossing?.air ?? 1 : 1;
      const own=inkFlag>0 && !!street?.crossing;
      const fresh=street?.crossing?.fresh===true;
      // The floor under the mist's fade is for what is near: full within 30 m of the sweep's origin and gone by 45 m, so a distant beam is hidden by thick mist as the town is.
      seeFlag=own && fresh ? seeNear(Math.hypot(eye.x-(street?.crossing?.x ?? 0),eye.z-(street?.crossing?.z ?? 0))) : 0;
      if (Math.hypot(lastX-eye.x,lastZ-eye.z)>=1 || Math.abs(eye.yaw-lastYaw)>=.12 || lastPane!==pane || lastOwn!==own) {
        lastX=eye.x; lastZ=eye.z; lastYaw=eye.yaw; lastPane=pane; lastOwn=own;
        const fx=Math.sin(eye.yaw), fz=Math.cos(eye.yaw);
        const score=(p:AirLight)=>{
          if (pane && same(p,pane)) return -1;
          const dx=p.x-eye.x,dz=p.z-eye.z;
          return dx*dx+dz*dz+Math.max(0,-dx*fx-dz*fz)*100;
        };
        candidates.length=0;
        for (const p of sources) {
          const dx=p.x-eye.x,dz=p.z-eye.z;
          if (dx*dx+dz*dz>220*220 || dx*fx+dz*fz < -32 || dx*p.nx+dz*p.nz>3) continue;
          if (own && pane && same(p,pane)) continue;
          candidates.push(p);
        }
        candidates.sort((a,b)=>score(a)-score(b));
        picked.length=0;
        for (const p of candidates) {
          if (picked.some(q=>(p.x-q.x)**2+(p.z-q.z)**2<12)) continue;
          picked.push(p);
          if (picked.length===cap) break;
        }
      }
      let count=0;
      for (const p of picked) {
        const watch=street?.windows.find(w=>same(p,w));
        const open=watch?.open ?? 1;
        if (open<=.01) continue;
        // Broader plumes keep the distant windows legible against the mist.
        const far=Math.min(1,Math.hypot(p.x-eye.x,p.z-eye.z)/65);
        const reach=(.23+.77*open)*(1+.36*far);
        const scale=watch ? .28+(watch===pane ? 1.02 : .72)*open : 1+.4*far;
        const w=Math.max(.45,Math.min(1.5,(p.width??1.6)/1.88))*scale;
        const h=Math.max(.45,Math.min(1.5,(p.height??1.8)/2.24))*scale;
        matrices.set([p.nz*w,0,-p.nx*w,0,0,h,0,0,p.nx*reach,-WINDOW_DROP*reach,p.nz*reach,0,p.x,p.y,p.z,1],count*16);
        count++;
      }
      let slot=0, laid=0;
      const cross=street?.crossing ?? street?.preview?.crossing;
      const sourcePane=pane ?? street?.preview?.pane;
      strength=cross ? Math.max(cross.strength, cross.shade ? .12 : 0) : 0;
      if (sourcePane && cross && strength>0) {
        if (street?.preview) {
          const range=Math.hypot(eye.x-cross.x,eye.z-cross.z);
          strength*=Math.min(1,Math.max(0,(85-range)/24));
        }
        // The eye stays fixed above the road when it turns toward a hillside.
        const y=groundAt(cross.x,cross.z);
        const focus=street?.crossing ? street.focus ?? 0 : 0;
        // With the Ascent's flag up the crossing lies in its own hull's matrices (and takes no place among the window shafts).
        const into=inkFlag>0 ? crossMatrices : matrices;
        const at=inkFlag>0 ? 0 : 16*count;
        placeCrossing(into,at,cross,sourcePane,y);
        globe.frame(into,at,street?.time ?? seconds,strength,focus,reveal,warm);
        if(cross.twin!==undefined) {
          placeCrossing(into,at+16,{...cross,center:cross.twin},sourcePane,y,true);
          distant[slot++]!.frame(into,at+16,street?.time ?? seconds,strength,focus,reveal,warm);
        }
        strength*=1+focus*1.45;
        if (inkFlag>0) laid=cross.twin!==undefined ? 2 : 1;
        else count+=cross.twin!==undefined ? 2 : 1;
      } else setMeshVisible(globe.mesh,false);
      if (route && route!==streetRoute) {
        streetRoute=route;
        sites=sideStreetEyes(route,groundAt);
      }
      if (route) for (let i=0;i<sites.length;i++) {
        const site=sites[i]!;
        const dx=site[12]!-eye.x, dz=site[14]!-eye.z;
        const fade=Math.min(1,(135-Math.hypot(dx,dz))/42);
        if (fade<=0 || dx*Math.sin(eye.yaw)+dz*Math.cos(eye.yaw)<-40) continue;
        matrices.set(site,16*count++);
        const time=street?.time ?? seconds;
        distant[slot++]!.frame(site,0,time ? time+i*1.67 : 0,.72,0,reveal*fade,warm);
        if (slot===distant.length) break;
      }
      for (;slot<distant.length;slot++) setMeshVisible(distant[slot]!.mesh,false);
      setThinInstanceCount(mesh,count);
      setMeshVisible(mesh,count>0);
      if (rigid) {
        // The hull's uniforms (strength, reveal, the air and see values) are written when it is marked: in the Ascent every frame, for every kind, so an eye can be seen opening and closing.
        if (inkFlag>0) markMaterialUboDirty(rigid.material);
        setThinInstanceCount(rigid.mesh,laid);
        setMeshVisible(rigid.mesh,laid>0);
      }
    },
  };
}

// The films and the walk use exactly the same window frustum and depth clip.
export function shaftHull(make:RenderMakeLate, matrices:Float32Array, time:()=>number, crossing:()=>number, reveal:()=>number, film=false, rest:()=>number=()=>0, inked?:InkOptions|false) {
  const positions = new Float32Array(24), normals = new Float32Array(24);
  const indices = [0,1,2,0,2,3,4,6,5,4,7,6];
  for (let i=0;i<4;i++) {
    const j=(i+1)%4;
    indices.push(i,i+4,j+4,i,j+4,j);
    const x=i===1||i===2 ? 1 : -1, y=i>1 ? 1 : -1;
    positions.set([x*.94,y*1.12,0],i*3);
    positions.set([x*8.46,y*5.28,32],12+i*3);
    normals[3*i+2]=-1;
    normals[3*i+14]=1;
  }
  const mesh=createMeshFromData(make.engine,inked && inked.rigid ? "coldopen.windowMist.ink" : "coldopen.windowMist",positions,normals,new Uint32Array(indices),new Float32Array(16));
  const material=createPbrMaterial({baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:1,alphaBlend:true,directIntensity:0,environmentIntensity:0});
  const air=make.air();
  material.plugins=[windowMistPlugin(make,time,crossing,reveal,film,rest,inked || undefined),air,mistOutput(air,!!inked)];
  mesh.material=material;
  mesh.afterBreak=true;
  // The crossing's beam goes over the mist (`SEE_THROUGH_ORDER.spray-.5`, the fog and the road's banks); so do the other shafts where the Ascent hands over the mist's atlas (`over`), a little earlier (the lantern is at -.4); anywhere else they stay under it.
  mesh.renderOrder=inked && inked.rigid ? SEE_THROUGH_ORDER.spray-.3 : inked && inked.over ? SEE_THROUGH_ORDER.spray-.45 : SEE_THROUGH_ORDER.water+1.4;
  setThinInstances(mesh,matrices,matrices.length/16);
  return {mesh,material,bytes:positions.byteLength+normals.byteLength+indices.length*4+64};
}
