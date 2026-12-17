import type { MeshArrays } from "../../town/meshBuilder.js";
import type { InsideRoom } from "../../../sim/inside/rooms.js";
import type { Descent } from "../../../sim/forest/descent.js";

// A gallery is a whole straight plus half its two connecting tunnels.
// Keep the bend at either end visible. A second bend is always solid rock.
export function galleryMeshes(a: MeshArrays, room: InsideRoom, work: Descent): MeshArrays[] {
  const indices = a.indices;
  const band = new Uint8Array(indices.length / 3);
  const chunks=work.finale?5:4;
  const counts = new Int32Array(chunks);
  const n = a.positions.length / 3;
  const remap = new Int32Array(n);
  const from = new Int32Array(n);
  const first = work.landings[0]!.d;
  for (let i = 0; i < indices.length; i += 3) {
    const v = indices[i]! * 3;
    const d = -(a.positions[v]! - room.ox) * room.nx - (a.positions[v + 2]! - room.oz) * room.nz;
    const s=(a.positions[v]!-room.ox)*room.tx+(a.positions[v+2]!-room.oz)*room.tz;
    const j = work.finale && s>119 && d>80 ? 4 : Math.min(3, Math.max(0, Math.round((d - first) / 27)));
    band[i / 3] = j;
    counts[j] = counts[j]! + 3;
  }
  const out: MeshArrays[] = [];
  for (let j = 0; j < chunks; j++) {
    remap.fill(-1);
    const ix = new Uint32Array(counts[j]!);
    let v = 0,
      k = 0;
    for (let t = 0; t < band.length; t++) {
      if (band[t] !== j) continue;
      for (let u = 3 * t; u < 3 * t + 3; u++) {
        const orig = indices[u]!;
        if (remap[orig] === -1) {
          from[v] = orig;
          remap[orig] = v++;
        }
        ix[k++] = remap[orig]!;
      }
    }
    const copy = (data: Float32Array): Float32Array => {
      const width = data.length / n;
      const dest = new Float32Array(v * width);
      for (let t = 0; t < v; t++) {
        const src = from[t]! * width;
        for (let u = 0; u < width; u++) dest[t * width + u] = data[src + u]!;
      }
      return dest;
    };
    out.push({ positions: copy(a.positions), normals: copy(a.normals), colors: copy(a.colors), uvs: copy(a.uvs), surface: copy(a.surface), indices: ix });
  }
  return out;
}
