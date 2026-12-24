/**
 * The Red Hunt's wood drawn: the firs, ferns and stones of `wood.ts` as meshes, a few to each 26 m cell.
 *
 * - **The firs and the ferns** are the engine's own models (`tree.conifer_a.glb`, `understory.fern.glb`), loaded as the car's sedan is (`loadModel`, then a mesh
 *   of each part) and drawn as thin instances, a mesh a cell a part. The fir is its second LOD (its third on Low), the fern's its third, as the live game takes
 *   them, every part of the LOD: the crowns, alpha-tested at the live game's 0.41, and the model's own bark part. The materials take the engine's crown settings
 *   (roughness 1, the file's sidedness, the tree's sky share, the file's specular weight and index of refraction). The maps are loaded at the tier's own size
 *   (`modelTextureOptions`: no cap on High, 1024 px on Medium, 512 on Low). A model is tried up to three times (waits of 0.5 s and 1.5 s); one that will not load is named once in the console, and the wood is drawn without it (`done` resolves, as the engine's own forest does).
 * - **The trunks** are made by the town's `MeshBuilder` (the live game's own, under the model's), a merged mesh a cell: four tapered segments to 13 m or the crown's top, whichever is lower, four root flares, four dead lower branches, in
 *   the live game's two barks. The trunk's radius at the ground is the fir's `r`, the radius the walker is held off by.
 * - **The stones** are low lumps (three rings of seven points round an apex), merged a cell, on the town's rock layer tinted to the live game's rock colour and mossy.
 * - Every material wears the engine's air, so the hunt's red cast and the fog reach it as they reach the floor.
 * Cells are shown by their distance to the player (`woodShown`), their showing rewritten only when the player has moved `WOOD_CROSS` metres.
 */
