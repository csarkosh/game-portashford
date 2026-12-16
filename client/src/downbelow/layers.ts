import { TOWN_LAYERS, WEAR_OVERLAY, type LayerName } from "../game/town/townLayers.js";

// Keep the town material’s layer numbers. Include the silhouette, moving
// machinery and weathering masks as well as the fixed tunnel geometry.
const stoneAndMachinery: readonly LayerName[] = [
  "gravel", "rock", "planks_weathered", "metal_aged", "rust", "shutter", "asphalt_dark", "sidewalk",
  ...Object.values(WEAR_OVERLAY),
];
export const mineLayers = TOWN_LAYERS.filter(layer => stoneAndMachinery.includes(layer.name));
