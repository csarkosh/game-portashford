/**
 * A scene's fog and the light it hangs in the air (the opening's: the live cold open and the recorded title and street films). The engine's
 * renderer takes them by `setMist` and `setAirLights`; `createSceneAir` applies them to whatever renderer the host has, once, and again when the
 * host's renderer is a new object, and `end` clears them. Play never makes one, so its renderer is never told either.
 */
import type { AirLight } from "@csarkosh/engine/game/airLights";

/** What a scene sets: the ground fog's density and the lights hung in the air. */
export type SceneAir = { readonly mist: number; readonly lights: readonly AirLight[] };

/** The part of the renderer the scene's air is set on. */
export type AirRenderer = { setMist(density: number | null): number; setAirLights(lights: readonly AirLight[] | null): void };

/** The ground fog's density the opening is set at. */
export const OPENING_MIST = 0.3;

/**
 * Keeps a scene's fog and lights on whatever renderer the host has now: `frame(renderer)` applies them the first time and again when the
 * renderer is a new object; `end()` clears them from the last renderer it applied to. `air` is asked until it gives one (null: nothing yet),
 * and then once.
 */
export function createSceneAir(air: () => SceneAir | null): { frame(renderer: AirRenderer): void; end(): void } {
  let applied: AirRenderer | null = null;
  let made: SceneAir | null = null;
  return {
    frame(renderer) {
      if (renderer === applied) return;
      made ??= air();
      if (made === null) return;
      renderer.setMist(made.mist);
      renderer.setAirLights(made.lights);
      applied = renderer;
    },
    end() {
      if (applied === null) return;
      applied.setMist(null);
      applied.setAirLights(null);
      applied = null;
    },
  };
}
