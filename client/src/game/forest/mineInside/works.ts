import { POOL_SIZE, POOL_DEPTH, BANK, coverage, INLET, LANDING, LANDING_DEPTH, PUMP, shore, SILL, SPUR, SPUR_DEPTH } from "./water.js";
import { MeshBuilder, SURFACE_FLOATS, withRetro, type MeshArrays, type Rgb, type Vec3 } from "../../town/meshBuilder.js";
import { face, h01, obox, pole, surf, type Ctx } from "./dress.js";
import { GEAR_BACK, GEAR_SIDE, SOCKET, SHAFT, RISE } from "./race.js";
import { grade, type Descent } from "../../../sim/forest/descent.js";

const rust: Rgb = [0.22, 0.105, 0.053],
  iron: Rgb = [0.115, 0.122, 0.115],
  brass: Rgb = [0.62, 0.39, 0.13],
  timber: Rgb = [0.21, 0.145, 0.088];
const worn = { wear: 0.51, wearKind: "grime" } as const;
function rod(c: Ctx, a: Vec3, b: Vec3, r = 0.055, color = rust, n = 7): void {
  pole(c, a, b, r, n, "metal_aged", color, worn);
}
function box(c: Ctx, s: number, d: number, w: number, l: number, y: number, h: number, color = iron): void {
  obox(c, s, d, 1, 0, w / 2, l / 2, y, y + h, color === timber ? "planks_weathered" : "rust", color, worn);
}
function wheel(c: Ctx, x: number, d: number, y: number, r: number): void {
  let a: Vec3 = [x, y + r, d];
  for (let i = 1; i <= 16; i++) {
    const u = (i * Math.PI) / 8;
    const b: Vec3 = [x, y + r * Math.cos(u), d + r * Math.sin(u)];
    rod(c, a, b, 0.033, brass);
    if (i % 4 === 0) rod(c, [x, y, d], b, 0.025, iron);
    a = b;
  }
}
// Retro is unused below ground. Its packed share identifies surfaces of water
// for the cave shader without changing the town's vertex format.
function pool(c: Ctx, x: number, z: number, w: number, l: number, y: number): void {
  // The shaft stays full width. Shallow water tapers into the gravel.
  if (y > 0) {
    const origin = c.p(x, 0, z);
    const along = c.v(1, 0, 0), across = c.v(0, 0, 1);
    // Interpolate the wet margin in the spare underground sky channel.
    // Zero is deep water, including the existing shaft and lake meshes.
    const skin = {
      ...surf(c, "gravel", [.22, .205, .18], [1, 0, 0], [0, 0, 1]),
      shade: {
        cuts: [],
        at(p: Vec3): [number, number] {
          const dx = p[0] - origin[0], dz = p[2] - origin[2];
          const u = (dx * along[0] + dz * along[2]) / w;
          const v = (dx * across[0] + dz * across[2]) / l;
          return [coverage(u, v, x, z) - 1, 0];
        },
      },
    };
    const rim = (i: number, outer: boolean): Vec3 => {
      const a = i * Math.PI / 128;
      const r = shore(a,x,z) * (outer ? 1 : 1-BANK);
      return [x+Math.cos(a)*w*r, outer ? .003 : y, z+Math.sin(a)*l*r];
    };
    withRetro(1, () => {
      let prev = rim(0,false), edge = rim(0,true);
      for (let i = 1; i <= 256; i++) {
        const next = rim(i % 256,false), end = rim(i % 256,true);
        face(c, [[x,y,z], prev, next], [0,1,0], skin);
        face(c, [prev, edge, end, next], [0,1,0], skin);
        prev = next;
        edge = end;
      }
    });
    return;
  }
  withRetro(1, () =>
    face(
      c,
      [
        [x - w, y, z - l],
        [x + w, y, z - l],
        [x + w, y, z + l],
        [x - w, y, z + l],
      ],
      [0, 1, 0],
      surf(c, "metal_aged", [0.04, 0.07, 0.08], [1, 0, 0], [0, 0, 1]),
    ),
  );
}
function machine(c: Ctx, i: number, x: number, d: number, u: number): void {
  box(c, x, d, 1.62, 2.18, 0, 0.2);
  // Run supplies back along the wall and up into the overhead supports.
  // Paired flanges, straps and unions catch the low light at each joint.
  for (const k of [-1, 1]) {
    const s = x + u * 0.98,
      z = d + k * 1.41;
    rod(c, [s, 0.04, z], [s, 4.9, z], 0.089, iron, 10);
    for (const h of [0.42, 1.75, 3.05, 4.22]) {
      rod(c, [s, h, z], [s, h + 0.089, z], 0.127, rust, 10);
      rod(c, [s, h + 0.04, z], [s + u * 0.94, h + 0.04, z], 0.039);
    }
    rod(c, [s, 3.14, z], [s, 3.14, d + k * 4.7], 0.088, iron, 10);
    rod(c, [s, 3.14, z], [s - u * 2.43, 3.14, z], 0.076, iron);
    rod(c, [s - u * 2.43, 3.14, z], [s - u * 2.43, 5.97, z], 0.069);
  }
  if (i === 0) {
    // Drum with overlapping turns of cable, iron flanges and a brake lever.
    for (const k of [-1, 1]) {
      box(c, x, d + k * 0.76, 1.25, 0.16, 0.2, 0.82, rust);
      rod(c, [x, 1, d + k * 0.59], [x, 1, d + k * 0.69], 0.66, iron, 16);
    }
    rod(c, [x, 1, d - 0.59], [x, 1, d + 0.59], 0.48, rust, 16);
    for (let k = -7; k <= 7; k++) rod(c, [x, 1, d + k * 0.076], [x, 1, d + k * 0.076 + 0.052], 0.506, iron, 14);
    rod(c, [x - u * 0.65, 0.25, d + 0.86], [x - u * 0.94, 1.56, d + 0.48], 0.046);
    rod(c, [x - u * 0.94, 1.56, d + 0.48], [x - u * 0.94, 1.82, d + 0.405], 0.073, brass);
    rod(c, [x, 1.46, d], [x, 4.8, d - 2], 0.036, iron);
  } else if (i === 1) {
    for (const k of [-1, 1]) {
      const z = d + k * 0.53;
      rod(c, [x, 0.17, z], [x, 1.68, z], 0.42, iron, 16);
      for (const y of [0.31, 1.49]) rod(c, [x, y, z], [x, y + 0.09, z], 0.47, rust, 16);
      rod(c, [x, 1.65, z], [x, 2.24, z], 0.16);
      rod(c, [x, 2.2, z], [x + u * 1.9, 2.2, z], 0.16);
      rod(c, [x, 1, z], [x - u * 0.81, 1, z], 0.13);
      wheel(c, x - u * 0.85, z, 1, 0.36);
      for (let j = 0; j < 10; j++) {
        const angle = (j * Math.PI) / 5;
        const sx = x + 0.38 * Math.cos(angle),
          sz = z + 0.38 * Math.sin(angle);
        rod(c, [sx, 1.56, sz], [sx, 1.64, sz], 0.036, iron, 6);
      }
      rod(c, [x, 1.36, z], [x, 0.31, d + k * 1.38], 0.095, rust);
      rod(c, [x, 0.31, d + k * 1.38], [x, 0.31, d + k * 4.8], 0.098, iron);
      for (const v of [1.57, 2.36, 3.15, 3.94]) rod(c, [x, 0.31, d + k * v], [x, 0.31, d + k * (v + 0.07)], 0.131, rust);
    }
  } else if (i === 2) {
    box(c, x, d, 1.3, 2, 0.2, 2.1, [0.11, 0.16, 0.135]);
    for (let j = -2; j <= 2; j++) {
      const z = d + j * 0.35;
      box(c, x - u * 0.69, z, 0.12, 0.27, 0.5, 1.55, iron);
      for (const y of [0.74, 1.67]) rod(c, [x - u * 0.74, y, z], [x - u * 0.89, y, z], 0.077, brass);
      rod(c, [x - u * 0.88, 0.74, z], [x - u * 0.97, 1.44, z], 0.045);
      rod(c, [x, 2, z], [x + u * 0.85, 5.25, z], 0.048, iron);
    }
  } else {
    for (const k of [-1, 1]) {
      for (const t of [-1, 1]) box(c, x + k * 0.79, d + t * 1.43, 0.13, 0.13, 0, 5.8, rust);
      rod(c, [x, 2.65, d + k * 0.77], [x, 5.87, d + k * 0.77], 0.046);
      for (let j = -4; j <= 4; j++) box(c, x + j * 0.18, d + k * 1.44, 0.038, 0.042, 0.19, 2.46);
    }
    for (const k of [-1, 1]) {
      rod(c, [x - u * 0.71, 0.26, d + k * 1.4], [x + u * 0.73, 2.57, d + k * 1.4], 0.058, iron);
      rod(c, [x - u * 0.74, 1.08, d + k * 1.37], [x + u * 0.74, 1.08, d + k * 1.37], 0.056);
      rod(c, [x + u * 0.72, 0.24, d + k * 1.38], [x + u * 0.72, 2.58, d - k * 1.38], 0.057, rust);
      box(c, x - u * 0.65, d + k * 1.38, 0.14, 0.21, 0.3, 0.34, iron);
    }
    for (let j = -3; j <= 3; j++) box(c, x + u * 0.72, d + j * 0.34, 0.06, 0.31, 0.27, 0.58, timber);
    box(c, x, d, 1.7, 3, 2.61, 0.18, rust);
    for (let j = -7; j <= 7; j++) box(c, x + u * 0.8, d + j * 0.18, 0.04, 0.04, 0.2, 2.42);
    box(c, x, d, 1.6, 2.94, 0.04, 0.17, rust);
    box(c, x - u * 0.59, d, 0.34, 0.53, 0.2, 0.61, timber);
    box(c, x - u * 0.59, d, 0.39, 0.61, 0.79, 0.055, iron);
    rod(c, [x - u * 0.49, 0.82, d], [x - u * 0.49, 1.28, d], 0.041, iron);
    rod(c, [x - u * 0.49, 1.25, d], [x - u * 0.72, 1.25, d], 0.032, iron);
  }
}
// The winze in the former winding room cuts through a full storey. Ring
// beams, a broken ladder and two cables give the drop a readable scale.
function winze(c: Ctx, x: number, z: number): void {
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) rod(c, [x + a * 1.46, -11, z + b * 1.46], [x + a * 1.46, 1.1, z + b * 1.46], 0.084);
    for (let j = 0; j <= 10; j += 2) {
      box(c, x + a * 1.46, z, 0.16, 3.1, -j - 0.12, 0.26, timber);
      box(c, x, z + a * 1.46, 3.1, 0.16, -j - 0.12, 0.26, timber);
    }
    for (const h of [0.5, 1.03]) {
      rod(c, [x + a * 1.46, h, z - 1.46], [x + a * 1.46, h, z + 1.46], 0.035);
      rod(c, [x - 1.46, h, z + a * 1.46], [x + 1.46, h, z + a * 1.46], 0.035);
    }
    const x0 = x + a * 1.5,
      z0 = z + a * 1.5;
    face(
      c,
      [
        [x0, 0.06, z - 1.51],
        [x0, 0.06, z + 1.51],
        [x0, -11, z + 1.51],
        [x0, -11, z - 1.51],
      ],
      [-a, 0, 0],
      surf(c, c.rock, [0.13, 0.12, 0.12], [0, 0, 1], [0, 1, 0]),
    );
    face(
      c,
      [
        [x - 1.51, 0.06, z0],
        [x + 1.51, 0.06, z0],
        [x + 1.51, -11, z0],
        [x - 1.51, -11, z0],
      ],
      [0, 0, -a],
      surf(c, c.rock, [0.13, 0.12, 0.12], [1, 0, 0], [0, 1, 0]),
    );
    rod(c, [x + 0.31 * a, 0.16, z + 1.28], [x + 0.31 * a, -10, z + 1.28], 0.037, iron);
    rod(c, [x + 0.13 * a, -10, z], [x + 0.13 * a, 5.2, z], 0.019, iron);
  }
  for (let j = 1; j < 33; j++)
    if (j !== 6 && j !== 7) rod(c, [x - 0.31, -0.3 * j, z + 1.28], [x + 0.31, -0.3 * j, z + 1.28], 0.029);
  pool(c, x, z, 1.51, 1.51, -9.7);
}

