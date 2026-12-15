import { hashN } from "../game/town/groundNoise.js";

// A radial fan of tapered leaves. The renderer instances the two taller
// tussocks and a short, spreading understorey on its existing cell grids.
// Far blades share the same roots, tips and pigments, with the bend omitted.
export function tussock(variant: number, lod: number) {
  const meadow = variant === 2;
  const n = meadow ? (lod ? 13 : 21) : (lod ? 19 : 32);
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  for (let i=0;i<n;i++) {
    const rand = (j: number) => hashN(8039,variant,i,j);
    const angle = i*2.399963+rand(0)*0.56;
    const x=Math.cos(angle), z=Math.sin(angle);
    const edge=Math.sqrt(rand(1));
    const radius=edge*(meadow ? 0.27 : 0.16);
    const height=(meadow ? 0.34 : variant ? 0.45 : 0.50)*(1-0.36*edge)*(0.78+0.50*rand(2));
    const arch=0.035+edge*edge*(0.12+rand(3)*0.15);
    const yaw=angle+(rand(4)-0.5)*1.9;
    const dx=Math.cos(yaw), dz=Math.sin(yaw);
    // Coarser strokes cover bundles of fine leaves at subpixel distances.
    const half=(meadow ? 0.0125 : 0.0095)*(0.52+0.92*rand(5))*(lod ? 2.45 : 1);
    const straw=rand(6)**3, light=0.68+0.54*rand(7);
    const vertex=(t: number, side: number) => {
      const r=radius+arch*t*t;
      const w=half*side*(1-0.48*t);
      positions.push(x*r-dz*w, height*t-0.035*(1-t),z*r+dx*w);
      const up=0.6+1.1*t, roll=0.42*side;
      const unit=1/Math.hypot(1,up,roll);
      normals.push((dx-dz*roll)*unit,up*unit,(dz+dx*roll)*unit);
      const gain=light*(0.62+0.82*t);
      colors.push((0.090+0.085*straw)*gain,(0.114+0.025*straw)*gain,(0.046+0.011*straw)*gain,1);
    };
    const k=positions.length/3;
    vertex(0,-1); vertex(0,1);
    if (!lod) {
      vertex(0.57,-1); vertex(0.57,1);
      indices.push(k,k+1,k+2,k+2,k+1,k+3);
    }
    const tip=positions.length/3;
    vertex(1,0);
    indices.push(tip-2,tip-1,tip);
  }
  return { positions:new Float32Array(positions), normals:new Float32Array(normals),
    colors:new Float32Array(colors), indices:new Uint16Array(indices) };
}
