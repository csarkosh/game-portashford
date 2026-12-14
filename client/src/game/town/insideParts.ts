/**
 * The room a player walks into, as meshes: the renderer's side of `insideGeometry.ts`.
 *
 * - **Where the local player is.** `where` is the room's id while the player's phase is INSIDE or GOING_OUT, else 0. The room to have built is
 *   that, or the room being entered once the hold at its door is past its first 12 ticks, when the screen is already dark, so the build's hitch
 *   is not seen; a player who is simply INSIDE with nothing built (a join, a console command) has it built at once. A room is built whole and at
 *   once (a few thousand polygons), and never kept while the player is in the street: it is let go the frame the phase is OUTSIDE again.
 * - **Its own material.** The town's solid material without the wet look (a floor indoors is not wet with the rain), which is the one thing the
 *   engine's air is not: the air also carries the display curve and the grade on the tiers that have no post chain, so a material without it
 *   would come out another colour. It stays.
 * - **Rain.** The mesh is NOT registered as hard cover. The engine draws drips under hard cover (the canopy's water, a state it keeps ten minutes), which a roof there
 *   would show in the room; with no cover under the room they are not covered by anything. No streak falls because the view's rain is put out while the player is in a room
 *   (`insideWeather.ts`, which also says why the lens needs that).
 * - **The town is hidden while the player is inside** (phase INSIDE only): it is below the floor and costs frame time. It is shown again in
 *   GOING_OUT, so the street is there when the screen clears (`hidesTown`, read by `townParts.ts`).
 * - **The room's own textures** (`interiorTextures.ts`, imported here and nowhere else). A room drawn from a design (`design.legacy` false) is drawn on the rooms'
 *   own arrays (`interior.layers.json`: marble, carpet, oak, dark wood, cloth, glazed tile, cane and the few outdoor layers the rooms use), which are fetched
 *   and made the first time the local player starts to walk into such a room (the first frame of the hold at its door) or is put straight in one, never with
 *   the town, and kept for the session. The room is built once they are ready, and until then the part tells the session that the room is not drawn
 *   (`insideReady.ts`), which keeps the screen dark. If they do not load (a warning, once) the room is built on the town's arrays, as the rooms were drawn before they had a
 *   set (`insideLayers.ts` lays the room's layers on whichever arrays it is drawn on), so a player is never left in the dark. A room drawn the old way
 *   (`legacy`) never waits for them and never reads them.
 * - **The player's room's door leaf** (`roomLeaf.ts`): a mesh in each pose made with a room that has a lock, the shut one shown across the doorway while the local player has no key and the open one
 *   against the closet wall once they have it; the key's arrival only switches which is shown, and both are dropped with the room.
 * - **People.** `insidePeople` stands copies of each room's unit's people in the hidden room, over the whole room, for `peopleParts.ts` to show
 *   while the local player is where that room is.
 */
import { addToScene, disposeMeshGpu, removeFromScene, setMeshVisible, type Mesh, type PbrMaterialProps, type SceneContext, type EngineContext } from "@babylonjs/lite";
import type { FrameUploads } from "@csarkosh/engine/game/lite/frameUploads";
import { DOOR_TICKS, GOING_IN, GOING_OUT, OUTSIDE, arriveOut, fromRoom, isInRoom, isMinePlace, isVillagePlace, insideRooms, roomOf, type Inside, type InsideRoom } from "../../sim/inside/rooms.js";
import { buildingLevels } from "./buildingGeometry.js";
import { heldBy, tradeAt } from "./handHeld.js";
import { unitHours } from "./hours.js";
import { buildKey, copiedForUse, type BuildMessage, type BuildReply, type BuildRequest } from "./insideBuild.js";
import { insideGeometry, insideWork, type InsideArrays } from "./insideGeometry.js";
import { recordBuild, roomDebug, useSeed } from "./roomDebug.js";
import { retargetLayers } from "./insideLayers.js";
import { leafArrays } from "./roomLeaf.js";
import { createInteriorTextures } from "./interiorTextures.js";
import { setRoomDrawn } from "../insideReady.js";
import { takeStackedMs, type MeshArrays } from "./meshBuilder.js";
import { takeBakeMs } from "./designGeometry.js";
import { biteArrays, rimOf, servedArrays, type Served } from "../needs/served.js";
import { isDrink, liftPlace, type Lifted, type Sip } from "../needs/sips.js";
import { HEAD_AHEAD, HEAD_HEIGHT, waterArrays, waterDrop } from "../needs/showerWater.js";
import { spotOfRoom } from "../needs/seatedView.js";
import { PERSON_MODELS, roomPeople, type Activity, type PersonModel } from "./people.js";
import type { PlacedPerson } from "./peopleParts.js";
import { xd, xp } from "./roomKit.js";
import { grocerySlots, holdWarm, stepWarm, warmNear } from "./room/roomLife.js";
import { primeNav } from "./room/roomNav.js";
import { packSurface } from "./surfacePack.js";
import type { TownTextureSet } from "./townMaterial.js";
import type { Detail, TownGround } from "./townTypes.js";
import { createPackedMesh, packedBytes } from "./vertexPack.js";

