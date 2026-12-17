/**
 * The valleys' villages (`villageGeometry.ts`, `villageBuildings.ts`), streamed by the camera's place as the turnouts are (`turnoutParts.ts`, `streamedPart.ts`), made by `inlandRoadParts.ts` with the road inland and seen and disposed with it.
 *
 * Two streamed parts over the same villages, so that each building is its own item at three levels (the stream has two):
 *
 * - **The detail part**: an item for each building, one for each village's ground (the parking gravel, the paths, the end signs and the lamps: its distance is taken from the village's extent, 190 m about its centre) and one
 *   for each junction sign (asked for by its own distance: it stands at the road's start, kilometres from its village's box, so the village's box does not find it). Built within `VILLAGE_FULL.build` (700 m; 450 on the low tier) of the item's nearest point, let go past `release`, and the full level within `near` (250 m; 160) of it, the low level beyond: so only the buildings within
 *   250 m of the camera are drawn full, the rest of the village at the low level.
 * - **The far part**: a box with a roof and a band of window for each building (`villageFar`), built from 1,500 m (1,000 on the low tier) in to `FAR_FROM` (660 m; 410) and let go inside it: its distance is the building's, but read as far away
 *   (`NOT_FAR`) inside `FAR_FROM`. The two levels overlap for the 100 m between where the far one is let go and where the detail one is (a far box is 5 cm inside the building's walls, and the same colour).
 *
 * The items are found each frame from the warmed villages (`villageWarm.ts`: made by a job of the scheduler, never by a frame) into lists the streams own, refilled only when the camera has moved 16 m, nearest first, so that a stream that begins
 * many jobs begins the nearest building's first (the scheduler runs them in order, one slice a frame). An item is made once for its village and kept.
 *
 * The warm-up: the first frame, and each time the camera has moved `WARM_STEP` m, a job asks for the villages of the valleys within 4 km of the camera (`warmSlices`), nearest first.
 *
 * `__portAshtonVillages.stats()` in the page's console gives what stands.
 */
import { villageBeachEnabled } from "../../sim/town/villageTuning.js";
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import type { ViewFrustumPlane } from "@csarkosh/engine/game/lite/cameraPose";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import type { MeshArrays } from "./meshBuilder.js";
import { windowsEpoch } from "../../sim/roadside/windows.js";
import { speedUnit } from "../units.js";
import { BUILDING_STRIDE, B_HU, B_HV, B_X, B_Z, SITE_HIGHWAY, type Village } from "../../sim/villages/record.js";
import { createStreamedPart, type HeldPlace, type PartReach, type PartStats, type StreamedPart } from "./streamedPart.js";
import type { RailDraw } from "./railParts.js";
import { type DistanceUnit, villageBuildingSlices, villageGroundSlices, villageJunctionSlices } from "./villageGeometry.js";
import { groundItemOf } from "./villageHighway.js";
import { WARM_STEP, WARM_VERSION, warmedJunctionNear, warmedNear, warmSlices } from "./villageWarm.js";

/** The detail part's reaches, metres: built within 700, let go past 760, the full level within 250 of the item. The low tier's are 450, 510 and 160. */
export const VILLAGE_FULL: PartReach = { build: 700, release: 760, near: 250 };
export const VILLAGE_LOW: PartReach = { build: 450, release: 510, near: 160 };
/** The far part's: built within 1,500 (1,000), let go past 1,620 (1,120). Its `near` is none: it has the one level. */
export const FAR_FULL: PartReach = { build: 1500, release: 1620, near: 0 };
export const FAR_LOW: PartReach = { build: 1000, release: 1120, near: 0 };
/** Inside this the far form is let go (the detail part has the building): 40 m inside the detail part's build. */
export const FAR_FROM_FULL = 660;
export const FAR_FROM_LOW = 410;
/** The far part's distance for a building it should not hold: past every release. */
export const NOT_FAR = 1e9;
/** A village's ground and furniture lie within this of its centre (the end signs at 170 m, the lamps and strips inside). */
export const GROUND_RADIUS = 190;

/** An item of the streams. */
export type VillageItem = {
  readonly kind: "building" | "ground" | "junction";
  readonly village: Village;
  readonly index: number;
  readonly x: number;
  readonly z: number;
  /** The radius of the thing about (x, z): its distance is taken from its edge. */
  readonly r: number;
};

const ITEMS = new WeakMap<Village, { detail: VillageItem[]; far: VillageItem[] }>();

