/**
 * The car, drawn: the real sedan (`models/vehicle.sedan_a.glb`, the parked sedans' own file) as meshes whose thin instances are moved
 * every frame, with its four wheels apart from the body so they roll and the front pair steers, and a dark patch of the ground's under it.
 *
 * - **Meshes as the parked vehicles'** (`vehicleParts.ts`): one mesh a role of the model's `LOD0` but the `tyre`, each with the
 *   parked vehicles' material and `vehiclePlugin` (the paint and its dirt, here a clean car in dark paint), the weather's wet look and the
 *   air. The `tyre` mesh is cut into four (`splitWheels`), one mesh a wheel with its axle at the origin, wearing the file's own maps, the wet
 *   look and the air but not `vehiclePlugin`, whose code reads a vertex's place in the model.
 * - **Thin instances, rewritten every frame**: each mesh holds room for `CAPACITY` cars (one is drawn; the pool costs a few floats), and
 *   a frame writes each car's matrix into the mesh's own array and tells Lite it changed (`flushThinInstances`, which marks the instances'
 *   range dirty so the next draw sends the sixteen floats an instance: nothing is made or bound again, so it is safe every frame).
 * - **Between ticks.** The renderer is handed, for the car the local player drives, the predicted world's own car, which changes once a
 *   tick; the eye is drawn `alpha` of the way from where the last tick began (`eyeBlend.ts`). This car is drawn from the same two
 *   ticks by the same `alpha`, so the car and the camera that follows it move as one. Every other car is already blended for the frame
 *   (`net.ts`, `view`): it is drawn as it is.
 * - **Fails soft.** A model that does not load leaves no car drawn and one warning on the console; the pose does not need the model, only
 *   the ground, so `pose` serves the camera all the same.
 */
import {
  addToScene, createMeshFromData, createPbrMaterial, disposeMeshGpu, setPbrEmissive, flushThinInstances, markMaterialUboDirty, markThinInstancePluginData, removeFromScene, setMeshVisible,
  setThinInstanceCount, setThinInstances, type MaterialPlugin, type Mesh, type PbrMaterialProps,
} from "@babylonjs/lite";
import { modelUrl } from "@csarkosh/engine/game/assetUrls";
import { DRAW_ORDER, SEE_THROUGH_ORDER, createDrawOrders } from "@csarkosh/engine/game/lite/drawOrder";
import { loadModel, type ModelPart } from "@csarkosh/engine/game/lite/forestModels";
import { modelTextureOptions } from "@csarkosh/engine/game/lite/modelLoadOptions";
import { baseColourPlugin, surfaceWetPlugin } from "@csarkosh/engine/game/lite/forestPlugins";
import type { ViewFrustumPlane } from "@csarkosh/engine/game/lite/cameraPose";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { TICK_DT } from "@csarkosh/engine/sim/constants";
import type { Car } from "../../sim/car/types.js";
import { RANK_UNITS } from "../town/townMaterial.js";
import { FLEET_DATA_FLOATS } from "../town/props/vehicleFleet.js";
import { MODEL_PAINT } from "../town/props/vehicleLook.js";
import { manifestOf } from "../town/props/vehicleManifest.js";
import { vehiclePlugin, type VehicleGeom } from "../town/props/vehicleMaterial.js";
import { geometryOf, type VehiclePartsHost } from "../town/props/vehicleParts.js";
import { ROUGH, SWAY_GROUND, newSway, stepSway, swayMatrix, type Sway } from "./bodySway.js";
import { surfaceAt } from "../../sim/car/surface.js";
import { heldStep } from "./carHeld.js";
import { newWheelTrail, pushBody, stampWheels, type MarkCar, type MarkSink, type WheelTrail } from "./wheelMarks.js";
import { carPose, halfTurnAboutY, newCarPose, rollAfter, splitWheels, wheelMatrix, type CarPose, type WheelPart } from "./carPose.js";
import { tailGain } from "./headlights.js";
import { receivesTailLight, tailLampPlugin, writeTailGain } from "./tailLamps.js";
import { carGlassPlugin } from "./carGlass.js";
import { CAR_RIDERS, DASH_GLOW, SEAT_COUNT, figureGeometry, occupied, placeRiders, withStandIns } from "./carRiders.js";
import type { FrameBehind } from "../town/townBlur.js";

