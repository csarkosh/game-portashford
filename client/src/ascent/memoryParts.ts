/**
 * The Ascent's memories, drawn: a silent scene of her family beside a lantern, which the player watches and cannot touch (`game/coldOpen/memories.ts`
 * says what stands where and when; the walk says which have begun, `StreetLights.scenes`).
 *
 * - **Ink and shadow, never a likeness.** The people models cannot be made photographic, so a figure keeps the engine's skinning and loses all it
 *   wore: one flat wash in two tones, split hard by a light from the lantern's side, inside a firm drawn contour where its skin turns edge-on, with
 *   a shadow lying on the ground under it (`memory.wgsl`). A prop is the same wash on boxes with each face's edge inked. Alpha-blended after the
 *   frame's break, no depth written, over the mist and the lantern's cone and under the trial's beam.
 * - **Two models, a fixed head each.** `her` and `mother` are bodies of the female model, `father` and `brother` of the male (`MEMORY_FIGURES`); a
 *   head is a primitive of the model with bodies of its own (`own`), one drawn for each body that wears it. Heads nobody here wears are not drawn.
 * - **Loaded behind the loading screen.** The files are asked for when the renderer makes the part, counted among the page's models
 *   (`modelsAhead`) until their pipelines are in, so the screen waits for them, and never on first sight of a lantern.
 * - **Only the Ascent's.** `journey.ts` hands the maker on; the main game never makes it, so no file is fetched and no mesh made there.
 */
