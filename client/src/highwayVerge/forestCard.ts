// Fit a short stack of strips to the *actual* baked tree. This keeps the
// original UVs, roots, holes and ink silhouette, including asymmetric crowns.
// Overlap the sampled rows and pad the sides for mip and bilinear footprints.
export function forestCard(quad: { width: number; height: number }, pixels: Uint8Array, size: number) {
  const positions: number[] = [], normals: number[] = [], indices: number[] = [], uvs: number[] = [];
  const pad = Math.ceil(size / 28);
  const step = Math.ceil(size / 8);
  function corner(x: number, y: number) {
    const u = x/size, v = y/size;
    positions.push((u-0.5)*quad.width,(v-0.5)*quad.height,0);
    normals.push(0,0,-1);
    uvs.push(u,v);
  }
  for (let y=0;y<size;y+=step) {
    const top = Math.min(size,y+step);
    let left = size, right = -1;
    for (let j=Math.max(0,y-pad);j<Math.min(size,top+pad);j++) {
      for (let x=0;x<size;x++) {
        if (pixels[(j*size+x)*4+3]! < 128) continue;
        left = Math.min(left,x);
        right = Math.max(right,x);
      }
    }
    if (right < left) continue;
    const lo = Math.max(0,left-pad), hi = Math.min(size,right+1+pad);
    const i = positions.length/3;
    corner(lo,y); corner(hi,y); corner(hi,top); corner(lo,top);
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  if (!indices.length) return null;
  return { positions: new Float32Array(positions), normals: new Float32Array(normals),
    indices: new Uint32Array(indices), uvs: new Float32Array(uvs) };
}