/** How many ticks into the hold at the street door the room is built: the screen is dark by then (the hold is `DOOR_TICKS` and the fade takes the first of it). */
export const BUILD_AFTER = 12;

/** How near a room's street door (metres) the local player must be on foot for its arrays to be made ahead in the worker (`insideBuild.ts`). */
export const PREBUILD_NEAR = 8;
/** How many frames between two looks for a room to make ahead. */
export const PREBUILD_EVERY = 10;
/** How many rooms' arrays are kept made, oldest let go first. */
export const PREBUILD_KEEP = 2;
/**
 * The longest a room's build is put off for the worker (ms), counted from the first frame it could have been built: after it the page builds the room itself. A put-off build costs no frame time (the screen is
 * dark and the player can walk on the design), a build on the page is a hitch, so the page waits for a worker that is working.
 */
export const PREBUILD_WAIT_MS = 1500;

/** The id of the room the player is where: its id in INSIDE and GOING_OUT, else 0. */
export function whereOf(inside: Inside | undefined): number {
  return inside !== undefined && (isInRoom(inside) || inside.phase === GOING_OUT) ? inside.place : 0;
}

/** The id of the room to have built: the one the player is where, or the one being entered once the screen is dark; else 0. */
export function wantedOf(inside: Inside | undefined): number {
  if (inside === undefined) return 0;
  if (inside.phase === GOING_IN && inside.ticks <= DOOR_TICKS - BUILD_AFTER) return inside.place;
  return whereOf(inside);
}

/** Whether the town is hidden: while the player is inside, and not while they are on the way out. */
export function hidesTown(inside: Inside | undefined): boolean {
  return inside !== undefined && isInRoom(inside);
}

/**
 * Whether the screen may show the room the player is where: in no room, or the room is built, or there is no such room to build. A village's room that cannot be resolved yet (its village is not made, or another is being made: `villageRoomOf`
 * answers undefined for "not now" as for "none") is not "no such room": the screen stays dark until it can be built, and does not unveil on nothing.
 */
export function roomShown(here: number, built: number, room: InsideRoom | undefined): boolean {
  return here === 0 || built === here || (room === undefined && !isVillagePlace(here));
}

/** What `insideParts` is made with: the renderer's pieces, and the world. */
export type InsideHost = {
  readonly engine: EngineContext;
  readonly scene: SceneContext;
  /** The town's solid material without the wet look (`townParts.ts`). */
  readonly material: PbrMaterialProps;
  /** Where the material draws among the scenery. */
  readonly order: number;
  /** Whether the material wears the town's textures, which want the surface data packed. */
  readonly textured: boolean;
  readonly ground: TownGround;
  readonly detail: Detail;
  readonly uploads: FrameUploads;
  /**
   * The material of a pane seen through out of focus (`townParts.ts`: the town's `through` material, which reads the frame the opaque draws left and is drawn first after the break) and where it draws; null where the
   * renderer keeps no frame behind its glass, and the room's windows are the opaque sheets they were. The room's panes are a mesh of their own (`insideGeometry`'s `through`), drawn with it.
   */
  readonly through: { readonly material: PbrMaterialProps; readonly order: number } | null;
  /**
   * What the rooms' own textures need of the renderer (`townParts.ts`): null where the town has no textures at all. `make` is given the arrays when they have been
   * made and returns the material that reads them (the town's indoor material, on the rooms' layers) and what to tell it when they have landed.
   */
  readonly interior: {
    readonly low: boolean;
    readonly signal: AbortSignal;
    make(textures: TownTextureSet): { readonly material: PbrMaterialProps; landed(filled: boolean): void };
  } | null;
  /** Makes the worker that makes rooms' arrays ahead (`insideBuild.worker.ts`): called once, the first time a room is to be made ahead. Not given, the real worker where the page has `Worker`; a test hands a fake. May throw: the page then builds every room itself. */
  readonly worker?: () => BuildWorker;
  /** The page's clock in ms (`performance.now`); a test's own. */
  readonly clock?: () => number;
};