export const CAR_MODEL = "vehicle.sedan_a";
/** The most cars drawn at once: the room each mesh keeps in its instances. */
export const CAPACITY = 4;
/** The paint of the car: charcoal, as the parked cars' table has it. */
const PAINT = MODEL_PAINT[3] as readonly [number, number, number];
/**
 * How far toward the eye the dark patch is drawn, depth steps: where the town's own dark at the walls' feet is (`SHADE_AHEAD_UNITS` in
 * `townParts.ts`, the flat ground's steps and its highest rank's), so it lies over the ground it is laid on.
 */
export const PATCH_AHEAD_UNITS = 120 + 16 * RANK_UNITS;
/** Where among the opaque draws the car's materials stand: past the parked vehicles' places, which run on from the shell's first. */
const OWN_PLACE = 600;
/** The patch's height over the wheels' plane, m. */
export const PATCH_LIFT = 0.03;
/**
 * How dark the patch is at its fullest: the parked cars' patch is wear laid over the ground, 0.9 at most (`vehicleGeometry.ts`), full to about
 * two thirds of the way to its rim and none at it. The dark's colour is near black, a little over the mud layer's under the parked cars' tint.
 */
export const PATCH_ALPHA = 0.9;
const PATCH_COLOUR: [number, number, number] = [0.03, 0.03, 0.035];

export type CarParts = {
  /** Begins loading the model. Once, after the town stands (with the town's making, in a session that starts in the car). */
  begin(): void;
  /** Whether its meshes are all made, its pipelines in or not; or its model failed and no car is drawn. */
  made(): boolean;
  /** Whether there is nothing more to come of it: it can be drawn (`joined`), or its model failed. */
  stands(): boolean;
  /**
   * The cars this frame draws. `cars` is the state's; `tick` the state's tick; `alpha` how far the frame is into the tick; `dt` the frame's
   * seconds; `driven` the id of the car the local player drives (0 for none), whose record changes once a tick and is blended by `alpha`.
   */
  frame(cars: readonly Car[], tick: number, alpha: number, dt: number, driven?: number): void;
  lightingChanged(): void;
  /** The car's pose as the last frame drew it, or null for a car not in it. It needs the ground, not the model. */
  pose(id: number): CarPose | null;
  /** How a car of the last frame moves on itself (how far its wheels have turned, its springs), or null for one not in it: for a test. */
  motion(id: number): { wheels: number; roll: number; pitch: number; heave: number } | null;
  /** Shows the car's meshes while one of the cars is in the view. */
  seen(planes: readonly ViewFrustumPlane[]): void;
  /** Resolves once the model can be drawn, or has failed, or the part is let go. */
  readonly settled: Promise<void>;
  dispose(): void;
};

/** What is kept of a car between frames. */
type Entry = {
  id: number;
  pose: CarPose;
  /** The car the local player drives, as the tick before the last had it and as the last has it (`has` says they are filled), the tick that is, and how many ticks the last change was (a frame that missed one blends over both). */
  prev: Car;
  cur: Car;
  has: boolean;
  /** `prev` is the tick before `cur` and may be blended from. */
  blend: boolean;
  span: number;
  tick: number;
  roll: number;
  tail: number;
  /** The body on its springs (`bodySway.ts`). */
  sway: Sway;
  /** The body's matrix with its lean as the last frame wrote it, and the record's seats (a player's id, 0 for none): who is seen in it (`carRiders.ts`). */
  matrix: Float32Array;
  seats: number[];
  /** Where its wheels were last frame, for the marks they leave (`wheelMarks.ts`). */
  trail: WheelTrail;
  stamp: number;
};

/** The car handed to the wheels' marks, reused. */
const MARKER: { -readonly [K in keyof MarkCar]: MarkCar[K] } = { x: 0, z: 0, hx: 0, hz: 1, speed: 0, slip: 0, gear: 1, controls: { throttle: 0, handbrake: false, boost: false } };

