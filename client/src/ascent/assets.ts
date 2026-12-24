import { mergeAssets, registerAssets } from "@csarkosh/engine/game/assetUrls";
import { ENGINE_ASSETS } from "@csarkosh/engine/game/engineAssets";
import { TOWN_LAYERS } from "../game/town/townLayers.js";

// Exterior surfaces only, and the two people the memories use. Parked cars use town geometry. No campaign
// characters, first-person arms, drivable vehicles or interior sets.
const urls = import.meta.glob("../../assets/textures/town.*.webp",
  { query: "?url", import: "default", eager: true }) as Record<string,string>;
const textures: Record<string,string> = {};
for (const layer of TOWN_LAYERS) {
  for (const file of [layer.color,layer.data]) {
    const url = urls["../../assets/textures/" + file];
    if (!url) throw new Error("Missing street surface " + file);
    textures["textures/" + file] = url;
  }
}
// The two people the memories are drawn from (`memoryParts.ts`): fetched behind the loading screen, never on first sight of a lantern.
const people = import.meta.glob("../../assets/models/person.{f-parka,m-workjacket}.glb",
  { query: "?url", import: "default", eager: true }) as Record<string,string>;
const models: Record<string,string> = {};
for (const [key,url] of Object.entries(people)) models["models/" + key.slice("../../assets/models/".length)] = url;
registerAssets(mergeAssets(ENGINE_ASSETS,{ textures, models, audio:{}, catalog:{} }));
