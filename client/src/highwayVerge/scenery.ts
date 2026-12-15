// Distances in metres before the tier multiplier. Keep high-detail geometry
// on its old footprint. Only the inexpensive outer level reaches farther.
// Order follows the engine's CLUTTER_* IDs (grass through alpine plants).
export const detailRadius = [110,110,400,110,70,110,100,50,40,70,75,160,60,60] as const;
export const collectRadius = [224,232,540,174,92,224,100,88,56,138,158,260,96,96] as const;

// The collector snaps each class to its own lattice. Keep an invisible
// collar beyond the optical fade for that snap and the next few car frames.
export function sceneryEdges(cls: number, scale: number, cell: number) {
  const radius = collectRadius[cls]! * scale;
  const end = radius - Math.max(6, Math.SQRT2 * cell + 4, radius * 0.08);
  const start = Math.min(end - 5, Math.max(detailRadius[cls]! * scale * 0.45, radius * 0.44));
  return {start, end};
}

// The two meshes must be resident together even when the collector origin
// and the actual camera are on opposite sides of a cell boundary.
export function seamPadding(cell: number) {
  return Math.SQRT2*cell + 5;
}

type Rings = readonly [number,number,number];
type Point = { x: number; z: number };
export function cliffTransitions(rings: Rings) {
  const [near, mid, far]=rings;
  const a=near ? [near-16,near+8] : [-2,-1];
  const b=[mid-23,mid+12];
  return [[-2,-1,...a],[...a,...b],[...b,Math.max(mid+12,far*0.66),far-24]];
}

export function cliffLists<T extends Point>(all: readonly T[], x:number, z:number, transitions:number[][], pad:number) {
  const lists: T[][]=[[],[],[]];
  for (const item of all) {
    const d=Math.hypot(item.x-x,item.z-z);
    for(let i=0;i<3;i++){
      const band=transitions[i]!;
      if (band[3]!>0 && d>=band[0]!-pad && d<=band[3]!+pad) lists[i]!.push(item);
    }
  }
  return lists;
}

// Carry a stable subset of the dense understory into the haze. Each other
// plant eases out individually beyond the near mesh. The collector and GPU
// must agree on this distance or an entire row can blink out on a grid snap.
export function understoryEnd(cls: number, scale: number, hash: number) {
  if (cls !== 5 && cls !== 9 && cls !== 10) return Infinity;
  const sample = hash * 61;
  if (sample - Math.floor(sample) < (scale < 0.7 ? 0.125 : 0.32)) return Infinity;
  return detailRadius[cls]! * scale * (0.88 + 0.23 * hash);
}
