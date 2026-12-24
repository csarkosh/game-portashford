import { readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mergeConfig } from "vite";
import { defineConfig } from "vitest/config";
import { enginePreset } from "@csarkosh/engine/vite/preset";
import { timeLimit } from "@csarkosh/engine/vite/timeLimit";
import { coastalWorld } from "./coastalWorld.mjs";
import { ascentAssets } from "./ascentAssets.mjs";
import { renderBlockingEntry } from "./renderBlocking.mjs";
import { TOWN_LAYERS } from "./src/game/town/townLayers.js";
import { mineLayers } from "./src/downbelow/layers.js";
import { woodLayers } from "./src/game/redhunt/layers.js";
import { ShardSequencer } from "./test/setup/shards.js";

/**
 * The pages the build makes. `title.html` and `street.html`, the title and street films' pages (`src/film/titleFilm.ts`, `streetFilm.ts`), are inputs only of the film build
 * (`vite build --mode film`, `npm run recording:build`): production's has neither, so they are never deployed to the site.
 */
export function buildInputs(mode: string): Record<string, string> {
  const dir = dirname(fileURLToPath(import.meta.url));
  return {
    main: resolve(dir, "index.html"),
    ...(mode === "ascent-film" ? { ascent: resolve(dir, "ascent-film.html") } : {}),
    ...(mode === "film" ? { title: resolve(dir, "title.html"), street: resolve(dir, "street.html") } : {}),
  };
}

/** The files each tier's load also holds (names relative to the base), from the rig's recording; empty until one is made. */
const loadSet = JSON.parse(
  readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "src/load/loadSet.json"), "utf8"),
) as { low: string[]; medium: string[]; high: string[] };

const downBelow = process.env.PORTASHTON_BASE === "/downbelow/";
const ascent = process.env.PORTASHTON_BASE === "/ascentfromdarkness/";
const redHunt = process.env.PORTASHTON_BASE === "/redhunt/";
const standalone = downBelow || ascent || redHunt;
// Smaller surface files are inlined by Vite and are already counted in the JS chunks.
// The Red Hunt draws its floor and stones from the town's textures (mud, gravel in a site's cells, rock and the wear overlays).
const episodeSurfaces = (redHunt ? woodLayers : (ascent ? TOWN_LAYERS : mineLayers)).flatMap(({ color, data }) =>
  [color, data].map(file => "assets/textures/" + file))
  .filter(file => statSync(new URL(file, import.meta.url)).size >= 4096);
// The Ascent also loads the two people its memories are drawn from (`ascent/memoryParts.ts`), which its loading screen waits for.
const episodeModels = ascent ? ["assets/models/person.f-parka.glb", "assets/models/person.m-workjacket.glb"] : [];
const episodeFiles = [...episodeSurfaces, ...episodeModels];
const episodeLoad = { low: episodeFiles, medium: episodeFiles, high: episodeFiles };
const preset = enginePreset({ loadManifest: { loadSet: standalone ? episodeLoad : loadSet } });
// Preloading the complete code catalogue defeats the mine's on-demand imports.
if (standalone && preset.plugins) {
  preset.plugins = preset.plugins.filter(plugin =>
    !(plugin && typeof plugin === "object" && "name" in plugin && plugin.name === "engine-code-ahead"));
}

export default defineConfig(({ mode }) => mergeConfig(
  preset,
  defineConfig({
    // The web build lives under games.csarko.sh/portashford. The deploy script sets PORTASHTON_BASE
    // (`tools/deploy/lib/buildClient.mjs`) and the engine's router reads the result back from
    // import.meta.env.BASE_URL, so no route code spells the prefix. Development serves at the root,
    // so the dev URL is http://localhost:5174/.
    plugins: [coastalWorld(), ...(ascent ? [ascentAssets()] : []), ...(standalone ? [renderBlockingEntry(), {
      name: "standalone-entry",
      transformIndexHtml: {
        order: "pre" as const,
        handler: (html: string) => (ascent && process.env.VITE_ASCENT_PREVIEW === "1"
          ? html.replace(/<script defer src="\/libs\/visits\/visits.min.js"[^>]*><\/script>/, "")
          : html).replace("/src/main.ts", redHunt ? "/src/redhunt/main.ts" : ascent ? "/src/ascent/main.ts" : "/src/downbelow/main.ts")
          .replace("width=device-width, initial-scale=1", "width=device-width, initial-scale=1, viewport-fit=cover")
          .replace("There’s something haunting Port Ashford", redHunt ? "The Red Hunt" : ascent ? "The Ascent from Darkness" : "There's something down below")
          .replace("A detective, a stretch of the Washington coast, and reports nobody believed.", redHunt ? "A night in a wood, a church on the hill, and something hunting. Find your way to the tower." : ascent ? "Three lights lead through a town of watching eyes. Find your way home." : "Follow the rails into an abandoned mine. Find your way back to the light."),
      },
    }] : [])],
    worker: { plugins: () => [coastalWorld()] },
    base: process.env.PORTASHTON_BASE ?? "/",
    server: {
      port: 5174,
      proxy: {
        // Keeps the WebSocket same-origin in development, so there is no CORS or mixed-content
        // surprise. The path is passed through rather than rewritten.
        "/ws": { target: "ws://localhost:8080", ws: true },
        // The telemetry route, for a dev page started with `?telemetry=on`: the dev server process
        // serves both roles (the engine's server `src/index.ts`).
        // Exact: a bare "/t" would also take /town.html (the town plan's map page) for the telemetry route.
        "^/t(\\?.*)?$": { target: "http://localhost:8080" },
      },
    },
    build: {
      // Source maps, written beside the chunks but not referenced by them: the engine's site deploy
      // leaves `.map` files out of the site.
      sourcemap: "hidden",
      rollupOptions: { input: buildInputs(mode) },
    },
    test: {
      environment: "node",
      include: ["test/**/*.test.ts"],
      setupFiles: ["test/setup/identity.ts"],
      // A sharded run (the cloud's) deals the files among its shards by what they cost; any other run is vitest's own.
      sequence: { sequencer: ShardSequencer },
      // A test here makes a real world from a seed, which takes seconds on a loaded machine, so the
      // limits are the empty game's own 120 s, scaled by TEST_TIME_SCALE like every explicit limit.
      // Only under vitest, which sets VITEST before it loads this file: `vite dev` and `vite build`
      // load it too, and must not read or validate TEST_TIME_SCALE.
      ...(process.env.VITEST ? { testTimeout: timeLimit(120_000), hookTimeout: timeLimit(120_000) } : {}),
      tags: [
        {
          // Tests whose assertion is a bar on elapsed time, meaningful only on a quiet machine.
          // The cloud's test job leaves them out (`--tags-filter=!wall-clock`, .github/workflows/test.yml),
          // as the engine's push gate does for the files it names (tools/gate.mjs); a local `npm test`
          // runs them.
          name: "wall-clock",
          description: "asserts on elapsed time; meaningful only on a quiet machine",
        },
      ],
    },
  }),
));
