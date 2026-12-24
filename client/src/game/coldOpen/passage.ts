import { distance, type Point } from "./hunt.js";
import type { StreetLights, Watch } from "../town/watchLights.js";

export type RoutePoint = Point & { path: number };
export type Trial = "watch" | "duck" | "crawl" | "search" | "listen" | "crowd" | "wave" | "follow" | "shadow" | "tower" | "cross";
// The kinds whose footprint can move. They are red only inside an armed footprint, on both axes.
export const FRESH: readonly Trial[] = ["wave","follow","shadow","tower","cross"];
// The follower's footprint, in the row's frame: metres across, metres along the walking direction.
export type Aim = { across: number; slide: number };
export type Crossing = RoutePoint & { kind?:Trial; dx: number; dz: number; window: Watch; leg: number; offset: number; aim?: Aim };
export const EDGE = 8;
// Short listening patch on the street or in the middle of the detour.
export const HEARING_RADIUS = 4.5;
const HALF = 3.9;
const CYCLE = 12;
// The new kinds' footprints, in the row's frame: how far behind and ahead of its point each one's origin goes, and its half-length.
const WAVE = { from: -16, to: 3.2, half: 2.6, run: 9.6 };
const TOWER = { from: -18, half: 5.5, run: 8 };
const FOLLOW = { from: -10, to: 3.5, half: 2.3 };
const SHADOW_HALF = 5.5, CROSS_HALF = 4.2;
// How far behind its row's point each new kind's footprint can reach (metres), from the same numbers it is drawn with.
export const REACH: Readonly<Partial<Record<Trial, number>>> = {
  wave: -WAVE.from + WAVE.half, follow: -FOLLOW.from + FOLLOW.half, tower: -TOWER.from + TOWER.half, shadow: SHADOW_HALF, cross: CROSS_HALF,
};

// Measure progress along connected street segments. Nearby pieces of the
// route may be on different sides of a fence or a hairpin.
export function project(route: RoutePoint[], p: Point, from: number, to: number) {
  let gap = Infinity, path = from, x = 0, z = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!, b = route[i]!;
    if (a.path > to) break;
    if (b.path < from || b.path === a.path) continue;
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = b.path - a.path;
    const s = Math.max(from,a.path,Math.min(to,b.path,a.path + ((p.x-a.x)*dx + (p.z-a.z)*dz)/len));
    const px = a.x + dx*(s-a.path)/len, pz = a.z + dz*(s-a.path)/len;
    const d = Math.hypot(p.x-px,p.z-pz);
    if (d < gap) { gap = d; path = s; x = px; z = pz; }
  }
  return { gap, path, x, z };
}

export function along(route: RoutePoint[], path: number): RoutePoint {
  const i = route.findIndex(p => p.path >= path);
  if (i < 0) return route.at(-1)!;
  if (!i) return route[0]!;
  const a = route[i-1]!, b = route[i]!;
  const t = (path-a.path)/(b.path-a.path);
  return { path, x: a.x+(b.x-a.x)*t, z: a.z+(b.z-a.z)*t };
}

// What each leg holds, by lanterns lit: the kinds that are new at this count, the ones the player has met, and the gap between rows.
export const DECKS: readonly { readonly fresh: readonly Trial[]; readonly known: readonly Trial[]; readonly every: number }[] = [
  { fresh:["duck","wave"], known:[], every:50 },
  { fresh:["search","follow","shadow"], known:["duck","wave","listen"], every:45 },
  { fresh:["crawl","crowd","tower"], known:["search","follow","shadow","listen"], every:40 },
  { fresh:["cross"], known:["tower","crowd","crawl","follow","shadow","search","listen"], every:35 },
];

/**
 * The pane-fitting step of `crossings`: among the route's points within `span` m of `target` (by path) and the panes in `glass`, the pair of least cost (a bend,
 * the distance, how far off the street's line, a pane facing away, and the drift from `target`). With `reach`, only a pane facing the street and within `reach` m of
 * the point counts; null when none does (without `reach` there is always an answer if `glass` is not empty and the target has a point near: the route's start otherwise).
 */
