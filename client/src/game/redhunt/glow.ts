/**
 * The church's lamps as meshes: the gates' lantern cages (on the church's material, the town's `metal_aged`), the lenses (the phone's and the three embers: unlit, unfogged and opaque, a PBR material with
 * no light and no air plugin whose emissive is the frame's colour), and the halo cards (one quad, an instance a lamp and one for the bloom, drawn after the mist by a shader of the episode's own on the engine's frame block, as the motes
 * are: added to the frame, tested against the depth and not written to it, not fogged, so a lamp reads through the mist at its full colour as the live game's sprites do). Where a card stands, its colour and its
 * opacity are `lamps.ts`' `lampFrame`'s (the colour already warmed): this only copies them, the colour times the tier's gain. The lanterns on the phone line's poles have their lens as an instance of one small cylinder (`lens.wgsl`, unlit, unfogged, opaque), written in place each frame; one beyond its fade distance has scale 0. Everything is made once and disposed with the church.
 */
import {
  addToScene, createMeshFromData, createPbrMaterial, createPlane, createShaderMaterial, disposeMeshGpu, flushThinInstances, markMaterialUboDirty, removeFromScene, setPbrEmissive, setThinInstances,
  type EngineContext, type Mesh, type PbrMaterialProps, type PluginUniformBlock, type SceneContext,
} from "@babylonjs/lite";
import { DRAW_ORDER, SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { DISPLAY_CURVE_WGSL, onColourPath } from "@csarkosh/engine/game/lite/displayCurve";
import { FRAME_BLOCK, FRAME_CONTRAST_NAME, FRAME_EXPOSURE_NAME, FRAME_PROJECTION_NAME } from "@csarkosh/engine/game/lite/frameBlock";
import { fill } from "@csarkosh/engine/game/shaders/shaderText";
import type { World } from "../../wood/world/types.js";
import { layMesh, type LayDeps } from "./churchParts.js";
import { glowStages } from "./glowCode.js";
import { EMBER, FIRST_POLE_LAMP, cylinderSolid, lampGeometry, lampsOf, type LampFrame, type Solid } from "./lamps.js";
import source from "./shaders/glow.wgsl?raw";
import lensSource from "./shaders/lens.wgsl?raw";

export type GlowDeps = LayDeps & {
  /** The church's material (`Church.material`), which the lanterns' cages wear. */
  readonly material: PbrMaterialProps;
  /** The engine's frame block (the projection, the exposure and contrast): what a stage of the episode's own reads. */
  readonly shared: PluginUniformBlock;
  /** Whether the tier draws a post chain (every tier but Low): its stages hand on their linear colour. */
  readonly chained: boolean;
};

export type Glow = {
  /** Writes the frame's lens colours and halo cards. */
  frame(f: LampFrame): void;
  dispose(): void;
};

const VARYINGS = "struct GlowOut{@builtin(position)position:vec4<f32>,@location(0)uv:vec2<f32>,@location(1)colour:vec4<f32>}";

/** The shader's two stages, from the file's text (`glowCode.ts`). */
const stages = (body: string, chained: boolean): { vertex: string; fragment: string } => glowStages(body, {
  fill, onColourPath,
  slots: { varyings: VARYINGS, frameBlock: FRAME_BLOCK, frameProjectionName: FRAME_PROJECTION_NAME, frameExposureName: FRAME_EXPOSURE_NAME, frameContrastName: FRAME_CONTRAST_NAME, displayCurve: DISPLAY_CURVE_WGSL },
}, chained);

/** An unlit lens: no light, no air, its colour the material's emissive, written in place. */
function lens(engine: EngineContext, scene: SceneContext, name: string, solid: Solid): { mesh: Mesh; material: PbrMaterialProps; colour: [number, number, number] } {
  const mesh = createMeshFromData(engine, name, solid.positions, solid.normals, solid.indices);
  const material = createPbrMaterial({ baseColorFactor: [0, 0, 0, 1], metallicFactor: 0, roughnessFactor: 1, directIntensity: 0, environmentIntensity: 0, doubleSided: true });
  const colour: [number, number, number] = [0, 0, 0];
  setPbrEmissive(material, colour);
  mesh.material = material;
  mesh.renderOrder = DRAW_ORDER.scenery;
  addToScene(scene, mesh);
  return { mesh, material, colour };
}

/** How many halo cards and pole lenses a world's frame has (`lampFrame`): a card a lamp and the bloom, a lens a pole lantern. */
const makeCount = (world: World): { cards: number; lenses: number } => {
  const n = lampsOf(world).length;
  return { cards: n + 1, lenses: n - FIRST_POLE_LAMP };
};

export function createGlow(engine: EngineContext, scene: SceneContext, world: World, tier: string, deps: GlowDeps): Glow {
  const geometry = lampGeometry(world, tier);
  const cages = layMesh(engine, scene, deps.material, deps, "red_lanterns", geometry.cages);
  const phone = lens(engine, scene, "red_phone_lens", geometry.phoneLens);
  const embers = lens(engine, scene, "red_embers", geometry.embers);

  const { vertex, fragment } = stages(source, deps.chained);
  const material = createShaderMaterial({
    name: "redGlow", vertexSource: vertex, fragmentSource: fragment, attributes: ["position", "uv"], uniformBlocks: [deps.shared],
    needAlphaBlending: true, blendMode: "additive", depthWrite: false, backFaceCulling: false,
  });
  const cards: Mesh = createPlane(engine, { size: 1 });
  cards.material = material;
  // At the world's origin, as every see-through mesh stands: Lite orders them by their places (`drawOrder.ts`); after the mist's.
  cards.renderOrder = SEE_THROUGH_ORDER.wayLight;
  // One card a halo of the frame (the phone's, the gates', the bloom's and the pole lanterns'), and one lens a pole lantern: their buffers are made once, here, and written in place.
  const nCards = makeCount(world);
  const data = new Float32Array(nCards.cards * 16);
  setThinInstances(cards, data, nCards.cards);
  addToScene(scene, cards);
  let lenses: Mesh | undefined;
  const lensData = new Float32Array(Math.max(nCards.lenses, 1) * 16);
  if (nCards.lenses > 0) {
    const unit = cylinderSolid([{ x: 0, y0: -EMBER.high / 2, z: 0, rTop: EMBER.top, rFoot: EMBER.foot, high: EMBER.high }], 8);
    lenses = createMeshFromData(engine, "red_pole_lenses", unit.positions, unit.normals, unit.indices);
    const { vertex: lv, fragment: lf } = stages(lensSource, deps.chained);
    lenses.material = createShaderMaterial({ name: "redPoleLens", vertexSource: lv, fragmentSource: lf, attributes: ["position"], uniformBlocks: [deps.shared], depthWrite: true, backFaceCulling: false });
    lenses.renderOrder = DRAW_ORDER.scenery;
    setThinInstances(lenses, lensData, nCards.lenses);
    addToScene(scene, lenses);
  }

  let shown = true, lensShown = true;
  const paint = (l: { colour: number[]; material: Parameters<typeof markMaterialUboDirty>[0] }, c: readonly number[]): void => {
    if (l.colour[0] === c[0] && l.colour[1] === c[1] && l.colour[2] === c[2]) return;
    l.colour[0] = c[0] as number; l.colour[1] = c[1] as number; l.colour[2] = c[2] as number;
    markMaterialUboDirty(l.material);
  };

  return {
    frame(f) {
      paint(phone, f.phoneLens);
      paint(embers, f.embers);
      let any = false;
      if (f.halos.length !== nCards.cards || f.lenses.length !== nCards.lenses) throw new Error("glow: the frame is not this world's");
      for (let i = 0; i < f.halos.length; i++) {
        const h = f.halos[i] as LampFrame["halos"][number];
        const o = i * 16;
        data[o] = h.x; data[o + 1] = h.y; data[o + 2] = h.z; data[o + 3] = h.size;
        data[o + 4] = h.r * h.gain; data[o + 5] = h.g * h.gain; data[o + 6] = h.b * h.gain; data[o + 7] = h.opacity;
        if (h.opacity > 0) any = true;
      }
      // The cards flicker every frame while any shows; when none did this frame and none did last, there is nothing to send.
      if (any || shown) flushThinInstances(cards, 0, nCards.cards);
      if (lenses !== undefined) {
        let drawn = false;
        for (let i = 0; i < f.lenses.length; i++) {
          const l = f.lenses[i] as LampFrame["lenses"][number];
          if (l.size > 0) drawn = true;
          const o = i * 16;
          lensData[o] = l.x; lensData[o + 1] = l.y; lensData[o + 2] = l.z; lensData[o + 3] = l.size;
          lensData[o + 4] = l.r; lensData[o + 5] = l.g; lensData[o + 6] = l.b;
        }
        // A lens that is out of range is collapsed (scale 0); when none is drawn now and none was last frame there is nothing to send.
        if (drawn || lensShown) flushThinInstances(lenses, 0, f.lenses.length);
        lensShown = drawn;
      }
      shown = any;
    },
    dispose() {
      for (const mesh of lenses === undefined ? [cages, phone.mesh, embers.mesh, cards] : [cages, phone.mesh, embers.mesh, cards, lenses]) {
        removeFromScene(scene, mesh);
        disposeMeshGpu(mesh);
      }
    },
  };
}
