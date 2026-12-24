/**
 * The sites as meshes (`fence.ts` and `gates.ts` hold the geometry): each site's fence and gate frames as one mesh on the church's material (`churchParts.ts`: nothing is loaded twice), each gate's leaf as a
 * mesh of its own on the same material, moved by one position write on the frames where its lift changes (`gates.ts`, `gateFrameInto`), and each site's plates (its name over its way in, the tool's name on a
 * lock's leaf, the shortcut's) as one merged mesh of quads on one picture of six plates, painted once with the sign pipeline the marks' tags use (`signPaint.ts`). A leaf's plate moves with the leaf by rewriting the
 * four heights of its quad on the same frames.
 */
import {
  addToScene, createMeshFromData, createPbrMaterial, createTexture2DFromPixels, disposeMeshGpu, releaseTexture, removeFromScene, setPbrEmissive, setMeshVisible, updateMeshPositions,
  type EngineContext, type MaterialPlugin, type Mesh, type PbrMaterialProps, type SceneContext, type Texture2D,
} from "@babylonjs/lite";
import { DRAW_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { packedBytes } from "../town/vertexPack.js";
import { end, mended, type Progress } from "../../wood/world/progress.js";
import type { World } from "../../wood/world/types.js";
import { joinArrays } from "./church.js";
import { layMesh, type LayDeps } from "./churchParts.js";
import { linearOf } from "./colour.js";
import { fenceGeometry } from "./fence.js";
import { PLATE_WORDS, frameGeometry, gateFrameInto, leafGeometry, leavesOf, makeGateFrame, platesGeometry, stackPlates, type PlateArrays } from "./gates.js";
import { nightFor } from "./night.js";
import { worksOf } from "./works.js";
import { namePlaque } from "./phone.js";
import { paintSign } from "./signPaint.js";

export type Sites = {
  /** Writes whatever of the sites moves with the run's progress and the clock: each gate's leaf (and its plate), from the doors' bits and where the eye is (`x`, `z`; absent: far away). */
  frame(progress: Progress, seconds: number, x?: number, z?: number): void;
  dispose(): void;
};

/** The live enamel's emissive, roughness and metalness, as the stakes' tags and the switchboard's plaques have them. */
const ENAMEL = { emissive: 0x8a7b65, roughness: 0.52, metalness: 0.16 } as const;
const FAR = 1e9;

export function createSites(engine: EngineContext, scene: SceneContext, material: PbrMaterialProps, deps: LayDeps & { readonly air: () => MaterialPlugin }, world: World, tier: string): Sites {
  const meshes: Mesh[] = [];
  const textures: Texture2D[] = [];
  for (const area of world.areas) {
    const g = joinArrays([fenceGeometry(world, area, tier), frameGeometry(world, area, tier)]);
    if (g.positions.length > 0) meshes.push(layMesh(engine, scene, material, deps, `red_site_${area.theme}`, g));
  }
  // Separate moving components from the static, batched site material.
  const motions: ((progress:Progress,dt:number,x:number,z:number)=>void)[]=[];
  let previous=0;
  for(const a of world.areas) {
    const site=worksOf(world,tier,a.index);
    const nearby=(mesh:Mesh,at:{x:number;z:number},radius:number)=>{
      meshes.push(mesh);
      let shown=true;
      motions.push((_p,_dt,x,z)=>{
        const visible=(at.x-x)**2+(at.z-z)**2<radius*radius;
        if(shown!==visible){setMeshVisible(mesh,visible);shown=visible}
      });
    };
    nearby(layMesh(engine,scene,material,deps,"red_works_"+a.theme,site.shell),site.centre,110);
    for(const [j,s] of site.shoulders.entries()){
      nearby(layMesh(engine,scene,material,deps,"red_verge_"+a.theme+j,s.mesh),s.at,tier==="low"?36:58);
    }
    for(const [i,motion] of site.moving.entries()){
      const mesh=layMesh(engine,scene,material,deps,"red_drive_"+a.theme+"_"+i,motion.mesh);
      meshes.push(mesh);
      const [cx,cy,cz]=motion.centre, [ux,uy,uz]=motion.axis, [dx,dy,dz]=motion.travel;
      mesh.position.set(cx,cy,cz);
      let value = -1, shown=true, rotor=0;
      motions.push((pr,dt,x,z)=>{
        const visible=(cx-x)**2+(cz-z)**2 < (tier==="low"?42:73)**2;
        if(visible!==shown){setMeshVisible(mesh,visible);shown=visible}
        if(!visible){value=-1;return}
        const goal=motion.target(pr);
        if(value===goal && !motion.speed)return;
        value=value<0?goal:value+(goal-value)*(1-Math.exp(-dt*5.3));
        if(Math.abs(goal-value)<0.001)value=goal;
        if(motion.speed)rotor+=motion.speed*dt*(pr.stages[0]===end(world,0)?1:0.029);
        const angle=(motion.angle*value+rotor)/2, sn=Math.sin(angle);
        mesh.position.set(cx+value*dx,cy+value*dy,cz+value*dz);
        mesh.rotationQuaternion.set(ux*sn,uy*sn,uz*sn,Math.cos(angle));
      });
    }
  }
  // One mesh a leaf, built at its shut place.
  const leaves: Mesh[] = leavesOf(world).map((gate, k) => layMesh(engine, scene, material, deps, `red_gate_${gate.kind}_${gate.bit}_${k}`, leafGeometry(gate, tier)));
  meshes.push(...leaves);
  // The plates: the six pictures stacked into one texture, the merged quads of each site on one material.
  const picture = stackPlates(PLATE_WORDS.map((word) => paintSign(namePlaque(word))));
  const props: Partial<PbrMaterialProps> = { baseColorFactor: [1, 1, 1, 1], metallicFactor: ENAMEL.metalness, roughnessFactor: ENAMEL.roughness, doubleSided: true, usePhysicalLightFalloff: true };
  if (picture !== null) {
    const texture = createTexture2DFromPixels(engine, picture.pixels, picture.width, picture.height, { srgb: true, minFilter: "linear", magFilter: "linear", mipMaps: true });
    textures.push(texture);
    props.baseColorTexture = texture;
    props.emissiveTexture = texture;
  }
  const plateMaterial = createPbrMaterial(props as PbrMaterialProps);
  const glow = linearOf(ENAMEL.emissive);
  const gain = nightFor(tier).church.signGlow;
  setPbrEmissive(plateMaterial, picture === null ? [0, 0, 0] : [glow[0]! * gain, glow[1]! * gain, glow[2]! * gain]);
  plateMaterial.plugins = [deps.air()];
  const plates: { mesh: Mesh; arrays: PlateArrays }[] = [];
  for (const area of world.areas) {
    const arrays = platesGeometry(world, area);
    if (arrays.positions.length === 0) continue;
    // `updateMeshPositions` takes (offset, count, source offset) on an unpacked `createMeshFromData` mesh, as this is. The mesh's bounds stay as made at creation: Lite culls no plain mesh by them (they serve shadows and thin instances), so a quad risen out of them is still drawn.
    const mesh = createMeshFromData(engine, `red_plates_${area.theme}`, arrays.positions, arrays.normals, arrays.indices, arrays.uvs);
    mesh.material = plateMaterial;
    mesh.renderOrder = DRAW_ORDER.scenery;
    deps.uploads.count("geometry", packedBytes(arrays.positions.length / 3, arrays.indices.length, 0), 4);
    addToScene(scene, mesh);
    meshes.push(mesh);
    plates.push({ mesh, arrays });
  }
  const numbers = makeGateFrame(world);
  return {
    frame(progress, seconds, x = FAR, z = FAR) {
      for(const frame of motions)frame(progress,Math.min(0.1,Math.max(0,seconds-previous)),x,z);
      previous=seconds;
      if (leaves.length === 0) return;
      if (gateFrameInto(numbers, progress.gates, mended(world, progress), seconds, x, z) === 0) return;
      for (let i = 0; i < leaves.length; i++) {
        if (numbers.moved[i] === 0) continue;
        const lift = numbers.lift[i] as number;
        (leaves[i] as Mesh).position.set(0, lift, 0);
        for (let m = 0; m < plates.length; m++) {
          const p = plates[m] as { mesh: Mesh; arrays: PlateArrays };
          const q = p.arrays.leafQuad[i] as number;
          if (q < 0) continue;
          for (let c = 0; c < 4; c++) p.arrays.positions[(q * 4 + c) * 3 + 1] = (p.arrays.base[q * 4 + c] as number) + lift;
          updateMeshPositions(engine, p.mesh, p.arrays.positions, q * 4, 4, q * 4);
        }
      }
    },
    dispose() {
      for (const mesh of meshes) {
        removeFromScene(scene, mesh);
        disposeMeshGpu(mesh);
      }
      meshes.length = 0;
      leaves.length = 0;
      plates.length = 0;
      for (const t of textures) releaseTexture(t);
      textures.length = 0;
    },
  };
}