// A single cast gear, built on the track's incline. The witness can
// recognise it by the empty shaft, spoke pattern and worn brass teeth.
function gear(c: Ctx, s: number, d: number): MeshArrays {
  const g = { ...c, b: new MeshBuilder(false) };
  for (let j = 0; j < 32; j++) {
    const a = (Math.PI * j) / 16,
      b = a + Math.PI / 16;
    const point = (angle: number, radius: number): Vec3 => [s, 0.84 + radius * Math.sin(angle), d + radius * Math.cos(angle)];
    rod(g, point(a, 0.29), point(b, 0.29), 0.041, brass);
    rod(g, point(a, 0.088), point(b, 0.088), 0.032, brass);
    if (!(j % 2)) rod(g, point(a, 0.31), point(a, 0.386), 0.037, brass, 5);
    if (!(j % 4)) rod(g, point(a, 0.1), point(a, 0.28), 0.032, brass, 6);
  }
  const mesh = g.b.take();
  for (let i = 9; i < mesh.surface.length; i += SURFACE_FLOATS) mesh.surface[i] = 12;
  return mesh;
}

// The ride has its own short set below the lowest gallery. The eye and
// cage travel together. Shaft lining, headframe and cables stay still.
function ride(c: Ctx, x: number, z: number, moving: MeshArrays[]): void {
  // The headframe extends past the last graded cell. Use one elevation
  // for the whole lift so the outer vertices cannot jump to surface level.
  const origin = c.p(x, 0, z);
  const p = (s: number, y: number, d: number): Vec3 => {
    const v = c.v(s - x, y, d - z);
    return [origin[0] + v[0], origin[1] + y, origin[2] + v[2]];
  };
  const shaft = { ...c, p, b: new MeshBuilder(false) };
  const cage = { ...c, p, b: new MeshBuilder(false) };
  const top = SHAFT + RISE;
  for (const sign of [-1, 1]) {
    box(shaft, x + sign * 1.63, z, 0.19, 4, SHAFT - 1, RISE + 0.25, timber);
    box(shaft, x, z + sign * 2, 3.4, 0.19, SHAFT - 1, RISE + 0.25, timber);
    for (const k of [-1, 1]) {
      const a = x + sign * 1.34,
        b = z + k * 1.72;
      box(shaft, a, b, 0.18, 0.18, SHAFT, RISE + 6.5);
      rod(shaft, [a, top, b], [x + sign * 3.8, top + 5.9, b], 0.12, rust);
      rod(shaft, [x + sign * 1.16, SHAFT, z + k * 1.32], [x + sign * 1.16, top + 6.65, z + k * 1.32], 0.039, iron);
      box(cage, x + sign * 0.79, z + k * 1.43, 0.13, 0.13, SHAFT, 2.8, rust);
    }
    for (let i = 0; i < 14; i++) {
      const y = SHAFT + i * 2.68;
      box(shaft, x + sign * 1.47, z, 0.16, 3.82, y, 0.17, rust);
      box(shaft, x, z + sign * 1.82, 2.94, 0.16, y, 0.17, rust);
      rod(shaft, [x + sign * 1.48, y, z - 1.65], [x + sign * 1.48, y + 2.67, z + 1.65], 0.063, iron);
      for (const k of [-1, 1]) box(shaft, x + sign * 1.36, z + k * 1.14, 0.14, 0.27, y - 0.1, 0.35);
    }
    for (const h of [0.15, 1.06, 2.58]) {
      box(cage, x + sign * 0.79, z, 0.072, 2.95, SHAFT + h, 0.073);
      box(cage, x, z + sign * 1.43, 1.6, 0.072, SHAFT + h, 0.073);
    }
    for (let i = -4; i <= 4; i++) box(cage, x + i * 0.17, z + sign * 1.43, 0.034, 0.034, SHAFT + 0.2, 2.39);
    for (let j = -2; j <= 2; j++) box(cage, x + sign * 0.8, z + j * 0.53, 0.024, 0.027, SHAFT + 0.22, 2.39);
    box(shaft, x, z + sign * 1.72, 6.4, 0.19, top + 5.85, 0.33, rust);
    // The safety rail wraps the shaft lip below the treeline.
    box(shaft,x+sign*4.8,z,.14,10,top+.94,.12,timber);
    for (let j = -2; j <= 2; j++) box(shaft,x+sign*4.8,z+j*2.44,.14,.14,top-1,2.15,timber);
    box(shaft,x+sign*3.37,z,3.4,10,top-.16,.16,timber);

  }
  box(cage, x, z, 1.72, 2.98, SHAFT, 0.19, rust);
  for (let i = -3; i <= 3; i++) box(cage, x, z + i * 0.45, 1.71, 0.054, SHAFT + 2.64, 0.054);
  box(shaft, x, z, 3.4, 4, SHAFT - 0.8, 0.12);
  for (let i = -1; i <= 1; i++) rod(shaft, [x, top + 6, z + i * 0.47], [x, top + 6, z + i * 0.47 + 0.19], 0.49, rust, 16);
  // A distant overcast sky around the open headframe.
  const sky = { ...c, p, b: new MeshBuilder(false) };
  for (const k of [-1, 1]) {
    box(sky, x + 8 * k, z, 0.2, 16, top - 3, 14);
    box(sky, x, z + 8 * k, 16, 0.2, top - 3, 14);
  }
  // The ordinary prop box omits its underside. The player looks directly
  // at that face on the way up, so cap the sky with a downward-facing quad.
  face(sky, [
    [x - 8, top + 10, z - 8], [x + 8, top + 10, z - 8],
    [x + 8, top + 10, z + 8], [x - 8, top + 10, z + 8],
  ], [0, -1, 0], surf(sky, "rust", iron, [1, 0, 0], [0, 0, 1]));
  const panel = sky.b.take();
  for (let i = 9; i < panel.surface.length; i += SURFACE_FLOATS) panel.surface[i] = 12;
  moving.push(shaft.b.take(), cage.b.take(), panel);
}

