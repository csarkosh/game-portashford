/**
 * The mist shader's body with the values of `night.ts` (`MIST`) written into it. Pure (no engine), so a test can call it on the file's text and check that every
 * placeholder was filled with a finite number.
 */
import { MIST } from "./night.js";

export function mistCode(body: string): string {
  return body
    .replaceAll("__REACH_FROM__", (MIST.reach * MIST.reachFrom).toFixed(1))
    .replaceAll("__BANK_FADE__", MIST.bank.floorFade.toFixed(3))
    .replaceAll("__BANK_FROM__", MIST.bank.from.toFixed(2))
    .replaceAll("__BANK_TO__", MIST.bank.to.toFixed(2))
    .replaceAll("__NEAR_FROM__", MIST.near.from.toFixed(2))
    .replaceAll("__NEAR__", MIST.near.to.toFixed(2))
    .replaceAll("__ACROSS__", MIST.shape.across.toFixed(3))
    .replaceAll("__FLOOR_FADE__", MIST.shape.floorFade.toFixed(3))
    .replaceAll("__TOP_FROM__", MIST.shape.topFrom.toFixed(3))
    .replaceAll("__GRAIN_FROM__", MIST.shape.grainFrom.toFixed(3))
    .replaceAll("__GRAIN_TO__", MIST.shape.grainTo.toFixed(3))
    .replaceAll("__REACH__", MIST.reach.toFixed(1))
    .replaceAll("__OPACITY__", MIST.opacity.toFixed(3));
}
