type View = { x: number; z: number; yaw: number; pitch: number; fov: number; aspect: number };
type Attributes = { fadeBands: Float32Array; groundGrad?: Float32Array };

// Compact whole trees, never individual branches. The upload consumes these
// views synchronously, so one scratch buffer serves all bark/crown buckets.
export function forestView<T>(upload: (target: T, matrices: Float32Array, data: Attributes) => void) {
  const buckets = new Map<T, { matrices: Float32Array; attributes: Attributes }>();
  let transform = new Float32Array(0), fade = new Float32Array(0), slope = new Float32Array(0);
  let x = 0, z = 0, yaw = 0, half = Infinity, fx = 0, fz = 1, sin = 0, cos = 1;
  function submit(target: T, matrices: Float32Array, attributes: Attributes) {
    if (half >= Math.PI / 2) return upload(target, matrices, attributes);
    if (transform.length < matrices.length) {
      transform = new Float32Array(matrices.length);
      fade = new Float32Array(matrices.length / 4);
      slope = new Float32Array(matrices.length / 8);
    }
    const { fadeBands, groundGrad } = attributes;
    let count = 0;
    for (let i = 0; i < matrices.length / 16; i++) {
      const dx = matrices[16*i+12]! - x, dz = matrices[16*i+14]! - z;
      // Signed distance outside the two side planes. Include crowns
      // overhanging the frame, nearby shadow casters and 5 m of travel.
      if (Math.abs(dx*fz-dz*fx)*cos - (dx*fx+dz*fz)*sin > 25) continue;
      const start = fadeBands[4*i]!-6, end = fadeBands[4*i+3]!+6;
      const d2 = dx*dx + dz*dz;
      if (start > 0 && d2 < start*start || end > 6 && d2 > end*end) continue;
      for (let k=0;k<16;k++) transform[count*16+k] = matrices[i*16+k]!;
      for (let k=0;k<4;k++) fade[count*4+k] = fadeBands[i*4+k]!;
      if (groundGrad) {
        slope[count*2] = groundGrad[i*2]!;
        slope[count*2+1] = groundGrad[i*2+1]!;
      }
      count++;
    }
    const data: Attributes = { fadeBands: fade.subarray(0,4*count) };
    if (groundGrad) data.groundGrad = slope.subarray(0,2*count);
    upload(target, transform.subarray(0,16*count), data);
  }
  return {
    replace(target: T, matrices: Float32Array, attributes: Attributes) {
      buckets.set(target, { matrices, attributes });
      submit(target, matrices, attributes);
    },
    look(view: View) {
      // The diagonal includes camera roll. Project the circumscribed
      // cone onto the ground and widen it for turns between recuts.
      const diagonal = Math.tan(view.fov/2)*Math.hypot(1, view.aspect);
      const angle = Math.asin(Math.min(1,diagonal/Math.hypot(1,diagonal)/Math.max(0.001, Math.cos(view.pitch))));
      if (Number.isFinite(half) && (x-view.x)**2+(z-view.z)**2 < 25 &&
          Math.abs(view.yaw-yaw)+angle < half && angle > half-0.30) return;
      x=view.x; z=view.z; yaw=view.yaw; half=angle+0.12;
      fx=Math.sin(yaw); fz=Math.cos(yaw); sin=Math.sin(half); cos=Math.cos(half);
      for (const [target,bucket] of buckets) submit(target, bucket.matrices, bucket.attributes);
    },
  };
}
