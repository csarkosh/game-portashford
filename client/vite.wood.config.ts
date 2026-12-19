import { defineConfig } from "vite";
import { renameSync, rmdirSync } from "node:fs";
import { resolve } from "node:path";
import { engineLoadManifest, engineServiceWorker } from "@csarkosh/engine/vite/preset";
import { renderBlockingEntry } from "./renderBlocking.mjs";

const engineAssets = [
  "models/tree.conifer_a.glb", "models/understory.fern.glb",
  "textures/ground.forest_floor.webp", "textures/ground.forest_floor.normal.webp", "textures/ground.rock.webp",
  "audio/ambience.forest_birds.mp3", "audio/ambience.surf_cove.mp3",
].map(file => "../node_modules/@csarkosh/engine/assets/" + file);
const woodAssets = [
  "audio/wood.voice.mp3", "audio/mine.drips.mp3", "audio/mine.air.mp3", "video/wood.beak.png", "video/wood.faces.png",
  "textures/town.moss.color.webp",
  ...["planks_weathered", "stone", "roof_shingle", "metal_aged"].flatMap(layer =>
    ["color", "data"].map(channel => `textures/town.${layer}.${channel}.webp`)),
].map(file => "assets/" + file);
const load = [...engineAssets, ...woodAssets];

// The review keeps its nested entry. The deployed episode owns its own site path.
const production = process.env.PORTASHTON_BASE === '/redhunt/';
export default defineConfig({
  publicDir: false,
  plugins: [
    engineLoadManifest({ loadSet: { low: load, medium: load, high: load }, workerOff: true }),
    renderBlockingEntry(),
    ...(production ? [
      engineServiceWorker(undefined, { workerOff: true }),
      {
        name: "redhunt-root",
        writeBundle(options: { dir?: string }) {
          const dir = options.dir ?? "dist";
          renameSync(resolve(dir, "wood/index.html"), resolve(dir, "index.html"));
          rmdirSync(resolve(dir, "wood"));
        },
      },
    ] : []),
  ],
  base: production ? "/redhunt/" : "./",
  build: {
    assetsInlineLimit: 0,
    outDir: production ? "dist" : "dist/answering-wood",
    rollupOptions: { input: "wood/index.html" },
  },
  preview: { host: "127.0.0.1", port: 5186, strictPort: true },
});
