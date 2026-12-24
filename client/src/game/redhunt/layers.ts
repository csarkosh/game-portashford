import { CHURCH_LAYERS } from "./churchLayers.js";
import { TOWN_LAYERS, WEAR_OVERLAY, type LayerName } from "../town/townLayers.js";

// The surfaces the Red Hunt's floor and its stones draw (the stones: rock), with the town material's layer numbers kept: the trail's and the wood's mud (a site's cells keep gravel) and the wear
// overlays (moss lies over the mud; the others are read only if a vertex asks for them, and the material's table points at them).
const floorSurfaces: readonly LayerName[] = ["gravel", "mud", "rock", ...CHURCH_LAYERS, ...Object.values(WEAR_OVERLAY)];
export const woodLayers = TOWN_LAYERS.filter(layer => floorSurfaces.includes(layer.name));
