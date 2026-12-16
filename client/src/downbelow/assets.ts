import { registerAssets } from "@csarkosh/engine/game/assetUrls";
import { mineLayers } from "./layers.js";

// Only these surfaces are drawn underground. Voice and film are requested
// directly by their respective scenes, independently of the outdoor catalogue.
const files = import.meta.glob("../../assets/textures/town.{gravel,rock,planks_weathered,metal_aged,rust,shutter,asphalt_dark,sidewalk,moss,planks_peeling,mud}.*.webp",
  { query: "?url", import: "default", eager: true }) as Record<string, string>;
const textures: Record<string, string> = {};
for (const layer of mineLayers) {
  for (const name of [layer.color, layer.data]) {
    const url = files["../../assets/textures/" + name];
    if (!url) throw new Error("Missing mine surface " + name);
    textures["textures/" + name] = url;
  }
}
registerAssets({ textures, models: {}, audio: {}, catalog: {} });
