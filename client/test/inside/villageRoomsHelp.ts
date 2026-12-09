/** Shared by the village rooms' tests: the bars and cafes of the villages of seed 20261121 (and 1 and 7), valleys and highway windows -6 to 6, each with its room id. */
import "../../src/terrain.js";
import { villagePlaceOf } from "../../src/sim/inside/villageRooms.js";
import { B_ID, B_KIND, BUILDING_STRIDE, KIND_BAR, KIND_CAFE, KIND_STORE, type Village } from "../../src/sim/villages/record.js";
import { census as valleyCensus } from "../villages/census.js";
import { SEEDS, WINDOWS, village } from "../villages/highwayCensus.js";

export type Shop = { seed: number; v: Village; index: number; kind: number; place: number; label: string };

/** Every bar and cafe of every village of the census seeds, in a stable order. */
export function shops(only: readonly number[] = SEEDS): Shop[] {
  return shopsOf(only, [KIND_BAR, KIND_CAFE]);
}

/** Every general store of every village of the census seeds, in a stable order. */
export function stores(only: readonly number[] = SEEDS): Shop[] {
  return shopsOf(only, [KIND_STORE]);
}

function shopsOf(only: readonly number[], kinds: readonly number[]): Shop[] {
  const out: Shop[] = [];
  const add = (seed: number, v: Village | null, label: string): void => {
    if (v === null) return;
    for (let i = 0; i < v.buildingCount; i++) {
      const o = i * BUILDING_STRIDE;
      const kind = v.buildings[o + B_KIND] as number;
      if (kinds.includes(kind)) out.push({ seed, v, index: i, kind, place: villagePlaceOf(v.buildings[o + B_ID] as number), label: `${seed} ${label} #${i}` });
    }
  };
  for (const seed of only) {
    valleyCensus(seed).forEach((v, n) => add(seed, v, `valley ${n - 6}`));
    for (const w of WINDOWS) add(seed, village(seed, w), `window ${w}`);
  }
  return out;
}
