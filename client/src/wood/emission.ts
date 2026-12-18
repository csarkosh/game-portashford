import * as T from "three";

// A small set of points on the actual surface of a rigid part. Farthest
// point sampling keeps coverage on thin fingers and legs even when most
// triangles belong to the chest or mane. Run only when building the rig.
export function anchors(geometry: T.BufferGeometry, spacing: number, limit: number) {
  const positions = geometry.getAttribute("position");
  const candidates = Math.min(positions.count, 1024);
  const points: T.Vector3[] = [];
  const gaps = new Float32Array(candidates).fill(Infinity);
  let farthest = 0;
  const candidate = new T.Vector3();
  const at = (i: number) => Math.floor((i * positions.count) / candidates);
  while (points.length < limit && candidates) {
    const point = new T.Vector3().fromBufferAttribute(positions, at(farthest));
    points.push(point);
    let max = 0;
    for (let i = 0; i < candidates; i++) {
      candidate.fromBufferAttribute(positions, at(i));
      const d = Math.min(gaps[i]!, candidate.distanceToSquared(point));
      gaps[i] = d;
      if (d > max) {
        max = d;
        farthest = i;
      }
    }
    if (max <= spacing * spacing) break;
  }
  return points;
}

// Store a short wake at the last positions of the emitting surface.
// Only the outer smoke follows it. Clamp sudden rises and respawns.
export class Wake {
  private prior = new T.Vector3();
  private last = -Infinity;
  readonly offset = new T.Vector3();
  follow(point: T.Vector3, now: number, radius: number) {
    const dt = now - this.last;
    if (dt < 0 || dt > 0.16 || this.prior.distanceToSquared(point) > 2.25) this.prior.copy(point);
    else this.prior.lerp(point, 1 - Math.exp(-dt * 8));
    this.last = now;
    return this.offset.subVectors(this.prior, point).clampLength(0, radius * 0.58);
  }
}
