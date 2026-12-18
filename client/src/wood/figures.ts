import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { grade, seedStream } from "./region.js";

type V = [number, number, number];
const flesh = 0x21171a,
  black = 0x070709,
  rag = 0x141416;
const iron = 0x343235,
  brass = 0x96744b;
const sphere = new T.SphereGeometry(1, 14, 10);
const cube = new T.BoxGeometry();
const axis = new T.Vector3(0, 1, 0);
const matte = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.83, side: T.DoubleSide });
const point = (v: V) => new T.Vector3(...v);

// Bake each rigid part together. The jaw, head and limbs can move
// independently without one draw call per tooth or tine.
export class Form {
  parts: T.BufferGeometry[] = [];
  add(g: T.BufferGeometry, color: number) {
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute("uv");
    const tint = new T.Color(color),
      p = g.getAttribute("position");
    const col: number[] = [];
    for (let i = 0; i < p.count; i++) {
      const patina = 0.85 + 0.15 * Math.sin(89 * p.getY(i) + 7 * p.getZ(i) + 17 * p.getX(i));
      col.push(tint.r * patina, tint.g * patina, tint.b * patina);
    }
    g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
    this.parts.push(g);
  }
  oval(c: number, pos: V, scale: V, roll = 0, pitch = 0) {
    this.add(
      sphere
        .clone()
        .scale(...scale)
        .rotateX(pitch)
        .rotateZ(roll)
        .translate(...pos),
      c,
    );
  }
  box(c: number, pos: V, scale: V, roll = 0) {
    this.add(
      cube
        .clone()
        .scale(...scale)
        .rotateZ(roll)
        .translate(...pos),
      c,
    );
  }
  rod(c: number, a: V, b: V, ra: number, rb = ra) {
    const dir = point(b).sub(point(a)),
      center = point(a).lerp(point(b), 0.5);
    const g = new T.CylinderGeometry(rb, ra, dir.length() + 0.003, 8);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(axis, dir.normalize()));
    this.add(g.translate(center.x, center.y, center.z), c);
  }
  limb(c: number, points: V[], radii: number[]) {
    points.slice(1).forEach((b, i) => this.rod(c, points[i]!, b, radii[i]!, radii[i + 1]!));
  }
  finish(parent: T.Object3D, material: T.Material = matte) {
    const mesh = new T.Mesh(mergeGeometries(this.parts), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    this.parts = [];
    return mesh;
  }
}

// A cast, flared brass shell with a wooden grip and a loose iron clapper.
export function bell(metal: T.MeshStandardMaterial) {
  const root = new T.Group(),
    f = new Form();
  const rim = [
    [0.002, 0.113],
    [0.036, 0.111],
    [0.045, 0.095],
    [0.056, 0.047],
    [0.078, 0.008],
    [0.088, 0],
    [0.087, -0.01],
    [0.077, -0.009],
    [0.039, 0.071],
    [0.001, 0.087],
  ];
  f.add(
    new T.LatheGeometry(
      rim.map(([r, h]) => new T.Vector2(r, h)),
      40,
    ),
    brass,
  );
  for (const [h, r] of [
    [0.014, 0.075],
    [0.025, 0.068],
    [0.082, 0.051],
    [0.115, 0.029],
  ] as const)
    f.add(new T.TorusGeometry(r, 0.0026, 6, 48).rotateX(Math.PI / 2).translate(0, h, 0), 0xffcb75);
  f.rod(iron, [0, 0.09, 0], [0, -0.019, 0], 0.005);
  f.oval(iron, [0, -0.02, 0], [0.019, 0.019, 0.019]);
  f.add(new T.TorusGeometry(0.013, 0.005, 8, 32).translate(0, 0.117, 0), brass);
  // Cylindrical coordinates keep the casting's pitting continuous
  // around the shell. Recesses collect verdigris below each lip.
  const mesh = f.finish(root, metal);
  const g = mesh.geometry,
    points = g.getAttribute("position"),
    color = g.getAttribute("color");
  const uv = [],
    damp = [];
  for (let i = 0; i < points.count; i += 3) {
    const angle = (j: number) => Math.atan2(points.getX(j), points.getZ(j)) / (Math.PI * 2);
    const a = angle(i);
    for (let j = i; j < i + 3; j++) {
      const y = points.getY(j),
        u = angle(j);
      uv.push((u + Math.round(a - u)) * 4, y * 13);
      const patina = 0.09 * Math.sin(37 * u + y * 49) + 0.1 * Math.sin(122 * u) + 0.15 * Math.cos(y * 144);
      damp.push(0.36 + patina);
      const tint = 4.1 * (1 - 0.32 * patina);
      color.setXYZ(j, color.getX(j) * tint, color.getY(j) * tint, color.getZ(j) * tint);
    }
  }
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setAttribute("damp", new T.Float32BufferAttribute(damp, 1));
  return root;
}

