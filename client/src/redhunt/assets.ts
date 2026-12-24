import { mergeAssets, registerAssets } from "@csarkosh/engine/game/assetUrls";
import { ENGINE_ASSETS } from "@csarkosh/engine/game/engineAssets";
import { woodLayers } from "../game/redhunt/layers.js";

// The floor's, the stones' and the church's surfaces are drawn from the town's textures (`woodLayers`); the sites' walls and the poles stay flat colour for now.
const files = import.meta.glob("../../assets/textures/town.{gravel,mud,rock,moss,rust,planks_peeling,planks_weathered,stone,roof_shingle,metal_aged}.*.webp",
  { query: "?url", import: "default", eager: true }) as Record<string, string>;
const textures: Record<string, string> = {};
for (const layer of woodLayers) {
  for (const name of [layer.color, layer.data]) {
    const url = files["../../assets/textures/" + name];
    if (!url) throw new Error("Missing wood surface " + name);
    textures["textures/" + name] = url;
  }
}
registerAssets(mergeAssets(ENGINE_ASSETS, { textures, models: {}, audio: {}, catalog: {} }));
