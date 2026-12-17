import { createMeshFromData, createPbrMaterial, type MaterialPlugin } from "@babylonjs/lite";
import { FRAME_BLOCK, FRAME_PROJECTION_NAME } from "@csarkosh/engine/game/lite/frameBlock";
import type { RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { SEA_LEVEL } from "@csarkosh/engine/sim/olympic";
import source from "./shaders/harbour.wgsl?raw";

type Harbour = { x: number; z: number; time: number; rain: number };
type Backdrop = RenderMakeLate & { behind: NonNullable<RenderMakeLate["behind"]> };

// The harbour belongs to the estuary, where the engine deliberately ends
// its ocean mesh. Cover the tidal reach, tapering back into the river beyond
// the working waterfront. Opaque banks, piles and decks occlude this draw.
export function harbourGrid(low: boolean) {
  const half = low ? 48 : 80, side = half*2+1;
  const positions = new Float32Array(side*side*3);
  const normals = new Float32Array(positions.length);
  const indices = new Uint32Array(half*half*24);
  const offset = (i: number) => {
    const u = (i-half)/half;
    return u*(32+352*u*u);
  };
  let k = 0;
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const n = j*side+i;
    positions[n*3] = offset(i);
    positions[n*3+2] = offset(j);
    normals[n*3+1] = 1;
    if (i === half*2 || j === half*2) continue;
    indices[k++] = n; indices[k++] = n+side; indices[k++] = n+1;
    indices[k++] = n+1; indices[k++] = n+side; indices[k++] = n+side+1;
  }
  return { positions, normals, indices, uvs:new Float32Array(side*side*2) };
}

export function harbourPlugin({ shared, behind }: Pick<Backdrop,"shared"|"behind">, held: Harbour, low: boolean): MaterialPlugin {
  const [waves, drops, body] = source.split(/\/\*@(?:fragment|body)\*\//);
  const fragment = body!.replaceAll("__LOW__", String(low)).replaceAll("__STEPS__",low ? "6" : "10")
    .replaceAll("__GROW__",low ? "2.65" : "1.73").replaceAll("__PROJ__",FRAME_BLOCK+"."+FRAME_PROJECTION_NAME);
  return {
    name: "ColdHarbour", priority: 200, defines: { HARBOUR_LOW: low },
    getUniformBlocks: () => [shared],
    getUniforms: () => ({ ubo: [{ name:"harbourData", type:"vec4<f32>", visibility:"vertex-fragment" as const }] }),
    writeUbo(data, offsets) {
      const at = offsets.get("harbourData");
      if (at !== undefined) data.set([held.time,held.rain,held.x,held.z],at/4);
    },
    getSamplers: () => [{ texture:"harbourFrame", sampler:"harbourFrameSmp" }, { texture:"harbourDepth", sampleType:"unfilterable-float" as const }],
    bindTextures(out) {
      out.push({ texture:behind.colour() }, { texture:behind.depth(), sampler:false });
    },
    getCustomCode: stage => stage === "vertex" ? {
      CUSTOM_VERTEX_DEFINITIONS: waves!,
      CUSTOM_VERTEX_MAIN_END: `
        let hbOffset=harbourHeight(position.xz, material.harbourData.x);
        out.worldPos.y+=hbOffset;
        out.clipPos=scene.viewProjection*vec4<f32>(out.worldPos,1.0);`,
    } : {
      CUSTOM_FRAGMENT_DEFINITIONS: waves!+drops!,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: fragment,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: "color=hbColour;",
    },
  };
}

export function harbourMesh(make: RenderMakeLate, held: Harbour, low: boolean) {
  const behind = make.behind;
  if (!behind) return null;
  const grid = harbourGrid(low);
  const { positions, normals, indices, uvs } = grid;
  const mesh = createMeshFromData(make.engine, "coldopen.harbour", positions, normals, indices, uvs);
  // The kept frame supplies reflections. Like the engine's opaque sea,
  // publish the surface depth so later river, spray and mist draws cannot
  // paint through it. Keep every trough above the estuary at the docks.
  mesh.position.set(held.x, SEA_LEVEL+0.16, held.z);
  const material = createPbrMaterial({ baseColorFactor:[1,1,1,1], metallicFactor:0, roughnessFactor:1,
    alphaBlend:false, doubleSided:true, directIntensity:0, environmentIntensity:0 });
  material.plugins = [harbourPlugin({ shared:make.shared, behind },held,low),make.air()];
  mesh.material = material;
  mesh.afterBreak = true;
  mesh.renderOrder = SEE_THROUGH_ORDER.water + 1.1;
  return { mesh, material, bytes:positions.byteLength+normals.byteLength+indices.byteLength+uvs.byteLength };
}
