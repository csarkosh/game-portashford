/**
 * The cabins' shut-door leaves drawn: one small mesh to a cabin with `door === 0` (`leafArrays`: four boards and two ledges built about the hinge's foot), on the town's solid material, placed at the hinge and turned about the vertical axis
 * by the one trip state (`doorParts.ts`, `doorTrip.ts`). The static near form draws no leaf for such a cabin, so the leaf is the only one there is, and it is drawn shut (no turn) exactly where the static leaf stood.
 *
 * **Why a mesh of its own, kept whenever the cabin is near, and not a part released when the door trips** (as the lights are): a released part and a moving mesh handing over would each take a frame or more to build, and in between the
 * doorway would show no leaf or two. The leaf is built from `LEAF_BUILD` (180 m; 130 on the low tier), beyond the near form's reach (160) and kept to `LEAF_RELEASE` (215; 170) beyond its hysteresis (200), so it is there before the near
 * form is and goes after it; before then it stands inside the far form's front wall (4 cm in from the wall's outer face), unseen. A trip changes only the mesh's rotation, in place. A leaf is a few dozen vertices.
 *
 * The per-frame path (`seen`) allocates nothing: the records are the pool of `doorParts.ts`, the leaves a list scanned by index, the pose written into the mesh's own fields. A leaf is built (a job of the scheduler) only when a cabin first
 * comes within `LEAF_BUILD`.
 */
import { addToScene, disposeMeshGpu, removeFromScene, setMeshVisible, type Mesh } from "@babylonjs/lite";
import type { ViewFrustumPlane } from "@csarkosh/engine/game/lite/cameraPose";
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import type { CabinPlan } from "../../sim/forest/cabin.js";
import type { RailDraw } from "../town/railParts.js";
import { gpuBytes, type PartStats, type StreamedPart } from "../town/streamedPart.js";
import { packSurface } from "../town/surfacePack.js";
import { createPackedMesh, packedBytes } from "../town/vertexPack.js";
import { leafArrays } from "./cabinGeometry.js";
import { doorsAmong, doorList, type DoorRecord } from "./doorParts.js";
import type { ForestItem } from "./placeParts.js";

/** Built within, kept to, metres from the doorway, by tier. */
export const LEAF_BUILD = 180;
export const LEAF_RELEASE = 215;
export const LEAF_BUILD_LOW = 130;
export const LEAF_RELEASE_LOW = 170;
/** The leaf's bounding sphere for the view's planes: its middle over the hinge's foot, and its radius (the leaf is 0.83 by 1.95 m). */
const LEAF_MID = 1.0;
const LEAF_RADIUS = 1.3;

type Leaf = {
  readonly key: number;
  mesh: Mesh | null;
  owner: object | null;
  /** The stamp of the last frame that named this leaf's cabin. */
  stamp: number;
  shown: boolean;
  /** The quaternion's `y` last written. */
  qy: number;
  vertices: number;
  triangles: number;
  bytes: number;
};