/** The items of a village: its buildings, its ground and its junction sign for the detail part, its buildings again for the far one. Made once. */
export function itemsOf(v: Village): { detail: VillageItem[]; far: VillageItem[] } {
  let made = ITEMS.get(v);
  if (made === undefined) {
    const detail: VillageItem[] = [];
    const far: VillageItem[] = [];
    for (let i = 0; i < v.buildingCount; i++) {
      const o = i * BUILDING_STRIDE;
      const hu = v.buildings[o + B_HU] as number;
      const hv = v.buildings[o + B_HV] as number;
      const it: VillageItem = { kind: "building", village: v, index: i, x: v.buildings[o + B_X] as number, z: v.buildings[o + B_Z] as number, r: Math.sqrt(hu * hu + hv * hv) };
      detail.push(it);
      far.push({ ...it });
    }
    // A highway village's ground lies in its reach box (the row is up to 260 m long and may bend), a valley's within `GROUND_RADIUS` of its centre.
    if (v.site === SITE_HIGHWAY) detail.push({ kind: "ground", village: v, index: -1, ...groundItemOf(v) });
    else detail.push({ kind: "ground", village: v, index: -1, x: v.cx, z: v.cz[Math.floor(v.cz.length / 2)] as number, r: GROUND_RADIUS });
    if (v.junction) detail.push({ kind: "junction", village: v, index: -2, x: v.junctionX, z: v.junctionZ, r: 4 });
    made = { detail, far };
    ITEMS.set(v, made);
  }
  return made;
}

/** The distance from (x, z) to the nearest point of an item, metres, rounded up to a whole metre (a small integer is no object on the heap). */
export function distanceToItem(it: VillageItem, x: number, z: number): number {
  const dx = x - it.x;
  const dz = z - it.z;
  const d = Math.sqrt(dx * dx + dz * dz) - it.r;
  return d > 0 ? Math.ceil(d) | 0 : 0;
}

/** The list a part is answered with: refilled only when the camera has moved `NEAR_SLACK / 2` m, the reach changed, or a village was warmed; nearest first. */
type Found = { readonly out: VillageItem[]; x: number; z: number; reach: number; version: number };

/** The list is refilled with this much more reach than asked, and kept while the camera stays within half of it of where it was filled. */
export const NEAR_SLACK = 32;

const NEAR_VILLAGES: Village[] = [];
const NEAR_JUNCTIONS: Village[] = [];

function nearItems(seed: number, found: Found, x: number, z: number, reach: number, far: boolean, farFrom: number): readonly VillageItem[] {
  const half = NEAR_SLACK / 2;
  if (found.reach === reach && found.version === WARM_VERSION.n && x - found.x < half && found.x - x < half && z - found.z < half && found.z - z < half) return found.out;
  found.x = x;
  found.z = z;
  found.reach = reach;
  found.version = WARM_VERSION.n;
  const out = found.out;
  out.length = 0;
  const n = warmedNear(seed, x, z, reach + NEAR_SLACK + GROUND_RADIUS, NEAR_VILLAGES);
  for (let i = 0; i < n; i++) {
    const items = itemsOf(NEAR_VILLAGES[i] as Village);
    const list = far ? items.far : items.detail;
    for (let j = 0; j < list.length; j++) {
      const it = list[j] as VillageItem;
      // The junction sign is not of the village's box (it stands kilometres off, at the road's start): it is asked for by its own distance, below.
      if (it.kind === "junction") continue;
      const d = distanceToItem(it, x, z);
      if (d > reach + NEAR_SLACK) continue;
      if (far && d <= farFrom) continue;
      out.push(it);
    }
  }
  if (!far) {
    const m = warmedJunctionNear(seed, x, z, reach + NEAR_SLACK + 8, NEAR_JUNCTIONS);
    for (let i = 0; i < m; i++) {
      const list = itemsOf(NEAR_JUNCTIONS[i] as Village).detail;
      const it = list[list.length - 1] as VillageItem;
      if (it.kind === "junction" && distanceToItem(it, x, z) <= reach + NEAR_SLACK) out.push(it);
    }
  }
  out.sort((a, b) => distanceToItem(a, x, z) - distanceToItem(b, x, z) || a.village.k - b.village.k || a.index - b.index);
  return out;
}