export function works(c: Ctx, work: Descent): MeshArrays[] {
  const moving: MeshArrays[] = [];
  for (const v of work.vaults) {
    const h = v.hunt;
    if (!h) continue;
    if (h.theme==="split") winze(c,v.s,v.d);
    for (const p of h.water) pool(c,p.s,p.d,POOL_SIZE,POOL_SIZE,POOL_DEPTH);
    // Slats sit just above the water and use the same footprint as the dry strip.
    for (let j=-6;j<=6;j++) box(c,h.bridge.s+j*.258,h.bridge.d,.246,1.12,.045,.075,timber);
    for (const sign of [-1,1]) box(c,h.bridge.s,h.bridge.d+sign*.46,3.52,.11,-.04,.13,timber);
    for (const p of h.chains) {
      // A broken overhead hoist. Loose chains stop above a prone player's head.
      const z=p.d+.28;
      box(c,p.s,z,.28,2.1,3.7,.17);
      for (const sign of [-1,1]) rod(c,[p.s,3.87,z+sign*.92],[p.s,c.roofAt(p.s,z+sign*.92),z+sign*.92],.024);
      wheel(c,p.s,z,3.51,.26);
      for (let j=-1;j<=1;j++) {
        const d=z+j*.54;
        rod(c,[p.s,3.72,d],[p.s,.91+.19*j,d],.017,iron,5);
        for(let k=0;k<15-j;k++) {
          const y=3.6-.18*k;
          rod(c,[p.s-.023,y,d-.028],[p.s+.023,y-.085,d+.028],.034,k%3 ? rust : brass,4);
        }
      }
    }
    const q=h.vent;
    rod(c,[q.s-.81,-.07,q.d+.62],[q.s-.81,.34,q.d+.62],.14);
    rod(c,[q.s-.81,.34,q.d+.62],[q.s-.35,.34,q.d+.62],.13);
    rod(c,[q.s-.46,.34,q.d+.62],[q.s-.39,.34,q.d+.62],.19,brass);
    wheel(c,q.s-.81,q.d+.62,.63,.19);
  }
  for (let i = 0; i < 4; i++) {
    const q = work.landings[i]!,
      b = work.spurs[i]!;
    machine(c, i, q.s + q.dir * 2.7, q.d, q.dir);
    // Gallery roof trusses, diagonal braces, hanging insulators and rivets.
    for (const a of [-1, 1]) {
      const x = q.s + a * 3.77;
      for (const k of [-1, 1]) {
        const z = q.d + k * 3.67;
        box(c, x, z, 0.33, 0.34, -0.04, 5.6, timber);
        box(c, x, z, 0.38, 0.39, 0.1, 0.39, rust);
        rod(c, [x, 2.9, z], [x - a * 1.9, 4.63, z], 0.11, iron);
        for (let j = 0; j < 4; j++) rod(c, [x, 0.17 + j * 0.082, z], [x - a * 0.22, 0.17 + j * 0.082, z], 0.026, brass, 5);
      }
      box(c, q.s, q.d + a * 3.67, 8, 0.34, 4.48, 0.36, timber);
    }
    // Side workings. A cable spool, drying rack, drill stand, then the
    // flooded catwalk. Each has a different silhouette at the junction.
    const x = b.s,
      z = b.d + b.dir * 2.55;
    if (i === 0) {
      winze(c, x, b.d);
      const ramp = work.floors[1]!;
      // Closely spaced timber footholds outside the rails on the steepest descent.
      for (let t = ramp.s0 + 0.17; t < ramp.s1; t += 0.36) box(c, t, q.d + 0.88, 0.324, 0.57, -0.025, 0.082, timber);
      for (const k of [-1, 1]) rod(c, [x + k * 0.7, 0.83, z], [x + k * 0.8, 0.83, z], 0.83, timber, 14);
      rod(c, [x - 0.7, 0.83, z], [x + 0.7, 0.83, z], 0.38, iron, 12);
    } else if (i === 1) {
      for (const k of [-1, 1]) box(c, x + k * 1.5, z, 0.14, 0.18, 0, 2.3, timber);
      rod(c, [x - 1.5, 2.1, z], [x + 1.5, 2.1, z]);
      for (let j = -6; j <= 6; j++)
        box(c, x + j * 0.063, z + 0.05 * Math.cos(j * 2), 0.064, 0.14, 0.66 + 0.1 * h01(c, j, 1), 1.4, [0.31, 0.235, 0.08]);
    } else if (i === 2) {
      box(c, x, z, 3, 1, 0, 0.83, timber);
      for (let k = -2; k <= 2; k++) rod(c, [x + k * 0.26, 0.83, z], [x + k * 0.23, 2.4 + h01(c, k, 1), z + 0.32], 0.075);
    } else {
      pool(c, x, b.d, SPUR, SPUR, SPUR_DEPTH);
      for (let j = -9; j <= 9; j++) box(c, x, b.d + j * 0.45, 1.8, 0.414, 0.02, 0.12, timber);
      for (const a of [-1, 1]) {
        for (let j = -2; j <= 2; j++) rod(c, [x + a, 0.04, b.d + j * 1.8], [x + a, 1, b.d + j * 1.8]);
        rod(c, [x + a, 1, b.d - 3.7], [x + a, 1, b.d + 3.7], 0.04);
      }
    }
    if (i >= 2) pool(c, q.s, q.d, LANDING, LANDING, LANDING_DEPTH);
    if (i < 3) {
      const g = { ...c, b: new MeshBuilder(false) };
      for (const y of [0.28, 1.73]) box(g, q.s, q.d + 6, 3.15, 0.12, y, 0.12, rust);
      for (let k = -5; k <= 5; k++) box(g, q.s + k * 0.28, q.d + 6, 0.055, 0.08, 0.06, 1.98);
      moving.push(g.b.take());
    }
  }
  const water = { ...c, b: new MeshBuilder(false) };
  const pump = work.landings[1]!;
  // Carry the level surface back into the rising approach until it
  // intersects the gravel. The outgoing sheet runs down over the sill.
  const bed = surf(c, "gravel", [.22, .205, .18], [1, 0, 0], [0, 0, 1]);
  const strip = (left: number, right: number, from: number, to: number, fall = 0): void => {
    const point = (u: number, v: number, drop: number): Vec3 => {
      const s = pump.s + u, d = pump.d + v;
      return [s, pump.y + PUMP - grade(work, s, d) - drop, d];
    };
    face(water, [point(left,from,0), point(right,from,0), point(right,to,fall), point(left,to,fall)],
      [0,1,0], { ...bed, shade: { cuts: [], at: () => [-2,0] } });
  };
  withRetro(1, () => {
    // Extend under the irregular wall foot, including the cut-back
    // inside corners of the tunnel. Collision stays at the cell limit.
    const half = 5.16, throat = 2.16;
    strip(-half, half, -half, half);
    strip(-INLET, -half, -throat, throat);
    strip(-throat, throat, half, SILL - 1);
    strip(-throat, throat, SILL - 1, SILL, PUMP);
  });
  moving.push(water.b.take());
  const key = { ...c, b: new MeshBuilder(false) };
  const end = work.landings[3]!,
    x = end.s + end.dir * 2.03,
    z = end.d;
  // The narrow brass bow and two uneven wards are visible in silhouette.
  for (let j = 0; j < 20; j++) {
    const a = (j * Math.PI) / 10,
      b = ((j + 1) * Math.PI) / 10;
    rod(
      key,
      [x, 1.15 + 0.102 * Math.cos(a), z + 0.078 * Math.sin(a)],
      [x, 1.15 + 0.102 * Math.cos(b), z + 0.078 * Math.sin(b)],
      0.022,
      brass,
    );
  }
  rod(key, [x, 1.07, z], [x, 0.84, z], 0.027, brass);
  box(key, x, z + 0.04, 0.05, 0.11, 0.86, 0.04, brass);
  box(key, x, z + 0.03, 0.05, 0.075, 0.93, 0.025, brass);
  const clue = key.b.take();
  for (let i = 9; i < clue.surface.length; i += SURFACE_FLOATS) clue.surface[i] = 12;
  moving.push(clue);
  // The bare keyed spindle sits on the front edge of the waiting cage.
  rod(c, [end.s + SOCKET - 0.17, 1.18, z], [end.s + SOCKET + 0.23, 1.18, z], 0.051, iron, 10);
  rod(c, [end.s + SOCKET + 0.09, 1.18, z], [end.s + SOCKET + 0.17, 1.18, z], 0.175, rust, 12);
  box(c, end.s + SOCKET, z, 0.26, 0.035, 1.22, 0.032, brass);
  // Spare parts hang on a rail-side timber pin, off the running line.
  const rail = work.finale?.gear.s ?? end.s - GEAR_BACK,
    peg = work.finale?.gear.d ?? end.d + GEAR_SIDE;
  box(c, rail - 0.21, peg, 0.18, 0.18, -0.04, 1.32, timber);
  box(c, rail - 0.21, peg, 0.31, 0.38, 0.01, 0.13, rust);
  rod(c, [rail - 0.25, 0.84, peg], [rail + 0.09, 0.84, peg], 0.04, iron);
  moving.push(gear(c, rail, peg));
  ride(c, end.s + 2.7, end.d, moving);
  if(work.finale) windingHall(c,work.finale,moving);
  return moving;
}