export function fitPane(route: RoutePoint[], glass: Watch[], target: number, span: number, reach = Infinity): { at: RoutePoint; window: Watch; score: number } | null {
  let score = Infinity, at = along(route,target), window = glass[0]!;
  for (const p of route) {
    if (Math.abs(p.path - target) > span) continue;
    // A sweep across a sharp bend can hit someone still waiting on the
    // approach. Prefer a straight stretch long enough to see and stop.
    const straight = distance(along(route,p.path-8),along(route,p.path+8));
    const bend = Math.max(0,15.8-straight);
    for (const w of glass) {
      const dx = p.x - w.x, dz = p.z - w.z;
      const facing = dx*w.nx+dz*w.nz >= 0;
      if (reach < Infinity && (!facing || Math.hypot(dx,dz) > reach)) continue;
      const off = Math.abs(dx*w.nz-dz*w.nx);
      const cost = bend*35 + Math.hypot(dx,dz) + off + (facing ? 0 : 35) + Math.abs(p.path-target)*.55;
      if (cost < score) { score = cost; at = p; window = w; }
    }
  }
  return reach < Infinity && score === Infinity ? null : { at, window, score };
}

// Each crossing is tied to a real red window. Favor a pane facing the street,
// but distribute the challenges even on stretches with very few houses.
export function crossings(route: RoutePoint[], glass: Watch[], lamps: RoutePoint[], start: number, layout?:number, skip: readonly { from: number; to: number }[] = []): Crossing[] {
  const total = route.at(-1)!.path;
  const bounds = [start, ...lamps.map(l => l.path), total - 42];
  const rows: Crossing[] = [];
  if (!glass.length) return rows;
  let state=layout ?? 0;
  const random=()=> ((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const dealt=layout!==undefined;
  for (let leg = 0; leg < 4; leg++) {
    const from = bounds[leg]!, length = bounds[leg+1]! - from;
    const count = dealt ? Math.max(leg ? 1 : 2,Math.min(7,Math.round(length/DECKS[leg]!.every))) : Math.min(leg < 2 ? 2 : 3, Math.floor(length / 28));
    for (let slot = 1; slot <= count; slot++) {
      const target = from + length*(slot+(dealt ? (random()-.5)*.16 : 0))/(count+1);
      const fit = fitPane(route, glass, target, Math.min(9,length/(count+1)*.19));
      const at = fit!.at, window = fit!.window;
      const a = along(route,at.path-7), b = along(route,at.path+7);
      const d = distance(a,b);
      if (d < .1) continue;
      const row:Crossing={ ...at, kind:"watch", dx:(b.x-a.x)/d, dz:(b.z-a.z)/d, window, leg, offset:rows.length*4.7+(dealt ? random()*3 : 0) };
      // The monster searches these stretches; the eyes stay out of them.
      if (skip.some(g=>row.path>=g.from-6 && row.path<=g.to+6)) continue;
      rows.push(row);
    }
  }
  // Kinds are dealt once the rows are placed and the grounds have taken theirs: each leg's new kinds first, then the ones already met, round after round.
  if(dealt) for(let leg=0;leg<4;leg++) {
    const deck=DECKS[leg]!;
    const mine=rows.filter(r=>r.leg===leg);
    const shuffled=(kinds:readonly Trial[])=>{
      const out=[...kinds];
      for(let i=out.length-1;i>0;i--) { const k=Math.floor(random()*(i+1)); [out[i],out[k]]=[out[k]!,out[i]!]; }
      return out;
    };
    let queue:Trial[]=[];
    for(let i=leg ? 0 : 1;i<mine.length;i++) {
      if(!queue.length) queue=[...shuffled(deck.fresh),...shuffled(deck.known)];
      mine[i]!.kind=queue.shift()!;
    }
  }
  return rows;
}

// Later blocks open for less time, with alternate windows sweeping the
// left or right lane. Wait for the turn or dodge sideways.
function periodOf(row: Crossing) {
  return row.leg && row.kind && row.kind!=="watch" ? 10.8+1.45*Math.sin(row.offset) : CYCLE;
}
function phaseOf(row: Crossing, time: number) {
  const period=periodOf(row);
  return ((time + row.offset) % period)*CYCLE/period;
}
// A wave's and a tower's light fades in over the first second after the band appears and out over its last; nothing it adds changes the picture faster.
const FADE = 1;

const clamp=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v));