export type VillageStream = {
  seen(planes: readonly ViewFrustumPlane[]): void;
  /** The held places of a scripted camera's way, handed to both its parts (`streamedPart.ts`). */
  hold(places: readonly HeldPlace[] | null): void;
  holding(): number;
  stats(): PartStats;
  dispose(): void;
};

/** The unit the junction sign reads its distance in: miles where the browser's language says the roads are posted in miles (`game/units.ts`), else kilometres. */
export function distanceUnitOfPage(): DistanceUnit {
  const langs = typeof navigator !== "undefined" && Array.isArray(navigator.languages) ? navigator.languages : [];
  return speedUnit(langs) === "mph" ? "mi" : "km";
}

export function createVillageStream(host: RenderHost, draw: RailDraw, seed: number, low: boolean, unit: DistanceUnit = distanceUnitOfPage()): VillageStream {
  const detailFound: Found = { out: [], x: 0, z: 0, reach: Number.NaN, version: -1 };
  const farFound: Found = { out: [], x: 0, z: 0, reach: Number.NaN, version: -1 };
  const farFrom = low ? FAR_FROM_LOW : FAR_FROM_FULL;
  const detail = createStreamedPart<VillageItem>(host, draw, {
    name: "villages",
    items: [],
    near: (x, z, within) => nearItems(seed, detailFound, x, z, within, false, 0),
    distance: distanceToItem,
    *build(it, lod): Slices<{ flat: MeshArrays | null; solid: MeshArrays | null }> {
      if (it.kind === "building") return yield* villageBuildingSlices(seed, it.village, it.index, lod === 0 ? "full" : "low");
      if (it.kind === "ground") return yield* villageGroundSlices(seed, it.village, lod);
      return yield* villageJunctionSlices(seed, it.village, unit, lod);
    },
    full: VILLAGE_FULL,
    low: VILLAGE_LOW,
  }, low);
  const far = createStreamedPart<VillageItem>(host, draw, {
    name: "villagesFar",
    items: [],
    near: (x, z, within) => nearItems(seed, farFound, x, z, within, true, farFrom),
    // A building inside `farFrom` is the detail part's: read as past every release.
    distance: (it, x, z) => {
      const d = distanceToItem(it, x, z);
      return d > farFrom ? d : NOT_FAR;
    },
    build: (it) => villageBuildingSlices(seed, it.village, it.index, "far"),
    full: FAR_FULL,
    low: FAR_LOW,
  }, low);

  // The warm-up: a job of the scheduler asks for the villages near the camera, never a frame.
  let warmOwner: object | null = null;
  const coastal = villageBeachEnabled();
  let warmEpoch = -1;
  let warmX = Number.NaN;
  let warmZ = Number.NaN;
  let disposed = false;
  const warm = (x: number, z: number): void => {
    if (warmOwner !== null) host.jobs.cancel(warmOwner);
    const owner = {};
    warmOwner = owner;
    if (coastal) warmEpoch = windowsEpoch();
    warmX = x;
    warmZ = z;
    host.jobs.begin(owner, warmSlices(seed, x, z), false, "villages");
  };

  const api: VillageStream = {
    seen(planes) {
      if (disposed) return;
      const x = host.pose.x;
      const z = host.pose.z;
      // A worker can supply the held stop window while the player is still.
      if ((coastal && warmEpoch !== windowsEpoch()) || !(Math.abs(x - warmX) < WARM_STEP && Math.abs(z - warmZ) < WARM_STEP)) warm(x, z);
      detail.seen(planes);
      far.seen(planes);
    },
    hold(places) {
      detail.hold(places);
      far.hold(places);
    },
    holding: () => detail.holding() + far.holding(),
    stats() {
      const a = detail.stats();
      const b = far.stats();
      return {
        items: a.items + b.items, meshes: a.meshes + b.meshes, vertices: a.vertices + b.vertices, triangles: a.triangles + b.triangles, bytes: a.bytes + b.bytes, pending: a.pending + b.pending,
        byLod: [a.byLod[0] + b.byLod[0], a.byLod[1] + b.byLod[1]],
      };
    },
    dispose() {
      disposed = true;
      if (warmOwner !== null) host.jobs.cancel(warmOwner);
      warmOwner = null;
      detail.dispose();
      far.dispose();
    },
  };
  (globalThis as { __portAshtonVillages?: VillageStream }).__portAshtonVillages = api;
  return api;
}

/** The streamed parts by themselves, for a test: the same streams with no warm-up. */
export type { StreamedPart };
