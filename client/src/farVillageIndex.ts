/**
 * The map's index of villages (`game/map/mapVillages.ts`) as the page has it (outside `game/map/`, which reads nothing of the engine's `game/`): over the far channels' link (`farPage.ts`), kept in the page's storage under the game's prefix, held to this build's world stamp (the engine's generator version and the town's tunables,
 * which move whenever the villages' or the roadside's constants do). Made once, for the page (`MinimapEnv.villages`); a test gives the minimap its own or none.
 */
import { GEN_VERSION } from "@csarkosh/engine/sim/forest";
import { pageStorage } from "@csarkosh/engine/game/tierChoice";
import { VILLAGE_LINK } from "./farPage.js";
import { PORTASHTON_IDENTITY } from "./identity.js";
import { PORTASHTON_PLACE } from "./sim/town/place.js";
import { worldStamp } from "./game/save/saveData.js";
import { createVillageIndex, type VillageIndex } from "./game/map/mapVillages.js";

let made: VillageIndex | null = null;

/** The page's index, made on first asking. */
export function pageVillageIndex(): VillageIndex {
  made ??= createVillageIndex({ link: VILLAGE_LINK, store: pageStorage(), key: `${PORTASHTON_IDENTITY.storage}.villages`, stamp: worldStamp(GEN_VERSION, PORTASHTON_PLACE.tunables) });
  return made;
}
