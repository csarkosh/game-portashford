/** The opening and the title and street films share the renderer's mist and airborne lights. */
import type { AirLight } from "@csarkosh/engine/game/airLights";

/** What a scene sets: the ground fog's density and the lights hung in the air. */
export type SceneAir = { readonly mist: number; readonly lights: readonly AirLight[] | null };

/** The part of the renderer the scene's air is set on. */
export type AirRenderer = { setMist(density: number | null): number; setAirLights(lights: readonly AirLight[] | null): void };

/** The ground fog's density the opening is set at. */
export const OPENING_MIST = 0.3;

/**
 * Apply both settings once per renderer. During a fade, only update mist
 * when its share changes. Cache the first available scene description
 * and clear both settings on the last renderer at the end of the scene.
 */
export function createSceneAir(air: () => SceneAir | null): { frame(renderer: AirRenderer, mistShare?: number): void; end(): void } {
  let applied: AirRenderer | null = null;
  let made: SceneAir | null = null;
  let share = 1;
  return {
    frame(renderer, mistShare = 1) {
      if (renderer === applied && mistShare === share) return;
      made ??= air();
      if (made === null) return;
      renderer.setMist(made.mist * mistShare);
      if (renderer !== applied) renderer.setAirLights(made.lights);
      share = mistShare;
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