// The congregation is a single batched skeleton, repeated with different poses.
export function shadow(eyes: T.Material) {
  const group = new T.Group(),
    bones = new Form();
  const ash = 0x151216;
  bones.oval(ash, [0, 0.856, -0.038], [0.174, 0.274, 0.109]);
  bones.oval(black, [0, 1.333, 0.094], [0.154, 0.193, 0.152], 0, 0.23);
  bones.oval(black, [0, 1.239, 0.114], [0.107, 0.131, 0.114], 0, 0.32);
  bones.limb(
    ash,
    [
      [0, 0.51, 0],
      [0, 1.044, -0.102],
      [0, 1.29, 0.092],
    ],
    [0.078, 0.093, 0.065],
  );
  for (const s of [-1, 1]) {
    bones.limb(
      ash,
      [
        [s * 0.08, 0.65, 0],
        [s * 0.132, 0.339, 0.095],
        [s * 0.124, 0, 0],
      ],
      [0.069, 0.045, 0.031],
    );
    const y = 0.747 + s * 0.127;
    bones.limb(
      ash,
      [
        [0, 1.024, -0.084],
        [s * 0.218, 1.09, -0.041],
        [s * 0.385, 0.762, 0.064],
        [s * 0.253, y, 0.388],
      ],
      [0.083, 0.072, 0.038, 0.041],
    );
    bones.oval(black, [0.26 * s, y, 0.397], [0.08, 0.047, 0.079], s * 0.38);
    for (let j = 0; j < 5; j++) {
      const x = j - 2;
      bones.limb(
        ash,
        [
          [s * (0.26 + x * 0.024), y, 0.398],
          [s * (0.254 + x * 0.046), y + 0.049 - x * 0.015, 0.491],
          [s * (0.22 + x * 0.068), y + 0.016 - x * 0.021, 0.606 - Math.abs(x) * 0.025],
          [s * (0.196 + x * 0.064), y - 0.102, 0.642 - Math.abs(x) * 0.026],
        ],
        [0.023, 0.018, 0.013, 0.001],
      );
      bones.rod(0x463e37, [s * 0.16, 0.986 - j * 0.052, 0.012], [s * 0.01, 0.934 - j * 0.052, 0.079], 0.015);
    }
    // Wispy shoulders and trailing strands, with a clear notch under the jaw.
    for (let j = 0; j < 9; j++) {
      const a = j * 2.4;
      bones.limb(
        ash,
        [
          [s * 0.06, 1.09, -0.07],
          [s * (0.17 + 0.042 * Math.sin(a)), 0.92, 0.062 * Math.cos(a)],
          [s * 0.125, 0.62, 0.082 * Math.cos(a)],
          [s * (0.2 + 0.14 * Math.sin(a)), 0.079 + 0.19 * Math.cos(a), -0.1],
        ],
        [0.061, 0.062, 0.044, 0.001],
      );
    }
  }
  bones.finish(group);
  const gaze = new T.Mesh(new T.PlaneGeometry(0.46, 0.246), eyes);
  gaze.position.set(0, 1.313, 0.279);
  gaze.renderOrder = 2;
  group.add(gaze);
  return group;
}