// Where the follower rests when nothing draws it: a slow sweep behind the row's point.
export function followHome(row: Crossing, time: number): Aim {
  return { across:3.4*Math.sin(phaseOf(row,time)*Math.PI/6), slide:-3 };
}

// One step of the follower's spot, in the row's frame. It chases a target
// quickly and drifts home slowly, never overshooting either.
export function follow(row: Crossing, time: number, aim: Aim | undefined, target: Aim | null, dt: number): Aim {
  const home=followHome(row,time), from=aim ?? home;
  if(!(dt>0)) return from;
  const goal=target ?? home, step=Math.min(dt,.1)*(target ? 4.2 : 2.4);
  const da=goal.across-from.across, ds=goal.slide-from.slide, d=Math.hypot(da,ds);
  const k=d>step ? step/d : 1;
  return { across:clamp(from.across+da*k,-7,7), slide:clamp(from.slide+ds*k,FOLLOW.from,FOLLOW.to) };
}

// Read the sweep at a distance without opening the curtain or arming a hit.
export function crossingAt(row: Crossing, time: number, calm = false) {
  const phase = phaseOf(row,time);
  const active = 5.8 + row.leg * .62;
  const strength = Math.min(1,phase/1.3,Math.max(0,active-phase));
  const side = row.leg === 0 ? 0 : Math.cos(row.offset) > 0 ? 1 : -1;
  // Finish turning before the crossing becomes dangerous. The same
  // footprint drives the iris, the beam, the street reflection and contact.
  const turn = Math.min(1,Math.max(0,(.58-strength)/.58));
  const smooth = turn*turn*(3-2*turn);
  const jerk = calm ? 0 : .095*Math.sin(turn*19)*Math.sin(turn*Math.PI);
  const away = Math.min(1,Math.max(0,smooth+jerk));
  const verge = Math.sign((row.window.x-row.x)*row.dz-(row.window.z-row.z)*row.dx) || 1;
  const outward = 26 + (calm ? 0 : 1.2*Math.sin(time*3+row.offset));
  let center = side*(3.1+1.35*Math.sin(phase*1.25))*(1-away) + verge*outward*away;
  let spread = (side ? 6.15 : 10)*(1-away)+4.8*away;
  let lift=0, half=HALF, twin:number|undefined;
  // How much of the shaft shows in the air (1 everywhere but the shadow's, whose lane is read on the road, not under a sky of beams).
  let air=1;
  // The footprint's origin moves with `slide` (along) and `shift` (across).
  const fresh=FRESH.includes(row.kind as Trial);
  let slide=0, shift=0, live=true, armed=true, open=strength, power:number|undefined;
  if(row.kind==="duck" || row.kind==="crawl") {
    // The bottom of the shaft hangs above the street. A standing runner
    // cannot clear the whole band inside the exposure grace period.
    lift=row.kind==="duck"?1.32:.74;
    center=0; spread=9; half=row.kind==="duck"?2.35:2;
  } else if(row.kind==="search") {
    center=6.2*Math.sin(phase*Math.PI/6);
    spread=3.45+row.leg*.2; half=2.85;
  } else if(row.kind==="crowd") {
    // Two eyes part for a shared central opening. Even at the narrowest
    // point in a street the player can cross during that beat.
    const gap=Math.max(0,Math.min(1,(phase-4)/1.25,(10-phase)/1.25));
    center=-3.1-4.9*gap; twin=-center; spread=4.65; half=3.1;
  } else if(row.kind==="wave" || row.kind==="tower") {
    // One band runs the street's length; between runs it rests, unarmed.
    const wave=row.kind==="wave", run=wave ? WAVE.run : TOWER.run;
    center=0; spread=wave ? 9 : 3.6; half=wave ? WAVE.half : TOWER.half;
    live=phase<run;
    slide=live ? (wave ? WAVE.from+(WAVE.to-WAVE.from)*phase/run : TOWER.from*phase/run) : (wave ? WAVE.from : 0);
    // The ramp is in seconds (a phase unit is `period/12` of one). It is the curtain's opening and the light's strength alike: a band can strike only once it is full,
    // where the old `max(.52, open)` is 1 too, so the floor the band read by never binds below the ramp; a fading band warns and does not strike.
    open=live ? clamp(Math.min(phase,run-phase)/(FADE*CYCLE/periodOf(row)),0,1) : 0;
    armed=open>=1;
    power=open;
  } else if(row.kind==="follow") {
    const aim=row.aim ?? followHome(row,time);
    center=aim.across; slide=aim.slide; spread=2.3; half=FOLLOW.half; open=1; power=.92;
  } else if(row.kind==="shadow") {
    // Two wide patches with a dark lane between them that drifts across.
    center=-4.55; twin=4.55; spread=3.6; half=SHADOW_HALF; shift=2.2*Math.sin(phase*Math.PI/6); open=1; power=.92; air=.09;
  } else if(row.kind==="cross") {
    const c=3.3*(1+Math.sin(phase*Math.PI/3));
    center=-c; twin=c; spread=2.6; half=CROSS_HALF; shift=2.2*Math.cos(row.offset); open=1; power=.92;
  }
  // The classic curtain's tail; a new kind has none, so no floor of its own lifts the mist where the band is dark.
  const shade = !fresh && phase > active && CYCLE-phase < 1.2;
  const beam = Math.max(.52,strength);
  const moved=slide||shift ? { x:row.x+row.dx*slide+row.dz*shift, z:row.z+row.dz*slide-row.dx*shift } : null;
  return { ...row, ...moved, center, spread, half, lift, twin, strength:power ?? (lift ? .92 : beam), shade, phase, active, side, open, slide, shift, live, armed, fresh, air };
}

