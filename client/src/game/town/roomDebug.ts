/**
 * What a measuring tool may read of the rooms (`globalThis.__portAshtonRoom`, set by `insideParts.ts` once a town's rooms are drawn): how long each room took to build and how big its meshes are,
 * and the world's own rooms with what each is, so a rig operator can pick two different groceries from the world that is running (every New Game is a random world) and compare a grocery's
 * build with a cafe's or a village store's. Nothing here is kept but the last 16 builds, a copy of each answer is given, and nothing is read by the game.
 */
import { arriveOut, insideRooms } from "../../sim/inside/rooms.js";
import { planFor } from "../../sim/town/planFor.js";

/** Where a build's time went (ms): the geometry as a whole (`geometryMs`, which holds the other two), the light bake's preparing (`bakeMs`), the decal stacking in the mesh builder (`stackedMs`), the layer retargeting, the packing of the arrays into meshes, and the rest of the GPU mesh work (scene and counters). */
export type BuildParts = { geometryMs: number; bakeMs: number; stackedMs: number; retargetMs: number; packMs: number; uploadMs: number };

/** One room's build as the screen made it: the main mesh's vertices and triangles, the outside's and the panes' vertices, the bytes the three took on the GPU, and how long the whole build took (ms, the whole of `build`: geometry, meshes and uploads). */
export type RoomBuilt = { id: number; name: string; vertices: number; triangles: number; bytes: number; buildMs: number; parts: BuildParts; own: boolean; outsideVertices?: number; glassVertices?: number;
  /** Where the arrays came from: `worker` (made off the page's thread before the click: `insideBuild.ts`) or `sync` (made by this frame). */ source: "worker" | "sync";
  /** Ms this room's build was put off waiting for the worker (0 when the arrays were there, or the worker was not asked). */ waitMs: number;
  /** Ms the worker took to make the arrays (0 for `sync`). `buildMs` is only the page's thread's time in the frame that built. */ workerMs: number;
  /** Whether the worker had answered its hello (its script loaded and its modules evaluated) before this build: a cold worker is told from a warm one. */ ready: boolean };

/** One of the town's rooms: its id and name, the unit's tenant, the building, the point in the street a player arrives out at, its size in metres, and (a grocery's) its arrangement, character (`mercantile` or `market`), palette (0 to 3) and stock (0 to 2). */
export type RoomRow = { id: number; name: string; tenant: string; building: number; doorX: number; doorZ: number; width: number; depth: number; arrangement: string; character: string; palette: number; goods: number };

export type RoomDebug = {
  /** The last 16 builds, oldest first. */
  builds(): RoomBuilt[];
  /** The most recent build, or null. */
  last(): RoomBuilt | null;
  /** The most recent build of a room by name (`"grocery"`, `"cafe"`, `"store"`...), or null. */
  lastOf(name: string): RoomBuilt | null;
  /** The town's rooms of a world: the seed given, or the world being drawn (the last seed `useSeed` was told). Pure data, no mesh built. */
  rooms(seed?: number): RoomRow[];
  /** Only the groceries of `rooms`. */
  groceries(seed?: number): RoomRow[];
};

const KEPT = 16;
const BUILDS: RoomBuilt[] = [];
let current: number | null = null;

export function recordBuild(entry: RoomBuilt): void {
  BUILDS.push({ ...entry });
  if (BUILDS.length > KEPT) BUILDS.splice(0, BUILDS.length - KEPT);
}

/** Tells the read-out which world's rooms `rooms()` answers for when no seed is given. */
export function useSeed(seed: number): void {
  current = seed;
}

function roomsOf(seed: number | undefined): RoomRow[] {
  const s = seed ?? current;
  if (s === null) return [];
  const plan = planFor(s);
  return insideRooms(s).map((r) => {
    const unit = plan.uses[r.building]?.units.find((u) => u.id === r.unit);
    const out = arriveOut(r);
    const d = r.design.dressing;
    return {
      id: r.id, name: r.name, tenant: unit?.tenant?.name ?? "", building: r.building, doorX: out.x, doorZ: out.z, width: r.s1 - r.s0, depth: r.depth,
      arrangement: d?.arrangement ?? "", character: d?.character ?? "", palette: d?.palette ?? -1, goods: d?.goods ?? -1,
    };
  });
}

const DEBUG: RoomDebug = {
  builds: () => BUILDS.map((b) => ({ ...b })),
  last: () => (BUILDS.length === 0 ? null : { ...(BUILDS[BUILDS.length - 1] as RoomBuilt) }),
  lastOf(name) {
    for (let i = BUILDS.length - 1; i >= 0; i--) if ((BUILDS[i] as RoomBuilt).name === name) return { ...(BUILDS[i] as RoomBuilt) };
    return null;
  },
  rooms: (seed) => roomsOf(seed),
  groceries: (seed) => roomsOf(seed).filter((r) => r.name === "grocery"),
};

/** The read-out, installed as `globalThis.__portAshtonRoom` on the first call. */
export function roomDebug(): RoomDebug {
  (globalThis as { __portAshtonRoom?: RoomDebug }).__portAshtonRoom = DEBUG;
  return DEBUG;
}
