import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { AirLight } from "@csarkosh/engine/game/airLights";
import { EMPTY_GAME } from "../../src/game.js";
import { OPENING_MIST, createSceneAir, type AirRenderer } from "../../src/game/sceneAir.js";

const LIGHTS: AirLight[] = [{ x: 1, y: 2, z: 3, nx: 0, ny: 0, nz: 1, radius: 2.2, r: 1, g: 0, b: 0, strength: 1 }];
const fake = () => ({ setMist: vi.fn(() => 0), setAirLights: vi.fn() }) satisfies AirRenderer;

describe("createSceneAir", () => {
  it("applies the fog and the lights once on the first frame and nothing after", () => {
    const air = createSceneAir(() => ({ mist: OPENING_MIST, lights: LIGHTS }));
    const r = fake();
    air.frame(r);
    air.frame(r);
    expect(OPENING_MIST).toBe(0.3);
    expect(r.setMist.mock.calls).toEqual([[0.3]]);
    expect(r.setAirLights.mock.calls).toEqual([[LIGHTS]]);
  });

  it("clears post-process lights for a scene drawing its own shafts", () => {
    const air = createSceneAir(() => ({ mist: OPENING_MIST, lights: null }));
    const r = fake();
    air.frame(r);
    air.frame(r);
    expect(r.setAirLights.mock.calls).toEqual([[null]]);
    expect(r.setMist.mock.calls).toEqual([[OPENING_MIST]]);
  });

  it("fades the depth-based mist out without reapplying lights or advancing in pause", () => {
    const air = createSceneAir(() => ({ mist: .48, lights: null }));
    const r = fake();
    air.frame(r);
    air.frame(r, .5);
    air.frame(r, .5);
    air.frame(r, 0);
    air.frame(r, 0);
    expect(r.setMist.mock.calls).toEqual([[.48],[.24],[0]]);
    expect(r.setAirLights.mock.calls).toEqual([[null]]);
    air.end();
    air.frame(r);
    expect(r.setMist).toHaveBeenLastCalledWith(.48);
  });

  it("gives a new renderer object both again", () => {
    const air = createSceneAir(() => ({ mist: OPENING_MIST, lights: LIGHTS }));
    const a = fake(), b = fake();
    air.frame(a);
    air.frame(b);
    expect(b.setMist).toHaveBeenCalledTimes(1);
    expect(b.setAirLights).toHaveBeenCalledTimes(1);
  });

  it("clears the last renderer on end, and a second end does nothing", () => {
    const air = createSceneAir(() => ({ mist: OPENING_MIST, lights: LIGHTS }));
    const a = fake(), b = fake();
    air.frame(a);
    air.frame(b);
    air.end();
    expect(b.setMist).toHaveBeenLastCalledWith(null);
    expect(b.setAirLights).toHaveBeenLastCalledWith(null);
    expect(a.setMist).toHaveBeenCalledTimes(1);
    air.end();
    expect(b.setMist).toHaveBeenCalledTimes(2);
    expect(b.setAirLights).toHaveBeenCalledTimes(2);
  });

  it("applies nothing where the scene has no air, and clears nothing", () => {
    const air = createSceneAir(() => null);
    const r = fake();
    air.frame(r);
    air.end();
    expect(r.setMist).not.toHaveBeenCalled();
    expect(r.setAirLights).not.toHaveBeenCalled();
  });
});

describe("play", () => {
  it("has no air in its look, and game.ts names neither call", () => {
    expect(EMPTY_GAME.look?.air).toBeUndefined();
    const text = readFileSync(fileURLToPath(new URL("../../src/game.ts", import.meta.url)), "utf8");
    expect(text.includes("setMist")).toBe(false);
    expect(text.includes("setAirLights")).toBe(false);
  });
});