export function crossingLight(row: Crossing, time: number, p: Point, lights: StreetLights, calm = false, drop=0, covered=false) {
  const sweep = crossingAt(row,time,calm);
  const { center, spread, shade, phase, active, side } = sweep;
  // The footprint's origin is the row's point unless the sweep moved it.
  const across = (p.x-sweep.x)*row.dz - (p.z-sweep.z)*row.dx;
  const ahead = (row.x-p.x)*row.dx + (row.z-p.z)*row.dz;
  const reach = (sweep.x-p.x)*row.dx + (sweep.z-p.z)*row.dz;
  const low=sweep.lift>0 && 1.66-drop<sweep.lift;
  const lit = Math.abs(across-center)<spread || (sweep.twin!==undefined && Math.abs(across-sweep.twin)<spread);
  const on = !low && !covered && sweep.live && lit;
  lights.crossing = sweep;
  row.window.open = sweep.open;
  lights.windows.push(row.window);
  // Only the live shaft's footprint can aim the eye at the player.
  const classic=!row.kind || row.kind==="watch";
  // A new kind warns inside an armed footprint on both axes and strikes once it is fully open.
  const inside = on && Math.abs(reach) < sweep.half;
  const red = inside && (!sweep.fresh || sweep.armed);
  lights.focus = red ? 1 : 0;
  return { kind:row.kind, half:sweep.half, low, offset:row.offset, red, warning: sweep.fresh ? inside : on || (classic && (shade || phase < 1.3)),
    ahead, side, clear: sweep.fresh ? !inside : classic ? phase > active && CYCLE-phase >= 1.2 : !on };
}
