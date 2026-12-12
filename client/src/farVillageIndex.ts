/**
 * The map's index of villages (`game/map/mapVillages.ts`) as the page has it (outside `game/map/`, which reads nothing of the engine's `game/`): over the far channels' link (`farPage.ts`), kept in the page's storage under the game's prefix, held to this build's world stamp (the engine's generator version and the town's tunables,
 * which move whenever the villages' or the roadside's constants do). Made once, for the page (`MinimapEnv.villages`); a test gives the minimap its own or none.
 */
import { GEN_VERSION } from "@csarkosh/engine/sim/forest";
import { pageStorage } from "@csarkosh/engine/game/tierChoice";
import { PORTASHTON_IDENTITY } from "./identity.js";
import { PORTASHTON_PLACE } from "./sim/town/place.js";
import { worldStamp } from "./game/save/saveData.js";
import { createVillageIndex, type VillageIndex, type VillagePace } from "./game/map/mapVillages.js";
import { ASK_TIMEOUT_MS } from "./farKeep.js";
import { FAR_KEEPER, VILLAGE_LINK as LINK } from "./farPage.js";
import { parseTierOverride, readChoice } from "@csarkosh/engine/game/tierChoice";

let made: VillageIndex | null = null;

/** The page's index, made on first asking. */
export function pageVillageIndex(): VillageIndex {
  made ??= createVillageIndex({ link: LINK, pace: pagePace(), store: pageStorage(), key: `${PORTASHTON_IDENTITY.storage}.villages`, stamp: worldStamp(GEN_VERSION, PORTASHTON_PLACE.tunables) });
  return made;
}

/**
 * The pace the page gives the index (`VillagePace`): slower on a touch device and on the low tier (the player's choice or the address's override: the automatic choice is not read), and held back while the far keeper has an ask out. The keeper's own stats say how
 * many it has asked and adopted; asks out are the difference, taken as out for at most the keeper's own timeout from the last change (a `none` answer leaves it counted, and the keeper asks again after the timeout). A body near a window the keeper does not hold is not told
 * by anything the keeper exports, so that part of the rule is the keeper's asks alone.
 */
function pagePace(): VillagePace {
  let last = "";
  let changedAt = 0;
  return {
    slow() {
      try {
        const touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
        const override = typeof location === "undefined" ? null : parseTierOverride(location.search);
        const tier = override ?? readChoice(pageStorage()).choice;
        return touch || tier === "low";
      } catch {
        return false;
      }
    },
    busy() {
      const st = FAR_KEEPER.stats();
      const t = performance.now();
      const key = `${st.asked}/${st.adopted}`;
      if (key !== last) {
        last = key;
        changedAt = t;
      }
      return st.asked - st.adopted > 0 && t - changedAt < ASK_TIMEOUT_MS;
    },
  };
}