// The four moving assemblies are built once in room coordinates. No
// per-frame rebuilding of rock, rails or water during the collapse.
function windingHall(c:Ctx,f:NonNullable<Descent["finale"]>,moving:MeshArrays[]) {
  const d=f.gate.d;
  for(const p of f.wet) pool(c,p.s,p.d,POOL_SIZE,POOL_SIZE,POOL_DEPTH);
  for(const p of f.pits) winze(c,p.s,p.d);
  for(const side of [-1,1]){
    c.footing?.rail([116.5,0,d+side*.5],[188,0,d+side*.5]);
    box(c,152.25,d+side*.5,71.5,.066,.028,.055);
    for(let i=0;i<19;i++) {
      const x=122+i*3.3;
      box(c,x,d+side*.5,.19,.15,.06,.03,rust);
    }
  }
  for(let i=0;i<73;i++) box(c,118+i*.94,d,.18,1.62,-.06,.094,timber);
  // Narrow plank runs and suspended hangers above the winzes.
  if(f.theme==="trestle" || f.theme==="foundry" || f.theme==="flood"){
    for(const p of f.routes[1]!){
      if(p.s===f.bridge?.s && p.d===f.bridge.d) continue;
      for(let j=-4;j<=4;j++) box(c,p.s+j*.32,p.d,.30,1.58,.009,.067+.025*h01(c,j,p.s),timber);
      for(const side of [-1,1]) {
        box(c,p.s,p.d+side*.61,3,.14,-.03,.09);
        if(f.theme==="trestle" && p.s%6<3) rod(c,[p.s,.08,p.d+side*.84],[p.s,7,p.d+side*1.17],.021);
      }
    }
  }
  for (const p of f.lamps) {
    if(p.d===d) continue;
    if(f.theme==="flood"){
      const z=p.d+1.22;
      rod(c,[p.s-1.44,.32,z],[p.s+1.44,.32,z],.19);
      rod(c,[p.s-1.32,.32,z],[p.s-1.32,6,z],.16);
      wheel(c,p.s-1.08,z,.75,.26);
    }
    if(f.theme==="cathedral"){
      for(const sign of [-1,1]) rod(c,[p.s,4,p.d],[p.s+sign*1.4,10,p.d],.12,timber);
    }
  }
  const bell=f.bell;
  rod(c,[bell.s,1.86,bell.d],[bell.s,c.roofAt(bell.s,bell.d),bell.d],.035);
  for(let j=0;j<7;j++)
    rod(c,[bell.s,1.37+j*.072,bell.d],[bell.s,1.45+j*.072,bell.d],.12+.21*(1-j/7)**2,brass,10);
  rod(c,[bell.s,.75,bell.d],[bell.s,1.55,bell.d],.026,timber);
  rod(c,[bell.s,1.26,bell.d],[bell.s,1.37,bell.d],.075);
  for(const p of [f.brake,f.vent]){
    rod(c,[p.s,-.1,p.d],[p.s,1,p.d],.115);
    rod(c,[p.s-.33,1,p.d],[p.s+.11,1,p.d],.105);
    wheel(c,p.s+.12,p.d,1,.28);
  }
  const car={...c,b:new MeshBuilder(false)};
  const x=f.cart.s;
  for(const sign of [-1,1]){
    box(car,x+sign*.81,d,.11,2.96,.17,.6,rust);
    box(car,x,d+sign*1.4,1.66,.12,.17,.61,timber);
    for (const z of [-1,1]) wheel(car,x+sign*.88,d+z,.18,.17);
  }
  box(car,x,d,1.68,2.95,.12,.11);
  moving.push(car.b.take());
  for (const p of [f.shutter,f.gate,f.seal]){
    const g={...c,b:new MeshBuilder(false)};
    const h=p===f.shutter?.74:3.6;
    for(const side of [-1,1]) box(c,p.s,d+side*1.45,.22,.19,-.07,7.9,timber);
    box(c,p.s,d,.35,3.1,7,.34,timber);
    for(let i=-6;i<=6;i++) box(g,p.s,d+i*.225,.16,.115,.02,h);
    for(const y of [.09,h-.12]) box(g,p.s,d,.24,2.96,y,.1,rust);
    moving.push(g.b.take());
  }
  if(f.bridge){
    const p=f.bridge;
    const g={...c,b:new MeshBuilder(false)};
    pool(c,p.s,p.d,1.52,1.52,-8.7);
    for(const side of [-1,1]){
      box(c,p.s,p.d+side*1.52,3.1,.14,-9,9,timber);
      box(c,p.s+side*1.52,p.d,.14,3.1,-9,9,timber);
      box(g,p.s,p.d+side*1.18,3.05,.2,-.23,.24,timber);
    }
    for(let i=-5;i<=5;i++) box(g,p.s+.278*i,p.d,.27,3.1,-.02,.1,timber);
    moving.push(g.b.take());
  }
  if(f.theme==="crusher"){
    const g={...c,b:new MeshBuilder(false)};
    for(const p of f.cover){
      for(const side of [-1,1]) rod(g,[p.s+side*.55,4.7,p.d],[p.s+side*.55,10,p.d],.046);
      box(g,p.s,p.d,2.21,1.89,3.65,1.15);
      box(g,p.s,p.d,2.33,2,3.64,.14,rust);
    }
    moving.push(g.b.take());
  }
}
