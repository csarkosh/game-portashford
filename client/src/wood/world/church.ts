import type { Point, Solid } from "../region.js";
import type { World } from "./types.js";

// The church frame: the church in its own axes, whatever the seed turns the world to. The origin is the tower; `forward` is the unit vector from
// the tower toward church gate 0; `right` is (-forward.z, forward.x). The walk's solids and the drawing both stand in this frame.
export type ChurchFrame = { origin: Point; forward: Point; right: Point };

// The belfry's four stone plinths: radius, and where they stand in the church frame (x along `right`, z along `forward`).
export const PLINTH_R = 0.42;
export const PLINTH_X = 2.24;
export const PLINTH_Z = 1.86;

export function churchFrame(world: World): ChurchFrame {
  const { tower } = world;
  const gate = world.gates[0].at;
  const dx = gate.x - tower.x,
    dz = gate.z - tower.z;
  const d = Math.sqrt(dx * dx + dz * dz) || 1;
  const forward = { x: dx / d, z: dz / d };
  return { origin: { x: tower.x, z: tower.z }, forward, right: { x: -forward.z, z: forward.x } };
}

// The world point at `x` to the right of the tower and `z` along `forward`.
export function churchPoint(frame: ChurchFrame, x: number, z: number): Point {
  return {
    x: frame.origin.x + frame.right.x * x + frame.forward.x * z,
    z: frame.origin.z + frame.right.z * x + frame.forward.z * z,
  };
}

// The four plinths as walk solids, a pure function of the world: left-back, left-front, right-back, right-front.
export function plinths(world: World): Solid[] {
  const f = churchFrame(world);
  const out: Solid[] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const p = churchPoint(f, sx * PLINTH_X, sz * PLINTH_Z);
      out.push({ x: p.x, z: p.z, r: PLINTH_R });
    }
  return out;
}
