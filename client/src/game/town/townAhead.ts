/**
 * What of the town is begun at Play, under the loading screen, rather than by the renderer that reads it.
 *
 * - **The first files** (`townFilesAhead`, the page definition's `filesAhead`): the engine's forest files (`forestFilesAhead`: the ground's
 *   images, then the trees' models), the town's 44 texture images and the driven car's model, which the shell asks for as each session starts and
 *   its readers are handed (`fetchedOrAhead`). The images are left out where they are kept already or being decoded ahead (`keptTown.ts`): the
 *   session after the cold open has them. Not the people's or the parked vehicles' models: tens of megabytes a first visit's loading screen
 *   would wait on, and fetched during the scene instead (`modelsAhead.ts`).
 * - **The town's images decoded ahead** (`decodeTownAhead`): once the tier is known, the 44 images decoded at the tier's side by the engine's
 *   ground decoder (in its worker where it has one) into the kept images, so the cold open's renderer claims them as it makes its arrays
 *   (`createTownTextures`) and keeps them again for the drive in. The page asks for it only where the keep is in force (`keepsHere`: the low
 *   tier and a finger too, unless `keep=0` or too little memory) and only for the cold open, played alone. It is let go by every
 *   road away with the kept town (`dropKeptTown`, `dropImagesAhead`).
 *
 * Marked for a measuring tool (`away.ts`, `__portAshtonAway()`): `filesAheadAsked`; `imagesAheadBegun`, `imagesAheadFirst` (the first image
 * decoded), `imagesAheadIn` (all 44) or `imagesAheadFailed`; and, by the textures, `imagesAheadClaimed`.
 */
import { modelUrl } from "@csarkosh/engine/game/assetUrls";
import { forestFilesAhead } from "@csarkosh/engine/game/forestFiles";
import { CAR_MODEL } from "../car/carParts.js";
import { awayMark } from "./away.js";
import { decodeImagesAhead, imagesKeptOrComing, keepsHere, pageKeepEnv, type KeepEnv } from "./keptTown.js";
import { TOWN_LAYERS } from "./townLayers.js";
import { decodeLayers, townFiles, townImageUrl, townTextureSize } from "./townTextures.js";

/** The town's 44 images' addresses, each layer's colour then its data, in the manifest's order. */
export function townImageUrls(): string[] {
  return TOWN_LAYERS.flatMap((layer) => [townImageUrl(layer.color), townImageUrl(layer.data)]);
}

/** The session's first files, in the order it reads them: the forest's, the town's images (where none are kept or coming), and the car's model. */
export function townFilesAhead(images: boolean = !imagesKeptOrComing()): string[] {
  awayMark("filesAheadAsked");
  return [...forestFilesAhead(), ...(images ? townImageUrls() : []), modelUrl(`models/${CAR_MODEL}.glb`)];
}

/** Decodes the town's images ahead, at the side of the tier (`low`), into the kept images; `decode` is the textures' own (a test hands one). */
export function decodeTownAhead(low: boolean, decode: typeof decodeLayers = decodeLayers): void {
  const size = townTextureSize(low);
  decodeImagesAhead(size, async (signal) => {
    awayMark("imagesAheadBegun");
    let decoded = 0;
    try {
      const { color, data } = await decode(townFiles(low), signal, () => {
        if (++decoded === 1) awayMark("imagesAheadFirst");
      });
      awayMark("imagesAheadIn");
      return { size, color, data, ahead: true as const };
    } catch (error) {
      // Stopped (a road away), or an image that would not come: the renderer decodes its own, as it did before.
      if (!signal.aborted) awayMark("imagesAheadFailed");
      throw error;
    }
  });
}

/**
 * The page's rule, once the tier is known (`low`): the images are decoded ahead, at the tier's size, where they are `wanted` (the launch is the
 * cold open's, played alone) and the keep is in force here (`keepsHere`: on the low tier and a finger too, but for the address's `keep=0` and a
 * browser that says less than 4 GiB). Whether they are.
 */
export function townAheadWhere(low: boolean, wanted: boolean, env: KeepEnv = pageKeepEnv()): boolean {
  if (!wanted || !keepsHere(low, env)) return false;
  decodeTownAhead(low);
  return true;
}