import {
  addToScene, createMeshFromData, createPbrMaterial, disposeMeshGpu, releaseTexture, removeFromScene, setMeshVisible, setPbrAlphaCutoff, setPbrMetallicReflectance, setThinInstances,
  type EngineContext, type MaterialPlugin, type Mesh, type PbrMaterialProps, type SceneContext, type Texture2D,
} from "@babylonjs/lite";
import { modelUrl } from "@csarkosh/engine/game/assetUrls";
import { DRAW_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { loadModel, type ModelPart } from "@csarkosh/engine/game/lite/forestModels";
import { modelTextureOptions } from "@csarkosh/engine/game/lite/modelLoadOptions";
import { baseColourPlugin } from "@csarkosh/engine/game/lite/forestPlugins";
import { treeSkyLook } from "@csarkosh/engine/game/forestLookParams";
import { linearOf } from "./colour.js";
import { nightFor } from "./night.js";
import type { QualityTier } from "@csarkosh/engine/game/quality";
import { PROP_ROUGHNESS } from "@csarkosh/engine/game/propBoxes";
import { MeshBuilder } from "../town/meshBuilder.js";
import { createPackedMesh, packedBytes } from "../town/vertexPack.js";
import { packSurface } from "../town/surfacePack.js";
import { layerIndex } from "../town/townLayers.js";
import { WEAR_KIND_NUMBER } from "../town/townSurface.js";
import type { Point } from "../../wood/region.js";
import { GROUND_Y } from "./redWorld.js";
import { edgeGeometry } from "./edgeGeo.js";
import { CROWN_TOP, FIR_SINK, WOOD_CROSS, woodOf, woodShown, type Fir, type Plant, type WoodCell } from "./wood.js";
import type { World } from "../../wood/world/types.js";

/** The fir model's canopy LOD on the tiers above Low, and on Low; the fern's on both. */
export const FIR_LOD = { high: "LOD1", low: "LOD2" } as const;
export const FERN_LOD = "LOD2";
/** The cutoff both models' leaves are alpha-tested at (the live game's). */
export const LEAF_CUTOFF = 0.41;
const FERN_SINK = 0.052, STONE_SINK = 0.02;
/** The live game's two barks and its rock, sRGB, as the engine's linear albedo. */
const BARKS = [0x40352c, 0x504132] as const;
const ROCK = 0x828678;

/** The host the wood is drawn on: the engine and its scene, the tier, the air's plugin and the loading screen's counters. */
export type WoodHost = {
  readonly engine: EngineContext;
  readonly scene: SceneContext;
  readonly tier: QualityTier;
  readonly air: () => MaterialPlugin;
  /** The floor's own material (the town's surface layers, wet, in the air): the stones wear it, so a stone is lit and wet as the ground beside it is. */
  readonly stoneMaterial: PbrMaterialProps;
  readonly uploads: { count(kind: string, bytes: number, ...rest: number[]): void; made(): void };
};

/** What a tier draws, for a report: what the wood holds and, of that, what the cells shown draw. */
export type WoodStats = { cells: number; shown: number; firs: number; ferns: number; stones: number; meshes: number; vertices: number; shownFirs: number; shownFerns: number; shownStones: number; shownMeshes: number; shownVertices: number; /** the model parts' boxes as uploaded, metres at a scale of one */ parts: { name: string; min: number[]; max: number[] }[] };

/** A trunk's geometry and a stone's, as arrays the packed mesh takes. */
export type WoodGeo = { positions: Float32Array; normals: Float32Array; colors: Float32Array; indices: Uint32Array };

/** The sides of a trunk's rings and of a root or branch. */
const SIDES = { high: { trunk: 7, rod: 3 }, low: { trunk: 5, rod: 3 } } as const;

/** One cell's trunks, roots and dead branches, merged. */
export function trunksGeometry(firs: readonly Fir[], low: boolean): WoodGeo {
  const mb = new MeshBuilder();
  const sides = low ? SIDES.low : SIDES.high;
  for (const f of firs) {
    const bark = linearOf(BARKS[Math.floor(f.turn * 3.1) % 2 === 0 ? 0 : 1]);
    const { x, z, r } = f;
    const y = GROUND_Y;
    // Four tapered segments: the flare below the ground to above it, then up to 13 m, ending in a point; a trunk never rises past its crown (a short fir's
    // ends where its crown does, so no fir is a bare pole).
    const top = Math.min(13, CROWN_TOP * f.height - FIR_SINK);
    const at = [y - 0.55, y + 0.66, y + Math.min(3.3, top * 0.3), y + Math.min(6, top * 0.55), y + top], rad = [1.84 * r, r, 0.9 * r, 0.8 * r, 0.08];
    for (let k = 0; k < 4; k++) mb.cylinder(x, z, at[k] as number, rad[k] as number, (at[k + 1] as number) - (at[k] as number), sides.trunk, bark, bark, rad[k + 1] as number);
    for (let k = 0; k < 4; k++) {
      // Four turns about the trunk, the fir's own turn plus a quarter circle each, loosened by the turn's own fraction.
      const a = f.turn + k * 1.5708 + 0.4 * Math.sin(f.turn * (k + 2)), dx = Math.sin(a), dz = Math.cos(a);
      mb.prism([x, y + 0.58, z], [x + dx * 0.85, y - 0.08, z + dz * 0.85], 0.5 * r, sides.rod, bark, null);
      mb.prism([x + dx * 0.85, y - 0.08, z + dz * 0.85], [x + dx * 1.59, y - 0.5, z + dz * 1.59], 0.3 * r, sides.rod, bark, null);
      const h = y + Math.min(3.3 + k * 0.94, top * 0.8);
      mb.prism([x, h, z], [x + 2 * dx, h + 0.48, z + 2 * dz], 0.07, sides.rod, bark, bark);
    }
  }
  return mb.finish();
}

/** One cell's stones' arrays, as the floor's cells have them: packed mesh arrays with a surface record a vertex. */
export type StoneGeo = WoodGeo & { uvs: Float32Array; surface: Float32Array };

/** The stone's layer, and how much moss lies over it. */
const ROCK_LAYER = layerIndex("rock");
const STONE_MOSS = 0.45;
/** The rock layer's mean colour, linear (decoded from the picture), by which the live colour is divided so the texture's mean is that colour. */
const ROCK_MEAN = [0.0335, 0.0341, 0.0305] as const;
/** How much of the live rock colour a stone takes is the tier's (`night.ts`, `stone`): the live game lit it by day-bright lights, this one by a torch, and a stone in the torch is to be no brighter than the mud beside it. Tuned by eye. */
/** One texture tile's side on the rock layer, metres. */
const ROCK_TILE = 2.4;
const SEGMENTS = 7;

/**
 * One cell's stones, merged: each a lump (its height `size * flat`, over half its radius), three rings of seven points round an apex, each point moved a little
 * by a hash of the stone, with smooth normals, on the town's rock layer tinted to the live rock's colour and darkened, and mossy.
 */
export function stonesGeometry(stones: readonly Plant[], gain: number): StoneGeo {
  const n = stones.length, per = 3 * SEGMENTS + 1;
  const positions = new Float32Array(n * per * 3), normals = new Float32Array(n * per * 3), colors = new Float32Array(n * per * 4);
  const uvs = new Float32Array(n * per * 2), surface = new Float32Array(n * per * 12);
  const indices = new Uint32Array(n * (SEGMENTS * 12 + SEGMENTS) * 3);
  const rock = linearOf(ROCK);
  let ii = 0;
  stones.forEach((s, si) => {
    const h = s.size * s.flat, shade = 0.75 + 0.25 * ((s.turn * 5.3) % 1);
    const tint = [0, 1, 2].map((k) => ((rock[k] as number) * gain * shade) / (ROCK_MEAN[k] as number));
    // Rings: the ground's (a little below it), the shoulder, the crown; their radii and heights as fractions of the stone's.
    const rings = [{ rad: 1.0, y: -0.08 }, { rad: 0.95, y: 0.5 }, { rad: 0.6, y: 0.88 }];
    const v0 = si * per;
    for (let q = 0; q < 3; q++) {
      for (let i = 0; i < SEGMENTS; i++) {
        const a = s.turn + ((i + q * 0.5) / SEGMENTS) * Math.PI * 2;
        const wob = 0.82 + 0.36 * Math.abs(Math.sin(s.turn * 11 + i * 2.1 + q * 1.3));
        const px = Math.cos(a) * s.size * (rings[q] as { rad: number }).rad * wob, pz = Math.sin(a) * s.size * (rings[q] as { rad: number }).rad * wob;
        const py = (rings[q] as { y: number }).y * h;
        put(v0 + q * SEGMENTS + i, s.x + px, GROUND_Y + py - STONE_SINK, s.z + pz, px, py - 0.35 * h, pz);
      }
    }
    put(v0 + 3 * SEGMENTS, s.x, GROUND_Y + h - STONE_SINK, s.z, 0, 1, 0);
    function put(v: number, x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
      positions.set([x, y, z], v * 3);
      // The ellipsoid's normal: the offset from the stone's heart, the height stretched so the flank faces out and the top up.
      const l = Math.hypot(nx / (s.size * s.size), ny / (h * h), nz / (s.size * s.size)) || 1;
      normals.set([nx / (s.size * s.size) / l, ny / (h * h) / l, nz / (s.size * s.size) / l], v * 3);
      colors.set([tint[0] as number * ROCK_MEAN[0], tint[1] as number * ROCK_MEAN[1], tint[2] as number * ROCK_MEAN[2], 1], v * 4);
      uvs.set([(x + y * 0.5) / ROCK_TILE, (z + y * 0.5) / ROCK_TILE], v * 2);
      surface.set([ROCK_LAYER, STONE_MOSS * (0.4 + 0.6 * Math.max(0, ny / (Math.hypot(nx, ny, nz) || 1))), WEAR_KIND_NUMBER.moss, 0, tint[0] as number, tint[1] as number, tint[2] as number, 0, 0, 0, 0, 0], v * 12);
    }
    const tri = (a: number, b: number, c: number): void => {
      indices[ii++] = v0 + a; indices[ii++] = v0 + b; indices[ii++] = v0 + c;
    };
    // Wound as the floor's cells are, so the front face looks out: ring q to ring q + 1, the top ring to the apex.
    for (let i = 0; i < SEGMENTS; i++) {
      const j = (i + 1) % SEGMENTS;
      for (let q = 0; q < 2; q++) {
        const a = q * SEGMENTS + i, b = q * SEGMENTS + j, c = (q + 1) * SEGMENTS + i, d = (q + 1) * SEGMENTS + j;
        tri(a, c, b);
        tri(b, c, d);
      }
      tri(2 * SEGMENTS + i, 3 * SEGMENTS, 2 * SEGMENTS + j);
    }
  });
  return { positions, normals, colors, indices: indices.subarray(0, ii), uvs, surface };
}

/** The matrix of an instance, column-major: scale (`sx`, `sy`, `sx`), a turn `a` about the up, then the place. */
export function instanceMatrix(out: Float32Array, o: number, x: number, y: number, z: number, sx: number, sy: number, a: number): void {
  const c = Math.cos(a), s = Math.sin(a);
  out[o] = sx * c; out[o + 1] = 0; out[o + 2] = -sx * s; out[o + 3] = 0;
  out[o + 4] = 0; out[o + 5] = sy; out[o + 6] = 0; out[o + 7] = 0;
  out[o + 8] = sx * s; out[o + 9] = 0; out[o + 10] = sx * c; out[o + 11] = 0;
  out[o + 12] = x; out[o + 13] = y; out[o + 14] = z; out[o + 15] = 1;
}

/**
 * The model textures the wood holds (the file's colour, normal and ORM maps, as the loader uploaded them), so they can be let go: the materials only
 * read them, they do not own them (the engine's forest does the same: `forestMeshes.ts` `held`). Each texture is released once, however many parts share it.
 * `take` answers a function that releases what that call took; `release()` frees everything still held, and what is taken after it (a load that lands once
 * the wood is gone) is released at once.
 */
export function createTextureHold(release: (texture: Texture2D) => void): { take(parts: readonly ModelPart[]): () => void; release(): void; count(): number } {
  const held = new Set<Texture2D>();
  let gone = false;
  const free = (list: Iterable<Texture2D>): void => {
    for (const texture of [...list]) {
      if (held.delete(texture)) release(texture);
    }
  };
  return {
    take(parts) {
      const mine = new Set<Texture2D>();
      for (const part of parts) for (const t of [part.colour, part.normal, part.material.ormTexture]) if (t !== undefined && !held.has(t as Texture2D)) mine.add(t as Texture2D);
      for (const t of mine) held.add(t);
      if (gone) free(mine);
      return () => free(mine);
    },
    release() {
      gone = true;
      free(held);
    },
    count: () => held.size,
  };
}

/** A cell as drawn: its meshes, whether they are shown, and what it holds. */
type Drawn = { cell: WoodCell; meshes: Mesh[]; shown: boolean; vertices: number };

/** The wood drawn; `done` resolves when both models have landed or have failed three times (the wood is then drawn without them, and says so once). It never rejects. */
export type Woodland = {
  readonly done: Promise<void>;
  /** The models still loading, 0 to 2. */
  pending(): number;
  /** The cells shown for a player at `at`; the showing is rewritten only if the player has moved `WOOD_CROSS` m since it was. */
  show(at: Point): void;
  stats(): WoodStats;
  /** Takes every mesh out of the scene and frees it. */
  dispose(): void;
};

export function plantWood(host: WoodHost, world: World, signal: AbortSignal): Woodland {
  const low = host.tier === "low";
  const night = nightFor(host.tier);
  const wood = woodOf(world, low);
  const drawn: Drawn[] = [];
  const textures = createTextureHold(releaseTexture);
  const material = (opts: Parameters<typeof createPbrMaterial>[0]) => {
    const made = createPbrMaterial({ metallicFactor: 0, roughnessFactor: PROP_ROUGHNESS, usePhysicalLightFalloff: true, doubleSided: true, ...opts });
    made.plugins = [baseColourPlugin(), host.air()];
    return made;
  };
  const trunkMaterial = material({ baseColorFactor: [1, 1, 1, 1] });
  for (const cell of wood.cells) {
    const entry: Drawn = { cell, meshes: [], shown: false, vertices: 0 };
    const add = (name: string, g: WoodGeo & { uvs?: Float32Array; surface?: Float32Array }): void => {
      if (g.positions.length === 0) return;
      const mesh = createPackedMesh(host.engine, `red_wood_${name}_${cell.cx}_${cell.cz}`, { positions: g.positions, normals: g.normals, indices: g.indices, uvs: g.uvs, colors: g.colors });
      const surfaced = g.surface !== undefined;
      if (g.surface !== undefined) mesh.pluginVertexData = packSurface(g.surface);
      mesh.material = surfaced ? host.stoneMaterial : trunkMaterial;
      mesh.renderOrder = DRAW_ORDER.scenery;
      host.uploads.count("geometry", packedBytes(g.positions.length / 3, g.indices.length, g.surface?.byteLength ?? 0), 4);
      setMeshVisible(mesh, false);
      addToScene(host.scene, mesh);
      entry.meshes.push(mesh);
      entry.vertices += g.positions.length / 3;
    };
    if (cell.firs.length > 0) add("trunks", trunksGeometry(cell.firs, low));
    if (cell.edge.length > 0 || cell.huts.length > 0) add("edge", edgeGeometry(cell.edge, cell.huts, low));
    if (cell.stones.length > 0) add("stones", stonesGeometry(cell.stones, night.stone));
    drawn.push(entry);
  }
  host.uploads.made();

  let waiting = 2;
  const boxes: { name: string; min: number[]; max: number[] }[] = [];
  const meshesOfModel = (parts: readonly ModelPart[], name: string, pick: (d: Drawn) => { count: number; fill: (m: Float32Array) => void } | null): void => {
    for (const [p, part] of parts.entries()) {
      // The model's settings, as the engine's forest gives a crown (`forestMeshes.ts` `crownMaterial`) or a bark: matt (roughness 1), no metal, the file's own sidedness,
      // the sky's share a tree takes (`treeSkyLook`) and the file's specular weight and index of refraction. A bark part is drawn too, as the live game draws the whole LOD,
      // with the file's own maps, under the hand-built trunk; only an alpha-masked part is cut at the live game's cutoff.
      const look = treeSkyLook(part.facts.alphaMask, part.facts.specularWeight);
      const made = material({
        baseColorTexture: part.colour, normalTexture: part.normal, ...(part.material.ormTexture === undefined || part.facts.alphaMask ? {} : { ormTexture: part.material.ormTexture }),
        roughnessFactor: 1, doubleSided: part.facts.doubleSided || part.facts.alphaMask, environmentIntensity: part.facts.alphaMask ? night.crownSky : night.barkSky,
        ...(part.facts.ior === null ? {} : { reflectance: ((part.facts.ior - 1) / (part.facts.ior + 1)) ** 2 }),
      });
      setPbrMetallicReflectance(made, { color: [1, 1, 1], f0Factor: look.specularWeight });
      if (part.facts.alphaMask) setPbrAlphaCutoff(made, LEAF_CUTOFF);
      boxes.push({ name: `${name}.${p}${part.facts.alphaMask ? ".crown" : ".bark"}`, min: [part.min.x, part.min.y, part.min.z], max: [part.max.x, part.max.y, part.max.z] });
      const mapped = part.colour !== undefined || part.normal !== undefined;
      for (const d of drawn) {
        const what = pick(d);
        if (what === null || what.count === 0) continue;
        const mesh = createMeshFromData(
          host.engine, `red_wood_${name}_${p}_${d.cell.cx}_${d.cell.cz}`, part.positions.slice(), part.normals.slice(), part.indices.slice(),
          mapped ? part.uvs.slice() : undefined, undefined, mapped && part.tangents !== null ? part.tangents.slice() : undefined,
        );
        mesh.material = made;
        mesh.renderOrder = DRAW_ORDER.scenery;
        const matrices = new Float32Array(what.count * 16);
        what.fill(matrices);
        setThinInstances(mesh, matrices, what.count);
        setMeshVisible(mesh, d.shown);
        addToScene(host.scene, mesh);
        d.meshes.push(mesh);
        d.vertices += (part.positions.length / 3) * what.count;
        host.uploads.count("geometry", part.positions.byteLength + part.normals.byteLength + part.uvs.byteLength + part.indices.byteLength, 4);
        host.uploads.made();
      }
    }
  };
  /** The waits before a model's second and third tries, ms. */
  const RETRY_WAITS = [500, 1500];
  const pause = (ms: number): Promise<void> => new Promise((resolve) => {
    const end = (): void => { clearTimeout(timer); signal.removeEventListener("abort", end); resolve(); };
    const timer = setTimeout(end, ms);
    signal.addEventListener("abort", end, { once: true });
  });
  const load = async (url: string, lod: string, work: (parts: readonly ModelPart[]) => void): Promise<void> => {
    try {
      let parts: readonly ModelPart[] | null = null;
      let failure: unknown = null;
      // Tried up to three times, with waits between; a renderer let go ends it at once and says nothing.
      for (let tries = 0; tries <= RETRY_WAITS.length && parts === null; tries++) {
        if (signal.aborted) return;
        if (tries > 0) await pause(RETRY_WAITS[tries - 1] as number);
        if (signal.aborted) return;
        try {
          const model = await loadModel(host.engine, modelUrl(`models/${url}.glb`), [lod], signal, modelTextureOptions(host.tier));
          const found = model.get(lod) ?? [];
          if (found.length === 0) throw new Error(`the file has no ${lod}`);
          parts = found;
        } catch (error) {
          failure = error;
        }
      }
      // The loader's textures are ours to release from here on, whatever becomes of the parts: `dispose()` frees them, and a load that lands after it frees them at once.
      // A drawing that throws leaves its meshes in the scene still reading them (they go with `dispose()`), so nothing is released early.
      if (parts !== null) textures.take(parts);
      if (signal.aborted) return;
      if (parts === null) {
        // As the engine's own forest does when a model will not load: said once, the game goes on without it (the loading screen is not held for it).
        console.error(`the wood's model ${url} could not be loaded after 3 tries; the game is played without it:`, failure);
        return;
      }
      try {
        work(parts);
      } catch (error) {
        console.error(`the wood's model ${url} could not be drawn; the game is played without it:`, error);
      }
    } finally {
      waiting--;
    }
  };
  const done = Promise.all([
    load("tree.conifer_a", low ? FIR_LOD.low : FIR_LOD.high, (parts) => meshesOfModel(parts, "fir", (d) => ({
      count: d.cell.firs.length + d.cell.young.length,
      fill: (m) => {
        d.cell.firs.forEach((f, i) => instanceMatrix(m, i * 16, f.x, GROUND_Y - FIR_SINK, f.z, f.width, f.height, f.turn));
        const from = d.cell.firs.length;
        // A young fir stands on the ground: its crown comes down to it.
        d.cell.young.forEach((f, i) => instanceMatrix(m, (from + i) * 16, f.x, GROUND_Y - 0.12, f.z, f.width, f.height, f.turn));
      },
    }))),
    load("understory.fern", FERN_LOD, (parts) => meshesOfModel(parts, "fern", (d) => ({
      count: d.cell.ferns.length,
      fill: (m) => d.cell.ferns.forEach((f, i) => instanceMatrix(m, i * 16, f.x, GROUND_Y - FERN_SINK, f.z, f.size, f.size * f.flat, f.turn)),
    }))),
  ]).then(() => undefined);

  let last: Point | null = null;
  const stones = drawn.map((d) => d.cell.stones.length);
  return {
    done,
    pending: () => waiting,
    show(at) {
      if (last !== null && Math.hypot(at.x - last.x, at.z - last.z) < WOOD_CROSS) return;
      last = { x: at.x, z: at.z };
      for (const d of drawn) {
        const on = woodShown(d.cell, at, low);
        if (on === d.shown) continue;
        d.shown = on;
        for (const mesh of d.meshes) setMeshVisible(mesh, on);
      }
    },
    stats() {
      const s: WoodStats = { cells: drawn.length, shown: 0, firs: 0, ferns: 0, stones: 0, meshes: 0, vertices: 0, shownFirs: 0, shownFerns: 0, shownStones: 0, shownMeshes: 0, shownVertices: 0, parts: boxes };
      drawn.forEach((d, i) => {
        const n = { firs: d.cell.firs.length, ferns: d.cell.ferns.length, stones: stones[i] as number };
        s.firs += n.firs; s.ferns += n.ferns; s.stones += n.stones; s.meshes += d.meshes.length; s.vertices += d.vertices;
        if (d.shown) { s.shown++; s.shownFirs += n.firs; s.shownFerns += n.ferns; s.shownStones += n.stones; s.shownMeshes += d.meshes.length; s.shownVertices += d.vertices; }
      });
      return s;
    },
    dispose() {
      textures.release();
      for (const d of drawn) {
        for (const mesh of d.meshes) {
          removeFromScene(host.scene, mesh);
          disposeMeshGpu(mesh);
        }
        d.meshes.length = 0;
      }
    },
  };
}