type Wheel = { mesh: Mesh; centre: [number, number, number]; front: boolean; matrices: Float32Array };
type Body = { mesh: Mesh; matrices: Float32Array; tailData?: Float32Array };

function copyCar(from: Car): Car {
  return { ...from, controls: { ...from.controls }, seats: [...from.seats] };
}

/** `from`'s numbers written over `to`'s, with nothing made. */
function copyInto(to: Car, from: Car): void {
  to.id = from.id; to.x = from.x; to.y = from.y; to.z = from.z; to.hx = from.hx; to.hz = from.hz;
  to.speed = from.speed; to.slip = from.slip; to.steer = from.steer; to.lights = from.lights;
  to.yaw = from.yaw; to.gear = from.gear; to.rpm = from.rpm; to.shift = from.shift;
  to.controls.throttle = from.controls.throttle; to.controls.turn = from.controls.turn; to.controls.handbrake = from.controls.handbrake; to.controls.boost = from.controls.boost; to.controls.horn = from.controls.horn;
  for (let i = 0; i < 4; i++) to.seats[i] = from.seats[i] as number;
}

/**
 * The dark patch under the car: the parked cars' eight-cornered patch, inset from the footprint by 0.3 m at the ends and 0.22 m at the sides,
 * lying on the wheels' plane. Its alpha (`PATCH_ALPHA` at most, in the material) is full from its middle to just over half way to its rim, then falls to none at the rim.
 */
export function patchGeometry(): { positions: Float32Array; normals: Float32Array; indices: Uint32Array; colors: Float32Array } {
  const f = manifestOf(CAR_MODEL).footprint;
  const hl = f.length / 2 - 0.3;
  const hw = f.width / 2 - 0.22;
  const ring: [number, number][] = [[hl, hw * 0.6], [hl * 0.8, hw], [-hl * 0.8, hw], [-hl, hw * 0.6], [-hl, -hw * 0.6], [-hl * 0.8, -hw], [hl * 0.8, -hw], [hl, -hw * 0.6]];
  const rings = [{ scale: 0.55, alpha: 1 }, { scale: 1, alpha: 0 }];
  const positions: number[] = [0, PATCH_LIFT, 0];
  const colors: number[] = [1, 1, 1, 1];
  for (const r of rings) {
    for (const [a, c] of ring) {
      positions.push(a * r.scale, PATCH_LIFT, c * r.scale);
      colors.push(1, 1, 1, r.alpha);
    }
  }
  const n = ring.length;
  const indices: number[] = [];
  for (let k = 0; k < n; k++) {
    const k1 = (k + 1) % n;
    // Wound so the face is up for a model whose y is up (the material is double sided in any case).
    indices.push(0, 1 + k1, 1 + k);
    indices.push(1 + k, 1 + k1, 1 + n + k1, 1 + k, 1 + n + k1, 1 + n + k);
  }
  const vertices = positions.length / 3;
  const normals = new Float32Array(vertices * 3);
  for (let v = 0; v < vertices; v++) normals[v * 3 + 1] = 1;
  return { positions: new Float32Array(positions), normals, indices: Uint32Array.from(indices), colors: new Float32Array(colors) };
}

/**
 * Which cars are drawn: the first `capacity` of the state's, in its order, except that the car the local player drives (`driven`, 0 for
 * none) always is, in the last place if it would not have had one. Fills `out` with the cars' indices in `ids` and answers how many; it makes nothing.
 */
export function drawnOf(ids: readonly number[], capacity: number, driven: number, out: number[]): number {
  const n = Math.min(ids.length, capacity);
  for (let i = 0; i < n; i++) out[i] = i;
  if (driven !== 0 && n === capacity && n > 0) {
    let among = false;
    for (let i = 0; i < n; i++) if (ids[i] === driven) among = true;
    if (!among) {
      const at = ids.indexOf(driven);
      if (at >= 0) out[n - 1] = at;
    }
  }
  return n;
}

