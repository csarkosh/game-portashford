import { footShadeOf } from "../game/town/props/propShade.js";
import { hash01 } from "../game/town/meshBuilder.js";
import { padX, tangentOf, type PadStation } from "../sim/roadside/pad.js";
import type { StopTable } from "../sim/roadside/stops.js";
import { shape, type Plane } from "../game/town/padGeometry.js";
import { withMat, type MatRef } from "../game/town/materials.js";
import type { MeshBuilder, Rgb } from "../game/town/meshBuilder.js";
import { textPixels, textRuns } from "../game/town/signFont.js";

type Floor = (x: number, z: number) => number;
const enamel: MatRef = { mat: "ribbed", wearKind: "rust", wear: 0.29, streaks: true };
const chalk: Rgb = [0.64, 0.58, 0.43];
const oxide: Rgb = [0.31, 0.085, 0.046];
const shadow: Rgb = [0.031, 0.038, 0.036];
const iron: Rgb = [0.15, 0.13, 0.10];
const teal: Rgb = [0.076, 0.17, 0.16];

// A plane's local right runs down the storefront, its normal toward the lot.
function frontage(m: MeshBuilder, c: Plane) {
  function panel(u: number, y: number, w: number, h: number, off: number, colour: Rgb, mat: MatRef, rise = 0): void {
    const a = u - w / 2, b = u + w / 2;
    withMat(mat, () => shape(m, c, [[a, y], [b, y + rise], [b, y + rise + h], [a, y + h]], colour, off));
  }
  function label(word: string, u: number, top: number, size: number, off: number): void {
    const left = u - textPixels(word) * size / 2;
    for (const r of textRuns(word)) {
      panel(left + (r.c0 + r.c1) * size / 2, top - r.r1 * size, (r.c1 - r.c0) * size, (r.r1 - r.r0) * size, off, chalk, "painted");
    }
  }
  return { panel, label };
}

// The store is still a closed solid. Retain its footprint and leave the
// broken glazing dark behind the barricade, without any interior lights.
export function boardedGarage(m: MeshBuilder, t: StopTable, st: PadStation, ground: Floor, far: boolean, low: boolean): void {
  // Reuse the town's foot shading on the concrete, the shutter and the trim.
  const shade = footShadeOf(([x, y, z]) => y - ground(x, z), 0.94);
  m.withShade(shade, () => garageShell(m, t, st, ground, far, low));
}

