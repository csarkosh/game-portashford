/**
 * The title film: Port Ashford's town from the sea at dusk, recorded by the engine's film mode (`tools/recording/record.mjs`) on a
 * rented GPU machine. This page is development only: `title.html` is an input of the film build (`vite build --mode film`) and never of
 * production's. The recording is what the title page shows (`client/assets/video/title.mp4`).
 */
import "../assets.js";
import "../terrain.js";
import engine from "@csarkosh/engine/package.json" with { type: "json" };
import { startFilm, type FilmDefinition } from "@csarkosh/engine/game/film/filmMode";
import { setGameIdentity } from "@csarkosh/engine/identity";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { EMPTY_GAME, walkRenderer, walkSide } from "../game.js";
import { PORTASHTON_IDENTITY } from "../identity.js";
import { createCapeSide } from "../game/car/side.js";
import { townPartsWith } from "../game/town/townParts.js";
import { createSceneAir, OPENING_MIST, type AirRenderer } from "../game/sceneAir.js";
import { AIR_WINDOW_OUT, AIR_WINDOW_RADIUS, AIR_WINDOW_STRENGTH, redWindowLights } from "../game/town/airWindows.js";
import { WORLD_WORKERS } from "../worldWorkers.js";
import { TOWN_GEN } from "../sim/town/version.js";
import { TITLE_LIGHTNING, TITLE_LOOK, TITLE_WINDOWS } from "./titleLook.js";
import type { FilmLightning } from "@csarkosh/engine/game/lightning";
import type { GameLook } from "@csarkosh/engine/game/gameLook";
import type { SceneKeep, WindowLight } from "../game/town/townMaterial.js";
import type { CameraPath } from "@csarkosh/engine/game/film/cameraPath";
import { PHONE_RED, phoneKeepOf } from "./phoneRed.js";
import { TITLE_SEED, TITLE_SHAPE, TITLE_TOKEN, titlePath, type PathShape } from "./titlePath.js";

/** What the opening hangs in the air, as the film digests read it: the fog, and a window light's size and strength. A change to any makes recorded frames stale. */
export const OPENING_AIR = { mist: OPENING_MIST, radius: AIR_WINDOW_RADIUS, out: AIR_WINDOW_OUT, strength: AIR_WINDOW_STRENGTH };

/**
 * `side` with the opening's fog and the lights of the red windows `windows` lights hung in the air on the host's renderer, set at its first frame
 * and cleared as the side is disposed (`game/sceneAir.ts`). The films keep no part of the town dark and leave no building out; their keep (`keepOf`)
 * only lights red the windows whose shaft a phone held upright sees (`phoneRed.ts`), which hang their light in the air as the others do.
 */
export function withOpeningAir<S extends { afterSync(...args: never[]): unknown; dispose?(): void }>(
  host: { readonly seed: number; readonly renderer: unknown }, side: S, windows: WindowLight, keepOf: (seed: number) => SceneKeep | null = () => null,
): S {
  const air = createSceneAir(() => ({ mist: OPENING_MIST, lights: redWindowLights(host.seed, windows, keepOf(host.seed)) }));
  return {
    ...side,
    afterSync(...args: never[]) {
      const out = side.afterSync(...args);
      air.frame(host.renderer as AirRenderer);
      return out;
    },
    dispose() {
      air.end();
      side.dispose?.();
    },
  };
}