import { addToScene, createMeshFromData, createPbrMaterial, disposeMeshGpu, markMaterialUboDirty, markThinInstancePluginData, removeFromScene, setMeshVisible, whenPbrPipelinesIdle, type Mesh, type MaterialPlugin, type PbrMaterialProps } from "@babylonjs/lite";
import { modelUrl } from "@csarkosh/engine/game/assetUrls";
import { createBakeTurns } from "@csarkosh/engine/game/bakeTurns";
import { SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import type { FrameUploads } from "@csarkosh/engine/game/lite/frameUploads";
import type { RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { loadSkinnedModel, type SkinnedModel, type SkinnedPart } from "@csarkosh/engine/game/lite/skinnedModels";
import { CLIP_FLOATS, writeBodyMatrix, writeClipParams, type BakedClip } from "@csarkosh/engine/game/skinInstances";
import { MEMORIES, figureClipTime, figureShown, propShown, toWorldInto, type Figure, type Prop } from "../game/coldOpen/memories.js";
import { MeshBuilder, type Rgb, type Vec3 } from "../game/town/meshBuilder.js";
import { modelsAhead } from "../game/town/modelsAhead.js";
import { ASKED_AFTER, BUILT_WITHIN, after, builtIn, nextFrame } from "../game/town/lateJoin.js";
import { CLIP_STORED, PEOPLE_BAKE_MS, PROP_MATERIALS } from "../game/town/peopleParts.js";
import { clipBake } from "../game/town/peopleClips.js";
import { headIdOf } from "../game/town/peopleHeads.js";
import { SHADE_RISE } from "../game/town/peopleShade.js";
import { SHADE_AHEAD_UNITS } from "../game/town/townParts.js";
import type { StreetLights } from "../game/town/watchLights.js";
import source from "./memory.wgsl?raw";

type Scene = NonNullable<StreetLights["scenes"]>[number];
type Ground = (x: number, z: number) => number;
type Which = "f" | "m";

/** The people models the memories use: the female one wears a parka, the male one a work jacket. Bodies of each drawn at once, and the file's size (`people.json`). */
const MODELS = { f: { id: "person.f-parka", capacity: 3, bytes: 5_937_704 }, m: { id: "person.m-workjacket", capacity: 2, bytes: 5_856_172 } } as const;
/** Which model and which of its heads each person of the family is: `her` and `mother` wear different ones. */
export const MEMORY_FIGURES = {
  her: { model: "f", head: "f-white-35" },
  mother: { model: "f", head: "f-white-55" },
  father: { model: "m", head: "m-white-57" },
  brother: { model: "m", head: "m-white-25" },
} as const;

/** How far from the eye a scene is drawn (m): the lantern's own light is a short walk across, and the mist closes the road beyond it. */
export const MEMORY_REACH = 45;
export const reachOf = (eye: { readonly x: number; readonly z: number }, scene: { readonly x: number; readonly z: number }): boolean =>
  (scene.x - eye.x) ** 2 + (scene.z - eye.z) ** 2 <= MEMORY_REACH * MEMORY_REACH;

/** The place among the see-through draws: over the mist (`spray - .5`) and the lantern's cone (`spray - .4`), under the trial's beam (`spray - .3`). */
const ORDER = SEE_THROUGH_ORDER.spray - .35;
/** The band's clock is held under this, a whole number of its turns (0.35 Hz: seven turns in twenty seconds), so no one is drawn from a number the float cannot hold. */
const BAND_WRAP = 20;
/** The longest the loading screen waits for the memories' pipelines (ms). */
const JOIN_MS = 8000;

export type PlacedFigure = { model: Which; head: string; clip: string; x: number; y: number; z: number; yaw: number; shown: number; clipTime: number };
export type PlacedProp = { kind: Prop["kind"]; x: number; y: number; z: number; yaw: number; shown: number };

const AT = { x: 0, z: 0 };
/** Where a figure of `scene` stands and how it is shown, written into `out`: the one arithmetic `placed` and the drawing's frame both use. */
export function placeFigure(scene: Scene, f: Figure, ground: Ground, out: PlacedFigure): PlacedFigure {
  const at = toWorldInto(scene, f.x, f.z, AT);
  out.model = f.model;
  out.head = MEMORY_FIGURES[f.who].head;
  out.clip = f.clip;
  out.x = at.x;
  out.y = ground(at.x, at.z);
  out.z = at.z;
  out.yaw = scene.yaw + f.yaw;
  out.shown = figureShown(f, scene.t);
  out.clipTime = figureClipTime(f, MEMORIES[scene.index]!.seconds, scene.t);
  return out;
}
/** Where a prop of `scene` stands and how it is shown, written into `out`. */
export function placeProp(scene: Scene, p: Prop, ground: Ground, out: PlacedProp): PlacedProp {
  const at = toWorldInto(scene, p.x, p.z, AT);
  out.kind = p.kind;
  out.x = at.x;
  out.y = ground(at.x, at.z);
  out.z = at.z;
  out.yaw = scene.yaw + p.yaw;
  out.shown = propShown(p, scene.t);
  return out;
}

/** A scene as the world has it: every figure and prop at its spot, turned by the spot's yaw and its own, on the ground under it, as shown as the memory has it `t` seconds in. */
export function placed(scene: Scene, ground: Ground): { figures: PlacedFigure[]; props: PlacedProp[] } {
  const memory = MEMORIES[scene.index]!;
  return {
    figures: memory.figures.map((f: Figure) => placeFigure(scene, f, ground, { model: f.model, head: "", clip: "", x: 0, y: 0, z: 0, yaw: 0, shown: 0, clipTime: 0 })),
    props: memory.props.map((p: Prop) => placeProp(scene, p, ground, { kind: p.kind, x: 0, y: 0, z: 0, yaw: 0, shown: 0 })),
  };
}

const NEAR: Scene[] = [];
const NEAR_AWAY: number[] = [];
const USED: Record<Which, number> = { f: 0, m: 0 };
/**
 * Which body of its model each shown figure of the scenes in reach gets, written into `out` (by memory, by figure: the body's number, or -1 for none).
 * The scene nearest the eye is served first, so a far one never takes a body from a near one; a figure with no body (the model has no room, or is not
 * loaded) is drawn nowhere, its shadow as well. A scene with no figure shown yet asks for nothing.
 */
export function grantBodies(scenes: StreetLights["scenes"], eye: { readonly x: number; readonly z: number } | undefined, room: Readonly<Record<Which, number>>, out: number[][]): void {
  for (let i = 0; i < out.length; i++) out[i]!.fill(-1);
  if (scenes === undefined) return;
  let n = 0;
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i]!;
    if (eye !== undefined && !reachOf(eye, scene)) continue;
    const away = eye === undefined ? scene.index : (scene.x - eye.x) ** 2 + (scene.z - eye.z) ** 2;
    let k = n++;
    while (k > 0 && NEAR_AWAY[k - 1]! > away) { NEAR[k] = NEAR[k - 1]!; NEAR_AWAY[k] = NEAR_AWAY[k - 1]!; k--; }
    NEAR[k] = scene;
    NEAR_AWAY[k] = away;
  }
  USED.f = 0;
  USED.m = 0;
  for (let k = 0; k < n; k++) {
    const scene = NEAR[k]!;
    const figures = MEMORIES[scene.index]!.figures;
    const row = out[scene.index]!;
    for (let j = 0; j < figures.length; j++) {
      const f = figures[j]!;
      if (figureShown(f, scene.t) <= 0 || USED[f.model] >= room[f.model]) continue;
      row[j] = USED[f.model]++;
    }
  }
}