/** As much of a worker as the part uses: a request posted, a reply or a failure heard. */
export type BuildWorker = {
  post(message: BuildMessage): void;
  onmessage: ((reply: BuildReply) => void) | null;
  onerror: (() => void) | null;
  terminate?(): void;
};

/** The real worker: a module worker Vite bundles from this `new URL`, as the world's and the cold open's are. */
function realWorker(): BuildWorker {
  const w = new Worker(new URL("./insideBuild.worker.ts", import.meta.url), { type: "module", name: "inside-build" });
  const out: BuildWorker = { post: (m) => w.postMessage(m), onmessage: null, onerror: null, terminate: () => w.terminate() };
  w.onmessage = (e: MessageEvent<BuildReply>) => out.onmessage?.(e.data);
  w.onerror = () => out.onerror?.();
  w.onmessageerror = () => out.onerror?.();
  return out;
}

export type InsideParts = {
  /** One frame: where the local player is by the rooms (undefined for a state with no record of it), and whether they have the room key. Builds the room or lets it go. */
  frame(inside: Inside | undefined, keyed?: boolean, x?: number, z?: number): void;
  /**
   * The thing the local player was served and is eating or drinking, on their table (`game/needs/served.ts`), or null for none, and how far through it they are (`game/needs/sips.ts`):
   * made when it first shows, made again as its level goes down, and let go when it does not show.
   */
  serve(served: Served | null, sip: Sip): void;
  /** Places what was served for the frame's eye: on the table, or (a glass, or a bite of the food) lifted to the mouth. `yaw` is the eye's. */
  lift(ex: number, ey: number, ez: number, yaw: number): void;
  /** The water running from the head of each shower of the built room whose spot id is in `spots` (the players washing there), at `seconds` of the frame's clock. */
  water(spots: readonly number[], seconds: number): void;
  /** The id of the room that is built, or 0. */
  built(): number;
  dispose(): void;
};

/** A room's arrays made ahead, as they were made: kept pristine, with the worker's time. */
type Made = { readonly arrays: InsideArrays; readonly ms: number };

/** Where the rooms' own textures are: not asked for, being fetched, landed, or not loaded (the town's are used). */
type Textures = "idle" | "loading" | "ready" | "failed";

