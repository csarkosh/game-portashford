import { COHORT_GIANT, COHORT_LOG, TREE_CELL, treeInCell } from "@csarkosh/engine/sim/vegetation";

// Resolve trunks only on the two finest terrain grids. The same cells
// serve many vertices, so keep a small bounded cache per clipmap builder.
export function rootField() {
  const cells = new Map<number,ReturnType<typeof treeInCell>>();
  let world = NaN;
  return (seed: number,x: number,z: number,spacing: number) => {
    if (spacing>2) return 0;
    if (world!==seed || cells.size>2048) {
      world=seed;
      cells.clear();
    }
    let cover=0;
    // Roots can reach across a grid line. Jitter leaves a 1.5 m margin
    // in each cell so only the closest neighbouring cells can contribute.
    for(let j=Math.floor((z-2)/TREE_CELL);j<=Math.floor((z+2)/TREE_CELL);j++){
      for(let i=Math.floor((x-2)/TREE_CELL);i<=Math.floor((x+2)/TREE_CELL);i++){
        const key=i*2**24+j;
        let t=cells.get(key);
        if(t===undefined){
          t=treeInCell(seed,i,j);
          cells.set(key,t);
        }
        if(!t || t.cohort===COHORT_LOG) continue;
        const r=Math.min(3.45, (t.cohort===COHORT_GIANT ? 2.75 : 1.55)*t.scale);
        const w=Math.max(0,1-((t.x-x)**2+(t.z-z)**2)/(r*r));
        cover=Math.max(cover,w*w);
      }
    }
    return cover;
  };
}