export function createCarParts(host: VehiclePartsHost & { lighting: MaterialPlugin; /** The frame the opaque draws left, where the renderer keeps it: the glass of a car someone is in reads its cabin out of focus (`carGlass.ts`). */ behind?: FrameBehind | undefined; /** Whether the tier is the low one (its blur's numbers). */ low?: boolean | undefined; groundAt(x: number, z: number): number; ahead(units: number, slope?: number): MaterialPlugin; /** Where the wheels' marks are stamped: the engine's ground marks, where the renderer keeps them. */ marks?: MarkSink | undefined; /** Whether a deck or a span stands over the land at a place: no marks and no pushed grass under a car there. */ overSpan?: ((x: number, z: number) => boolean) | undefined }): CarParts {
  const entries = new Map<number, Entry>();
  let stamp = 0;
  const loads = new AbortController();
  const owner = {};
  const orders = createDrawOrders(DRAW_ORDER.bodies);
  const materials: PbrMaterialProps[] = [];
  const bodies: Body[] = [];
  const wheels: Wheel[] = [];
  let patch: Body | null = null;
  /** The glass: blended over an empty cabin (`glass`), and, where the frame behind it is kept, read out of focus over a cabin someone is in (`through`, `carGlass.ts`). Each holds its own cars. */
  const glass: Body[] = [];
  const through: Body[] = [];
  /**
   * Whoever is in the cars (`carRiders.ts`): one figure an occupied seat, `CAPACITY * SEAT_COUNT` at most a mesh. The first mesh draws the
   * riders of a car whose lights are off, the second those of a car whose lights are on, faintly lit by its dash (`DASH_GLOW`).
   */
  const figures: Body[] = [];
  const figuresShown = [0, 0];
  const darkRiders: Entry[] = [];
  const litRiders: Entry[] = [];
  let glassShown = 0;
  let throughShown = 0;
  let began = false;
  let disposed = false;
  let failed = false;
  /** Every mesh is made: until then the cars are posed and not drawn. */
  let ready = false;
  let resolveSettled: () => void = () => undefined;
  const settled = new Promise<void>((resolve) => {
    resolveSettled = resolve;
  });
  let shownCount = 0;
  let visible = false;
  /** The cars of the last frame in the order they are written into the instances. */
  const drawn: Entry[] = [];
  /** The frame's cars in the state's order, their ids, and the indices chosen to be drawn (`drawnOf`): kept to make no arrays a frame. */
  const posed: Entry[] = [];
  const posedIds: number[] = [];
  const pick: number[] = [];
  /** The body's matrix with its lean, written once a car and copied to each of its meshes. */
  const leaned = new Float32Array(16);

  const meshes = (): Mesh[] => [
    ...bodies.map((b) => b.mesh), ...wheels.map((w) => w.mesh), ...(patch === null ? [] : [patch.mesh]),
    ...glass.map((b) => b.mesh), ...through.map((b) => b.mesh), ...figures.map((b) => b.mesh),
  ];
  /** The meshes that draw every drawn car alike: the body's parts but the glass, the wheels and the patch. */
  const everyCar = (): Mesh[] => [...bodies.map((b) => b.mesh), ...wheels.map((w) => w.mesh), ...(patch === null ? [] : [patch.mesh])];

  function partMaterial(part: ModelPart, role: string, plugin: MaterialPlugin | null, after: MaterialPlugin | null = null): PbrMaterialProps {
    const src = part.material;
    // The glass blends over the cabin, but the glass that reads the cabin from the kept frame (`after`), which is an opaque draw.
    const glass = role === "glass" && after === null;
    const made = createPbrMaterial({
      baseColorFactor: (src.baseColorFactor ?? [1, 1, 1, 1]) as [number, number, number, number],
      metallicFactor: src.metallicFactor ?? 0,
      roughnessFactor: src.roughnessFactor ?? 1,
      doubleSided: true,
      usePhysicalLightFalloff: true,
      ...(glass ? { alphaBlend: true } : {}),
      ...(src.baseColorTexture === undefined ? {} : { baseColorTexture: src.baseColorTexture }),
      ...(src.ormTexture === undefined ? {} : { ormTexture: src.ormTexture }),
      ...(src.normalTexture === undefined ? {} : { normalTexture: src.normalTexture }),
    });
    const plugins = [baseColourPlugin(), ...(plugin === null ? [] : [plugin]), ...(after === null ? [] : [after]), surfaceWetPlugin(host.wet, host.shared)];
    if (role !== "interior") plugins.push(host.lighting);
    if (receivesTailLight(role)) plugins.push(tailLampPlugin(role, after !== null));
    made.plugins = [...plugins, host.air()];
    materials.push(made);
    if (!glass) orders.put(made, OWN_PLACE + materials.length);
    return made;
  }

  /** A mesh drawn as `CAPACITY` thin instances, none shown until a frame has written them. */
  function instanced(mesh: Mesh, room = CAPACITY): Float32Array {
    const matrices = new Float32Array(room * 16);
    setThinInstances(mesh, matrices, room);
    setThinInstanceCount(mesh, 0);
    setMeshVisible(mesh, false);
    addToScene(host.scene, mesh);
    return matrices;
  }

  function meshOf(name: string, part: ModelPart, positions: Float32Array, indices: Uint32Array, from: Uint32Array | null): Mesh {
    const mapped = part.colour !== undefined || part.normal !== undefined || part.material.ormTexture !== undefined;
    const pick = (a: Float32Array, size: number): Float32Array => {
      if (from === null) return a.slice();
      const out = new Float32Array(from.length * size);
      for (let i = 0; i < from.length; i++) for (let q = 0; q < size; q++) out[i * size + q] = a[(from[i] as number) * size + q] as number;
      return out;
    };
    return createMeshFromData(
      host.engine, name, positions, pick(part.normals, 3), indices,
      mapped ? pick(part.uvs, 2) : undefined, undefined, mapped && part.tangents !== null ? pick(part.tangents, 4) : undefined,
    );
  }

  function* make(loaded: readonly ModelPart[]): Slices {
    // The loader's mirror leaves the model's nose at -x: the car is drawn from the model turned half a circle about its up (`halfTurnAboutY`).
    const parts = loaded.map((part): ModelPart => ({
      ...part, positions: halfTurnAboutY(part.positions, 3), normals: halfTurnAboutY(part.normals, 3),
      tangents: part.tangents === null ? null : halfTurnAboutY(part.tangents, 4),
    }));
    const geom: VehicleGeom = geometryOf(CAR_MODEL, parts);
    const look = new Float32Array([PAINT[0], PAINT[1], PAINT[2], 0, 0, 0, 0.37, 0, 0, 0, 0, 0]);
    const data = new Float32Array(CAPACITY * FLEET_DATA_FLOATS);
    for (let i = 0; i < CAPACITY; i++) data.set(look, i * FLEET_DATA_FLOATS);
    // Empty and occupied glass use different instance orders. Keep the lens
    // strength beside each mesh's own matrices so a seat change follows it.
    function addBody(batch: Body[], mesh: Mesh, lit: boolean): void {
      const matrices = instanced(mesh);
      const values = lit ? data.slice() : data;
      if (mesh.thinInstances) mesh.thinInstances.pluginData = values;
      batch.push(lit ? { mesh, matrices, tailData: values } : { mesh, matrices });
    }
    try {
      for (const [k, part] of parts.entries()) {
        if (disposed) return;
        const role = part.facts.material ?? "body";
        if (role === "tyre") {
          const cut: WheelPart[] = splitWheels(part.positions, part.indices, manifestOf(CAR_MODEL).wheels);
          const material = partMaterial(part, role, null);
          for (const [w, piece] of cut.entries()) {
            const mesh = meshOf(`car.wheel.${w}`, part, piece.positions, piece.indices, piece.source);
            mesh.material = material;
            mesh.renderOrder = orders.of(material) ?? DRAW_ORDER.bodies;
            const matrices = instanced(mesh);
            wheels.push({ mesh, centre: piece.centre, front: piece.centre[0] > 0, matrices });
          }
        } else {
          const mesh = meshOf(`car.${role}.${k}`, part, part.positions.slice(), part.indices.slice(), null);
          const material = partMaterial(part, role, vehiclePlugin(role, geom));
          mesh.material = material;
          mesh.renderOrder = role === "glass" ? SEE_THROUGH_ORDER.glass + 1 : (orders.of(material) ?? DRAW_ORDER.bodies);
          addBody(role === "glass" ? glass : bodies, mesh, receivesTailLight(role));
          // The same glass over a cabin someone is in, where the frame behind it is kept: an opaque draw after the break that reads the cabin out of focus (`carGlass.ts`).
          if (role === "glass" && host.behind !== undefined) {
            const own = meshOf(`car.${role}.through.${k}`, part, part.positions.slice(), part.indices.slice(), null);
            const ownMaterial = partMaterial(part, role, vehiclePlugin(role, geom), carGlassPlugin(host.behind, host.shared, host.low === true));
            own.material = ownMaterial;
            own.renderOrder = orders.of(ownMaterial) ?? DRAW_ORDER.bodies;
            own.afterBreak = true;
            addBody(through, own, true);
          }
        }
        host.uploaded?.(part.positions.byteLength + part.normals.byteLength + part.uvs.byteLength + part.indices.byteLength);
        yield;
      }
      // Whoever is in the cars: a soft figure a seat held, lit as the car is (`carRiders.ts`), and by its dash when its lights are on.
      const fg = figureGeometry();
      for (const lit of [false, true]) {
        const mesh = createMeshFromData(host.engine, lit ? "car.figures.lit" : "car.figures", fg.positions, fg.normals, fg.indices, undefined, undefined, undefined, fg.colors);
        const material = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.9, doubleSided: true, usePhysicalLightFalloff: true });
        if (lit) setPbrEmissive(material, [...DASH_GLOW]);
        material.plugins = [baseColourPlugin(), host.air()];
        materials.push(material);
        orders.put(material, OWN_PLACE + materials.length);
        mesh.material = material;
        mesh.renderOrder = orders.of(material) ?? DRAW_ORDER.bodies;
        figures.push({ mesh, matrices: instanced(mesh, CAPACITY * SEAT_COUNT) });
        host.uploaded?.(fg.positions.byteLength + fg.normals.byteLength + fg.colors.byteLength + fg.indices.byteLength);
      }
      yield;
      // The dark under the body, a see-through patch ordered where the town's dark at the walls' feet is, a place before the lettering and the glass.
      const g = patchGeometry();
      const mesh = createMeshFromData(host.engine, "car.patch", g.positions, g.normals, g.indices, undefined, undefined, undefined, g.colors);
      const material = createPbrMaterial({ baseColorFactor: [...PATCH_COLOUR, PATCH_ALPHA], metallicFactor: 0, roughnessFactor: 1, alphaBlend: true, doubleSided: true, usePhysicalLightFalloff: true });
      material.plugins = [baseColourPlugin(), host.ahead(PATCH_AHEAD_UNITS, 0), host.air()];
      mesh.material = material;
      mesh.renderOrder = SEE_THROUGH_ORDER.carShadow;
      patch = { mesh, matrices: instanced(mesh) };
      const landed = (): void => {
        if (!disposed) ready = true;
        resolveSettled();
      };
      if (host.joined === undefined) landed();
      else void host.joined(meshes()).then(landed);
    } catch (error) {
      fail(error);
    }
  }

  function fail(error: unknown): void {
    if (failed) return;
    failed = true;
    resolveSettled();
    console.warn(`the car's model ${CAR_MODEL} could not be made; no car is drawn:`, error);
    // What was made is let go, so no half a car is drawn.
    for (const mesh of meshes()) {
      removeFromScene(host.scene, mesh);
      disposeMeshGpu(mesh);
    }
    bodies.length = 0;
    wheels.length = 0;
    glass.length = 0;
    through.length = 0;
    figures.length = 0;
    patch = null;
    ready = false;
  }

  function begin(): void {
    if (began || disposed) return;
    began = true;
    loadModel(host.engine, modelUrl(`models/${CAR_MODEL}.glb`), ["LOD0"], loads.signal, modelTextureOptions(host.tier)).then(
      (model) => {
        if (disposed) return;
        const parts = model.get("LOD0") ?? [];
        if (parts.length === 0) {
          fail(new Error("the file has no LOD0"));
          return;
        }
        host.jobs.begin(owner, make(parts), true, `car:${CAR_MODEL}`);
      },
      (error: unknown) => {
        if (!disposed) fail(error);
      },
    );
  }

  /** A mesh's instances told how many there are now, or that the ones there changed. */
  function show(mesh: Mesh, n: number, was: number): void {
    if (n !== was) setThinInstanceCount(mesh, n);
    else if (n > 0) flushThinInstances(mesh, 0, n);
    const data = mesh.thinInstances?.pluginData;
    if (data !== undefined && data !== null && n !== was) markThinInstancePluginData(mesh, 0, n * FLEET_DATA_FLOATS);
  }

  function writeBody(batch: Body[], slot: number, gain: number): void {
    for (const b of batch) {
      b.matrices.set(leaned, slot * 16);
      if (b.tailData && writeTailGain(b.tailData, slot, gain)) {
        markThinInstancePluginData(b.mesh, slot * FLEET_DATA_FLOATS, (slot + 1) * FLEET_DATA_FLOATS);
      }
    }
  }

  /** The cars the frame draws are written into every mesh, and the instances told they changed. */
  function write(n: number): void {
    // The glass over an empty cabin draws the empty cars, and the glass that reads the cabin out of focus those someone is in; with no such glass, the first draws them all.
    let g = 0;
    let t = 0;
    for (const [i, entry] of drawn.entries()) {
      const m = entry.pose.matrix;
      // The body leans, dips and rides on its springs; the wheels and the patch stay on the ground.
      swayMatrix(m, entry.sway, leaned, 0);
      entry.matrix.set(leaned);
      writeBody(bodies, i, entry.tail);
      if (patch !== null) patch.matrices.set(m, i * 16);
      for (const w of wheels) wheelMatrix(m, w.centre, w.front ? entry.pose.steer : 0, entry.roll, w.matrices, i * 16);
      if (through.length > 0 && occupied(entry.seats)) {
        writeBody(through, t, entry.tail);
        t++;
      } else {
        writeBody(glass, g, entry.tail);
        g++;
      }
    }
    for (const mesh of everyCar()) show(mesh, n, shownCount);
    for (const b of glass) show(b.mesh, g, glassShown);
    for (const b of through) show(b.mesh, t, throughShown);
    shownCount = n;
    glassShown = g;
    throughShown = t;
    darkRiders.length = 0;
    litRiders.length = 0;
    for (const entry of drawn) (entry.cur.lights ? litRiders : darkRiders).push(entry);
    for (const [k, b] of figures.entries()) {
      const f = placeRiders(k === 0 ? darkRiders : litRiders, b.matrices);
      show(b.mesh, f, figuresShown[k] as number);
      figuresShown[k] = f;
    }
  }

  function frame(cars: readonly Car[], tick: number, alpha: number, dt: number, driven = 0): void {
    if (disposed) return;
    stamp++;
    drawn.length = 0;
    posed.length = 0;
    posedIds.length = 0;
    // The circles the cars' bodies push what grows aside with are set again each frame, for the cars there are.
    host.marks?.pushNone?.();
    for (const c of cars) {
      let e = entries.get(c.id);
      if (e === undefined) {
        e = { id: c.id, pose: newCarPose(), prev: copyCar(c), cur: copyCar(c), has: false, blend: false, span: 1, tick, roll: 0, tail: 0, sway: newSway(), matrix: new Float32Array(16), seats: [0, 0, 0, 0], trail: newWheelTrail(), stamp };
        entries.set(c.id, e);
      }
      e.stamp = stamp;
      // Who is seen in it: the record's riders, and in the car the local player drives the console's stand-ins (`riders`), if asked for.
      if (c.id === driven && CAR_RIDERS.standIns > 0) withStandIns(c.seats, CAR_RIDERS.standIns, e.seats);
      else for (let s = 0; s < SEAT_COUNT; s++) e.seats[s] = c.seats[s] ?? 0;
      // The car the local player drives changes once a tick: it is drawn `alpha` of the way from the tick before to this one, as the eye is
      // (`eyeBlend.ts`). A frame that saw two ticks pass blends from where the first of them left the car (a straight line over both).
      // Every other car is blended already for the frame and drawn as it is.
      let before: Car | null = null;
      let a = alpha;
      if (c.id === driven) {
        if (!e.has) {
          copyInto(e.cur, c);
          e.has = true;
          e.blend = false;
          e.tick = tick;
        } else if (tick !== e.tick) {
          copyInto(e.prev, e.cur);
          copyInto(e.cur, c);
          e.span = Math.max(1, tick - e.tick);
          e.blend = true;
          e.tick = tick;
        }
        before = e.blend ? e.prev : null;
        a = (e.span - 1 + alpha) / e.span;
      } else {
        e.has = false;
        e.blend = false;
      }
      const wasX = e.pose.x;
      const wasZ = e.pose.z;
      carPose(before, c, a, host.groundAt, e.pose, e.span * TICK_DT);
      e.tail = tailGain(e.pose.lights, e.pose.speed, c.controls.throttle);
      // A car a scene holds keeps its speed and stands: its wheels and its springs stand with it (`carHeld.ts`).
      const step = heldStep(dt, e.pose.x === wasX && e.pose.z === wasZ);
      e.roll = rollAfter(e.roll, e.pose.speed, step);
      stepSway(e.sway, e.pose, step, SWAY_GROUND.seed === null ? 0 : (ROUGH[surfaceAt(SWAY_GROUND.seed, e.pose.x, e.pose.z)] as number));
      // What its wheels leave on the ground off the road, from the car as it is drawn and the controls it is under.
      if (host.marks !== undefined && SWAY_GROUND.seed !== null) {
        MARKER.x = e.pose.x;
        MARKER.z = e.pose.z;
        MARKER.hx = e.pose.hx;
        MARKER.hz = e.pose.hz;
        MARKER.speed = e.pose.speed;
        MARKER.slip = e.pose.slip;
        MARKER.gear = c.gear;
        MARKER.controls = c.controls;
        stampWheels(host.marks, SWAY_GROUND.seed, MARKER, e.trail, host.overSpan);
        // A car on a span pushes aside nothing that grows on the land under it.
        if (host.overSpan === undefined || !host.overSpan(MARKER.x, MARKER.z)) pushBody(host.marks, posed.length, MARKER);
      }
      // Every car is posed, whatever the count, for the camera's sake.
      posed.push(e);
      posedIds.push(c.id);
    }
    // Of them `CAPACITY` are drawn: the first in the state's order, and the driven car among them (`drawnOf`).
    const count = drawnOf(posedIds, CAPACITY, driven, pick);
    for (let k = 0; k < count; k++) drawn.push(posed[pick[k] as number] as Entry);
    for (const [id, e] of entries) if (e.stamp !== stamp) entries.delete(id);
    if (ready) write(drawn.length);
  }

  return {
    begin,
    lightingChanged() {
      for (const material of materials) markMaterialUboDirty(material);
    },
    made: () => patch !== null || failed,
    stands: () => ready || failed,
    frame,
    pose: (id) => {
      const e = entries.get(id);
      return e === undefined || e.stamp !== stamp ? null : e.pose;
    },
    motion: (id) => {
      const e = entries.get(id);
      return e === undefined || e.stamp !== stamp ? null : { wheels: e.roll, roll: e.sway.roll, pitch: e.sway.pitch, heave: e.sway.heave };
    },
    seen(planes) {
      let any = false;
      if (ready) {
        for (const e of drawn) {
          let inside = true;
          for (const plane of planes) {
            if (plane.normal.x * e.pose.x + plane.normal.y * (e.pose.y + 0.7) + plane.normal.z * e.pose.z + plane.d <= -3.2) {
              inside = false;
              break;
            }
          }
          if (inside) {
            any = true;
            break;
          }
        }
      }
      if (any === visible) return;
      visible = any;
      for (const mesh of meshes()) setMeshVisible(mesh, any);
    },
    settled,
    dispose() {
      resolveSettled();
      disposed = true;
      loads.abort();
      // Only a job that was begun is cancelled.
      if (began) host.jobs.cancel(owner);
      for (const mesh of meshes()) {
        removeFromScene(host.scene, mesh);
        disposeMeshGpu(mesh);
      }
      bodies.length = 0;
      wheels.length = 0;
      glass.length = 0;
      through.length = 0;
      figures.length = 0;
      patch = null;
      entries.clear();
      drawn.length = 0;
      posed.length = 0;
      ready = false;
    },
  };
}