export function createInsideParts(host: InsideHost): InsideParts {
  // The rig's read-out of builds (`roomDebug.ts`): made once, told which world is drawn.
  roomDebug();
  useSeed(host.ground.seed);
  let room = 0;
  let mesh: Mesh | null = null;
  let glass: Mesh | null = null;
  let outsideMesh: Mesh | null = null;
  // The room's door leaf in both poses, made with the room; the one shown is the pose the key's state asks for.
  let leafShutMesh: Mesh | null = null;
  let leafOpenMesh: Mesh | null = null;
  let leafShutShown = true;
  // The served item's mesh, and the key of what it is (the room, the seat and the item).
  let servedMesh: Mesh | null = null;
  let servedKey = "";
  // A bite of a food item, made with it and shown while it is lifted to the mouth; and the served thing and its sip, kept for the placing after the frame's eye settles.
  let biteMesh: Mesh | null = null;
  let biteShown = false;
  let servedNow: Served | null = null;
  const sipNow: Sip = { lift: 0, left: 1, inHand: false };
  const lifted: Lifted = { x: 0, y: 0, z: 0, q: [0, 0, 0, 1] };
  // The water of each running shower, by its spot id (a lodging has one; more only if a design gives more), and the spray's arrays, made the first time water runs.
  const sprays: { spot: number; mesh: Mesh }[] = [];
  let sprayArrays: MeshArrays | null = null;
  let textures: Textures = "idle";
  let rooms: { readonly material: PbrMaterialProps; landed(filled: boolean): void } | null = null;
  setRoomDrawn(false);

  // The rooms' arrays made ahead by the worker (`insideBuild.ts`): by key, at most `PREBUILD_KEEP`, the oldest first; pristine (a build is given copies). The one request in flight, and the keys that failed (built by the page).
  const clock = host.clock ?? ((): number => performance.now());
  const cache = new Map<string, Made>();
  const failed = new Set<string>();
  let inflight: string | null = null;
  let inflightRoom: InsideRoom | null = null;
  let worker: BuildWorker | null = null;
  let workerOff = host.worker === undefined && typeof Worker !== "function";
  let closed = false;
  // Whether the worker has answered its hello, and whether it has been made (it is warmed on the first frame).
  let ready = false;
  let warmed = false;
  // The room the player has asked for (the hold or the room itself) whose arrays are not there yet: asked for as soon as the worker is free.
  let wantedNow: InsideRoom | null = null;
  // When the room being waited for was first put off for the worker, and the frame count for the throttled look.
  let waitingSince = -1;
  let waitingRoom = 0;
  let frames = 0;

  const keyOf = (r: InsideRoom): string => buildKey(host.ground.seed, r.id, host.detail, host.through !== null && host.textured);
  const heard = (reply: BuildReply): void => {
    if (closed) return;
    if (reply.op === "ready") {
      ready = true;
      return;
    }
    if (reply.key !== inflight) return;
    inflight = null;
    const asked = inflightRoom;
    inflightRoom = null;
    if (reply.op === "failed") {
      console.warn("a room's arrays could not be made ahead; the page makes them:", reply.why);
      failed.add(reply.key);
      return;
    }
    if (cache.has(reply.key)) return;
    cache.set(reply.key, { arrays: reply.arrays, ms: reply.ms });
    // A grocery's nav came with them: kept for its first `navOf`, so that entering it builds none.
    if (reply.nav !== undefined && reply.nav !== null && asked !== null) primeNav(asked, reply.nav);
    while (cache.size > PREBUILD_KEEP) cache.delete(cache.keys().next().value as string);
    // A room the player is waiting for goes next (what was in flight has finished into the cache, and is kept while there is room for it).
    if (wantedNow !== null) ask(wantedNow);
  };
  /** Makes the worker (once) and says hello to it, so that its script loads and its modules evaluate before the first room is asked for. False if there is none. */
  const start = (): boolean => {
    if (worker !== null) return true;
    if (workerOff || closed) return false;
    try {
      worker = (host.worker ?? realWorker)();
      worker.onmessage = heard;
      worker.onerror = () => {
        // The worker is lost: what it was making is the page's, and it is not asked again.
        workerOff = true;
        ready = false;
        if (inflight !== null) failed.add(inflight);
        inflight = null;
      };
      worker.post({ op: "hello" });
    } catch (error) {
      console.warn("the room worker could not be made; the page makes the rooms:", error);
      worker = null;
      workerOff = true;
      return false;
    }
    return true;
  };
  /** Asks the worker to make a room's arrays, if it is not made, not being made, not failed, and nothing else is being made. Whether the room's key is now in flight. */
  const ask = (r: InsideRoom): boolean => {
    const key = keyOf(r);
    if (inflight === key) return true;
    if (workerOff || closed || inflight !== null || cache.has(key) || failed.has(key)) return false;
    let work: BuildRequest["work"];
    try {
      work = insideWork(host.ground, r, host.detail, host.through !== null && host.textured);
    } catch (error) {
      // A room the plan cannot make work of: the page's own build will say so as it always did.
      console.warn("a room's work could not be made ahead:", error);
      failed.add(key);
      return false;
    }
    try {
      if (!start()) return false;
      (worker as BuildWorker).post({ op: "build", key, work, nav: r.name === "grocery" && r.site === undefined ? r : null });
    } catch (error) {
      console.warn("the room worker could not be used; the page makes the rooms:", error);
      workerOff = true;
      return false;
    }
    inflight = key;
    inflightRoom = r;
    return true;
  };

  /**
   * The town's room whose street door's point (where a player arrives out, `arriveOut`) is nearest and within `PREBUILD_NEAR` metres of (x, z). A village's room is not looked for here (the village's doors are found by
   * `villageDoorAt`, only when a hull is at one): it is asked for on the first frame of its hold, as the town's rooms are when the click comes before this look.
   */
  const nearestDoor = (x: number, z: number): InsideRoom | undefined => {
    let best: InsideRoom | undefined;
    let bestD = PREBUILD_NEAR * PREBUILD_NEAR;
    const all = insideRooms(host.ground.seed);
    for (let i = 0; i < all.length; i++) {
      const r = all[i] as InsideRoom;
      const out = arriveOut(r);
      const d = (out.x - x) * (out.x - x) + (out.z - z) * (out.z - z);
      if (d <= bestD) {
        best = r;
        bestD = d;
      }
    }
    return best;
  };

  /** Fetches and makes the rooms' arrays, once: the first time it is called, and never if there is nowhere to put them. */
  const fetchTextures = (): void => {
    if (textures !== "idle") return;
    const interior = host.interior;
    if (interior === null || !host.textured) {
      textures = "failed";
      return;
    }
    textures = "loading";
    try {
      const arrays = createInteriorTextures(host.engine, interior.low, interior.signal, (filled) => {
        textures = filled ? "ready" : "failed";
        rooms?.landed(filled);
      });
      rooms = interior.make(arrays);
    } catch (error) {
      // The arrays could not be made (no device to make them on): the rooms are drawn on the town's.
      console.warn("the rooms' texture arrays could not be made; the room is drawn with the town's textures:", error);
      textures = "failed";
    }
  };

  const dropMesh = (m: Mesh): void => {
    removeFromScene(host.scene, m);
    disposeMeshGpu(m);
    host.uploads.dropped();
  };
  const dropServed = (): void => {
    servedNow = null;
    if (biteMesh !== null) dropMesh(biteMesh);
    biteMesh = null;
    biteShown = false;
    if (servedMesh === null) return;
    dropMesh(servedMesh);
    servedMesh = null;
    servedKey = "";
  };
  const makeMesh = (name: string, a: MeshArrays): Mesh => {
    const made = createPackedMesh(host.engine, name, a);
    if (host.textured) made.pluginVertexData = packSurface(a.surface);
    made.material = host.material;
    made.renderOrder = host.order;
    addToScene(host.scene, made);
    host.uploads.count("geometry", packedBytes(a.positions.length / 3, a.indices.length, a.surface.byteLength), 4);
    host.uploads.made();
    return made;
  };

  const dropSprays = (): void => {
    for (const sp of sprays) dropMesh(sp.mesh);
    sprays.length = 0;
  };

  const dropLeaf = (): void => {
    if (leafShutMesh !== null) dropMesh(leafShutMesh);
    if (leafOpenMesh !== null) dropMesh(leafOpenMesh);
    leafShutMesh = null;
    leafOpenMesh = null;
  };

  /** One pose of the built room's lock's leaf, hidden; none for a room with no lock. */
  const leafOf = (r: InsideRoom, shut: boolean): Mesh | null => {
    const a = leafArrays(host.ground, r, shut);
    if (a === null) return null;
    const own = !r.design.legacy && textures === "ready" && rooms !== null;
    if (host.textured && !r.design.legacy) retargetLayers(a, own ? "interior" : "town");
    const m = makeMesh(`inside_${r.id}_leaf_${shut ? "shut" : "open"}`, a);
    if (own && rooms !== null) m.material = rooms.material;
    setMeshVisible(m, false);
    return m;
  };

  /** Both poses of the leaf, made when the room is built; the pose for the key's state is shown. */
  const makeLeaves = (r: InsideRoom, keyed: boolean): void => {
    dropLeaf();
    leafShutMesh = leafOf(r, true);
    leafOpenMesh = leafOf(r, false);
    showLeaf(keyed);
  };

  /** Shows the shut leaf without the key and the open one with it. */
  const showLeaf = (keyed: boolean): void => {
    if (leafShutMesh !== null) setMeshVisible(leafShutMesh, !keyed);
    if (leafOpenMesh !== null) setMeshVisible(leafOpenMesh, keyed);
    leafShutShown = !keyed;
  };

  const drop = (): void => {
    dropLeaf();
    dropSprays();
    if (outsideMesh !== null) {
      removeFromScene(host.scene, outsideMesh);
      disposeMeshGpu(outsideMesh);
      host.uploads.dropped();
      outsideMesh = null;
    }
    if (glass !== null) {
      removeFromScene(host.scene, glass);
      disposeMeshGpu(glass);
      host.uploads.dropped();
      glass = null;
    }
    if (mesh === null) return;
    removeFromScene(host.scene, mesh);
    disposeMeshGpu(mesh);
    host.uploads.dropped();
    mesh = null;
    room = 0;
  };

  const build = (r: InsideRoom, ahead: Made | null, waitMs: number): void => {
    const t0 = performance.now();
    takeStackedMs();
    takeBakeMs();
    // Made ahead: the cache's arrays stay as they were made, and the build is given copies of what it changes or a mesh may keep (`copiedForUse`).
    const a = ahead === null ? insideGeometry(host.ground, r, host.detail, undefined, host.through !== null && host.textured) : copiedForUse(ahead.arrays);
    const t1 = performance.now();
    const geometryMs = t1 - t0;
    const bakeMs = takeBakeMs();
    const stackedMs = takeStackedMs();
    let retargetMs = 0;
    let packMs = 0;
    // A designed room is drawn on the rooms' own arrays if they landed, else on the town's (`insideLayers.ts`).
    const own = !r.design.legacy && textures === "ready" && rooms !== null;
    const t2 = performance.now();
    if (host.textured && !r.design.legacy) retargetLayers(a, own ? "interior" : "town");
    const t3 = performance.now();
    retargetMs += t3 - t2;
    const made = createPackedMesh(host.engine, `inside_${r.id}`, a);
    if (host.textured) made.pluginVertexData = packSurface(a.surface);
    packMs += performance.now() - t3;
    made.material = own && rooms !== null ? rooms.material : host.material;
    made.renderOrder = host.order;
    addToScene(host.scene, made);
    host.uploads.count("geometry", packedBytes(a.positions.length / 3, a.indices.length, a.surface.byteLength), 4);
    host.uploads.made();
    mesh = made;
    let outsideVertices = 0;
    let glassVertices = 0;
    // The street and the yard outside its windows: a mesh of its own on the same material, lit by the scene (`roomOutside.ts`).
    const o = a.outside;
    if (o !== undefined && o !== null) {
      const s2 = performance.now();
      if (host.textured && !r.design.legacy) retargetLayers(o, own ? "interior" : "town");
      const s3 = performance.now();
      retargetMs += s3 - s2;
      const scenery = createPackedMesh(host.engine, `inside_${r.id}_outside`, o);
      if (host.textured) scenery.pluginVertexData = packSurface(o.surface);
      packMs += performance.now() - s3;
      scenery.material = own && rooms !== null ? rooms.material : host.material;
      scenery.renderOrder = host.order;
      addToScene(host.scene, scenery);
      host.uploads.count("geometry", packedBytes(o.positions.length / 3, o.indices.length, o.surface.byteLength), 4);
      host.uploads.made();
      outsideMesh = scenery;
      outsideVertices = o.positions.length / 3;
    }
    // The panes: their own mesh, an opaque draw after the break that reads the sky and the far land out of focus (`roomGlass.ts`).
    const g = a.through;
    if (g !== undefined && g !== null && host.through !== null) {
      const g2 = performance.now();
      const sheet = createPackedMesh(host.engine, `inside_${r.id}_glass`, g);
      sheet.pluginVertexData = packSurface(g.surface);
      packMs += performance.now() - g2;
      sheet.material = host.through.material;
      sheet.renderOrder = host.through.order;
      sheet.afterBreak = true;
      addToScene(host.scene, sheet);
      host.uploads.count("geometry", packedBytes(g.positions.length / 3, g.indices.length, g.surface.byteLength), 4);
      host.uploads.made();
      glass = sheet;
      glassVertices = g.positions.length / 3;
    }
    room = r.id;
    const buildMs = performance.now() - t0;
    recordBuild({
      id: r.id, name: r.name, vertices: a.positions.length / 3, triangles: a.indices.length / 3, bytes: packedBytes(a.positions.length / 3, a.indices.length, a.surface.byteLength), buildMs, parts: { geometryMs, bakeMs, stackedMs, retargetMs, packMs, uploadMs: Math.max(0, buildMs - geometryMs - retargetMs - packMs) }, own, outsideVertices, glassVertices, ready,
      source: ahead === null ? "sync" : "worker", waitMs, workerMs: ahead === null ? 0 : ahead.ms,
    });
  };

  return {
    frame(inside, keyed = false, x, z) {
      frames++;
      // The worker is made and warmed on the first frame, so that its first room is not waited on its script's load.
      if (!warmed) {
        warmed = true;
        start();
      }
      const here = whereOf(inside);
      // A mine is not drawn here (the forest's own part draws it, and says whether it is drawn): this part holds nothing of it, builds nothing, and leaves `setRoomDrawn` to that part.
      if (isMinePlace(here) || isMinePlace(wantedOf(inside)) || (inside !== undefined && inside.phase === GOING_IN && isMinePlace(inside.place))) {
        if (room !== 0) drop();
        return;
      }
      // The rooms' arrays are asked for as the player starts to walk into a designed room, or finds themselves in one.
      const going = inside !== undefined && inside.phase === GOING_IN ? inside.place : here;
      // A grocery's people are where the schedule has them before it is shown: its warm-up, if it was not done ahead, goes on here in slices (`roomLife.ts`).
      let lifeOk = true;
      if (going !== 0) {
        const target = roomOf(host.ground.seed, going);
        if (target !== undefined && !target.design.legacy) fetchTextures();
        if (target !== undefined) lifeOk = holdWarm(target);
      }
      // On foot in the street, near a room's street door: its arrays are made ahead (a look every `PREBUILD_EVERY` frames).
      if (x !== undefined && z !== undefined && (inside === undefined || inside.phase === OUTSIDE) && frames % PREBUILD_EVERY === 0) {
        const near = nearestDoor(x, z);
        if (near !== undefined) {
          ask(near);
          // A grocery near whose door the player is gets its people found where the schedule has them, a little each frame (its nav came with its arrays).
          warmNear(near);
        }
      }
      if (x !== undefined && z !== undefined && (inside === undefined || inside.phase === OUTSIDE || inside.phase === GOING_IN)) stepWarm(x, z, here);
      // The click came: a room not made ahead is asked for now (the hold's first frames are lit and the build waits for the screen to go dark).
      if (inside !== undefined && inside.phase === GOING_IN) {
        const target = roomOf(host.ground.seed, inside.place);
        if (target !== undefined) ask(target);
      }
      const want = wantedOf(inside);
      if (want !== room) {
        drop();
        const r = want === 0 ? undefined : roomOf(host.ground.seed, want);
        // A designed room waits for its textures, and the screen with it (`insideReady.ts`); a failed fetch is no reason to wait.
        if (r !== undefined && (r.design.legacy || textures !== "loading")) {
          const key = keyOf(r);
          const made = cache.get(key) ?? null;
          if (waitingRoom !== r.id) {
            waitingRoom = r.id;
            waitingSince = -1;
          }
          // Being made ahead: put off, as for the textures, and the screen stays dark; until the worker answers or `PREBUILD_WAIT_MS` has passed.
          const late = waitingSince >= 0 && clock() - waitingSince >= PREBUILD_WAIT_MS;
          // Not made yet: asked for now if the worker is free, else when what it is making is done (`wantedNow`, in `heard`); the page builds only where the worker cannot, or after `PREBUILD_WAIT_MS`.
          if (made === null && !late) {
            wantedNow = r;
            ask(r);
          }
          // Asking can find the worker unusable (it could not be made, or the room's work could not): then the page builds.
          if (made === null && !late && !workerOff && !failed.has(key)) {
            if (waitingSince < 0) waitingSince = clock();
          } else {
            wantedNow = null;
            build(r, made, waitingSince < 0 ? 0 : clock() - waitingSince);
            makeLeaves(r, keyed);
            waitingRoom = 0;
            waitingSince = -1;
          }
        } else wantedNow = null;
      } else if (room !== 0 && leafShutShown === keyed) {
        // The key came (or went): the other pose is shown.
        showLeaf(keyed);
      }
      // Drawn: the player is in no room, or the room they are in is built, or there is no such room to build.
      setRoomDrawn(here === 0 ? true : room === here ? lifeOk : roomShown(here, room, roomOf(host.ground.seed, here)));
    },
    serve(served, sip) {
      if (served === null || room === 0) {
        dropServed();
        return;
      }
      Object.assign(sipNow, sip);
      // Made again only when the level shown steps (twentieths), so a sip makes a few small meshes and the rest of the time none.
      const key = `${served.key}:${Math.round(sip.left * 20)}`;
      if (key !== servedKey) {
        const keepBite = biteMesh !== null && servedNow !== null && servedNow.key === served.key;
        if (servedMesh !== null) dropMesh(servedMesh);
        servedMesh = makeMesh("inside_served", servedArrays(served.item, Math.round(sip.left * 20) / 20));
        servedKey = key;
        if (!keepBite) {
          if (biteMesh !== null) dropMesh(biteMesh);
          biteMesh = isDrink(served.item) ? null : makeMesh("inside_bite", biteArrays(served.item));
          biteShown = true;
        }
      }
      servedNow = served;
    },
    lift(ex, ey, ez, yaw) {
      const s = servedNow;
      if (s === null || servedMesh === null) return;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const drink = isDrink(s.item);
      // A glass goes to the mouth; a plate stays where it is.
      if (drink) liftPlace(s, ex, ey, ez, fx, fz, sipNow.lift, true, rimOf(s.item), lifted);
      else { lifted.x = s.x; lifted.y = s.y; lifted.z = s.z; lifted.q[0] = 0; lifted.q[1] = 0; lifted.q[2] = 0; lifted.q[3] = 1; }
      servedMesh.position.set(lifted.x, lifted.y, lifted.z);
      const q = servedMesh.rotationQuaternion;
      q.x = lifted.q[0]; q.y = lifted.q[1]; q.z = lifted.q[2]; q.w = lifted.q[3];
      if (biteMesh !== null) {
        const want = sipNow.inHand && sipNow.lift > 0;
        if (want !== biteShown) setMeshVisible(biteMesh, want);
        biteShown = want;
        if (want) {
          liftPlace(s, ex, ey, ez, fx, fz, sipNow.lift, false, 0, lifted);
          biteMesh.position.set(lifted.x, lifted.y, lifted.z);
        }
      }
    },
    water(spots, seconds) {
      // Let go of what no longer runs.
      for (let i = sprays.length - 1; i >= 0; i--) {
        const sp = sprays[i] as (typeof sprays)[number];
        if (room === 0 || !spots.includes(sp.spot)) {
          dropMesh(sp.mesh);
          sprays.splice(i, 1);
        }
      }
      if (room === 0 || spots.length === 0) return;
      const r = roomOf(host.ground.seed, room);
      if (r === undefined) return;
      const down = waterDrop(seconds);
      for (let i = 0; i < spots.length; i++) {
        const id = spots[i] as number;
        const spot = spotOfRoom(r, id);
        if (spot === undefined || spot.kind !== "shower") continue;
        let sp = sprays.find((x) => x.spot === id);
        if (sp === undefined) {
          sprayArrays ??= waterArrays();
          sp = { spot: id, mesh: makeMesh("inside_shower_water", sprayArrays) };
          sprays.push(sp);
        }
        const at = fromRoom(r, r.s0 + spot.s, spot.d);
        sp.mesh.position.set(at.x + spot.fx * HEAD_AHEAD, spot.y + HEAD_HEIGHT - down, at.z + spot.fz * HEAD_AHEAD);
      }
    },
    built: () => room,
    dispose() {
      closed = true;
      worker?.terminate?.();
      worker = null;
      cache.clear();
      dropServed();
      drop();
      setRoomDrawn(true);
    },
  };
}

