/**
 * The shadow figure (the live game's `shadow()`, `wood/figures.ts`) as pure geometry: the baked bones, and the eye plane that the live group holds at (0, 1.313, 0.279). Both are in the figure's own frame
 * (the pose applies the figure's world matrix and nothing else; the eye plane's fixed offset is baked in, as in the live group where it is a child at that position). The eye plane is a 0.46 x 0.246
 * three.js PlaneGeometry facing +z, with white vertex colours and UVs 0..1. Colours are linear light with the patina rule. Pure.
 */
import { Form, type Part, type V } from "./form.js";

const black = 0x070709,
  ash = 0x151216;

export const EYES_AT: V = [0, 1.313, 0.279];
export const EYES_SIZE: [number, number] = [0.46, 0.246];

/**
 * `"low"` draws every second trailing strand and every second finger bone (the rest of the figure is the same): the shadows are the crowd's bulk, and Low is
 * given a lighter one. `"high"` is the live figure. `"far"` is the figure of the crowd's back rows, its head, body and limbs with a plain hand and no fingers, ribs or strands: they stand in smoke to the shoulders.
 */
export function shadeParts(detail: "high" | "low" | "far" = "high"): { bones: Part; eyes: Part } {
  const every = detail === "low" ? 2 : 1;
  const plain = detail === "far";
  const bones = new Form();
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
    if (plain) {
      bones.rod(black, [s * 0.253, y, 0.388], [s * 0.24, y - 0.05, 0.6], 0.06, 0.012);
      continue;
    }
    bones.oval(black, [0.26 * s, y, 0.397], [0.08, 0.047, 0.079], s * 0.38);
    for (let j = 0; j < 5; j++) {
      const x = j - 2;
      if (j % every === 0) bones.limb(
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
    for (let j = 0; j < 9; j += every) {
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
  const [w, h] = EYES_SIZE,
    [ex, ey, ez] = EYES_AT;
  const eyes: Part = {
    positions: Float32Array.of(ex - w / 2, ey + h / 2, ez, ex + w / 2, ey + h / 2, ez, ex - w / 2, ey - h / 2, ez, ex + w / 2, ey - h / 2, ez),
    normals: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1),
    colours: new Float32Array(12).fill(1),
    uvs: Float32Array.of(0, 1, 1, 1, 0, 0, 1, 0),
    indices: Uint32Array.of(0, 2, 1, 2, 3, 1),
  };
  return { bones: bones.finish(), eyes };
}