/**
 * Whether a memory's props are drawn at all, given the room each model has (0 where it is not in, or failed): not when none of its figures can have a body,
 * so no table or door fades in alone, and the scene is skipped as a whole.
 */
export function propsDrawn(index: number, room: Readonly<Record<Which, number>>): boolean {
  const figures = MEMORIES[index]!.figures;
  for (let j = 0; j < figures.length; j++) if (room[figures[j]!.model] > 0) return true;
  return false;
}

// ---- the look

const FIGURE_ATTRIBUTES = [{ name: "memShown", type: "vec4<f32>", format: "float32x4" as const, stride: 16, offset: 0 }];
const WHITE: Rgb = [1, 1, 1];

/**
 * The wash, contour and band (`memory.wgsl`). A figure reads its fade and clock from its instance's own data (`shown`, the clock); a prop reads its fade
 * from its material's one (`state`).
 */
export function memoryPlugin(state: Float32Array | null): MaterialPlugin {
  const names = state === null
    ? "let mmShown=input.vMem.x;let mmTime=input.vMem.y;let mmAxis=input.vMemAxis;let mmEdge=0.0;"
    : "let mmShown=material.memState.x;let mmTime=0.0;let mmAxis=vec3<f32>(0.0);let mmEdge=1.0;";
  return {
    name: "AscentMemory",
    priority: 200,
    getFragmentDirectives: () => "diagnostic(off,derivative_uniformity);",
    ...(state === null ? {
      getInstanceAttributes: () => FIGURE_ATTRIBUTES,
      getVaryings: () => [{ name: "vMem", type: "vec4<f32>" as const }, { name: "vMemAxis", type: "vec3<f32>" as const }],
    } : {
      getUniforms: () => ({ ubo: [{ name: "memState", type: "vec4<f32>" }] }),
      writeUbo(data: Float32Array, offsets: Map<string, number>) {
        const at = offsets.get("memState");
        if (at !== undefined) data.set(state, at / 4);
      },
    }),
    getCustomCode: (stage) => stage === "vertex"
      ? (state === null ? { CUSTOM_VERTEX_MAIN_END: "out.vMem=memShown;out.vMemAxis=finalWorld[3].xyz;" } : null)
      : { CUSTOM_FRAGMENT_BEFORE_LIGHTS: names + source, CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: "color=mmColour;" },
  };
}

/** Returns the wash's own alpha with the colour the air has fogged, after the air. */
function opacityPlugin(air: MaterialPlugin): MaterialPlugin {
  return {
    name: "AscentMemoryOpacity",
    priority: (air.priority ?? 500) + 1,
    getCustomCode: (stage) => stage === "fragment" ? { CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: "return vec4<f32>(color,mmAlpha);" } : null,
  };
}

// ---- the props, as boxes with their edges' uv and an ellipse of shadow under each

/** A box's five faces that can be seen (no underside), each mapped 0 to 1 so that the shader finds its edges. */
function inkBox(b: MeshBuilder, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
  const uv: readonly (readonly [number, number])[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const face = (pts: Vec3[], hint: Vec3): void => b.polyUv(pts, uv, hint, WHITE);
  face([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0]);
  face([[x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]], [-1, 0, 0]);
  face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
  face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]);
  face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]);
}

/** A flat disc on the ground, or on a table: its uv is the unit circle moved `along` in u (4 for a shadow, 8 for a plate), which the shader reads as a round thing. */
function inkDisc(b: MeshBuilder, rx: number, rz: number, y: number, along: number, cx = 0, cz = 0): void {
  const sides = 32;
  const pts: Vec3[] = [];
  const uvs: [number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz]);
    uvs.push([along + Math.cos(a), Math.sin(a)]);
  }
  b.polyUv(pts, uvs, [0, 1, 0], WHITE);
}

