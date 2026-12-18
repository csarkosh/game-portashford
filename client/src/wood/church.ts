import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { Joinery, buildingMaterials, timber as oak, block as stone, lichen as moss, roof } from "./masonry.js";
import { yards } from "./yards.js";
import { markers } from "./lines.js";
import { bell } from "./figures.js";
import { glow } from "./forest.js";
import { smooth, distance, grade, seedStream, stations, tower, phonePower, phoneRingSeconds, type Point } from "./region.js";
import { pickupTurnAt, type Hunt } from "./hunt.js";

const iron = 0x443d35;
type Materials = Awaited<ReturnType<typeof buildingMaterials>>;
function ruins(scene: T.Scene, surfaces: Materials) {
  const f = new Joinery(surfaces),
    rng = seedStream(28);
  // A belfry left standing after the walls fell.
  for (const s of [-1, 1]) {
    for (const k of [-1, 1]) {
      const x = s * 2.24,
        z = k * 1.86;
      f.box(oak, [x, 3.45, z], [0.36, 7, 0.36]);
      for (let i = 0; i < 4; i++)
        f.box(i % 2 ? stone : moss, [x, i * 0.37 + 0.12, z], [0.84 - 0.07 * i, 0.35, 0.79 - 0.04 * i], 0.02 * s);
      for (const y of [1.58, 4.95, 6.39]) f.box(iron, [x, y, z], [0.41, 0.13, 0.41]);
      for (const y of [1.58, 4.95, 6.39]) {
        for (const dx of [-0.113, 0.113]) f.rod(iron, [x + dx, y, z + k * 0.205], [x + dx, y, z + k * 0.247], 0.032);
      }
      f.box(stone, [x, 1.402, z], [0.78, 0.118, 0.77]);
      f.box(iron, [x, 1.465, z], [0.51, 0.064, 0.51]);
      f.box(oak, [x, 6.246, z], [0.53, 0.23, 0.49]);
      f.rod(oak, [x, 4.5, z], [s * 0.66, 6.44, z], 0.152);
      f.rod(oak, [x, 4.5, z], [x, 6.44, k * 0.32], 0.14);
    }
    f.box(oak, [0, 6.55, 1.86 * s], [5.58, 0.29, 0.42]);
    f.box(oak, [s * 2.24, 6.55, 0], [0.39, 0.32, 4.78]);
    f.box(oak, [s * 2.24, 5.86, 0], [0.26, 0.41, 4.25]);
    // Recessed gables, a slatted vent, fascia and exposed rafter ends.
    for (let i = -13; i <= 13; i++) {
      const x = i * 0.181;
      const h = 2.21 - 0.86 * Math.abs(x);
      if (h <= 0) continue;
      const opening = Math.abs(i) < 3 && s > 0;
      const inset = opening ? 0.16 : 0;
      f.box(oak, [x, 6.66 + h * 0.5, s * (1.96 - inset)], [0.177, h, 0.111]);
      if (i % 3 === 0) f.box(oak, [x, 6.66 + h * 0.5, s * 2.02], [0.038, h, 0.053]);
    }
    for (const k of [-1, 1]) {
      f.box(oak, [k * 1.52, 7.949, s * 2.44], [4.09, 0.234, 0.19], -k * 0.716);
      f.box(iron, [k * 1.52, 8.081, s * 2.55], [4.12, 0.06, 0.052], -k * 0.716);
      f.box(oak, [k * 0.48, 7.45, s * 2.082], [0.092, 1.45, 0.13]);
    }
    for (let j = 0; j < 9; j++) f.box(oak, [0, 6.87 + j * 0.137, s * 2.028], [0.868, 0.085, 0.18]);
    f.box(oak, [0, 8.075, s * 2.086], [1.134, 0.094, 0.154]);
    f.box(oak, [0, 6.74, s * 2.086], [1.19, 0.094, 0.284]);
    f.box(oak, [s * 2.99, 6.667, 0], [0.134, 0.246, 5.13]);
    for (let j = 0; j < 9; j++) f.box(oak, [s * 2.63, 6.726, j * 0.554 - 2.216], [0.819, 0.165, 0.135], -s * 0.526);
    // Deep triangular returns carry the weight of the bell.
    f.box(oak, [s * 1.59, 5.02, 1.862], [0.25, 2.075, 0.274], s * 0.697);
    f.box(oak, [s * 1.59, 5.02, -1.862], [0.25, 2.075, 0.274], s * 0.697);
    f.box(iron, [s * 1.716, 5.87, 0], [0.215, 0.557, 0.462]);
    f.rod(iron, [s * 1.716, 5.87, 0.232], [s * 1.716, 5.87, 0.306], 0.076);
    for (let i = 0; i < 12; i++) {
      f.box(roof, [s * (0.1 + i * 0.252), 9.31 - i * 0.223, 0], [0.41, 0.12, 4.98 + rng() * 0.1], -s * 0.7);
    }
  }
  f.box(iron, [0, 9.42, 0], [0.28, 0.2, 5.18]);
  f.box(iron, [0, 10.54, 0], [0.155, 2.42, 0.17]);
  f.box(iron, [0, 10.94, 0], [1.48, 0.158, 0.16]);
  f.box(oak, [0, 5.87, 0], [4.54, 0.48, 0.42]);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 13; i++) {
      const x = side * (4.32 + i * 0.89),
        z = 3.68 + Math.sin(i) * 0.22;
      if (i === 5 || i === 6) continue;
      for (let j = 0; j < 1 + rng() * 3; j++)
        f.box(j % 2 ? moss : stone, [x, grade(x, z) + j * 0.36, -z], [0.91, 0.41, 0.72], rng() * 0.21 - 0.1);
    }
  }
  // The mill wheel, cemetery and well identify the three outlying circuits.
  f.flush(scene);
  // A surviving mill bay. Light passes through the missing boards.
  const mill = grade(37, -7);
  for (const s of [-1, 1]) {
    f.box(oak, [37.3, mill + 1.89, 7 + 2.4 * s], [0.32, 5.75, 0.34]);
    f.box(stone, [37.3, mill + 0.19, 7 + 2.4 * s], [0.76, 1.63, 0.78]);
    f.box(oak, [37.29, mill + 4.63, 7 + 2.37 * s], [0.32, 1.41, 0.285], s * 0.064);
    f.box(oak, [37.3, mill + 4.97, 7 + 1.29 * s], [0.24, 0.21, 3.1]);
    f.box(oak, [37.3, mill + 1.33, 7 + 2.226 * s], [0.25, 3.91, 0.241]);
    f.box(oak, [38.31, mill + 4.396, 7 + 2.49 * s], [2.94, 0.32, 0.224], -0.538);
    f.rod(oak, [37.3, mill + 2.78, 7 + 2.4 * s], [39.13, mill + 3.886, 7 + 2.4 * s], 0.098);
  }
  for (let j = 0; j < 10; j++) {
    const x = 37.265 + j * 0.24;
    const y = mill + 5.297 - 0.146 * j;
    f.box(roof, [x, y, 7], [0.345, 0.12, 5.96], -0.538);
  }
  for (let j = 0; j < 23; j++) {
    const z = 4.69 + 0.21 * j;
    if (j === 5 || j === 14) continue;
    const broken = j < 4 || j > 18 ? 0 : rng() ** 3 * 1.65;
    const height = 5.86 - broken;
    f.box(oak, [37.46, mill + height * 0.5 - 0.84, z], [0.113, height, 0.196]);
  }
  for (const h of [0.31, 1.71, 3.64, 4.83]) f.box(oak, [37.26, mill + h, 7], [0.278, 0.22, 5.35]);
  f.flush(scene);
  const wheel = grade(35, -7) + 1.63;
  for (const x of [34.5, 35.5]) {
    f.add(new T.TorusGeometry(2, 0.145, 8, 40).rotateY(1.57).translate(x, wheel, 7), oak);
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8,
        y = wheel + Math.sin(a) * 1.92,
        z = 7 + Math.cos(a) * 1.92;
      f.rod(oak, [x, wheel, 7], [x, y, z], 0.062);
      if (x < 35) f.add(new T.BoxGeometry(1.22, 0.082, 0.44).rotateX(-a).translate(35, y, z), oak);
      f.rod(iron, [x - 0.145, y, z], [x + 0.145, y, z], 0.054);
    }
  }
  const wheelSpin = new T.Group(),
    rim = new T.Group();
  f.flush(rim);
  rim.position.set(-35, -wheel, -7);
  wheelSpin.position.set(35, wheel, 7);
  wheelSpin.add(rim);
  scene.add(wheelSpin);
  f.rod(iron, [33.6, wheel, 7], [37.58, wheel, 7], 0.18);
  f.flush(scene);
  for (const s of [-1, 1]) {
    const x = -3 + 2.74 * s,
      y = grade(x, 41.5);
    f.box(stone, [x, y + 1.035, -41.5], [0.57, 2.61, 0.57]);
    f.box(stone, [x, y + 2.372, -41.5], [0.73, 0.189, 0.73]);
    f.oval(moss, [x, y + 2.586, -41.5], [0.195, 0.2, 0.195]);
    for (let j = 1; j < 30; j++) {
      const a = x + s * (0.28 + 0.19 * j),
        base = grade(a, 41.5);
      if (j % 8 === 0) continue;
      const top = base + 1.26 + 0.17 * rng();
      f.rod(iron, [a, base - 0.28, -41.5], [a, top, -41.5], 0.023);
      f.rod(iron, [a, top, -41.5], [a, top + 0.14, -41.5], 0.057, 0);
    }
    for (const h of [0.3, 1.08]) f.rod(iron, [x, y + h, -41.5], [x + s * 5.8, grade(x + s * 5.8, 41.5) + h, -41.5], 0.034);
  }
  for (let i = 0; i < 15; i++) {
    const x = -9 + (i % 5) * 2.65,
      z = 43 + Math.floor(i / 5) * 2.31 + rng(),
      y = grade(x, z);
    if (z < 46.7 && Math.abs(x + 3) < 5.3) continue;
    f.box(moss, [x, y + 0.48, -z], [0.68, 1.21, 0.25], rng() * 0.36 - 0.18);
    f.oval(moss, [x, y + 1.03, -z], [0.345, 0.33, 0.13]);
    f.box(iron, [x, y + 0.84, -z + 0.14], [0.048, 0.42, 0.021]);
    f.box(iron, [x, y + 0.94, -z + 0.14], [0.27, 0.044, 0.021]);
  }
  f.flush(scene);
  const y = grade(-39, -8);
  for (let k = 0; k < 4; k++)
    for (let i = 0; i < 18; i++) {
      const a = ((i + 0.5 * k) * Math.PI) / 9;
      f.add(
        new RoundedBoxGeometry(0.43, 0.26, k === 3 ? 0.59 : 0.46, 1, 0.025)
          .rotateY(a)
          .translate(-39 + 1.184 * Math.sin(a), y + 0.27 * k, 8 + 1.184 * Math.cos(a)),
        k % 2 ? stone : moss,
      );
    }
  for (const s of [-1, 1]) f.box(oak, [-39, y + 1.32, 8 + s * 1.12], [0.17, 2.94, 0.18]);
  f.rod(oak, [-39, y + 2.45, 6.45], [-39, y + 2.45, 9.55], 0.12);
  f.rod(iron, [-39, y + 2.45, 8], [-39, y + 0.12, 8], 0.036);
  for (const side of [-1, 1]) {
    f.box(roof, [-39 + side * 0.75, y + 3.16, 8], [1.93, 0.118, 3.44], -side * 0.53);
    f.box(oak, [-39 + side * 0.75, y + 3.026, 8], [1.91, 0.152, 3.31], -side * 0.53);
    f.box(oak, [-39, y + 2.719, 8 + side * 1.12], [3.12, 0.124, 0.176]);
  }
  f.rod(iron, [-39, y + 2.45, 9.55], [-39, y + 1.96, 9.55], 0.044);
  f.rod(oak, [-39, y + 1.96, 9.55], [-39, y + 1.96, 9.97], 0.057);
  for (let n = 0; n < 14; n++) f.add(new T.TorusGeometry(0.153, 0.018, 6, 20).translate(-39, y + 2.45, 7.77 + 0.036 * n), oak);
  f.flush(scene);
  const yoke = new T.Group(),
    casting = bell(surfaces.iron);
  casting.scale.setScalar(17.8);
  casting.position.y = -2.26;
  yoke.add(casting);
  yoke.position.y = 5.86;
  scene.add(yoke);
  return { yoke, wheelSpin };
}