// Contour rings from the crown to the bill. The sides turn back into
// the mane, and the orbits sink below the projecting nasal ridge.
function cranium(head: T.Group, material: T.Material) {
  // portrait height, half-width, front, depth
  const profile = [
    [0, 0.04, 0.01, 0.07],
    [0.04, 0.105, 0.118, 0.16],
    [0.12, 0.164, 0.185, 0.201],
    [0.18, 0.195, 0.215, 0.215],
    [0.226, 0.18, 0.214, 0.204],
    [0.27, 0.171, 0.239, 0.186],
    [0.304, 0.159, 0.278, 0.171],
    [0.36, 0.112, 0.325, 0.125],
    [0.43, 0.076, 0.395, 0.083],
    [0.5, 0.052, 0.464, 0.057],
    [0.59, 0.04, 0.565, 0.036],
    [0.75, 0.022, 0.735, 0.018],
    [0.975, 0.001, 0.952, 0.001],
  ] as const;
  const pos = [],
    uv = [],
    indices = [];
  const steps = 48;
  for (const [i, [v, rx, z, rz]] of profile.entries()) {
    for (let j = 0; j <= steps; j++) {
      const angle = (j / steps - 0.5) * Math.PI * 2;
      const x = rx * Math.sin(angle);
      const front = Math.cos(angle);
      const socket = Math.exp(-(((v - 0.243) / 0.055) ** 2 + ((Math.abs(x) - 0.116) / 0.06) ** 2));
      pos.push(x, 0.24 - v, z + rz * (front - 1) - 0.086 * socket * Math.max(0, front));
      uv.push(0.51 + x, 1 - v);
      if (i && j) {
        const k = i * (steps + 1) + j;
        indices.push(k - steps - 2, k - 1, k, k - steps - 2, k, k - steps - 1);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  head.add(new T.Mesh(g, material));
}

// Six limbs walk in offset pairs. The planted claws travel backwards
// relative to the chest at walking speed, then lift and reach forward.
type Leg = { side: number; pair: number; upper: T.Group; lower: T.Group; hand: T.Group };
export function stalkers(face: T.Material, count: number) {
  const body = new T.Group(),
    head = new T.Group();
  body.add(head);
  head.position.set(0.139, 0.42, 0.865);
  head.scale.setScalar(1.65);
  cranium(head, face);
  const f = new Form(),
    rand = seedStream(1637);
  f.oval(black, [0, -0.23, -0.24], [0.545, 0.635, 1.03], 0, -0.35);
  f.oval(flesh, [0, -0.08, 0.23], [0.62, 0.665, 0.54], 0, -0.43);
  f.oval(black, [0, 0.22, 0.55], [0.34, 0.362, 0.46], 0, -0.43);
  // Clumped wet guard hairs, with fine filaments below the jaw.
  const hair = new Form();
  for (let i = 0; i < 224; i++) {
    const a = rand() * Math.PI * 2,
      z = rand() * 1.45 - 0.9;
    const x = Math.sin(a),
      y = Math.cos(a);
    const drop = 0.38 + rand() * 0.82;
    const radius = 0.019 + rand() ** 3 * 0.085;
    f.limb(
      i % 5 ? black : rag,
      [
        [0.42 * x, 0.37 * y + 0.26 * z, z],
        [0.626 * x, 0.56 * y + 0.31 * z, z - 0.19],
        [0.706 * x, 0.58 * y + 0.27 * z - drop * 0.35, z - 0.41],
        [0.56 * x, 0.44 * y + 0.28 * z - drop, z - 0.54 - rand() * 0.32],
      ],
      [radius, radius * 0.88, radius * 0.35, 0.001],
    );
  }
  for (let i = 0; i < 79; i++) {
    const s = i % 2 ? 1 : -1;
    const x = (0.103 + rand() * 0.09) * s,
      z = rand() * 0.31 - 0.13;
    hair.limb(
      black,
      [
        [x * 0.51, 0.177, z * 0.4],
        [x * 1.15, 0.024, z],
        [x * 1.4, -0.27, z - 0.12],
        [x * 1.7, -0.36 - rand() * 0.43, z - 0.31],
      ],
      [0.026, 0.028, 0.012, 0.001],
    );
    if (i % 3 === 0) hair.rod(0x6d6258, [x * 0.74, -0.076, 0.209], [x * 0.65, -0.28 - rand() * 0.61, 0.17], 0.004, 0.0004);
  }
  hair.finish(head);
  f.finish(body);
  const legs: Leg[] = [];
  for (const side of [-1, 1])
    for (const pair of [-1, 0, 1]) {
      const upper = new T.Group(),
        lower = new T.Group(),
        hand = new T.Group();
      const arm = new Form(),
        wrist = new Form(),
        claw = new Form();
      arm.limb(
        flesh,
        [
          [0, 0, 0],
          [0.03 * side, 0.18, -0.032],
          [0.086 * side, 0.38, -0.047],
          [0.065 * side, 0.65, -0.017],
          [0.027 * side, 0.84, 0.014],
          [0, 1, 0],
        ],
        [0.189, 0.144, 0.131, 0.079, 0.053, 0.068],
      );
      for (let j = 0; j < 11; j++) {
        const x = (rand() - 0.5) * 0.192,
          z = (rand() - 0.5) * 0.191;
        arm.limb(
          j % 3 ? rag : 0x453737,
          [
            [x * 1.64, 0, z],
            [x + 0.078 * side, 0.41, z - 0.029],
            [x * 0.8 + 0.049 * side, 0.62, z],
            [x * 0.58, 0.89 + rand() * 0.29, z * 0.75],
          ],
          [0.047, 0.033, 0.016, 0.001],
        );
        wrist.limb(
          j % 2 ? rag : 0x554640,
          [
            [0.65 * x, 0.05, z * 0.63],
            [x - 0.036 * side, 0.24, z * 0.71 + 0.045],
            [x * 0.41, 0.64, z * 0.48],
            [x * 0.45, 0.93, z * 0.29],
          ],
          [0.019, 0.013, 0.01, 0.003],
        );
      }
      arm.oval(rag, [0, 0.98, 0], [0.084, 0.092, 0.096]);
      wrist.limb(
        0x403538,
        [
          [0, 0, 0],
          [-0.05 * side, 0.24, 0.049],
          [-0.039 * side, 0.47, 0.026],
          [0, 0.93, 0],
          [0, 1, 0],
        ],
        [0.056, 0.065, 0.042, 0.032, 0.054],
      );
      wrist.rod(0x716960, [0.048 * side, 0.04, 0.012], [0.026 * side, 0.98, 0.035], 0.018, 0.006);
      claw.oval(flesh, [0, 0.14, 0.05], [0.085, 0.16, 0.055], 0, -0.55);
      for (let j = 0; j < 5; j++) {
        const x = (j - 2) * 0.047;
        claw.limb(
          0x534944,
          [
            [x * 0.49, 0.109, 0.091],
            [x, 0.072, 0.202],
            [x * 1.24, 0, 0.38 - Math.abs(x)],
          ],
          [0.024, 0.016, 0.002],
        );
      }
      arm.finish(upper);
      wrist.finish(lower);
      claw.finish(hand);

      legs.push({ side, pair, upper, lower, hand });
    }
  // Share geometry and materials, but give each hunter an independent
  // skeleton. No mesh construction or shader compilation at reinforcement time.
  return Array.from({ length: count }, (_, i) => {
    if (!i) return animate(body, head, legs);
    const copy = body.clone();
    const skull = copy.children[body.children.indexOf(head)] as T.Group;
    return animate(
      copy,
      skull,
      legs.map(({ side, pair, upper, lower, hand }) => ({
        side,
        pair,
        upper: upper.clone(),
        lower: lower.clone(),
        hand: hand.clone(),
      })),
    );
  });
}

function animate(body: T.Group, head: T.Group, legs: Leg[]) {
  const root = new T.Group();
  root.add(body);
  for (const { upper, lower, hand } of legs) root.add(upper, lower, hand);
  const socket = new T.Vector3(),
    joint = new T.Vector3(),
    foot = new T.Vector3(),
    dir = new T.Vector3();
  function span(group: T.Group, a: T.Vector3, b: T.Vector3) {
    group.position.copy(a);
    group.scale.y = dir.subVectors(b, a).length();
    group.quaternion.setFromUnitVectors(axis, dir.normalize());
  }
  return {
    root,
    head,
    pose(t: number, stride: number) {
      const cycle = stride / (root.scale.x * 2.66);
      const yaw = root.rotation.y,
        sin = Math.sin(yaw),
        cos = Math.cos(yaw);
      const ground = grade(root.position.x, -root.position.z);
      const sway = Math.sin(cycle * Math.PI * 2);
      body.position.set(0.085 * sway, 2.29 + 0.067 * Math.cos(4 * Math.PI * cycle), 0);
      body.rotation.set(-0.09 + 0.03 * sway, 0.435 + 0.11 * Math.sin(t * 0.9), -0.07 * sway);
      head.rotation.set(
        0.49 + 0.105 * Math.sin(2.07 * t),
        0.29 + 0.26 * Math.sin(t * 0.81),
        -0.015 + 0.14 * Math.sin(t * 0.65),
      );
      body.updateMatrix();
      for (const { pair, side, upper, lower, hand } of legs) {
        const phase = (cycle + 1 + (side < 0 ? 0.5 : 0) + pair * 0.36) % 1;
        const lift = Math.max(0, -Math.sin(phase * Math.PI * 2));
        const swing = phase < 0.5 ? 0.665 - 2.66 * phase : 0.665 * Math.cos(phase * Math.PI * 2);
        socket.set(0.39 * side, -0.19 + pair * 0.24, pair * 0.56).applyMatrix4(body.matrix);
        joint.set(
          side * (1.34 + 0.19 * pair + 0.18 * lift + 0.094 * sway),
          1.155 + 0.185 * pair + 0.29 * lift - 0.07 * side * sway,
          pair * 1.07 - 0.41 + 0.48 * swing,
        );
        foot.set(side * (0.876 + 0.205 * pair), 0.28 * lift, 1.54 * pair + swing);
        const x = root.position.x + root.scale.x * (cos * foot.x + sin * foot.z);
        const z = -root.position.z + root.scale.x * (sin * foot.x - cos * foot.z);
        foot.y += (grade(x, z) - ground) / root.scale.y;
        span(upper, socket, joint);
        span(lower, joint, foot);
        hand.position.copy(foot);
        hand.rotation.y = 0.48 * side;
      }
    },
  };
}
