// Distance and obstruction for both the mine and its settings audio test.
export function directLevel(metres: number, screened: boolean): number {
  return (screened ? .43 : 1) / (1 + .18 * Math.max(0, metres - 1));
}

export function cutoff(metres: number, screened: boolean): number {
  return (screened ? 1850 : 16400) / (1 + .086 * metres);
}
