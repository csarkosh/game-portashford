import { isPair } from "../game/town/openDoors.js";
import { lampShare, type Lamp } from "../game/town/lampLight.js";
import { hoursShare, nightShare } from "../game/town/hours.js";
import type { WindowLight } from "../game/town/townMaterial.js";
import type { LitOpening } from "../game/town/windowGeometry.js";
import type { PoolSite } from "../game/town/poolLight.js";
import type { Opening } from "../sim/town/types.js";
import { daylightAt } from "../look.js";
import type { AirLight } from "@csarkosh/engine/game/airLights";
import { gameLook, type GameLook } from "@csarkosh/engine/game/gameLook";
import { sunPositionAt } from "@csarkosh/engine/game/sky";
import type { WeatherParams } from "@csarkosh/engine/game/weather";
import { PORTASHTON_LOOK } from "../look.js";

type Tier = "high" | "low";
type Point = { x: number; z: number };
const harbour = gameLook(PORTASHTON_LOOK);
export function playLook(enabled: boolean, tier: Tier): GameLook {
  if (!enabled) return harbour;
  // Low skips the palette. Reuse its existing depth-line uniforms, letting
  // shapes in the distance merge into haze instead of outlining each roof.
  if (tier === "low") return { ...harbour, finish: { ...harbour.finish,
    line: 0.39, lineColour: [0.20,0.24,0.29], lineNear: 19, lineFar: 235,
    lineFarWeight: 0.16 } };
  return {
    ...harbour,
    // Keep the original exposure, red guards, gain and night knot. The break in
    // the cloud below changes direct lighting without retuning emissive surfaces.
    grades: harbour.grades!.map(k => {
      if (k.sun < -0.1) return k;
      const p = k.palette;
      if (k.sun < 0) return { ...k, palette: {
        ...p, midtones: { ...p.midtones, g: 0.503, b: 0.59, density: 0.50 },
      }};
      const late = k.sun < 0.75;
      return { ...k, palette: {
        ...p, contrast: late ? 1.29 : 1.36, saturation: late ? 0.17 : 0.10,
        shadows: { ...p.shadows, r: 0.155, g: 0.207, b: late ? 0.264 : 0.225,
          density: late ? 0.76 : 0.52 },
        midtones: { ...p.midtones, r: 0.55, g: 0.58, b: 0.565, density: 0.32 },
        highlights: { ...p.highlights, r: 1, g: 0.955, b: late ? 0.82 : 0.894 },
        lift: { r: 0.006, g: 0.0084, b: 0.009 },
      }};
    }),
    air: { scatter: 0.135, fog: 0.16, lobe: 0.9, reach: 5.5, spread: 0.22 },
  };
}

export function skyBreak(base: WeatherParams, hour: number, enabled: boolean, tier: Tier = "high"): WeatherParams {
  const altitude = sunPositionAt(hour).y;
  // Ease Pearl out with the incoming front. A binary rain test here
  // would jump the exposure as soon as the first drop reached the eye.
  const pearl = "pearl" in base && typeof base.pearl === "number" ? base.pearl : base.rain > 0 ? 0 : 1;
  if (!enabled || altitude <= 0 || pearl === 0) return base;
  const weight = pearl * Math.min(1, altitude / 0.31);
  if (tier === "low") {
    // Diffuse noon skylight opens the shadow side. Leave late sun directional.
    const noon = Math.min(1, Math.max(0, (altitude - 0.32) / 0.5));
    return { ...base, cloudCover: base.cloudCover * (1 - (0.29 - 0.47 * noon) * weight),
      mist: Math.min(1,base.mist + weight * (0.13 + 0.055 * noon)) };
  }
  return { ...base, cloudCover: base.cloudCover * (1 - 0.34 * weight),
    mist: base.mist + weight * 0.046 };
}

// A zero film gain bypasses
// the film recolour, leaving each pane's original colour, hours and blinds.
export const ordinaryWindows: WindowLight = { colour: [0, 0, 0], gain: 0 };

type Shop = Pick<PoolSite, "x"|"z"|"floorY"|"nx"|"nz"|"tx"|"tz"|"r"|"g"|"b"|"code">;
type Pane = Pick<Opening,"s0"|"s1"|"head"|"sill"|"cover">;
type Door = { s: number; width: number; recess: number };
type RoomLight = AirLight & { entrance?: true };
type Emitter = { light: RoomLight; code: number; shop: boolean };

