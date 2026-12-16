/**
 * The recorded files of a mine's air, found by name: the lamps' electrical hum and a cave drip recording. Each is the hashed address the build gives it, or absent where
 * the file is not in the build; a loop whose file is absent does not exist (`mineAir.ts`).
 */
const FILES = import.meta.glob(["../../../../assets/audio/mine.hum.mp3", "../../../../assets/audio/mine.drips.mp3"], { query: "?url", import: "default", eager: true }) as Record<string, string>;

/** The address of the file ending `/name`, or undefined. */
function urlOf(name: string): string | undefined {
  for (const key of Object.keys(FILES)) if (key.endsWith(`/${name}`)) return FILES[key];
  return undefined;
}

export type MineAirUrls = { readonly hum?: string; readonly drips?: string; readonly air?: string };

const hum = urlOf("mine.hum.mp3");
const drips = urlOf("mine.drips.mp3");

/** Leave the third loop empty. Sparse seep and stone echoes in the mine
 * score give the space depth without a continuous blast of tunnel wind. */
export const MINE_AIR_URLS: MineAirUrls = {
  ...(hum === undefined ? {} : { hum }),
  ...(drips === undefined ? {} : { drips }),
};
