import { deadwoodMatrixBuffer } from "@csarkosh/engine/game/forestInstances";
import { type Chunk } from "@csarkosh/engine/sim/chunk";
import { CHUNK_SIZE } from "@csarkosh/engine/sim/forestConstants";
import { clutterInRect, CLUTTER_FUNGUS, type ClutterInstance } from "@csarkosh/engine/sim/clutter";
import { COHORT_LOG, COHORT_SNAG, COHORT_GIANT, SPECIES_ALDER, treesInRect, logAxis, type TreeInstance } from "@csarkosh/engine/sim/vegetation";

type Tile = Pick<Chunk, "cx" | "cz" | "props">;
type Box = (x:number, z:number, rx:number, rz:number, bottom:number, top:number) => void;

// Clip each piece into every chunk it intersects. Tiny slivers at a boundary
// still matter when a player approaches from the neighbouring chunk.
function writer(tile: Tile): Box {
  const x0 = tile.cx * CHUNK_SIZE, z0 = tile.cz * CHUNK_SIZE;
  return (x,z,rx,rz,bottom,top) => {
    const min = { x: Math.max(x0,x-rx), y: bottom, z: Math.max(z0,z-rz) };
    const max = { x: Math.min(x0+CHUNK_SIZE,x+rx), y: top, z: Math.min(z0+CHUNK_SIZE,z+rz) };
    if (min.x < max.x && min.z < max.z && bottom < top)
      tile.props.push({ material:"trunk", box:{min,max} });
  };
}

// Three overlapping rectangles approximate a round trunk without the
// projecting corners of a square. A low root flare can be stepped over.
function round(add: Box, x:number, z:number, radius:number, lo:number, hi:number) {
  add(x,z,radius,radius*0.39,lo,hi);
  add(x,z,radius*0.39,radius,lo,hi);
  add(x,z,radius*0.77,radius*0.77,lo,hi);
}

export function stumpBoxes(tile: Tile, stump: ClutterInstance) {
  if (stump.cls !== CLUTTER_FUNGUS || stump.variant !== 1) return;
  const {x,z,scale:s} = stump;
  const base = stump.groundH - 0.02; // CLUTTER_SINK
  const add = writer(tile);
  round(add,x,z,0.293*s,base-0.105*s,base+0.135*s);
  round(add,x,z,0.248*s,base+0.135*s,base+0.50*s);
}

// Cross sections of deadwood.snag LOD1 at 24 equally spaced stations.
// Columns are model-space Y/Z centre and radii after the loader's X mirror.
// The two roles share this mesh. The last stations curve into its fork.
const sections = [
  [0.387, 0.027, 0.126, 0.177],
  [0.464, -0.024, 0.215, 0.213],
  [0.468, -0.04, 0.236, 0.213],
  [0.457, -0.017, 0.219, 0.197],
  [0.455, -0.017, 0.202, 0.195],
  [0.439, -0.027, 0.197, 0.199],
  [0.443, -0.027, 0.198, 0.183],
  [0.436, -0.048, 0.211, 0.191],
  [0.407, -0.065, 0.193, 0.183],
  [0.388, -0.078, 0.209, 0.18],
  [0.401, -0.093, 0.19, 0.182],
  [0.403, -0.115, 0.19, 0.191],
  [0.392, -0.127, 0.18, 0.162],
  [0.332, -0.145, 0.198, 0.16],
  [0.285, -0.159, 0.181, 0.163],
  [0.228, -0.138, 0.177, 0.182],
  [0.176, -0.092, 0.164, 0.211],
  [0.136, -0.027, 0.156, 0.255],
  [0.133, 0.004, 0.175, 0.294],
  [0.164, 0.021, 0.248, 0.33],
  [0.222, 0.19, 0.258, 0.216],
  [0.113, 0.152, 0.439, 0.328],
  [0.41, 0.371, 0.168, 0.178],
  [0.512, 0.296, 0.111, 0.105],
] as const;
const left = -2.1248886585235596, right = 1.9227327108383179;
const seat = { a:0.184229062688133, b:-0.061392979082320095, diameter:0.43777868524193764 };

function deadwood(add:Box, seed:number, t:TreeInstance) {
  // The same CPU pose as the renderer: offset foot, pitch from five
  // terrain samples, cross slope and the model variant's reflection.
  const m = deadwoodMatrixBuffer(seed,[t],-left,left,right,seat);
  const step = (right-left)/sections.length;
  for (let i=0; i<sections.length; i++) {
    const [y,z,ry,rz] = sections[i]!;
    const x = left + (i+0.5)*step;
    const centre = (j:number) => m[j]!*x + m[j+4]!*y + m[j+8]!*z + m[j+12]!;
    const half = (j:number) => Math.abs(m[j]!)*step*0.5 + Math.hypot(ry*m[j+4]!,rz*m[j+8]!);
    const h = centre(1), dy = half(1);
    add(centre(0),centre(2),half(0),half(2),h-dy,h+dy);
  }
}

export function treeBoxes(tile: Tile, seed:number, t:TreeInstance) {
  const add = writer(tile);
  if (t.cohort===COHORT_LOG || t.cohort===COHORT_SNAG) return deadwood(add,seed,t);
  // Metres in the bark primitives, below the first branches. The alder
  // curves away from its origin and both giant species have splayed roots.
  const dir = logAxis(t.hash);
  const s = t.scale;
  function band(u:number,v:number,r:number,base:number,top:number) {
    const x = t.x+s*(dir.x*u-dir.z*v), z = t.z+s*(dir.z*u+dir.x*v);
    round(add,x,z,r*s,t.groundH+base*s,t.groundH+top*s);
  }
  if (t.cohort===COHORT_GIANT) {
    band(0,-0.07,0.335,-0.26,0.095);
    band(0.02,-0.04,0.239,0.095,0.22);
    band(-0.017,0,0.17,0.22,0.50);
    band(-0.03,0,0.134,0.50,1.9);
  } else if (t.species===SPECIES_ALDER) {
    band(-0.015,-0.018,0.082,-0.04,0.40);
    band(-0.06,0,0.084,0.40,0.82);
    band(-0.1,0.086,0.079,0.82,1.24);
  } else {
    band(0,0,0.092,-0.1,0.38);
    band(-0.032,0,0.068,0.38,1.15);
    band(-0.044,-0.026,0.048,1.15,3.2);
  }
}

export function woodBoxes(tile:Tile, seed:number) {
  const x=tile.cx*CHUNK_SIZE, z=tile.cz*CHUNK_SIZE;
  const X=x+CHUNK_SIZE, Z=z+CHUNK_SIZE;
  // A tilted 4.25x log can reach beyond 9 m. Cull distant standing
  // trees before building their sections. No meshes are read per frame.
  for (const t of treesInRect(seed,x-11,z-11,X+11,Z+11)) {
    const reach = t.cohort===COHORT_LOG ? 11 : t.cohort===COHORT_SNAG ? 7 : 2.2;
    if (t.x<x-reach || t.z<z-reach || t.x>X+reach || t.z>Z+reach) continue;
    treeBoxes(tile,seed,t);
  }
  for (const stump of clutterInRect(seed,CLUTTER_FUNGUS,x-0.5,z-0.5,X+0.5,Z+0.5))
    stumpBoxes(tile,stump);
}