export function roomEmitters(homes: readonly LitOpening[],
  shops: readonly { site: Shop; panes: readonly Pane[]; door?: Door }[]): Emitter[] {
  const result: Emitter[] = [];
  function add(p: Point & { nx: number; nz: number; code: number }, y: number,
    width: number, height: number, colour: readonly number[], offset = 0, shop?: Shop, recess?: number) {
    const length = Math.hypot(p.nx, p.nz);
    if (!(length > 0 && width > 0.18 && height > 0.18)) return;
    const nx = p.nx / length, nz = p.nz / length;
    const face = 0.06 - (recess ?? 0);
    result.push({ code: p.code, shop: !!shop, light: {
      x: p.x + face * nx + (shop?.tx ?? 0) * offset, y,
      z: p.z + face * nz + (shop?.tz ?? 0) * offset,
      // A facing light without rectangle dimensions uses the engine's
      // smooth falloff, clipped to the outside of the opening.
      nx, ny: 0, nz, radius: Math.max(.32, Math.min(1.25, Math.sqrt((width-.14)*(height-.14))*.54)),
      r: colour[0]!, g: colour[1]!, b: colour[2]!, strength: shop ? 0.29 : 0.21,
      ...(recess === undefined ? {} : { entrance: true as const }),
    }});
  }
  for (const w of homes) {
    if (!w.dark) add(w,w.y,w.wide,w.tall,[1,0.81,0.58]);
  }
  for (const {site,panes,door} of shops) {
    // The sidewalk pool is wider than its frame. Use only the panes, with
    // their actual sill and head, leaving the piers between them dark.
    const glass = panes.filter(p => p.cover !== "boarded" && p.cover !== "bricked");
    if (!glass.length) continue;
    const centre = (Math.min(...glass.map(p=>Math.min(p.s0,p.s1))) + Math.max(...glass.map(p=>Math.max(p.s0,p.s1)))) / 2;
    if (door) {
      // frontGeometry.glazedLeaf spans 0.8–2.05 m with a 10 cm rail.
      // add() already trims 7 cm per side. Keep a pair's centre stile dark.
      const count = isPair(door.width) ? 2 : 1;
      const w = door.width / count;
      for (let i=0;i<count;i++) {
        const s = door.s - door.width/2 + (i+0.5)*w;
        add(site,site.floorY+1.425,w-0.06,1.19,[site.r,site.g,site.b],
          s-centre,site,door.recess > 0 ? door.recess : 0.1);
      }
    }
    for (const p of glass) {
      if (p.cover === "papered" || p.cover === "blinds") continue;
      add(site,site.floorY+(p.sill+p.head)/2,Math.abs(p.s1-p.s0),p.head-p.sill,
        [site.r,site.g,site.b],(p.s0+p.s1)/2-centre,site);
    }
  }
  return result;
}

export function windowSpill(sources: readonly Emitter[], hour: number, eye: Point,
  target: Point, tier: Tier): AirLight[] {
  const dark = 1 - daylightAt(hour);
  if (tier === "low" || dark <= 0) return [];
  const visible: { light: RoomLight; distance: number }[] = [];
  for (const { light, code, shop } of sources) {
    const x = light.x-eye.x, z = light.z-eye.z;
    const distance = Math.hypot(x,z);
    if (distance > 108 || x*light.nx + z*light.nz >= 0) continue;
    if (x*(target.x-eye.x) + z*(target.z-eye.z) <= 0) continue;
    const lit = shop ? hoursShare(code,hour) : nightShare(code,hour);
    if (lit > 0) visible.push({light: {...light,strength: light.strength * lit * dark * Math.min(1,(108-distance)/24)},distance});
  }
  visible.sort((a,b)=>a.distance-b.distance);
  // Keep two nearby lit leaves from being crowded out by a long display.
  const doors = visible.filter(v=>v.light.entrance && v.distance<48).slice(0,2);
  return [...doors,...visible.filter(v=>!doors.includes(v))].slice(0,8).map(v=>v.light);
}

// Light the air below each fixture, following the same photocell as its lens.
export function practicalSpill(lamps:readonly Lamp[], hour:number, eye:Point,
  target:Point, tier:Tier, bulbs:readonly (Point & {y:number;code:number})[]=[]):AirLight[] {
  const night=1-daylightAt(hour);
  if(tier==="low" || night<=0)return [];
  const dx=target.x-eye.x,dz=target.z-eye.z;
  const forward=Math.max(.001,Math.hypot(dx,dz));
  const candidates:{light:AirLight;score:number}[]=[];
  for(const l of lamps){
    const {kind,x,y,z,r,g,b}=l;
    if(!kind || kind==="harbour" || kind==="boat" || kind==="float")continue;
    const a=x-eye.x,c=z-eye.z,d=Math.hypot(a,c);
    const facing=(a*dx+c*dz)/(forward*Math.max(.1,d));
    if(facing<.38 || d>85 || l.strength<=0)continue;
    const w=lampShare(l,hour)*night;
    if(w<=0)continue;
    const porch=kind==="porch",flood=kind==="flood";
    const radius=porch ? .45 : flood ? 1.2 : kind==="street" ? .95 : .72;
    const strength=l.strength*w*(porch ? .38 : .84)*Math.min(1,(85-d)/22);
    const light={x,y:y-.045,z,r,g,b,strength,radius,
      nx:0,ny:-1,nz:0};
    candidates.push({light,score:strength*facing/(12+d)});
  }
  const wire:AirLight[]=[];
  for(const bulb of bulbs){
    const {x,y,z,code}=bulb,a=x-eye.x,c=z-eye.z;
    const d=Math.hypot(a,c);
    if(d>24 || a*dx+c*dz<.48*d*forward)continue;
    const strength=nightShare(code,hour)*night*.085*Math.min(1,(24-d)/8);
    if(strength>0)wire.push({x,y:y-.04,z,nx:0,ny:-1,nz:0,
      radius:.26,strength,r:1,g:.70,b:.39});
  }
  wire.sort((a,b)=>Math.hypot(a.x-eye.x,a.z-eye.z)-Math.hypot(b.x-eye.x,b.z-eye.z));
  const near=wire.slice(0,4);
  return [...near,...candidates.sort((a,b)=>b.score-a.score).slice(0,8-near.length).map(c=>c.light)];
}
