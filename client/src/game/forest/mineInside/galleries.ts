import type { MeshArrays } from "../../town/meshBuilder.js";
import type { InsideRoom } from "../../../sim/inside/rooms.js";
import type { Descent } from "../../../sim/forest/descent.js";

// A gallery is a whole straight plus half its two connecting tunnels.
// Keep the bend at either end visible. A second bend is always solid rock.
/** Which gallery a place of the mine is drawn with: its level's, or the last hall's (4). */
export function galleryOf(work: Descent, s: number, d: number): number {
  return work.finale && s > 119 && d > 80 ? 4 : Math.min(3, Math.max(0, Math.round((d - work.landings[0]!.d) / 27)));
}
/** Whether a gallery is drawn for an eye at `s`, `d`: a level by how far across the levels the eye is, wherever along them, since a wide mine's levels run past the last hall's side. */
export function galleryShown(work: Descent, i: number, s: number, d: number): boolean {
  return i === 4 ? d > 66 && s > 52 : Math.abs(d - work.landings[i]!.d) < 41;
}

export function galleryMeshes(a: MeshArrays, room: InsideRoom, work: Descent): MeshArrays[] {
  const indices = a.indices;
  const band = new Uint8Array(indices.length / 3);
  const chunks=work.finale?5:4;
  const counts = new Int32Array(chunks);
  const n = a.positions.length / 3;
  const remap = new Int32Array(n);
  const from = new Int32Array(n);
  for (let i = 0; i < indices.length; i += 3) {
    const v = indices[i]! * 3;
    const d = -(a.positions[v]! - room.ox) * room.nx - (a.positions[v + 2]! - room.oz) * room.nz;
    const s=(a.positions[v]!-room.ox)*room.tx+(a.positions[v+2]!-room.oz)*room.tz;
    const j = galleryOf(work, s, d);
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