/** The people a design places itself (`Design.people`), in the room's frame placed in the world: the municipal building's and the bar's. */
function designPeople(g: TownGround, room: InsideRoom): PlacedPerson[] {
  // A village's room has no people yet, and its `building` indexes no building of the town's plan.
  if (room.site !== undefined) return [];
  const b = g.plan.buildings[room.building];
  const xf = b === undefined ? null : buildingLevels(g, b).xf;
  if (xf === null) return [];
  // A unit's people are there while it is open; the municipal building's never leave.
  const unit = b === undefined ? undefined : g.plan.uses[room.building]?.units.find((u) => u.id === room.unit);
  const hours = b === undefined || unit === undefined ? null : unitHours(b, unit);
  return room.design.people.map((p, i): PlacedPerson => {
    const at = xp(xf, room.s0 + p.s, p.d, room.floorY + (p.y ?? 0));
    const way = xd(xf, p.face.s, p.face.d);
    const model = PERSON_MODELS[(i * 2 + room.building) % PERSON_MODELS.length] as PersonModel;
    return {
      person: {
        model, activity: p.activity as Activity, seat: p.sits === null ? null : { furnishing: 0, top: p.sits, family: p.family }, scale: 0.97 + 0.02 * ((i + room.building) % 3), offset: 7 * (i + 1),
        rate: 0.95 + 0.05 * (i % 3),
      },
      at: { x: at[0], y: at[1], z: at[2], yaw: Math.atan2(way[0], way[2]) },
      hours: p.hours ?? hours,
      outdoor: false,
      held: null,
      room: room.id,
    };
  });
}

