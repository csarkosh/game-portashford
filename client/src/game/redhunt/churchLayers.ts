// Shared with the Vite load manifest. Keep this table independent of renderer and engine imports.
import type { LayerName } from "../town/townLayers.js";

export type Kind = "timber" | "block" | "lichen" | "roof" | "iron";
export const LAYER: Record<Kind, LayerName> = { timber: "planks_weathered", block: "stone", lichen: "stone", roof: "roof_shingle", iron: "metal_aged" };
/** What the church's meshes are made of: the town layers the episode loads for it, from the table above (timber, stone, roof, iron), each once. */
export const CHURCH_LAYERS: readonly LayerName[] = [...new Set(Object.values(LAYER))];
