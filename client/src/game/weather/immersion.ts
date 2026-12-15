// Read the retained CPU copy of the cloud map once per view. These are the
// same two wind-carried noise channels and terrain heights as marine.wgsl.
// No GPU readback, extra texture or per-pixel lookups for the eye.
type Point = { x: number; y: number; z: number };
type Ground = { centreX: number; centreZ: number; base: number; range: number };

function smooth(from: number, to: number, value: number) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

// Linear sampling with repeat addressing at texel centres, including west
// of the origin. The terrain reads stay in the centre of the ground map.
function sample(map: Uint8Array, size: number, u: number, v: number, channel: number) {
  const x = (u - Math.floor(u)) * size - 0.5;
  const y = (v - Math.floor(v)) * size - 0.5;
  const i = Math.floor(x), j = Math.floor(y);
  const x0 = ((i + size) % size) * 4 + channel, x1 = ((i + 1) % size) * 4 + channel;
  const y0 = ((j + size) % size) * size * 4, y1 = ((j + 1) % size) * size * 4;
  const a = map[y0 + x0]! * (1 - (x - i)) + map[y0 + x1]! * (x - i);
  const b = map[y1 + x0]! * (1 - (x - i)) + map[y1 + x1]! * (x - i);
  return (a + (b - a) * (y - j)) / 255;
}

function density(map: Uint8Array, size: number, ground: Ground | null, span: number, floor: number,
  p: Point, dx: number, dz: number) {
  const x = p.x - dx * 0.26, z = p.z - dz * 0.26;
  const u = (x + p.y * 1.30) * 0.014, v = (z - p.y * 0.64) * 0.014;
  const roll = sample(map, size, u, v, 0);
  const wisps = sample(map, size, (x - p.y * 0.76) * 0.039 + roll * 0.21,
    (z - p.y * 1.4) * 0.039 + sample(map, size, u, v, 1) * 0.21, 1);
  const elevation = ground ? ground.base + ground.range * sample(map, size,
    (p.x - ground.centreX) / span + 0.5, (p.z - ground.centreZ) / span + 0.5, 2) : floor;
  const folds = smooth(0.31, 0.71, 0.67 * roll + 0.33 * wisps);
  const top = 0.62 + 5.6 * folds + 1.75 * wisps;
  const low = 1 - smooth(top * 0.31, top + 0.8, p.y - elevation);
  return low * (0.003 + 0.066 * folds * folds);
}

export function immersion(map: Uint8Array, size: number, ground: Ground | null, span: number,
  eye: Point, subject: Point | null, dx: number, dz: number, previous: number | undefined, dt: number) {
  // Low skips the terrain upload. The player's centre is just above the road.
  const floor = (subject?.y ?? eye.y - 0.7) - 0.9;
  let target = density(map, size, ground, span, floor, eye, dx, dz);
  if (subject) {
    // In chase view the lens is several metres behind and above the car.
    // Carry some of the mist enveloping the seat into that elevated shot.
    const d2 = (eye.x - subject.x) ** 2 + (eye.z - subject.z) ** 2;
    if (d2 > 1 && d2 < 256) {
      const blend = smooth(1, 16, d2) * (1 - smooth(144, 256, d2));
      const seat = density(map, size, ground, span, floor, subject, dx, dz);
      target += Math.max(0, 0.75 * seat - target) * blend;
    }
  }
  // A short, frame-rate independent response hides head bob and seat changes.
  return previous === undefined ? target : target + (previous - target) * Math.exp(-dt / 0.19);
}
