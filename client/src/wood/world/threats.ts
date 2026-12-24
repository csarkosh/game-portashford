/** Scale from the original population, rounding only the final count. */
export const huntScale = (repairs: number) => 1.5 ** Math.min(3, Math.max(0, repairs));
export const sextonCount = (repairs: number) => Math.round(3 * huntScale(repairs));
export const shadowCount = (repairs: number) => Math.round(128 * huntScale(repairs));
export const frontShare = (repairs: number) => 0.12 + 0.06 * repairs;
