/** An 8-bit sRGB hex colour as linear light (the way the live game's three.js read it): the one helper the episode's colours go through. Pure. */
export function linearOf(hex: number): [number, number, number] {
  const c = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return [c(((hex >> 16) & 255) / 255), c(((hex >> 8) & 255) / 255), c((hex & 255) / 255)];
}