/** The height of a chair's and a bench's seat: the one the sit clips were made for. */
export const SEAT_TOP = 0.46;
/** The table, in metres. */
export const TABLE = { length: 1.6, depth: 0.9, height: 0.74 } as const;
/** A shadow's half sizes (across, along) for a figure: about 0.7 by 0.45 m. */
export const FIGURE_SHADOW = [0.35, 0.225] as const;
const PROP_SHADOW: Record<Prop["kind"], readonly [number, number] | null> = { table: [1.0, 0.65], chair: [0.3, 0.3], bench: [0.9, 0.3], plate: null, door: [0.7, 0.2] };

/** A prop's geometry in its own frame (its place at the origin, facing +z), with the shadow it casts. */
function propGeometry(kind: Prop["kind"]): MeshBuilder {
  const b = new MeshBuilder();
  const shadow = PROP_SHADOW[kind];
  if (shadow !== null) inkDisc(b, shadow[0], shadow[1], SHADE_RISE, 4);
  if (kind === "table") {
    const hx = TABLE.length / 2, hz = TABLE.depth / 2, top = TABLE.height, slab = 0.06;
    inkBox(b, -hx, hx, top - slab, top, -hz, hz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) inkBox(b, sx * (hx - 0.1) - 0.035, sx * (hx - 0.1) + 0.035, 0, top - slab, sz * (hz - 0.1) - 0.035, sz * (hz - 0.1) + 0.035);
  } else if (kind === "chair") {
    inkBox(b, -0.22, 0.22, SEAT_TOP - 0.05, SEAT_TOP, -0.22, 0.22);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) inkBox(b, sx * 0.19 - 0.02, sx * 0.19 + 0.02, 0, SEAT_TOP - 0.05, sz * 0.19 - 0.02, sz * 0.19 + 0.02);
    // An open back, so a sitter is seen through it: two posts and one top rail, no panel.
    for (const sx of [-1, 1]) inkBox(b, sx * 0.19 - 0.02, sx * 0.19 + 0.02, SEAT_TOP, 0.9, -0.21, -0.17);
    inkBox(b, -0.22, 0.22, 0.82, 0.9, -0.23, -0.17);
  } else if (kind === "bench") {
    inkBox(b, -0.75, 0.75, SEAT_TOP - 0.05, SEAT_TOP, -0.2, 0.2);
    for (const sx of [-1, 1]) inkBox(b, sx * 0.66 - 0.03, sx * 0.66 + 0.03, 0, SEAT_TOP - 0.05, -0.18, 0.18);
  } else if (kind === "plate") {
    inkDisc(b, 0.12, 0.12, TABLE.height + 0.012, 8);
  } else {
    // A door: two posts and a lintel, 2.1 m high.
    inkBox(b, -0.55, -0.45, 0, 2.0, -0.05, 0.05);
    inkBox(b, 0.45, 0.55, 0, 2.0, -0.05, 0.05);
    inkBox(b, -0.55, 0.55, 2.0, 2.1, -0.05, 0.05);
  }
  return b;
}

type At = { x: number; y: number; z: number; yaw: number };
/** A mesh the memory lays on the ground: its fade as its material has it, and where it stands now. */
type Laid = { mesh: Mesh; material: PbrMaterialProps; state: Float32Array; at: At; fade: number; on: boolean };

export type MemoryDraw = {
  /** Draws what the walk says has begun, faded in by `reveal`; `eye` (where the camera is) leaves out a scene beyond the reach. */
  frame(scenes: StreetLights["scenes"], seconds: number, reveal: number, eye?: { readonly x: number; readonly z: number }): void;
  dispose(): void;
};

type HeadWear = { part: SkinnedPart; data: Float32Array; n: number; was: number };
type Wear = {
  model: SkinnedModel;
  body: Float32Array;
  /** The parts that are bodies (not heads) and are drawn. */
  bodyParts: SkinnedPart[];
  heads: Map<string, HeadWear>;
  headList: HeadWear[];
  shown: number;
  /** What each body slot wore and played last frame. */
  last: { head: string; clip: string }[];
};
type Body = PlacedFigure & { fade: number; still: boolean };
const blankFigure = (model: Which): Body => ({ model, head: "", clip: "", x: 0, y: 0, z: 0, yaw: 0, shown: 0, clipTime: 0, fade: 0, still: false });
const blankProp = (): PlacedProp => ({ kind: "table", x: 0, y: 0, z: 0, yaw: 0, shown: 0 });