function garageShell(m: MeshBuilder, t: StopTable, st: PadStation, ground: Floor, far: boolean, low: boolean): void {
  const { u, z, hz: w, hu: d } = st.store;
  const [a, b] = tangentOf(t, z);
  const x = padX(t, u, z);
  // Set the threshold from the forecourt. Bury the foundation below
  // the lowest corner, including the downhill end of a terraced lot.
  const y = ground(x - b * d, z + a * d);
  let floor = y;
  for (const end of [-w, w]) for (const side of [-d, d]) {
    floor = Math.min(floor, ground(x + a * end + b * side, z + b * end - a * side));
  }
  floor -= 0.24;
  const below = floor - y;
  const wall: MatRef = { mat: "formed", wear: 0.44, wearKind: "grime", streaks: true };
  withMat(wall, () => m.box(x, z, floor, a, b, w, d, 3.53 - below, [0.41, 0.38, 0.3], iron));
  withMat(enamel, () => m.box(x, z, y + 3.53, a, b, w + 0.25, d + 0.24, 0.28, teal, iron, true, shadow));
  if (far) return;
  const c = { x: x - b * d, y, z: z + a * d, nx: -b, nz: a };
  const { panel, label } = frontage(m, c);
  panel(0, below, w * 2, 0.52 - below, 0.032, teal, "formed");
  panel(0, 2.88, w * 2, 0.65, 0.045, oxide, enamel);
  panel(0, 3.44, w * 2, 0.08, 0.077, chalk, "painted");
  const bay = w - 2.42;
  const shop = -w + 2.34;
  panel(bay, below, 4.06, 2.83 - below, 0.072, shadow, "tar");
  panel(bay, below, 3.79, 2.63 - below, 0.105, [0.23, 0.24, 0.22], enamel);
  for (let i = 1; i < 9; i++) if (i !== 7) panel(bay, 0.30 * i, 3.79, 0.036, 0.14, iron, "steel");
  for (let j = -1; j <= 1; j++) panel(bay + j * 1.14, 1.89, 1.01, 0.38, 0.15, shadow, "tar");
  panel(bay + 0.12, 0.38, 3.7, 0.19, 0.19, [0.33, 0.23, 0.125], "boards", 0.77);
  const end = bay - 2.31;
  const left = -w + 0.38;
  const span = end - left - 1.44;
  panel(end - 0.59, below, 1.18, 2.62 - below, 0.08, teal, enamel);
  panel(end - 0.59, 0.78, 1, 1.69, 0.116, shadow, "tar");
  panel(end - 0.59, 0.18, 1.04, 1.83, 0.15, [0.32, 0.21, 0.12], "ply");
  panel(left + span / 2, 0.62, span, 2.04, 0.07, shadow, "tar");
  panel(left + span / 2, 0.54, span + 0.18, 0.105, 0.13, iron, "formed");
  const panes = Math.ceil(span / 1.14);
  for (let k = 0; k < panes; k++) {
    const centre = left + span * (k + 0.5) / panes;
    panel(centre, 0.73, span / panes - 0.09, 1.82, 0.104, k % 3 === 0 ? [0.061, 0.093, 0.095] : [0.11, 0.15, 0.14], "sheet");
    if (k % 3 !== 1) panel(centre, 0.7, span / panes - 0.05, 1.51 + (k % 2) * 0.26, 0.143, [0.31, 0.22, 0.14], "ply");
  }
  for (let k = 0; k < 3; k++) panel(left + span / 2, 0.88 + k * 0.64, span + 0.27, 0.155, 0.185, [0.28, 0.23, 0.16], "boards", k === 1 ? -0.22 : 0.15);
  if (low) return;
  label(st.name, shop, 3.39, 0.065, 0.108);
  // A dead vent and stained roof curb above the old service bay.
  withMat(enamel, () => m.box(x - a * bay, z - b * bay, y + 3.81, a, b, 0.94, 0.76, 0.72, iron, teal));
  for (const side of [-1, 1]) {
    const face = frontage(m, { x: x + side * a * w, y, z: z + side * b * w, nx: side * a, nz: side * b });
    face.panel(0, 2.88, d * 2, 0.65, 0.04, oxide, enamel);
    face.panel(0, below, d * 2, 0.52 - below, 0.04, teal, "formed");
    for (const j of [-1, 1]) {
      face.panel(j * 1.72, 1.59, 2.48, 0.93, 0.05, shadow, "steel");
      face.panel(j * 1.72, 1.62, 2.34, 0.74, 0.09, [0.28, 0.2, 0.13], "boards");
    }
  }
}

// Stripped dispensers. Empty steel frames, missing doors and dangling
// rubber hoses on the existing collision islands. No live price displays.
export function salvage(m: MeshBuilder, t: StopTable, st: PadStation, ground: Floor, far: boolean, low: boolean): void {
  for (const [i, spot] of st.pumps.entries()) {
    // Leave a service gap between the outer cases and the steel columns.
    const p = { u: spot.u, z: spot.z + (st.large ? 0.41 * Math.sign(st.zc - spot.z) : 0) };
    const [a, b] = tangentOf(t, p.z);
    const x = padX(t, p.u, p.z);
    const y = ground(padX(t, p.u, st.zc), st.zc) + 0.2;
    const box = (w: number, d: number, h: number, v: number, colour: Rgb, mat: MatRef, shift = 0): void => {
      withMat(mat, () => m.box(x + a * shift, p.z + b * shift, y + v, a, b, w, d, h, colour, iron));
    };
    if (!far) box(0.47, 0.32, 0.12, 0, iron, "steel");
    if (i % 3 === 1) continue;
    if (far) { box(0.42, 0.23, 1.73, 0, oxide, enamel); continue; }
    box(0.4, 0.245, 0.53, 0.12, oxide, enamel);
    for (const side of [-1, 1]) box(0.042, 0.18, 0.49, 0.65, iron, "steel", side * 0.33);
    box(0.435, 0.26, 0.51, 1.14, chalk, enamel);
    box(0.46, 0.29, 0.09, 1.65, oxide, enamel);
    for (const side of [-1, 1]) {
      const { panel } = frontage(m, { x, y, z: p.z, nx: b * side, nz: -a * side });
      panel(0, 1.24, 0.68, 0.31, 0.30, shadow, "rubber");
      if (low) continue;
      panel(-0.06, 1.32, 0.40, 0.13, 0.338, iron, "steel");
      panel(0, 0.27, 0.51, 0.2, 0.28, chalk, "painted");
      panel(0.48, 0.42, 0.054, 0.98, 0.34, shadow, "rubber");
      panel(0.32, 0.23, 0.33, 0.055, 0.34, shadow, "rubber", 0.19);
      panel(0.16, 0.23, 0.052, 0.21, 0.38, shadow, "rubber");
    }
  }
}

