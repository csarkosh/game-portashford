import type { Point } from "../region.js";
import { cellCentre } from "./geom.js";
import { makeWorld } from "./place.js";
import { route } from "./walk.js";
import { dist } from "./rand.js";
import type { World } from "./types.js";

// Keep the compact layout as the topology generator. Expand once before any
// walkers, scenery, light anchors or collision caches see the playable plan.
// The church and its gate openings stay at human scale.
export const EXPEDITION_GEN = 0x10003; // Shell maps occupy a distinct save namespace.
export function expedition(seed: number): World {
  const plan = makeWorld(seed);
  const scale = 1.40;
  const point = (p: Point) => ({x: p.x * scale, z: p.z * scale});
  const half = 4.15;
  const world: World = {
    ...plan, gen: EXPEDITION_GEN, radius: plan.radius * scale, half,
    glade: plan.glade * scale, start: point(plan.start),
    paths: plan.paths.map(path => {
      const line: Point[] = [];
      for (const p of path.line) {
        const q = point(p), last = line.at(-1);
        if (last && dist(q, last) > 3) line.push({x:(q.x+last.x)/2,z:(q.z+last.z)/2});
        line.push(q);
      }
      return {...path, line, length:path.length * scale};
    }),
    junctions: plan.junctions.map(j => {
      const fork = j.kind==="fork" || j.kind==="cross" || j.kind==="clearing";
      return {...j, at:point(j.at), r:fork ? 6.2 + ((j.id*13+seed) % 17)*0.1 : Math.max(half, j.r*scale)};
    }),
    marks: plan.marks.map(m => ({...m,at:point(m.at)})),
    poles: plan.poles.map(line=>line.map(point)),
    trees: plan.trees.map(t=>({...point(t),r:t.r})),
    areas: plan.areas.map(a=>({...a,origin:point(a.origin),cell:a.cell*scale})) as World["areas"],
  };
  // Enlarging two neighbouring forks can admit a shorter approach. Never
  // trade away the shortcut or accept a broken route in that case.
  for (const area of world.areas) {
    const p = cellCentre(area,area.layout.main.at(-1)!);
    const length = (done:number) => {
      const way = route(world,{gates:3,done},p,world.tower);
      return way.length ? way.reduce((n,q,i)=>n+dist(i===0?p:way[i-1]!,q),0) : Infinity;
    };
    const base=length(0), home=length(1<<area.index);
    if (!Number.isFinite(base) || !(home < base)) return plan;
  }
  return world;
}
