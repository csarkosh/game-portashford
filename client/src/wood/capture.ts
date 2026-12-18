import * as T from "three";
import { distance, grade, obstacles, smooth, type Point } from "./region.js";
import type { Hunt } from "./hunt.js";

export const turnTime = 0.43;
export const shadeHeight = (i: number) => 0.94 + 0.21 * Math.sin(i * 15.12);

// Take over only when the hit is final. Aim at the animated head rather
// than the collision centre, which can be metres below the Sexton's skull.
export function captureCamera() {
  const at = new T.Vector3(),
    from = new T.Vector3(),
    look = new T.Matrix4(),
    rotation = new T.Quaternion();
  const up = new T.Vector3(0, 1, 0);
  let last: Hunt | null = null;
  return (camera: T.PerspectiveCamera, h: Hunt, calm: boolean, head?: T.Object3D) => {
    const killer = h.killer;
    if (!killer) return;
    if (last !== h) {
      last = h;
      const p = h.player,
        d = Math.max(0.001, distance(p, killer));
      const dx = (p.x - killer.x) / d,
        dz = (p.z - killer.z) / d;
      const large = killer.kind === "sexton",
        shade = killer.kind === "shadow";
      if (head) head.getWorldPosition(at);
      else {
        const height = shade ? 1.34 * shadeHeight(h.crowd.indexOf(killer)) : 1.32;
        const lead = shade ? 0.14 : 0.52;
        at.set(killer.x + lead * dx, grade(killer.x, killer.z) + height, -killer.z - lead * dz);
      }
      // Give the face room when it already touches the eye. Stop the
      // recoil short of posts, trees and the walls of the three yards.
      from.copy(camera.position);
      const back = (large ? 2.63 : 1.1) - d;
      let prev: Point = p;
      for (let step = 0.06; step <= back; step += 0.06) {
        const q = { x: p.x + step * dx, z: p.z + step * dz };
        h.constrain(q, prev);
        if (
          Math.abs(q.x - (p.x + step * dx)) > 0.001 ||
          Math.abs(q.z - (p.z + step * dz)) > 0.001 ||
          obstacles.some((o) => distance(o, q) < o.r + 0.19)
        )
          break;
        from.x = q.x;
        from.z = -q.z;
        prev = q;
      }
      from.y = grade(p.x, p.z) + (large ? 1.68 : 1.36);
      rotation.setFromRotationMatrix(look.lookAt(from, at, up));
    }
    const amount = calm ? 1 : smooth(0, turnTime, h.elapsed);
    camera.position.lerp(from, amount);
    camera.quaternion.slerp(rotation, amount);
  };
}
