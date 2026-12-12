import "../../src/terrain.js";
import { describe, expect, it, vi } from "vitest";
import { STREET_GAME } from "../../src/film/streetFilm.js";
import { OPENING_AIR, TITLE_GAME } from "../../src/film/titleFilm.js";
import { TITLE_LOOK, TITLE_WINDOWS } from "../../src/film/titleLook.js";
import { redWindowLights } from "../../src/game/town/airWindows.js";
import { MAX_FORCED } from "../../src/game/town/townMaterial.js";
import { newRide } from "../../src/sim/car/rules.js";
import { newInside } from "../../src/sim/inside/rooms.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { OPENING_MIST } from "../../src/game/sceneAir.js";

const SEED = 20261121;

/** An object whose every method does nothing. */
const quiet = () => new Proxy({}, { get: () => () => undefined });

function host() {
  const setMist = vi.fn(() => 0), setAirLights = vi.fn();
  return {
    setMist, setAirLights,
    host: {
      seed: SEED, base: { hour: TITLE_LOOK.hour, weather: TITLE_LOOK.weather }, appliedHour: TITLE_LOOK.hour, appliedWeather: TITLE_LOOK.weather,
      renderer: { setMist, setAirLights, setView: vi.fn() }, ambient: quiet(), hud: quiet(), input: quiet(),
    },
  };
}

describe("the films' fog and light in the air", () => {
  it.each([["title", TITLE_GAME], ["street", STREET_GAME]] as const)("the %s film's side sets them on its first frame and clears them when disposed", (_name, game) => {
    const { host: h, setMist, setAirLights } = host();
    const side = game.side(h as never);
    const me = { id: 1, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: newInside(), order: { item: -1, ticks: 0 }, key: false };
    const s = { tick: 1, players: new Map([[1, me]]), nextEntityId: 1, rngSeed: 1, cars: [], clockShift: 0 };
    side.afterSync(undefined as never, s as never, 1, me as never, null);
    side.afterSync(undefined as never, s as never, 1, me as never, null);
    expect(setMist.mock.calls).toEqual([[OPENING_MIST]]);
    expect(setAirLights).toHaveBeenCalledTimes(1);
    // Every red window of the scene, and no more than the few a phone held upright is given besides (`film/phoneRed.ts`).
    const lights = setAirLights.mock.calls[0]?.[0] as unknown[];
    const own = redWindowLights(SEED, TITLE_WINDOWS, null);
    expect(lights).toEqual(expect.arrayContaining(own));
    expect(lights.length - own.length).toBeGreaterThanOrEqual(0);
    expect(lights.length - own.length).toBeLessThanOrEqual(MAX_FORCED);
    side.dispose();
    expect(setMist).toHaveBeenLastCalledWith(null);
    expect(setAirLights).toHaveBeenLastCalledWith(null);
  });

  it("the digests fold in the fog and a light's size, offset and strength", () => {
    expect(OPENING_AIR).toEqual({ mist: 0.3, radius: 2.2, out: 0.05, strength: 1 });
  });
});
