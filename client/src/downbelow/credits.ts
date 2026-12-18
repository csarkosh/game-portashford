import { episodeCredits } from "../game/credits.js";
import { mineLayers } from "./layers.js";

export const creditsEntries = () => episodeCredits([
  ...mineLayers.flatMap(layer => layer.credit ? [layer.credit] : []),
  "mine.hum", "mine.drips", "mine.wading",
  "render.agx_tone_map", "render.babylon_lite", "render.environment_brdf",
]);