/** A short stable hash (FNV-1a, 8 hex digits) of `text`. */
export function hashOf(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** The engine the film is recorded with (its package's version). */
export const ENGINE_VERSION: string = engine.version;

/** What the film's frames are lit and graded by, as a stable string: a retuned look or window colour, a new town (`TOWN_GEN`) or a new engine refuses frames recorded under the old one. */
export function titleLookDigest(look: unknown, windows: unknown, town: number = TOWN_GEN, engineVersion: string = ENGINE_VERSION, lightning: FilmLightning = TITLE_LIGHTNING): string {
  return hashOf(JSON.stringify({ look, windows, town, engine: engineVersion, lightning, air: OPENING_AIR, phone: PHONE_RED }));
}

/** The film of `look` and `windows`: the title's frame, length, loop, world and path, with the look's hour, weather and digest. */
/** The wind the film is held at, 0 to 1: the full wind, which roughens the harbour's water (the weather's own leaves it about 0.55). */
export const TITLE_WIND: number | undefined = 1;

export function filmOf(look: GameLook, windows: WindowLight, shape: PathShape = TITLE_SHAPE, token: string = TITLE_TOKEN, wind: number | undefined = TITLE_WIND, lightning: FilmLightning = TITLE_LIGHTNING): FilmDefinition {
  return {
    name: "title",
    token,
    fps: 24,
    width: 1280,
    height: 640,
    seconds: 30,
    loop: { blend: 2 },
    hour: look.hour,
    weather: look.weather,
    path: titlePath(token === TITLE_TOKEN ? TITLE_SEED : seedFromToken(token), shape),
    lookDigest: titleLookDigest(look, windows, TOWN_GEN, ENGINE_VERSION, lightning),
    lightning,
    ...(wind === undefined ? {} : { wind }),
  };
}

/**
 * The empty game with `look`, its renderer's town drawing its windows by `windows` and no people in it (none outside, in the rooms or walking: the films show the town empty),
 * the windows whose shaft a phone held upright sees along `path` lit red too (`phoneRed.ts`), and a side that holds the hour (the day's clock would flash later hours into a sequential take).
 */
export function gameOf(look: GameLook, windows: WindowLight, path: CameraPath = titlePath(TITLE_SEED, TITLE_SHAPE), fov: number = TITLE_SHAPE.fov): typeof EMPTY_GAME {
  const keepOf = phoneKeepOf(path, windows, fov);
  return {
    ...EMPTY_GAME,
    look,
    side: (host) => withOpeningAir(host, createCapeSide(host, walkSide(host, true)), windows, keepOf),
    renderer: walkRenderer(townPartsWith({ windowLight: windows, look, people: false, sceneKeep: keepOf })),
  };
}

export const TITLE_FILM: FilmDefinition = filmOf(TITLE_LOOK, TITLE_WINDOWS);
export const TITLE_GAME: typeof EMPTY_GAME = gameOf(TITLE_LOOK, TITLE_WINDOWS);

/** Plain objects merged: what `over` says replaces what `base` says, a nested object merged in turn; arrays and values replace. */
export function merged<T>(base: T, over: unknown): T {
  if (over === null || typeof over !== "object" || Array.isArray(over) || base === null || typeof base !== "object" || Array.isArray(base)) return over as T;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(over as Record<string, unknown>)) out[key] = merged(out[key], value);
  return out as T;
}

/**
 * The look, the windows and the path's shape with the address's `tune` laid over them: a JSON object `{ look?, windows?, path?, token?, wind?, lightning? }` (the token: the film's world; the wind: 0 to 1; the lightning: `{ at?, strength? }`), each merged into the film's
 * own. For tuning by eye: a still is drawn with new values without a build, and the values chosen are then written into `titleLook.ts`.
 * The frames are told apart by the digest, which reads the tuned values. Without `tune`, the film's own.
 */
export function tunedOf(search: string): { look: GameLook; windows: WindowLight; shape: PathShape; token: string; wind: number | undefined; lightning: FilmLightning } {
  const raw = new URLSearchParams(search).get("tune");
  if (raw === null) return { look: TITLE_LOOK, windows: TITLE_WINDOWS, shape: TITLE_SHAPE, token: TITLE_TOKEN, wind: TITLE_WIND, lightning: TITLE_LIGHTNING };
  const tune = JSON.parse(raw) as { look?: unknown; windows?: unknown; path?: unknown; token?: string; wind?: number; lightning?: unknown };
  return { look: merged(TITLE_LOOK, tune.look ?? {}), windows: merged(TITLE_WINDOWS, tune.windows ?? {}), shape: merged(TITLE_SHAPE, tune.path ?? {}), token: tune.token ?? TITLE_TOKEN, wind: tune.wind ?? TITLE_WIND, lightning: merged(TITLE_LIGHTNING, tune.lightning ?? {}) };
}

/** Starts the film on the page's canvas; the engine sets `window.engineFilm`. The game's identity is set first, as the shell sets it
 * when it starts: the film does not go through the shell, and the session's parts read the identity as they draw. */
export async function main(): Promise<void> {
  setGameIdentity(PORTASHTON_IDENTITY);
  const canvas = document.getElementById("film") as HTMLCanvasElement;
  const { look, windows, shape, token, wind, lightning } = tunedOf(location.search);
  const film = filmOf(look, windows, shape, token, wind, lightning);
  await startFilm(canvas, film, gameOf(look, windows, film.path, shape.fov), WORLD_WORKERS);
}