// Only the sheltered cracks support weeds. Keep the traffic lanes clear.
export function stationWeeds(m: MeshBuilder, t: StopTable, st: PadStation, ground: Floor): void {
  const [a, b] = tangentOf(t, st.zc);
  const seed = t.hash[st.stop] as number;
  let draw = 130;
  const sample = (): number => hash01(seed, draw++);
  function clump(x: number, z: number): void {
    const y = ground(x, z) - 0.022;
    const h = 0.24 + 0.32 * sample();
    const dry = sample();
    for (let j = 0; j < 5; j++) {
      const angle = 1.257 * j + sample() * 0.51;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const reach = 0.12 + 0.19 * sample();
      const px = x + 0.09 * dx, pz = z + 0.09 * dz;
      const root: Rgb = [0.036, 0.041, 0.016];
      const tip: Rgb = [0.22 + dry * 0.27, 0.29 + dry * 0.13, 0.085 + dry * 0.09];
      m.poly([[px - 0.041 * dz, y, pz + 0.041 * dx], [px + 0.041 * dz, y, pz - 0.041 * dx], [px + reach * dx, y + h * (0.6 + 0.45 * sample()), pz + reach * dz]], [0, 1, 0], [root, root, tip], "plant");
    }
  }
  for (const isle of st.islands) {
    const x = padX(t, isle.u, isle.z);
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const along = end * (isle.hz - 0.24 - 1.6 * sample());
        const across = side * (isle.hu + 0.2);
        clump(x + a * along + b * across, isle.z + b * along - a * across);
      }
    }
  }
  const shop = st.store;
  const x = padX(t, shop.u, shop.z);
  // Grass survives in the seams at the side returns and behind the bins.
  for (const side of [-1, 1]) {
    const along = side * (shop.hz + 0.28);
    for (const depth of [-shop.hu + 0.43, -shop.hu + 0.78, shop.hu - 0.5]) {
      clump(x + a * along + b * depth, shop.z + b * along - a * depth);
    }
  }
  for (const can of st.cans) {
    clump(padX(t, can.u, can.z) + 0.43, can.z);
  }
  for (const side of [-1, 1]) for (let j = 0; j < 4; j++) {
    const along = side * (shop.hz - 0.49 * j);
    const across = shop.hu + 0.45 + sample() * 0.28;
    clump(x + a * along - b * across, shop.z + b * along + a * across);
  }
}

// The dark rolled foot sinks into the grade and the raised lip catches the
// light. Everything remains part of the same knockable as the can body.
export function weatheredBin(m: MeshBuilder, x: number, z: number, ground: Floor): void {
  const y = ground(x, z);
  const shade = footShadeOf(([px, py, pz]) => py - ground(px, pz), 0.53);
  m.withShade(shade, () => {
    withMat("rubber", () => m.cylinder(x, z, y - 0.13, 0.272, 0.201, 10, shadow, shadow, 0.268));
    withMat({ mat: "ribbed", wear: 0.26, wearKind: "rust", streaks: true }, () =>
      m.cylinder(x, z, y + 0.071, 0.254, 0.759, 10, [0.064, 0.119, 0.085], iron, 0.286));
    withMat("ribbed", () => {
      m.cylinder(x, z, y + 0.83, 0.306, 0.064, 10, iron, iron);
      m.cylinder(x, z, y + 0.894, 0.251, 0.035, 10, shadow, shadow, 0.235);
    });
  });
}
