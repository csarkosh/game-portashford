import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { COHORT_GIANT, COHORT_SAPLING, type TreeInstance } from "@csarkosh/engine/sim/vegetation";

type Bands = {
  near: TreeInstance[][];
  saplings: TreeInstance[][];
  impostors: TreeInstance[];
  impostorsFill: TreeInstance[];
};

// Keep exposed roadside trees in one oriented mesh from the fog to the
// shoulder. The rest of the forest keeps its normal distance budgets.
export function roadsideTrees(bands: Bands, seed: number, x: number, z: number, low: boolean, medium = false) {
  const shoulder = low ? 23 : 32;
  const roadside: [number, number] = low ? [235,305] : [360,460];
  const hillside: [number, number] = low ? [160,215] : medium ? [108,146] : [245,315];
  const radius2 = (roadside[1]+40)**2;
  // Membership follows the highway curve at the tree, never the moving
  // camera. Slopes behind a bend can fill the skyline across the road.
  const live = new Map<TreeInstance, [number, number]>();
  const collect = (tree: TreeInstance) => {
    if (tree.cohort !== COHORT_GIANT && tree.cohort !== COHORT_SAPLING) return;
    if (live.has(tree)) return;
    const offset = Math.abs(tree.x-roadCenterX(seed,tree.z));
    if (offset > (low ? 110 : 160)) return;
    const band = offset <= shoulder ? roadside : hillside;
    if ((tree.x-x)**2+(tree.z-z)**2 <= (band[1]+40)**2) live.set(tree,band);
  };
  for (const rings of [bands.near,bands.saplings]) {
    for (const ring of rings) for (const tree of ring) collect(tree);
  }
  // The collector orders both lists nearest first from the snapped origin.
  for (const list of [bands.impostors,bands.impostorsFill]) {
    for (const tree of list) {
      if ((tree.x-x)**2+(tree.z-z)**2 > radius2) break;
      collect(tree);
    }
  }
  for (const rings of [bands.near,bands.saplings]) {
    for (const [i,ring] of rings.entries()) rings[i] = ring.filter(tree => !live.has(tree));
  }
  for (const tree of live.keys()) {
    const rings = tree.cohort === COHORT_GIANT ? bands.near : bands.saplings;
    rings[1]!.push(tree);
  }

  // Engine fades are four floats per instance (in start/end, out start/end).
  // The two billboard lists share one buffer in lattice, fill order.
  return {
    mesh(list: readonly TreeInstance[], fades: Float32Array) {
      list.forEach((tree,i) => {
        const band = live.get(tree);
        if (band) {
          fades[4*i] = -2;
          fades[4*i+1] = -1;
          fades.set(band,4*i+2);
        }
      });
      return fades;
    },
    cards(lattice: readonly TreeInstance[], fill: readonly TreeInstance[], fades: Float32Array) {
      let offset = 0;
      for (const list of [lattice,fill]) {
        for (const tree of list) {
          const band = live.get(tree);
          if (band) fades.set(band,offset);
          // Keep every distant silhouette through the last mesh fade.
          // Beyond that, let the inked lattice recede into the haze.
          if (medium) {
            fades[offset+2] = list === lattice ? 470 : 460;
            fades[offset+3] = list === lattice ? 655 : 540;
          }
          offset += 4;
        }
      }
    },
  };
}
