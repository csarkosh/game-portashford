export type Point = { x: number; z: number };
export const phoneRingSeconds = 2;
export const phonePower = { x: 0.19, z: -0.28, height: 1.12 };
export const tower = { x: 0, z: 0, name: "Bell tower" };
export const start = { x: 0, z: -19 };
// Where the encounter previews stand: on the same line from the tower, far enough out that every formation they raise falls beyond church ground.
export const previewStart = { x: 0, z: -42 };
// The pursuit preview sends its first Sexton 21 m behind the player, which must stay inside the forest, so it stands nearer in.
export const pursuitStart = { x: 0, z: -35 };
export const stations = [
  { x: 32, z: -7, name: "Old mill" },
  { x: -3, z: 40, name: "Churchyard" },
  { x: -36, z: -8, name: "Stone well" },
];
export const churchGround = 12;
export const onChurchGround = (p: Point) => distance(p, tower) < churchGround;
export const radius = 55;
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
export function smooth(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export function seedStream(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
}
export function grade(x: number, z: number) {
  for (const p of stations) {
    const r = Math.max(Math.abs(x - p.x), Math.abs(z - p.z));
    if (r < 10) return ground(p.x, p.z) + (ground(x, z) - ground(p.x, p.z)) * smooth(6.7, 10, r);
  }
  return ground(x, z);
}
function ground(x: number, z: number) {
  const r = Math.hypot(x, z);
  return (
    smooth(5, 23, r) *
      (0.88 * Math.sin(0.116 * x + 0.082 * z) + 0.68 * Math.sin(0.162 * z) + 0.41 * Math.cos(x * 0.22 - z * 0.13)) +
    smooth(radius - 1, radius + 9, r) * (6 + 1.35 * Math.sin(0.65 * x + 0.38 * z))
  );
}
// Worn trails connect the church to each search post. The forest between them is walkable.
const paths = [
  [start, tower],
  ...stations.flatMap((p, i) => [
    [p, tower],
    [p, stations[(i + 1) % 3]!],
  ]),
  [start, stations[0]!],
  [start, stations[2]!],
] as [Point, Point][];
export function pathDistance(x: number, z: number) {
  let closest = Infinity;
  for (const [a, b] of paths) {
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const f = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    const bend = Math.sin(f * Math.PI * 2) * Math.sin(f * Math.PI) * 1.45;
    closest = Math.min(closest, Math.hypot(x - a.x - dx * f + (bend * dz) / 45, z - a.z - dz * f - (bend * dx) / 45));
  }
  return closest;
}
export type Solid = Point & { r: number };
function grove() {
  const rng = seedStream(9183),
    trees: Solid[] = [];
  for (let i = 0; i < 1800; i++) {
    const x = (rng() - 0.5) * 152,
      z = (rng() - 0.5) * 152,
      r = 0.18 + 0.32 * rng(),
      d = Math.hypot(x, z);
    if (d > 77 || d < 8 || pathDistance(x, z) < 2.55 || stations.some((s) => distance({ x, z }, s) < 5)) continue;
    if (d < radius && trees.some((t) => distance({ x, z }, t) < 3.25)) continue;
    trees.push({ x, z, r });
  }
  return trees;
}
export const trees = grove().filter((t) => stations.every((p) => Math.max(Math.abs(t.x - p.x), Math.abs(t.z - p.z)) > 8.8));
export const obstacles: Solid[] = [
  ...trees.filter((a) => Math.hypot(a.x, a.z) < radius + 1),
  ...stations.map((a) => ({ ...a, r: 0.33 })),
  ...[-1, 1].flatMap((s) => [-1, 1].map((k) => ({ x: 2.24 * s, z: k * 1.86, r: 0.42 }))),
  { ...tower, r: 0.43 },
  ...stations.flatMap((_, i) => [-1, 1].map((s) => ({ ...sitePoint(i, 3.65 * s, i === 1 ? 3.6 : 0.45), r: 0.47 }))),
  ...[-1, 1].map((s) => ({ ...sitePoint(0, s * 1.93, -2.19), r: 0.53 })),
  { x: -39, z: -8, r: 1.38 },
  { x: 35, z: -7, r: 1.32 },
  ...Array.from({ length: 9 }, (_, i) => ({ x: 37.35, z: -4.6 - i * 0.6, r: 0.29 })),
  ...[-1, 1].flatMap((s) =>
    Array.from({ length: 11 }, (_, i) => ({ x: -3 + s * (2.74 + i * 0.57), z: 41.5, r: i === 0 ? 0.39 : 0.16 })),
  ),
];

// Each station faces its approach. u is across the yard, v is away
// from the tower. Walls, interactive props and navigation share this frame.
export function sitePoint(i: number, u: number, v: number) {
  const p = stations[i]!;
  return { x: p.x + (i === 0 ? v : i === 1 ? u : -v), z: p.z + (i === 0 ? -u : i === 1 ? v : u) };
}
export function localPoint(i: number, p: Point) {
  const x = p.x - stations[i]!.x,
    z = p.z - stations[i]!.z;
  return { u: i === 0 ? -z : i === 1 ? x : z, v: i === 0 ? x : i === 1 ? z : -x };
}
