/** Scale from the original population, rounding only the final count. */
const scales = [1, 1.5, 2.25, 3.375] as const;
export const huntScale = (repairs: number) => scales[Math.min(3, Math.max(0, Math.floor(repairs)))]!;
export const sextonCount = (repairs: number) => Math.round(3 * huntScale(repairs));
export const shadowCount = (repairs: number) => Math.round(128 * huntScale(repairs));
export const frontShare = (repairs: number) => 0.12 + 0.06 * repairs;
