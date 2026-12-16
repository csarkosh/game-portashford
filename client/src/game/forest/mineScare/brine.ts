import { withMat } from "../../town/materials.js";
import { MeshBuilder, SURFACE_FLOATS, type MeshArrays, type Vec3, type Rgb } from "../../town/meshBuilder.js";

type Joint = readonly [number, number, number, number, number?];
const hide: Rgb = [0.26, 0.236, 0.213],
  bone: Rgb = [0.51, 0.472, 0.398],
  chalk: Rgb = [0.76, 0.729, 0.64],
  tendon: Rgb = [0.355, 0.31, 0.269],
  stain: Rgb = [0.102, 0.078, 0.074],
  pitch: Rgb = [0.009, 0.008, 0.011],
  claw: Rgb = [0.041, 0.033, 0.033];
const unit = (x: number, y: number, z: number): Vec3 => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => unit(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
const delta = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** One mesh in metres, looking down +Z. Carry the cross-section along
 * each tendon so even the long curled digits have continuous highlights.
 * The face has its own tilted frame ahead of the collar. */
export function brineGeometry(gape = 1, portrait = false): MeshArrays {
  const b = new MeshBuilder(false);
  // Widen the hanging jaw below the eye sockets and bring it clear
  // of the sternum. Keep the separate portrait camera's framing.
  const head = (x: number, y: number, z: number): Vec3 => {
    const lower = portrait ? 0 : Math.min(1, Math.max(0, (0.052 - y) / 0.13));
    // Scale the opening about the upper lip. Feather into the cheeks
    // above it so the skull, sockets and neck stay where they were.
    const jaw = portrait ? 1 : 1 - .25 * Math.min(1, Math.max(0, (.035 - y) / .035));
    const wide = x * (portrait ? 1 : 1.4 + 0.36 * lower) * jaw;
    y *= jaw;
    return [-0.136 + 0.954 * wide - 0.3 * y, 1.914 + 0.3 * wide + 0.954 * y,
      0.435 + z + (portrait ? 0 : 0.079 + lower * 0.056 * jaw)];
  };
  let skull = 0, throat = 0, cheeks = 0;
  const enamel: number[] = [];
  const body = (x: number, y: number, z: number): Vec3 => [x, y, z];
  function tube(color: Rgb, path: Joint[], sides = 8, frame = body): void {
    // Only the portrait needs smooth intermediate sections on the smallest
    // tendons. In play spend those vertices on the head and shoulders.
    if (path.length >= 3 && path.length < 24 && (portrait || sides >= 10)) {
      const smooth: Joint[] = [];
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i - 1] ?? path[i]!,
          q = path[i]!,
          r = path[i + 1]!,
          d = path[i + 2] ?? r;
        const mid = (n: number): number => (9 * ((q[n] ?? q[3]) + (r[n] ?? r[3])) - (a[n] ?? a[3]) - (d[n] ?? d[3])) / 16;
        smooth.push(q, [mid(0), mid(1), mid(2), Math.max(0.0004, mid(3)), Math.max(0.0004, mid(4))]);
      }
      smooth.push(path[path.length - 1]!);
      path = smooth;
    }
    if (portrait) sides *= 2;
    const centers = path.map(([x, y, z]) => frame(x, y, z));
    let u = delta(frame(1, 0, 0), frame(0, 0, 0));
    const rows = path.map((p, i) => {
      const tangent = delta(centers[i + 1] ?? centers[i]!, centers[i - 1] ?? centers[i]!);
      let v = cross(u, tangent);
      if (!v[0] && !v[1] && !v[2]) v = cross([0, 1, 0], tangent);
      u = cross(tangent, v);
      const row: Vec3[] = [];
      for (let j = 0; j < sides; j++) {
        const angle = (2 * Math.PI * j) / sides;
        const x = Math.cos(angle) * p[3],
          z = Math.sin(angle) * (p[4] ?? p[3]);
        const q = centers[i]!;
        row.push([q[0] + x * u[0] + z * v[0], q[1] + x * u[1] + z * v[1], q[2] + x * u[2] + z * v[2]]);
      }
      row.push(row[0]!);
      return row;
    });
    b.grid(rows, centers, { colour: color });
    const n = rows.length - 1;
    for (const i of [0, n]) b.poly(rows[i]!.slice(0, sides), delta(centers[i]!, centers[i === 0 ? 1 : n - 1]!), color);
  }
  const mask = (color: Rgb, path: Joint[], sides = 8): void => tube(color, path, sides, head);
  withMat("painted", () => {
    tube(
      hide,
      [
        [0.04, 0.86, -0.12, 0.084],
        [0.047, 1.03, -0.09, 0.17, 0.128],
        [0.068, 1.23, -0.053, 0.106, 0.109],
        [0.049, 1.41, 0.005, 0.14, 0.136],
        [0.038, 1.57, 0.048, 0.227, 0.157],
        [0.02, 1.74, 0.078, 0.261, 0.17],
        [0.018, 1.847, 0.119, 0.204, 0.126],
        [0.014, 1.916, 0.133, 0.067],
      ],
      16,
    );
    tube(
      tendon,
      [
        [0.03, 1.762, 0.028, 0.134],
        [-0.025, 1.91, 0.177, 0.126],
        [-0.093, 1.911, 0.303, 0.11],
        [-0.134, 1.88, 0.44, 0.135],
      ],
      12,
    );
    for (const k of [-1, 1]) {
      // Bent legs under a forward load, weight on the leading foot.
      const toe = k < 0 ? 0.19 : -0.22;
      tube(
        hide,
        [
          [0.05 + 0.086 * k, 0.995, -0.089, 0.099],
          [0.051 + 0.131 * k, 0.82, -0.059, 0.085],
          [0.036 + 0.17 * k, 0.575, toe + 0.04, 0.046],
          [0.026 + 0.173 * k, 0.529, toe + 0.061, 0.056],
          [0.015 + 0.192 * k, 0.372, toe - 0.016, 0.052],
          [0.014 + 0.215 * k, 0.079, toe - 0.052, 0.026],
        ],
        9,
      );
      tube(
        stain,
        [
          [0.014 + 0.215 * k, 0.091, toe - 0.057, 0.034],
          [0.012 + 0.222 * k, 0.051, toe - 0.026, 0.052, 0.045],
          [0.226 * k, 0.025, toe + 0.129, 0.046, 0.018],
          [0.253 * k, 0.02, toe + 0.205, 0.008],
        ],
        7,
      );
      const shoulder = 1.834 + k * 0.068;
      // Taut fascia between the jaw, collar bone and deltoid.
      for (let j = 0; j < 3; j++) {
        const h = j * 0.021;
        tube(
          j === 0 ? hide : tendon,
          [
            [-0.102 + k * 0.074, 1.84 + h, 0.345, 0.018],
            [k * 0.097, 1.77 + h, 0.21, 0.025],
            [k * 0.21, shoulder - 0.046 + h, 0.168, 0.017],
            [k * 0.322, shoulder - 0.014 + h, 0.152, 0.012],
            [k * 0.39, shoulder - 0.067, 0.113, 0.003],
          ],
          6,
        );
      }
      tube(
        tendon,
        [
          [0.018, 1.815, 0.1, 0.12],
          [0.186 * k, shoulder, 0.088, 0.123],
          [0.341 * k, shoulder + 0.004, 0.065, 0.102],
          [0.392 * k, shoulder - 0.045, 0.068, 0.081],
        ],
        10,
      );
      tube(
        bone,
        [
          [-0.05, 1.677, 0.237, 0.009],
          [0.113 * k, 1.751 + 0.03 * k, 0.236, 0.022],
          [0.238 * k, shoulder + 0.013, 0.185, 0.021],
          [0.339 * k, shoulder + 0.043, 0.124, 0.004],
        ],
        7,
      );
      for (let j = 0; j < 6; j++) {
        const f = j / 5,
          y = 1.684 - j * 0.061;
        tube(
          j === 5 ? hide : [0.28, 0.237, 0.205],
          [
            [0.028, y - 0.062, 0.241 - 0.115 * f, 0.006],
            [0.029 + k * (0.093 - 0.024 * f), y - 0.081, 0.238 - 0.106 * f, 0.014],
            [0.033 + k * (0.18 - 0.06 * f), y - 0.05, 0.188 - 0.096 * f, 0.018],
            [0.031 + k * (0.243 - 0.088 * f), y + 0.018, 0.092 - 0.051 * f, 0.014],
            [0.032 + k * (0.215 - 0.08 * f), y + 0.05, 0.017, 0.005],
          ],
          7,
        );
      }
      const reach = k < 0;
      const elbow: Vec3 = reach ? [-0.61, 1.47, 0.222] : [0.652, 1.418, -0.041];
      const wrist: Vec3 = reach ? [-0.485, 1.622, 0.724] : [0.708, 0.893, 0.179];
      tube(
        hide,
        [
          [0.332 * k, shoulder, 0.068, 0.098],
          [0.421 * k, shoulder - 0.093, 0.061, 0.084],
          [0.52 * k, 1.577, reach ? 0.17 : 0.012, 0.055],
          [...elbow, 0.046],
          [elbow[0], elbow[1] - 0.018, elbow[2] + 0.069, 0.064],
          [...wrist, 0.033],
        ],
        10,
      );
      const [x, y, z] = wrist;
      tube(
        stain,
        [
          [x, y + 0.02, z, 0.036],
          [x + 0.01 * k, y - 0.076, z + 0.06, 0.074, 0.038],
          [x + 0.01 * k, y - 0.137, z + 0.096, 0.089, 0.029],
        ],
        9,
      );
      for (let j = -1; j <= 1; j++) {
        const a = x + 0.01 * k + 0.072 * j,
          len = (j === 0 ? 0.58 : 0.48) * (reach ? 1 : 0.86);
        tube(
          claw,
          [
            [x, y - 0.009, z + 0.017, 0.011],
            [a, y - 0.123, z + 0.097, 0.025],
            [a + 0.068 * j, y - 0.218, z + 0.189, 0.021],
            [a + 0.082 * j, y - 0.325, z + 0.219, 0.015],
            [a + 0.059 * j - 0.023 * k, y - len * 0.87, z + 0.217, 0.01],
            [a + 0.045 * j - 0.057 * k, y - len, z + 0.177, 0.001],
          ],
          7,
        );
      }
      tube(
        claw,
        [
          [x - k * 0.046, y - 0.07, z + 0.057, 0.021],
          [x - 0.142 * k, y - 0.164, z + 0.104, 0.017],
          [x - 0.177 * k, y - 0.26, z + 0.178, 0.003],
        ],
        6,
      );
    }
    skull = b.vertices;
    // Nacreous cranium, drawn-in temples and a deep, almost black throat.
    mask(
      bone,
      [
        [0, -0.087, 0, 0.102, 0.113],
        [0, -0.03, 0, 0.142, 0.132],
        [0, 0.045, 0, 0.149, 0.15],
        [0, 0.104, -0.007, 0.159, 0.147],
        [0.004, 0.161, -0.012, 0.139, 0.127],
        [0.009, 0.202, -0.017, 0.097, 0.09],
        [0.012, 0.225, -0.017, 0.049, 0.05],
        [0.015, 0.231, -0.017, 0.008],
      ],
      24,
    );
    // The lower jaw unhinges forward of the sternum in the close-up.
    // Rings fold *away* from the teeth down a deep funnel, with a second
    // line of backward hooks just inside the lip.
    throat = b.vertices;
    const fall = 0.19 + (portrait ? 0.161 : 0.248) * gape;
    const maw = (a: number, r: number, depth: number): Vec3 => {
      const u = Math.sin(a),
        v = Math.cos(a);
      return head(
        (0.126 + 0.032 * v + 0.005 * Math.sin(9 * a)) * u * r + 0.011 * (1 - v) + 0.003 * Math.sin(13 * a) * r,
        -0.009 - fall * 0.5 * (1 - v * r),
        0.184 + 0.006 * Math.sin(6 * a) * r - 0.048 * u * u + 0.013 * (1 - v) - depth,
      );
    };
    const bands: Vec3[][] = [];
    for (let j = 0; j <= 7; j++) {
      const row: Vec3[] = [];
      for (let i = 0; i < 40; i++) {
        const a = (i * Math.PI) / 20;
        row.push(maw(a, 1.04 - j * 0.147, 0.025 * j + 0.006 * Math.sin(17 * a + j)));
      }
      row.push(row[0]!);
      bands.push(row);
    }
    b.grid(bands, head(0, -fall * 0.5, 0.39), { colour: (i) => (i > 2 ? pitch : i === 0 ? stain : claw) });
    mask(
      pitch,
      [
        [0.017, -fall + 0.012, 0.068, 0.047, 0.038],
        [0.012, -fall * 0.75, 0.076, 0.116, 0.044],
        [0, -fall * 0.46, 0.067, 0.137, 0.056],
        [0, -0.034, 0.081, 0.114, 0.049],
        [0, 0.006, 0.091, 0.053, 0.038],
      ],
      18,
    );
    cheeks = b.vertices;
    for (const k of [-1, 1]) {
      mask(
        stain,
        [
          [k * 0.073, 0.009, 0.115, 0.037, 0.021],
          [k * 0.074, 0.047, 0.127, 0.06, 0.034],
          [k * 0.075, 0.079, 0.112, 0.041, 0.02],
        ],
        12,
      );
      mask(
        pitch,
        [
          [k * 0.07, 0.013, 0.138, 0.026, 0.021],
          [k * 0.07, 0.042, 0.142, 0.047, 0.026],
          [k * 0.07, 0.067, 0.14, 0.036, 0.022],
          [k * 0.07, 0.077, 0.137, 0.008],
        ],
        14,
      );
      mask(
        chalk,
        [
          [k * 0.062, 0.041, 0.169, 0.003],
          [k * 0.062, 0.046, 0.169, 0.005],
          [k * 0.062, 0.051, 0.169, 0.002],
        ],
        7,
      );
      mask(
        bone,
        [
          [0.005 * k, 0.054, 0.144, 0.012],
          [0.032 * k, 0.074, 0.14, 0.018],
          [0.074 * k, 0.087, 0.126, 0.018],
          [0.119 * k, 0.087, 0.079, 0.01],
          [0.149 * k, 0.056, 0.05, 0.002],
        ],
        9,
      );
      mask(
        hide,
        [
          [k * 0.014, 0.006, 0.157, 0.009],
          [k * 0.061, -0.012, 0.154, 0.009],
          [k * 0.114, 0.012, 0.117, 0.016],
          [k * 0.142, 0.042, 0.064, 0.009],
        ],
        9,
      );
      mask(hide, [
        [k * 0.103, -0.157, 0.047, 0.009],
        [k * 0.131, -0.031, 0.075, 0.021],
        [k * 0.165, 0.026, 0.012, 0.022],
        [k * 0.163, 0.039, -0.038, 0.007],
      ]);
      for (let j = 0; j < 6; j++) {
        const x = k * (0.116 + j * 0.007);
        mask(
          j === 0 ? tendon : stain,
          [
            [x, 0.014 - j * 0.004, 0.125 - j * 0.011, 0.012],
            [x * 1.08, -0.087, 0.143 - j * 0.018, 0.012],
            [x * 1.01 + 0.016, -fall * 0.61, 0.136 - j * 0.017, 0.008],
            [x * 0.54 + 0.02, -fall * 0.93, 0.179 - j * 0.012, 0.005],
            [0.021, -fall - 0.005 + j * 0.006, 0.184 - j * 0.015, 0.002],
          ],
          6,
        );
      }
      // Torn folds of skin gather under the eye and stretch around the
      // jaw hinge. Preserve the silhouette as the chin drops.
      for (let j = 0; j < 3; j++) {
        const r = 0.0039 - j * 0.0007,
          h = j * 0.006;
        mask(
          j === 0 ? bone : hide,
          [
            [k * 0.039, 0.014 - h, 0.16, r * 0.25],
            [k * 0.088, 0.007 - h, 0.145, r],
            [k * 0.119, 0.021 - h, 0.119, r * 1.32],
            [k * (0.134 + h), -0.024, 0.114 - h, r],
            [k * (0.129 + h), -fall * 0.46, 0.121 - h, r * 0.18],
          ],
          5,
        );
      }
      mask(
        tendon,
        [
          [k * 0.063, 0.099, 0.125, 0.0015],
          [k * 0.028, 0.088 + k * 0.008, 0.143, 0.008],
          [k * 0.016, 0.055, 0.155, 0.009],
          [k * 0.012, 0.02, 0.166, 0.002],
        ],
        6,
      );
      // Fine strands span the corners of the mouth under tension.
      for (let j = 0; j < 4; j++) {
        const x = k * (0.115 - 0.006 * j),
          z = 0.162 + j * 0.006;
        mask(
          j % 2 ? stain : hide,
          [
            [x, -0.038, z, 0.003],
            [x - 0.009 * k, -fall * 0.49, z + 0.004, 0.0012],
            [x * 0.72 + 0.02, -fall * 0.87, z + 0.018, 0.002],
          ],
          5,
        );
      }
    }
    mask(
      tendon,
      [
        [0, -0.014, 0.167, 0.025, 0.012],
        [0, 0.037, 0.156, 0.018, 0.02],
        [0, 0.107, 0.132, 0.007],
      ],
      8,
    );
    for (const n of [67, 41]) {
      const inner = n === 41;
      const rim: Joint[] = [];
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * (i + 0.26 * Math.sin(17 * i))) / n;
        const top = Math.cos(a),
          side = Math.sin(a);
        const len = (inner ? 0.54 : 0.72) + 0.24 * Math.sin(i * 8.96) + 0.22 * Math.cos(i * 5.78) + 0.17 * top;
        const depth = inner ? 0.042 : -0.002;
        const root = maw(a, inner ? 0.87 : 1, depth);
        const radius = (inner ? 0.0032 : portrait ? 0.0048 : 0.0073) * (1 + 0.31 * Math.cos(i * 7.4));
        rim.push([...root, radius * 1.9]);
        const blade = (f: number): Joint => [
          ...maw(
            a + 0.158 * f * Math.sin(i * 51) + 0.065 * f * f * Math.sin(7 * i),
            (inner ? 0.86 : 1) - len * f * (0.29 + 0.43 * Math.abs(top)),
            depth + 0.051 * f * f - 0.038 * f - 0.008 * Math.cos(i * 17) * f,
          ),
          radius * (1 - 0.94 * f),
        ];
        enamel.push(b.vertices);
        tube(inner ? stain : i % 6 === 0 ? bone : i % 3 ? hide : stain, [[...root, radius], blade(0.31), blade(0.68), blade(1)], portrait ? 6 : 4);
        enamel.push(b.vertices);
        if (!inner && Math.abs(side) > 0.88)
          tube(
            stain,
            [
              [...root, radius * 1.2],
              [...maw(a, 1.13, 0.047), radius],
              [...maw(a, 1.09, 0.113), 0.002],
            ],
            6,
          );
      }
      rim.push(rim[0]!);
      tube(inner ? pitch : stain, rim, 7);
    }
  });
  const g = b.take();
  // Fractions of the skin slot survive surface packing exactly. Keep
  // the throat dark even when a lamp catches the teeth in front of it.
  if (!portrait) {
    for (let i = 0; i < g.positions.length / 3; i++) {
      g.surface[i * SURFACE_FLOATS + 9] =
        i < skull ? 13 : i >= throat && i < cheeks ? 13.5 : 13.25;
    }
    for (let i = 0; i < enamel.length; i += 2) {
      for (let v = enamel[i]!; v < enamel[i + 1]!; v++) g.surface[v * SURFACE_FLOATS + 9] = 13.75;
    }
  }
  return g;
}
