/** Oriented rectangles in the world, for the tests: corners, the gap between two, and a point's gap to one. */
export type Rect = { cx: number; cz: number; ux: number; uz: number; hu: number; hv: number };

export function corners(r: Rect): [number, number][] {
  const out: [number, number][] = [];
  for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) out.push([r.cx + su * r.hu * r.ux + sv * r.hv * r.uz, r.cz + su * r.hu * r.uz - sv * r.hv * r.ux]);
  return out;
}

function segGap(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const ex = bx - ax;
  const ez = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez)));
  return Math.hypot(px - (ax + t * ex), pz - (az + t * ez));
}

/** Whether a point is inside the rectangle. */
export function inside(r: Rect, x: number, z: number): boolean {
  const dx = x - r.cx;
  const dz = z - r.cz;
  return Math.abs(dx * r.ux + dz * r.uz) <= r.hu && Math.abs(dx * r.uz - dz * r.ux) <= r.hv;
}

/** The distance from a point to a rectangle (0 inside it). */
export function pointGap(r: Rect, x: number, z: number): number {
  if (inside(r, x, z)) return 0;
  const c = corners(r);
  let best = Infinity;
  for (let i = 0; i < 4; i++) {
    const a = c[i] as [number, number];
    const b = c[(i + 1) % 4] as [number, number];
    best = Math.min(best, segGap(x, z, a[0], a[1], b[0], b[1]));
  }
  return best;
}

/** The distance between two rectangles (0 where they overlap). */
export function rectGap(p: Rect, q: Rect): number {
  let best = Infinity;
  for (const [x, z] of corners(p)) best = Math.min(best, pointGap(q, x, z));
  for (const [x, z] of corners(q)) best = Math.min(best, pointGap(p, x, z));
  return best;
}
