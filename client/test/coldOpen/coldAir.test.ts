import "../../src/terrain.js";
import { describe, expect, it, vi } from "vitest";
import { coldOpenGame } from "../../src/game/coldOpen/coldGame.js";
import { COLD_WINDOWS } from "../../src/game/coldOpen/coldWindows.js";
import { sceneRedFor } from "../../src/game/coldOpen/coldWorld.js";
import { homeFor } from "../../src/game/coldOpen/home.js";
import { redWindowLights } from "../../src/game/town/airWindows.js";
import { newRide } from "../../src/sim/car/rules.js";
import { newInside } from "../../src/sim/inside/rooms.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import type { WalkState, Walker } from "../../src/sim.js";
import { TITLE_HOUR, TITLE_LOOK } from "../../src/titleLook.js";

const SEED = 20261121;
const hooks = () => ({ catchBegun: vi.fn(), end: vi.fn(), endBare: vi.fn(), party: vi.fn(() => false), started: vi.fn(), stopped: vi.fn() });
const walker = (): Walker => ({ id: 1, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: newInside(), order: { item: -1, ticks: 0 }, key: false });
const state = (tick: number, players: Map<number, Walker> = new Map()): WalkState => ({ tick, players, nextEntityId: 1, rngSeed: 1, cars: [], clockShift: 0 });

function host() {
  const setMist = vi.fn(() => 0), setAirLights = vi.fn();
  const rec = () => () => undefined;
  return {
    setMist, setAirLights,
    host: {
      base: { hour: TITLE_HOUR, weather: TITLE_LOOK.weather }, appliedHour: TITLE_HOUR, appliedWeather: TITLE_LOOK.weather, debugOn: false, seed: SEED,
      canvas: { clientWidth: 1280, clientHeight: 720 },
      renderer: { setMist, setAirLights, setView: rec(), project: () => null, cameraPosition: () => ({ x: 0, y: 1.6, z: 0 }) },
      hud: { setPrompt: rec(), setMap: rec(), setDrive: rec(), setHorn: rec(), setSport: rec(), setLampKind: rec(), setReveal: rec(), setSpeech: rec(), setHeard: rec(), setDark: rec(), setBlur: rec(), setWet: rec(), flash: rec() },
      input: { engaged: true, setSuppressed: rec(), setLook: rec() },
      ambient: { thud: rec(), car: rec(), horn: rec(), indoor: rec(), door: rec(), setHush: rec(), prepareMotif: rec(), motif: rec(), cutMotif: rec(), speak: rec(), cutSpeech: rec() },
    },
  };
}

describe("the cold open's fog and light in the air", () => {
  it("sets the fog and the red windows' lights at the first frame with a player, and clears both when disposed", () => {
    const { host: h, setMist, setAirLights } = host();
    const side = coldOpenGame(hooks()).side(h as never);
    side.atRest();
    side.afterSync(undefined as never, state(0), 1, undefined, null);
    expect(setMist).not.toHaveBeenCalled();
    side.afterSync(undefined as never, state(1, new Map([[1, walker()]])), 1, walker(), null);
    side.afterSync(undefined as never, state(2, new Map([[1, walker()]])), 1, walker(), null);
    expect(setMist.mock.calls).toEqual([[0.3]]);
    const lights = redWindowLights(SEED, COLD_WINDOWS, sceneRedFor(SEED)?.keep ?? null, homeFor(SEED)?.building);
    expect(lights.length).toBeGreaterThan(0);
    expect(setAirLights).toHaveBeenCalledTimes(1);
    expect(setAirLights.mock.calls[0]?.[0]).toBe(lights);
    side.dispose();
    expect(setMist).toHaveBeenLastCalledWith(null);
    expect(setAirLights).toHaveBeenLastCalledWith(null);
  });
});
