import { distance, type Point } from "./hunt.js";
import type { StreetLights, Watch } from "../town/watchLights.js";

export type RoutePoint = Point & { path: number };
export type Trial = "watch" | "duck" | "crawl" | "search" | "listen" | "patrol" | "crowd";
export type Crossing = RoutePoint & { kind?:Trial; dx: number; dz: number; window: Watch; leg: number; offset: number };
export const EDGE = 8;
// Short listening patch on the street or in the middle of the detour.
export const HEARING_RADIUS = 4.5;
const HALF = 3.9;
const CYCLE = 12;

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

// Each crossing is tied to a real red window. Favor a pane facing the street,
// but distribute the challenges even on stretches with very few houses.
export function crossings(route: RoutePoint[], glass: Watch[], lamps: RoutePoint[], start: number, layout?:number): Crossing[] {
  const total = route.at(-1)!.path;
  const bounds = [start, ...lamps.map(l => l.path), total - 42];
  const rows: Crossing[] = [];
  if (!glass.length) return rows;
  let state=layout ?? 0;
  const random=()=> ((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const decks:Trial[][]=[["watch"],["duck","listen","search","watch"],["patrol","crawl","search","listen","crowd"],["crowd","patrol","crawl","search","listen"]];
  for (let leg = 0; leg < 4; leg++) {
    const from = bounds[leg]!, length = bounds[leg+1]! - from;
    const remix=leg>0 && layout!==undefined;
    const deck=decks[leg]!;
    const count = remix ? Math.max(1,Math.min(7,Math.round(length/[1,52,45,40][leg]!))) : Math.min(leg < 2 ? 2 : 3, Math.floor(length / 28));
    // The first pass draws each lesson once before any repeats.
    for(let i=Math.min(count,deck.length)-1;remix && i>0;i--) {
      const k=Math.floor(random()*(i+1));
      [deck[i],deck[k]]=[deck[k]!,deck[i]!];
    }
    for (let slot = 1; slot <= count; slot++) {
      const target = from + length*(slot+(remix ? (random()-.5)*.16 : 0))/(count+1);
      let score = Infinity, at = along(route,target), window = glass[0]!;
      for (const p of route) {
        if (Math.abs(p.path - target) > Math.min(9,length/(count+1)*.19)) continue;
        // A sweep across a sharp bend can hit someone still waiting on the
        // approach. Prefer a straight stretch long enough to see and stop.
        const straight = distance(along(route,p.path-8),along(route,p.path+8));
        const bend = Math.max(0,15.8-straight);
        for (const w of glass) {
          const dx = p.x - w.x, dz = p.z - w.z;
          const off = Math.abs(dx*w.nz-dz*w.nx);
          const cost = bend*35 + Math.hypot(dx,dz) + off + (dx*w.nx+dz*w.nz < 0 ? 35 : 0) + Math.abs(p.path-target)*.55;
          if (cost < score) { score = cost; at = p; window = w; }
        }
      }
      const a = along(route,at.path-7), b = along(route,at.path+7);
      const d = distance(a,b);
      if (d < .1) continue;
      const kind=remix ? deck[(slot-1)%deck.length]! : "watch";
      rows.push({ ...at, kind, dx:(b.x-a.x)/d, dz:(b.z-a.z)/d, window, leg, offset:rows.length*4.7+(remix ? random()*3 : 0) });
    }
  }
  return rows;
}

// Read the sweep at a distance without opening the curtain or arming a hit.
export function crossingAt(row: Crossing, time: number, calm = false) {
  // Later blocks open for less time, with alternate windows sweeping the
  // left or right lane. Wait for the turn or dodge sideways.
  const period=row.leg && row.kind && row.kind!=="watch" ? 10.8+1.45*Math.sin(row.offset) : CYCLE;
  const phase = ((time + row.offset) % period)*CYCLE/period;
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
  }
  const shade = phase > active && CYCLE-phase < 1.2;
  const beam = Math.max(.52,strength);
  return { ...row, center, spread, half, lift, twin, strength:lift ? .92 : beam, shade, phase, active, side, open:strength };
}

export function crossingLight(row: Crossing, time: number, p: Point, lights: StreetLights, calm = false, drop=0, covered=false) {
  const sweep = crossingAt(row,time,calm);
  const { center, spread, shade, phase, active, side } = sweep;
  const across = (p.x-row.x)*row.dz - (p.z-row.z)*row.dx;
  const ahead = (row.x-p.x)*row.dx + (row.z-p.z)*row.dz;
  const low=sweep.lift>0 && 1.66-drop<sweep.lift;
  const on = !low && !covered && (Math.abs(across-center)<spread ||
    (sweep.twin!==undefined && Math.abs(across-sweep.twin)<spread));
  lights.crossing = sweep;
  row.window.open = sweep.open;
  lights.windows.push(row.window);
  // Only the live shaft's footprint can aim the eye at the player.
  const red = on && Math.abs(ahead) < sweep.half;
  lights.focus = red ? 1 : 0;
  const classic=!row.kind || row.kind==="watch";
  return { kind:row.kind, half:sweep.half, low, offset:row.offset, red, warning: on || (classic && (shade || phase < 1.3)),
    ahead, side, clear: classic ? phase > active && CYCLE-phase >= 1.2 : !on };
}