export function createDoorLeaves(host: RenderHost, draw: RailDraw, low: boolean, near: (out: ForestItem[]) => void): StreamedPart {
  const build = low ? LEAF_BUILD_LOW : LEAF_BUILD;
  const release = low ? LEAF_RELEASE_LOW : LEAF_RELEASE;
  const items: ForestItem[] = [];
  const clock = { t: 0 };
  const byKey = new Map<number, Leaf>();
  const leaves: Leaf[] = [];
  let stamp = 0;
  let disposed = false;

  const drop = (leaf: Leaf): void => {
    if (leaf.owner !== null) host.jobs.cancel(leaf.owner);
    leaf.owner = null;
    if (leaf.mesh !== null) {
      removeFromScene(draw.scene, leaf.mesh);
      disposeMeshGpu(leaf.mesh);
      host.uploads.dropped();
      leaf.mesh = null;
    }
  };

  function* job(leaf: Leaf, plan: CabinPlan, hx: number, hz: number): Slices {
    const a = leafArrays(plan);
    const need = packedBytes(a.positions.length / 3, a.indices.length, a.surface.byteLength);
    yield* host.uploads.hold(need);
    if (disposed || !leaves.includes(leaf)) return;
    const mesh = createPackedMesh(draw.engine, "forest_door", a);
    if (draw.textured) mesh.pluginVertexData = packSurface(a.surface);
    mesh.material = draw.materials.solid;
    mesh.renderOrder = draw.orders.solid;
    mesh.position.set(hx, 0, hz);
    mesh.rotationQuaternion.set(0, 0, 0, 1);
    addToScene(draw.scene, mesh);
    host.uploads.stream("geometry", need, 4);
    host.uploads.made();
    leaf.mesh = mesh;
    leaf.owner = null;
    leaf.shown = true;
    leaf.qy = 0;
    leaf.vertices = a.positions.length / 3;
    leaf.triangles = a.indices.length / 3;
    leaf.bytes = gpuBytes(a);
  }

  /** Out of line: a cabin first within reach gets its leaf's job. */
  const begin = (r: DoorRecord): void => {
    const item = r.item as ForestItem;
    const leaf: Leaf = { key: r.key, mesh: null, owner: {}, stamp, shown: true, qy: 0, vertices: 0, triangles: 0, bytes: 0 };
    byKey.set(r.key, leaf);
    leaves.push(leaf);
    host.jobs.begin(leaf.owner as object, job(leaf, item.cabin as CabinPlan, r.hx, r.hz), false, "forest_door");
  };

  /** Out of line: a leaf let go and forgotten. */
  const forget = (index: number): void => {
    const leaf = leaves[index] as Leaf;
    drop(leaf);
    byKey.delete(leaf.key);
    leaves.splice(index, 1);
  };

  return {
    // Not held: a leaf is one small slab, begun when the camera comes within `build` of its door.
    hold() {},
    holding: () => 0,
    seen(planes: readonly ViewFrustumPlane[]) {
      if (disposed) return;
      clock.t = performance.now() / 1000;
      near(items);
      const n = doorsAmong(items, host.pose, clock);
      const list = doorList();
      stamp++;
      for (let k = 0; k < n; k++) {
        const r = list[k] as DoorRecord;
        const leaf = byKey.get(r.key);
        if (leaf === undefined) {
          if (r.d < build) begin(r);
          continue;
        }
        leaf.stamp = stamp;
        const mesh = leaf.mesh;
        if (mesh === null) continue;
        if (r.d > release) {
          drop(leaf);
          continue;
        }
        if (leaf.qy !== r.qy) {
          leaf.qy = r.qy;
          mesh.rotationQuaternion.y = r.qy;
          mesh.rotationQuaternion.w = r.qw;
        }
        let want = true;
        for (let p = 0; p < planes.length; p++) {
          const plane = planes[p] as ViewFrustumPlane;
          if (plane.normal.x * r.hx + plane.normal.y * (r.y + LEAF_MID) + plane.normal.z * r.hz + plane.d <= -LEAF_RADIUS) {
            want = false;
            break;
          }
        }
        if (want !== leaf.shown) {
          leaf.shown = want;
          setMeshVisible(mesh, want);
        }
      }
      // A leaf whose cabin is past the ask, or whose record fell out of the pool, is let go.
      for (let k = leaves.length - 1; k >= 0; k--) if ((leaves[k] as Leaf).stamp !== stamp || (leaves[k] as Leaf).mesh === null && (leaves[k] as Leaf).owner === null) forget(k);
    },
    stats() {
      const out: PartStats = { items: 0, meshes: 0, vertices: 0, triangles: 0, bytes: 0, pending: 0, byLod: [0, 0] };
      for (const leaf of leaves) {
        if (leaf.mesh !== null) {
          out.items++;
          out.meshes++;
          out.vertices += leaf.vertices;
          out.triangles += leaf.triangles;
          out.bytes += leaf.bytes;
          out.byLod[0]++;
        }
        if (leaf.owner !== null) out.pending++;
      }
      return out;
    },
    dispose() {
      disposed = true;
      for (const leaf of leaves) drop(leaf);
      leaves.length = 0;
      byKey.clear();
    },
  };
}