/**
 * The people of the rooms, standing in their hidden copies: each room's unit's people placed over the whole room (`roomPeople`), feet on the
 * floor the player walks on, each tagged with the room's id so that `peopleParts.ts` shows them only to a player in that room.
 */
export function insidePeople(g: TownGround): PlacedPerson[] {
  const out: PlacedPerson[] = [];
  for (const room of insideRooms(g.seed)) {
    if (room.site !== undefined) continue;
    if (room.design.people.length > 0) {
      out.push(...designPeople(g, room));
      // A grocery's shoppers and second staff member are slots that the room's life moves (`room/roomLife.ts`).
      if (room.name === "grocery") out.push(...grocerySlots(g, room));
      continue;
    }
    const b = g.plan.buildings[room.building];
    const unit = g.plan.uses[room.building]?.units.find((u) => u.id === room.unit);
    const xf = b === undefined ? null : buildingLevels(g, b).xf;
    if (b === undefined || unit === undefined || xf === null) continue;
    for (const person of roomPeople(b, unit)) {
      const at = xp(xf, person.s, person.d, room.floorY);
      const way = xd(xf, person.face.s, person.face.d);
      out.push({ person, at: { x: at[0], y: at[1], z: at[2], yaw: Math.atan2(way[0], way[2]) }, hours: person.hours, outdoor: false, held: heldBy(person.activity, tradeAt(g.plan, person.building, person.unit)), room: room.id });
    }
  }
  return out;
}
