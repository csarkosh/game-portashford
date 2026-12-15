/**
 * A room's geometry made off the page's thread, before the player clicks its door (`insideParts.ts` posts, `insideBuild.worker.ts` serves). The page makes the room's work
 * (`insideWork`, `insideGeometry.ts`: it reads the plan and the terrain, and is cheap) and posts it; `serveBuild` makes the arrays from it (`insideArrays`: the lighting and
 * the faces, nine tenths of what a room costs) and posts them back with every typed array handed over, so the page's part of entering a room is only to lay the layers,
 * pack the mesh and upload it.
 *
 * Nothing here reads the plan or the terrain: the work is plain data (a test holds it to `structuredClone`). The module state the arrays are made from is the module constants
 * of the builders (the materials, `townLayers`), which a worker has as the page has; the builder's own side table of faces with no back is read only by tests, and
 * `MeshBuilder.trace` and the sign shop's `NOLIFE` are measuring switches that are off in a worker.
 */
import type { Detail } from "./townTypes.js";
import { insideArrays, type InsideArrays, type InsideWork } from "./insideArrays.js";
import type { MeshArrays } from "./meshBuilder.js";
import type { InsideRoom } from "../../sim/inside/rooms.js";
import { navDataOf, type NavData } from "./room/roomNav.js";

/** The key a room's arrays are kept and asked for by: the world, the room, and what the build depends on besides (the detail and whether the panes are a layer of their own). */
export function buildKey(seed: number, roomId: number, detail: Detail, glass: boolean): string {
  return `${seed}:${roomId}:${detail}:${glass ? "glass" : "plain"}`;
}

/** What the page posts: build this room's arrays from this work. */
export type BuildRequest = { readonly op: "build"; readonly key: string; readonly work: InsideWork; /** A grocery whose walkable grid and routes are made with its arrays (`room/roomNav.ts`), or null for another room. */ readonly nav?: InsideRoom | null };

/** What the page posts to warm the worker: nothing to do, answered with `ready` once its script is loaded and its modules are evaluated (the first request is then served at once). */
export type HelloRequest = { readonly op: "hello" };

/** What the worker is sent. */
export type BuildMessage = BuildRequest | HelloRequest;

/** What the worker answers: the arrays (every typed array of them handed over), with the worker's own time; or why it could not. */
export type BuildReply =
  | { readonly op: "built"; readonly key: string; readonly arrays: InsideArrays; readonly ms: number; /** The room's nav data, made in the same go (null where none was asked for or it could not be made). */ readonly nav?: NavData | null }
  | { readonly op: "failed"; readonly key: string; readonly why: string }
  | { readonly op: "ready" };

/** Every distinct buffer of the typed arrays of a room's arrays, for a post's transfer list. */
export function transferOf(a: InsideArrays): ArrayBuffer[] {
  const seen = new Set<ArrayBuffer>();
  for (const m of [a, a.through, a.outside]) {
    if (m === undefined || m === null) continue;
    for (const arr of [m.positions, m.normals, m.colors, m.uvs, m.surface, m.indices]) seen.add(arr.buffer as ArrayBuffer);
  }
  return [...seen];
}

/** Every distinct buffer of a nav's data, for a post's transfer list. */
export function navTransferOf(n: NavData): ArrayBuffer[] {
  const seen = new Set<ArrayBuffer>([n.ok.buffer as ArrayBuffer, n.anchors.buffer as ArrayBuffer]);
  for (const p of n.parents) if (p !== null) seen.add(p.buffer as ArrayBuffer);
  for (const r of n.routes) if (r.pts !== null) seen.add(r.pts.buffer as ArrayBuffer);
  return [...seen];
}

/** One request served: the reply is posted with its arrays in the transfer list. A throw is a `failed` reply, never an error of the worker. */
export function serveBuild(msg: BuildRequest, post: (reply: BuildReply, transfer: Transferable[]) => void, clock: () => number = () => performance.now()): void {
  const t0 = clock();
  let arrays: InsideArrays;
  try {
    arrays = insideArrays(msg.work);
  } catch (error) {
    post({ op: "failed", key: msg.key, why: error instanceof Error ? error.message : String(error) }, []);
    return;
  }
  // The room's nav, where one is asked for (a failure of it leaves the page to make it as it always did).
  let nav: NavData | null = null;
  if (msg.nav !== undefined && msg.nav !== null) {
    try {
      nav = navDataOf(msg.nav);
    } catch {
      nav = null;
    }
  }
  post({ op: "built", key: msg.key, arrays, ms: clock() - t0, nav }, nav === null ? transferOf(arrays) : [...transferOf(arrays), ...navTransferOf(nav)]);
}

/** One message served: a hello is answered `ready`, a request is built (`serveBuild`). */
export function serveMessage(msg: BuildMessage, post: (reply: BuildReply, transfer: Transferable[]) => void, clock?: () => number): void {
  if (msg.op === "hello") post({ op: "ready" }, []);
  else serveBuild(msg, post, clock);
}

/** A copy of what a build keeps hold of or changes: the surface and uvs (the layers are laid on them in place), and the positions and indices (a mesh may hold them as they are). */
function copyOf(m: MeshArrays): MeshArrays {
  return { positions: m.positions.slice(), normals: m.normals, colors: m.colors, uvs: m.uvs.slice(), surface: m.surface.slice(), indices: m.indices.slice() };
}

/**
 * Cached arrays, ready to be made a mesh of and changed: copies of what `retargetLayers` changes and the mesh may keep (`copyOf`), so the cache's own stay as they were made. The
 * normals and colours are shared: packing them reads them and makes new arrays.
 */
export function copiedForUse(a: InsideArrays): InsideArrays {
  return { ...copyOf(a), through: a.through === undefined || a.through === null ? a.through : copyOf(a.through), outside: a.outside === undefined || a.outside === null ? a.outside : copyOf(a.outside) };
}
