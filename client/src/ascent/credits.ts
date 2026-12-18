import { episodeCredits } from "../game/credits.js";
import { TOWN_LAYERS } from "../game/town/townLayers.js";

const landscape = /^(bark|cliff|clutter|deadwood|ground|moss|tree|understory)\./;

export const creditsEntries = () => episodeCredits(
  [...TOWN_LAYERS.flatMap(layer => layer.credit ? [layer.credit] : []), "ambience.surf_cove"],
  id => landscape.test(id) || id.startsWith("call.surf_") || id.startsWith("render."),
);