function post(scene: T.Scene, p: Point, label: string, phone: boolean, halo: T.Texture, surfaces: Materials) {
  const root = new T.Group(),
    f = new Joinery(surfaces);
  root.position.set(p.x, grade(p.x, p.z), -p.z);
  root.rotation.y = Math.atan2(-p.x, p.z) || 0;
  if (phone) root.rotation.y = 0;
  const h = phone ? 2.24 : 3.03;
  f.box(oak, [0, h / 2 - 0.1, 0], [0.23, h + 0.36, 0.24]);
  f.box(0x6c3820, [0, 1.37, 0], [0.58, 0.87, 0.48]);
  f.box(0x261f1d, [0, 1.38, 0.24], [0.47, 0.71, 0.04]);
  f.box(iron, [0, 1.83, 0], [0.78, 0.068, 0.69]);
  const handle = new T.Group();
  root.add(handle);
  const ringLamp = phone
    ? new T.Mesh(
        new T.SphereGeometry(0.036, 16, 8),
        new T.MeshStandardMaterial({ color: 0x6a3216, roughness: 0.4, emissive: 0xff941f, emissiveIntensity: 0 }),
      )
    : null;
  if (ringLamp) {
    ringLamp.position.set(-0.19, 1.67, 0.274);
    ringLamp.scale.z = 0.55;
    root.add(ringLamp);
    f.oval(0x806c4c, [-0.19, 1.67, 0.262], [0.046, 0.046, 0.018]);
  }
  const power = phone
    ? new T.Mesh(
        new T.SphereGeometry(0.028, 12, 8),
        new T.MeshStandardMaterial({
          color: 0x30190f,
          roughness: 0.3,
          metalness: 0.06,
        }),
      )
    : null;
  if (power) {
    power.scale.z = 0.42;
    power.position.set(phonePower.x, phonePower.height, -phonePower.z);
    root.add(power);
    f.oval(0x857556, [phonePower.x, phonePower.height, -phonePower.z - 0.011], [0.038, 0.038, 0.015]);
    const label = document.createElement("canvas");
    label.width = 128;
    label.height = 40;
    const lettering = label.getContext("2d")!;
    lettering.fillStyle = "#282420";
    lettering.fillRect(0, 0, label.width, label.height);
    lettering.font = "bold 26px sans-serif";
    lettering.fillStyle = "#e3d3ad";
    lettering.textAlign = "center";
    lettering.fillText("POWER", 64, 29);
    const texture = new T.CanvasTexture(label);
    texture.colorSpace = T.SRGBColorSpace;
    const badge = new T.Mesh(new T.PlaneGeometry(0.135, 0.042), new T.MeshStandardMaterial({ map: texture, roughness: 0.68 }));
    badge.position.set(phonePower.x - 0.11, phonePower.height, 0.265);
    root.add(badge);
  }
  if (phone) {
    for (const side of [-1, 1]) {
      for (const y of [1.067, 1.68]) f.oval(0x8f8765, [side * 0.193, y, 0.266], [0.013, 0.013, 0.008]);
      for (let i = 0; i < 9; i++) f.box(0x0d0e11, [side * 0.136, 1.31 + i * 0.019, 0.264], [0.098, 0.011, 0.012]);
    }
    f.flush(root);
    f.rod(black, [0, 1.56, 0.39], [0, 1.19, 0.39], 0.044);
    for (const y of [1.15, 1.61]) f.oval(black, [0, y, 0.34], [0.113, 0.096, 0.12]);
    for (let i = 0; i < 12; i++)
      f.rod(iron, [0.06 * Math.sin(i), 1.19 - 0.047 * i, 0.37], [0.06 * Math.sin(i + 1), 1.19 - 0.047 * (i + 1), 0.37], 0.015);
  } else {
    f.flush(root);
    f.rod(iron, [0, 1.22, 0.28], [0, 1.42, 0.49], 0.032);
    f.box(0x983621, [0, 1.42, 0.49], [0.27, 0.088, 0.098]);
  }
  f.flush(handle);
  for (const y of [h, h + 0.49]) f.box(iron, [0, y, 0], [0.53, 0.065, 0.53]);
  for (const s of [-1, 1])
    for (const k of [-1, 1]) f.rod(iron, [s * 0.164, h, k * 0.164], [s * 0.164, h + 0.5, k * 0.164], 0.024);
  f.flush(root);
  const lamp = new T.Mesh(
    new T.CylinderGeometry(0.216, 0.216, 0.46, 16),
    new T.MeshBasicMaterial({ color: 0xffcf88, fog: false }),
  );
  lamp.position.y = h + 0.25;
  root.add(lamp);
  const flare = glow(root, halo, 0xffb649, 6);
  flare.position.y = h + 0.25;
  const sign = document.createElement("canvas");
  sign.width = 512;
  sign.height = 112;
  const ctx = sign.getContext("2d")!;
  ctx.fillStyle = "#302d26";
  ctx.fillRect(0, 0, 512, 112);
  ctx.strokeStyle = ctx.fillStyle = "#f9d4a0";
  ctx.lineWidth = 3;
  ctx.strokeRect(7, 7, 498, 98);
  ctx.textAlign = "center";
  ctx.font = "bold 53px Georgia";
  ctx.fillText(label.toUpperCase(), 256, 75);
  const tex = new T.CanvasTexture(sign);
  tex.colorSpace = T.SRGBColorSpace;
  const plate = new T.Mesh(
    new T.BoxGeometry(1.46, 0.32, 0.041),
    new T.MeshStandardMaterial({ map: tex, roughness: 0.48, metalness: 0.11, emissiveMap: tex, emissive: 0x77716a }),
  );
  plate.position.set(0, 2.025, 0.22);
  root.add(plate);
  scene.add(root);
  return { p, lamp, flare, handle, power, ringLamp };
}
const black = 0x0f0d0b;
export async function church(scene: T.Scene, halo: T.Texture) {
  const surfaces = await buildingMaterials();
  const { yoke, wheelSpin } = ruins(scene, surfaces);
  const updateSites = yards(scene, halo, surfaces);
  const posts = [...stations, tower].map((p, i) => post(scene, p, i === 3 ? "Emergency" : p.name, i === 3, halo, surfaces));
  const lantern = new T.PointLight(0xffbd71, 6, 9),
    brass = new T.PointLight(0xffb771, 19, 8);
  brass.position.set(-1.43, 4.36, 2.05);
  scene.add(lantern, brass);
  const bloom = glow(scene, halo, 0xff8942, 8);
  bloom.position.set(0, 4.1, -1.36);
  // The search service left kerosene lights along the old paths.
  const torches = new Joinery(surfaces),
    lamps = [
      [-4, -9],
      [5, 11],
      [18, -1],
      [-18, 2],
      [-15, 22],
      [17, 21],
      [6, 29],
      [-21, -14],
      [21, -16],
      [-8, -35],
      [38, 16],
      [-38, 18],
    ].map((a) => {
      const x = a[0]!,
        z = a[1]!,
        y = grade(x, z);
      torches.rod(oak, [x, y - 0.36, -z], [x, y + 1.63, -z], 0.092, 0.068);
      for (const j of [1.49, 1.82]) torches.box(iron, [x, y + j, -z], [0.31, 0.052, 0.31]);
      for (const side of [-1, 1]) torches.rod(iron, [x + side * 0.118, y + 1.5, -z], [x + side * 0.118, y + 1.83, -z], 0.018);
      const ember = new T.Mesh(new T.CylinderGeometry(0.11, 0.09, 0.28, 8), new T.MeshBasicMaterial({ fog: false }));
      ember.position.set(x, y + 1.65, -z);
      scene.add(ember);
      const mist = glow(scene, halo, 0xffae68, 4.4);
      mist.position.copy(ember.position);
      return { x, z, ember, mist };
    });
  torches.flush(scene);
  const search = glow(scene, halo, 0xffefc0, 5.2);
  const pools = [new T.PointLight(0xff9653, 4, 8), new T.PointLight(0xff9653, 4, 8)];
  scene.add(...pools);
  return {
    lights: [brass, lantern, ...pools],
    update(h: Hunt | null, t: number, eye: Point, calm: boolean) {
      const hell = h?.hell ?? 0;
      updateSites(h, t, eye);
      wheelSpin.rotation.x = h?.complete(0) ? t * 0.64 : 0;
      lamps.sort((a, b) => distance(a, eye) - distance(b, eye));
      lamps.forEach(({ ember, mist, x, z }, i) => {
        const dim = 1 - 0.09 * Math.sin(x + 2.16 * t) - 0.038 * Math.cos(z + 5.3 * t);
        ember.material.color.set(0xffdb99).lerp(new T.Color(0xff2403), hell);
        mist.material.color.copy(ember.material.color);
        mist.material.opacity = 0.67 * dim * (1 - smooth(19, 36, distance(eye, { x, z })));
        const l = pools[i];
        if (l) {
          l.position.copy(ember.position);
          l.position.y += 0.03;
          l.color.set(0xff9950).lerp(new T.Color(0xff1607), hell);
          l.intensity = (6 + hell * 5) * dim * (1 - smooth(11, 22, distance(eye, { x, z })));
        }
      });
      for (const [i, m] of markers.entries()) {
        if (!h || distance(m.desk, eye) > 13) continue;
        for (const [k, work] of m.work.entries()) {
          const pool = pools[k]!;
          pool.position.set(work.x, grade(work.x, work.z) + 2.49, -work.z);
          pool.intensity = (10 + Math.sin(4 * t + i)) * (1 - smooth(9, 13, distance(m.desk, eye)));
          pool.color.set(h.complete(i) ? 0xa2e1ff : [0xffa04e, 0xffcb85, 0x79daca][i]!);
        }
      }
      search.visible = h?.phase === "won" && h.elapsed > 6;
      if (search.visible && h) {
        const progress = smooth(6, 24, h.elapsed);
        const z = 32 - 10 * progress;
        const x = -2 + 0.63 * Math.sin(t * 0.88);
        search.position.set(x, grade(x, z) + 1.63 + 0.085 * Math.sin(t * 5), -z);
        search.material.opacity = progress * (0.89 + 0.18 * Math.sin(t * 1.43));
        const beam = pools[1]!;
        beam.position.copy(search.position);
        beam.color.set(0xffdda4);
        beam.intensity = progress * 25;
      }
      const since = h?.sinceRing ?? 99;
      yoke.rotation.z =
        h?.phase === "won"
          ? 0.49 * Math.sin(h.elapsed * 2.32) * Math.exp(-h.elapsed * 0.65)
          : h?.warned
            ? 0.21 * Math.sin((h.remaining - 2.65) * 2.2)
            : 0.48 * Math.sin(since * 2.9) * Math.exp(-since * 0.59);
      brass.color.set(h?.active ? 0xff2308 : 0xffbd79);
      brass.intensity = 21 + 13 * Math.exp(-since);
      bloom.material.opacity = 0.42 + 0.055 * Math.sin(t);
      let best = Infinity;
      const near = h?.near;
      const ringAge = h?.phoneRingTime;
      const ring = ringAge == null ? 0 : smooth(0, 0.12, ringAge) * (1 - smooth(1.2, phoneRingSeconds, ringAge));
      const pulse = ringAge == null ? 0 : ring * (calm ? 0.72 : 0.4 + 0.6 * Math.sin(Math.PI * 1.45 * ringAge) ** 2);
      posts.forEach(({ p, flare, lamp, handle, power, ringLamp }, i) => {
        const hand = near?.site === i && (near.kind === "phone" || near.kind === "desk") ? smooth(0.16, 0.83, h!.hold) : 0;
        const phone = i === 3;
        if (phone) {
          const pickup = h?.pickupTime;
          const lift = h?.phase === "won" ? 1 : pickup != null ? 1 - smooth(pickupTurnAt - 0.75, pickupTurnAt, pickup) : hand;
          power?.material.emissive.setHex(h?.lit === 7 ? 0x62ed9e : 0x000000);
          const rattle = calm || ringAge == null ? 0 : ring * (1 - lift) * Math.sin(ringAge * Math.PI * 38);
          handle.position.set(-0.64 * lift + 0.008 * rattle, 0.18 * lift, 0.53 * lift);
          handle.rotation.z = rattle * 0.032;
          if (ringLamp) ringLamp.material.emissiveIntensity = pulse * 2.3;
        } else {
          handle.position.y = h?.complete(i) ? -0.31 : -0.09 * hand;
        }
        const lit = phone ? h?.lit === 7 : !!((h?.lit ?? 0) & (1 << i));
        const c = lit ? 0xe7faff : 0xffb457;
        const d = distance(eye, p);
        lamp.material.color.set(c);
        if (phone) lamp.material.color.multiplyScalar(1 + 0.42 * pulse);
        flare.material.color.set(c);
        flare.material.opacity = (lit ? 0.81 : 0.65 + 0.2 * Math.cos(t * 2 + i)) * Math.min(1, 36 / Math.max(d, 1));
        if (phone) flare.material.opacity += 0.16 * pulse * (1 - smooth(12, 55, d));
        if (d < best) {
          best = d;
          lantern.color.set(c);
          lantern.intensity = 6 + (phone ? 3.1 * pulse : 0);
          lantern.position.set(p.x + 0.39, grade(p.x, p.z) + 2.67, -p.z + 0.63);
        }
      });
    },
  };
}