export function memories(make: RenderMakeLate, host: { uploads: FrameUploads }, ground: Ground): MemoryDraw {
  const { engine, scene: world } = make;
  const props: Laid[][] = [[], [], []];
  const shadows: Laid[][] = [[], [], []];
  const made: Mesh[] = [];
  const lay = (name: string, b: MeshBuilder): Laid => {
    const g = b.finish();
    const state = new Float32Array(4);
    const mesh = createMeshFromData(engine, name, g.positions, g.normals, g.indices, g.uvs);
    const material = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1, alphaBlend: true, directIntensity: 0, environmentIntensity: 0 });
    const air = make.air();
    material.plugins = [memoryPlugin(state), make.ahead(SHADE_AHEAD_UNITS, 0), air, opacityPlugin(air)];
    mesh.material = material;
    mesh.afterBreak = true;
    mesh.renderOrder = ORDER;
    addToScene(world, mesh);
    setMeshVisible(mesh, false);
    made.push(mesh);
    host.uploads.count("geometry", g.positions.byteLength + g.normals.byteLength + g.uvs.byteLength + g.indices.byteLength, 4);
    host.uploads.made();
    return { mesh, material, state, at: { x: NaN, y: NaN, z: NaN, yaw: NaN }, fade: 0, on: false };
  };
  MEMORIES.forEach((memory, index) => {
    memory.props.forEach((p, j) => props[index]!.push(lay(`ascent.memory.${index}.${p.kind}.${j}`, propGeometry(p.kind))));
    memory.figures.forEach((f, j) => {
      const b = new MeshBuilder();
      inkDisc(b, FIGURE_SHADOW[0], FIGURE_SHADOW[1], SHADE_RISE, 4);
      shadows[index]!.push(lay(`ascent.memory.${index}.shadow.${f.who}.${j}`, b));
    });
  });

  // The people: two models, each with the heads this family wears.
  const wanted = (id: Which): Set<string> => new Set(Object.values(MEMORY_FIGURES).filter((w) => w.model === id).map((w) => w.head));
  const wear: Record<Which, Wear | null> = { f: null, m: null };
  let gone = false;
  const loads = new AbortController();
  const turns = createBakeTurns(PEOPLE_BAKE_MS);
  /** Waits for the model's meshes to have their pipelines (as `lateJoin.ts` does for the town's), but for a short while: the loading screen is held by it. */
  const fit = async (meshes: readonly object[]): Promise<void> => {
    const ready = async (): Promise<void> => {
      for (let i = 0; i < BUILT_WITHIN && !gone && !builtIn(world, meshes); i++) await nextFrame();
      for (let i = 0; i < ASKED_AFTER; i++) await nextFrame();
      await whenPbrPipelinesIdle();
      await nextFrame();
    };
    await Promise.race([ready(), after(JOIN_MS)]);
  };
  const read = async (id: Which): Promise<void> => {
    const url = modelUrl(`models/${MODELS[id].id}.glb`);
    const heads = wanted(id);
    // The loading screen waits from here until the model is in or has failed: `ended` is called once, whatever throws.
    modelsAhead.began();
    let model: SkinnedModel | undefined;
    let kept = false;
    let ok = false;
    try {
      model = await loadSkinnedModel(engine, world, url, {
        capacity: MODELS[id].capacity,
        clipLayout: "rigid",
        clipBake,
        bakeTurns: turns,
        clock: make.skinClock,
        signal: loads.signal,
        // A head is a body of its own for each who wears it; the cup and the phone the people hold are never drawn.
        own: (part) => PROP_MATERIALS.has(part.name) || headIdOf(part.name) !== null,
        dress(part) {
          const head = headIdOf(part.name);
          if (PROP_MATERIALS.has(part.name) || (head !== null && !heads.has(head))) return false;
          const air = make.air();
          part.material.alphaBlend = true;
          part.material.directIntensity = 0;
          part.material.environmentIntensity = 0;
          part.material.plugins = [memoryPlugin(null), air, opacityPlugin(air)];
          part.mesh.afterBreak = true;
          part.mesh.renderOrder = ORDER;
          return true;
        },
        uploads: host.uploads,
      });
      ok = true;
      if (gone) return;
      const mine: Wear = { model, body: new Float32Array(model.capacity * 4), bodyParts: [], heads: new Map(), headList: [], shown: 0, last: Array.from({ length: model.capacity }, () => ({ head: "", clip: "" })) };
      for (const part of model.parts) {
        const head = headIdOf(part.name);
        const instances = part.mesh.thinInstances;
        if (!part.drawn || instances === undefined || instances === null) continue;
        if (head === null) {
          instances.pluginData = mine.body;
          mine.bodyParts.push(part);
        } else {
          const data = new Float32Array(model.capacity * 4);
          instances.pluginData = data;
          const entry: HeadWear = { part, data, n: 0, was: 0 };
          mine.heads.set(head, entry);
          mine.headList.push(entry);
        }
      }
      host.uploads.count("geometry", MODELS[id].bytes, 4);
      await fit(model.parts.filter((p) => p.drawn).map((p) => p.mesh));
      if (!gone) {
        wear[id] = mine;
        kept = true;
      }
    } catch (error) {
      ok = false;
      if (!gone) console.warn(`the memories' model ${MODELS[id].id} could not be loaded; its figures are not drawn:`, error);
    } finally {
      // `ended` first, then the clean-up: a throw from `dispose` cannot keep the loading screen waiting.
      modelsAhead.ended(url, ok);
      if (!kept) try { model?.dispose(); } catch { /* nothing waits on it */ }
    }
  };
  void read("f");
  void read("m");

  /** Shows `item` at `at` as faded as `fade`, or hides it (the work is done once for each change). */
  function laid(item: Laid, at: At | undefined, fade: number): void {
    const on = at !== undefined && fade > 0;
    if (!on) {
      if (item.on) {
        setMeshVisible(item.mesh, false);
        item.on = false;
        item.fade = 0;
      }
      return;
    }
    if (!item.on) {
      setMeshVisible(item.mesh, true);
      item.on = true;
    }
    if (item.fade !== fade) {
      item.fade = fade;
      item.state[0] = fade;
      markMaterialUboDirty(item.material);
    }
    if (item.at.x !== at.x || item.at.y !== at.y || item.at.z !== at.z || item.at.yaw !== at.yaw) {
      item.at.x = at.x;
      item.at.y = at.y;
      item.at.z = at.z;
      item.at.yaw = at.yaw;
      item.mesh.position.set(at.x, at.y, at.z);
      const q = item.mesh.rotationQuaternion;
      q.x = 0;
      q.y = Math.sin(at.yaw / 2);
      q.z = 0;
      q.w = Math.cos(at.yaw / 2);
    }
  }

  // What a frame works in, made once.
  const bodies: Record<Which, Body[]> = {
    f: Array.from({ length: MODELS.f.capacity }, () => blankFigure("f")),
    m: Array.from({ length: MODELS.m.capacity }, () => blankFigure("m")),
  };
  const count: Record<Which, number> = { f: 0, m: 0 };
  const room: Record<Which, number> = { f: 0, m: 0 };
  const granted: number[][] = MEMORIES.map((m) => m.figures.map(() => -1));
  const sceneAt: (Scene | undefined)[] = [undefined, undefined, undefined];
  const propAt: PlacedProp[][] = MEMORIES.map((m) => m.props.map(blankProp));
  const IDS: readonly Which[] = ["f", "m"];
  let drawn = false;

  return {
    frame(scenes, seconds, reveal, eye) {
      // After `dispose` its meshes are gone: nothing to touch.
      if (gone) return;
      let any = false;
      if (scenes !== undefined && reveal > 0) {
        for (let i = 0; i < scenes.length && !any; i++) any = eye === undefined || reachOf(eye, scenes[i]!);
      }
      // Nothing to draw and nothing drawn: no work. Nothing to draw and something drawn: hide it all, once, below.
      if (!any && !drawn) return;
      drawn = any;
      for (let index = 0; index < 3; index++) sceneAt[index] = undefined;
      if (any) for (let i = 0; i < scenes!.length; i++) {
        const s = scenes![i]!;
        if (eye === undefined || reachOf(eye, s)) sceneAt[s.index] = s;
      }
      // A model not yet in (or that failed) has no room: its figures, and their shadows, are not drawn.
      for (const id of IDS) room[id] = wear[id] === null ? 0 : MODELS[id].capacity;
      grantBodies(any ? scenes : undefined, eye, room, granted);
      // The props follow the figures: a memory none of whose models is in draws neither.
      count.f = 0;
      count.m = 0;
      for (let index = 0; index < 3; index++) {
        const scene = sceneAt[index];
        const memory = MEMORIES[index]!;
        const furnished = scene !== undefined && propsDrawn(index, room) ? scene : undefined;
        for (let j = 0; j < memory.props.length; j++) {
          const pose = propAt[index]![j]!;
          if (furnished !== undefined) placeProp(furnished, memory.props[j]!, ground, pose);
          laid(props[index]![j]!, furnished === undefined ? undefined : pose, furnished === undefined ? 0 : pose.shown * reveal);
        }
        for (let j = 0; j < memory.figures.length; j++) {
          const f = memory.figures[j]!;
          const slot = granted[index]![j]!;
          if (scene === undefined || slot < 0) {
            laid(shadows[index]![j]!, undefined, 0);
            continue;
          }
          const pose = bodies[f.model][slot]!;
          placeFigure(scene, f, ground, pose);
          pose.fade = pose.shown * reveal;
          pose.still = scene.t >= memory.seconds;
          if (slot >= count[f.model]) count[f.model] = slot + 1;
          laid(shadows[index]![j]!, pose, pose.fade);
        }
      }
      const band = seconds % BAND_WRAP;
      for (const id of IDS) {
        const w = wear[id];
        if (w === null) continue;
        const { model, body } = w;
        const list = bodies[id];
        const n = count[id];
        let reclipped = n !== w.shown;
        for (const head of w.headList) head.n = 0;
        for (let k = 0; k < n; k++) {
          const f = list[k]!;
          const last = w.last[k]!;
          if (last.head !== f.head || last.clip !== f.clip) {
            reclipped = true;
            last.head = f.head;
            last.clip = f.clip;
          }
          writeBodyMatrix(model.matrices, k, f.x, f.y, f.z, f.yaw, 1);
          const clip: BakedClip | undefined = model.clips.get(f.clip) ?? model.clips.get("idle");
          // A scene that has ended holds its last frame; one that is on plays at the people's own stored rate, looped.
          if (clip !== undefined && writeClipParams(model.clipParams, k, clip, f.clipTime * CLIP_STORED, f.still ? 0 : CLIP_STORED, make.skinClock.seconds, true)) reclipped = true;
          body[k * 4] = f.fade;
          body[k * 4 + 1] = band;
          const head = w.heads.get(f.head);
          const own = head?.part.own;
          if (head === undefined || own === undefined || own === null) continue;
          const j = head.n++;
          // A head is where its body is, and where in its clip.
          for (let e = 0; e < 16; e++) own.matrices[j * 16 + e] = model.matrices[k * 16 + e]!;
          for (let e = 0; e < CLIP_FLOATS; e++) own.clipParams[j * CLIP_FLOATS + e] = model.clipParams[k * CLIP_FLOATS + e]!;
          head.data[j * 4] = f.fade;
          head.data[j * 4 + 1] = band;
        }
        if (n > 0) for (const part of w.bodyParts) markThinInstancePluginData(part.mesh, 0, n * 4);
        for (const head of w.headList) {
          if (head.n > 0) markThinInstancePluginData(head.part.mesh, 0, head.n * 4);
          if (head.n > 0 || head.was > 0) head.part.own?.show(head.n, true, reclipped);
          head.was = head.n;
        }
        if (n > 0 || w.shown > 0) model.show(n, true, reclipped || n !== w.shown);
        w.shown = n;
      }
    },
    dispose() {
      gone = true;
      drawn = false;
      loads.abort();
      for (const mesh of made) {
        removeFromScene(world, mesh);
        disposeMeshGpu(mesh);
        host.uploads.dropped();
      }
      made.length = 0;
      for (const id of IDS) {
        const w = wear[id];
        wear[id] = null;
        w?.model.dispose();
      }
    },
  };
}
