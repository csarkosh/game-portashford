import { createTexture2DFromPixels, releaseTexture, updateTexture2DFromPixels, type EngineContext } from "@babylonjs/lite";
import type { MeshArrays } from "../../town/meshBuilder.js";
import { EYES } from "./stature.js";

// A downward perspective shadow map covers all headings, including the
// 24 m hard-room reach plus its penumbra. Store the vertical drop in
// centimetres / 4. The map only changes when the watcher changes post.
const SIZE = 512;
const HALF = SIZE / 2;
const FOCAL = HALF / 4.5;
const NEAR = .06;

export class EyeDepth {
  readonly pixels = new Uint8Array(SIZE * SIZE * 4);
  private poly = new Float64Array(12);

  // Perspective-correct depth: the reciprocal drop is affine in the map.
  private triangle(b: number, c: number) {
    const p = this.poly;
    const ax = p[0]!, az = p[1]!, ai = p[2]!;
    const bx = p[b]!, bz = p[b+1]!, bi = p[b+2]!;
    const cx = p[c]!, cz = p[c+1]!, ci = p[c+2]!;
    const x0 = Math.max(0, Math.ceil(Math.min(ax,bx,cx)));
    const x1 = Math.min(SIZE-1, Math.floor(Math.max(ax,bx,cx)));
    const z0 = Math.max(0, Math.ceil(Math.min(az,bz,cz)));
    const z1 = Math.min(SIZE-1, Math.floor(Math.max(az,bz,cz)));
    if (x0 > x1 || z0 > z1) return;
    const det = (bx-ax)*(cz-az)-(cx-ax)*(bz-az);
    if (Math.abs(det) < 1e-8) return;
    const du = (cz-az)/det, dv = (az-bz)/det;
    for (let z=z0; z<=z1; z++) {
      let u = (x0-ax)*du-(z-az)*(cx-ax)/det;
      let v = (x0-ax)*dv+(z-az)*(bx-ax)/det;
      let k = (z*SIZE+x0)*4;
      for (let x=x0; x<=x1; x++, k+=4, u+=du, v+=dv) {
        if (u < -1e-6 || v < -1e-6 || u+v > 1.000001) continue;
        const drop = Math.round(25/(ai + u*(bi-ai) + v*(ci-ai)));
        if (drop < this.pixels[k]!) this.pixels[k] = drop;
      }
    }
  }

  draw(mesh: Pick<MeshArrays,"positions"|"indices">, x: number, y: number, z: number, slopeX = 0, slopeZ = 0) {
    // Shear into the hall's grade so the beam has the same reach
    // uphill and downhill. An affine shear keeps every light ray straight.
    this.pixels.fill(255);
    const pos = mesh.positions, ix = mesh.indices, p = this.poly;
    for (let i=0; i<ix.length; i+=3) {
      let a = ix[i+2]! * 3;
      let ad = y-pos[a+1]! + (pos[a]!-x)*slopeX + (pos[a+2]!-z)*slopeZ;
      let n = 0;
      // Clip at the eyes before projecting. Tall walls and pillars often
      // straddle this plane and must cast all the way down to their feet.
      for (let j=i; j<i+3; j++) {
        const b = ix[j]! * 3, bd = y-pos[b+1]! + (pos[b]!-x)*slopeX + (pos[b+2]!-z)*slopeZ;
        if ((ad >= NEAR) !== (bd >= NEAR)) {
          const t = (NEAR-ad)/(bd-ad);
          p[n++] = HALF-.5 + (pos[a]!-x+t*(pos[b]!-pos[a]!))*FOCAL/NEAR;
          p[n++] = HALF-.5 + (pos[a+2]!-z+t*(pos[b+2]!-pos[a+2]!))*FOCAL/NEAR;
          p[n++] = 1/NEAR;
        }
        if (bd >= NEAR) {
          p[n++] = HALF-.5 + (pos[b]!-x)*FOCAL/bd;
          p[n++] = HALF-.5 + (pos[b+2]!-z)*FOCAL/bd;
          p[n++] = 1/bd;
        }
        a=b;
        ad=bd;
      }
      if (n>=9) this.triangle(3,6);
      if (n===12) this.triangle(6,9);
    }
  }
}

export function eyeShadow(engine: EngineContext) {
  const map = new EyeDepth();
  const texture = createTexture2DFromPixels(engine,map.pixels,SIZE,SIZE);
  let last = -1;
  return {
    texture,
    reset() { last = -1; },
    update(mesh: Pick<MeshArrays,"positions"|"indices">, post: number, body: number[], grade: number[], rise: number) {
      if (last === post) return;
      map.draw(mesh,body[0]!,body[1]!-2048+EYES,body[2]!,grade[0]!*rise,grade[1]!*rise);
      updateTexture2DFromPixels(engine,texture,map.pixels);
      last = post;
    },
    dispose() { releaseTexture(texture); },
  };
}
export type EyeShadow = ReturnType<typeof eyeShadow>;
