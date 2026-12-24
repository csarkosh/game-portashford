/**
 * The kerosene lantern's cage, one shape for the church's gate pillars and the phone line's poles (the live game's lamp post, survey CS A4): two iron plates 0.31 by 0.052 by 0.31, 0.33 apart,
 * and two rods 0.018 thick at 0.118 either side of the ember, which sits 0.16 above the lower plate's centre. Pure geometry; the lens and the halo are drawn from `lamps.ts`' frame.
 */
import type { Vec3 } from "../town/meshBuilder.js";
import type { Joinery } from "./joinery.js";

/** The cage's plates: their side, thickness and the gap between their centres. */
export const PLATE = { across: 0.31, thick: 0.052, gap: 0.33 } as const;
/** The ember's height above the lower plate's lower face (the plate rests on its post). */
export const EMBER_RISE = PLATE.thick / 2 + 0.16;
/** The cage's two rods: 0.018 thick, at 0.118 either side of the ember. */
export const CAGE_ROD = { r: 0.018, at: 0.118 } as const;
/** A pole's lantern: it hangs `reach` from the pole's axis toward the path, its ember `y` above the ground, from an iron arm at `armY` that reaches the cage's upper plate. */
export const POLE_LANTERN = { reach: 0.42, y: 3.0, armY: 3.25, arm: 0.025 } as const;

/**
 * The cage round an ember at `ember` (a world point), its plates square to `t` and `n` (unit, horizontal). The same plates and rods as ever were drawn for the gates: the lower plate stands
 * `EMBER_RISE - PLATE.thick / 2` under the ember's centre.
 */
export function lanternCage(f: Joinery, ember: Vec3, t: Vec3, n: Vec3, gain?: number): void {
  const o = gain === undefined ? undefined : { gain };
  const UP: Vec3 = [0, 1, 0];
  const low = ember[1] - EMBER_RISE + PLATE.thick / 2;
  for (const y of [low, low + PLATE.gap]) f.box("iron", [ember[0], y, ember[2]], [t, UP, n], [PLATE.across, PLATE.thick, PLATE.across], o);
  for (const s of [-1, 1]) {
    const at: Vec3 = [ember[0] + t[0] * s * CAGE_ROD.at, 0, ember[2] + t[2] * s * CAGE_ROD.at];
    f.rod("iron", [at[0], low, at[2]], [at[0], low + PLATE.gap, at[2]], CAGE_ROD.r, CAGE_ROD.r, 6, o);
  }
}
