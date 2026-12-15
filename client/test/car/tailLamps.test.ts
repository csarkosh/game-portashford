import { expect, it } from "vitest";
import { tailGain } from "../../src/game/car/headlights.js";
import { receivesTailLight, tailLampPlugin, writeTailGain } from "../../src/game/car/tailLamps.js";
import { FLEET_DATA_FLOATS } from "../../src/game/town/props/vehicleFleet.js";

it("updates each car's rear lenses on braking, release and a change of cars in the same slot", () => {
  const data = new Float32Array(2 * FLEET_DATA_FLOATS);
  const running = tailGain(true, 15, 0);
  const braking = tailGain(false, 15, -1);
  expect(writeTailGain(data, 0, running)).toBe(true);
  expect(writeTailGain(data, 0, running)).toBe(false);
  expect(writeTailGain(data, 1, braking)).toBe(true);
  expect(data[7]).toBeCloseTo(running);
  expect(data[FLEET_DATA_FLOATS + 7]).toBeGreaterThan(running);
  expect(writeTailGain(data, 1, tailGain(false, 15, 0))).toBe(true);
  expect(writeTailGain(data, 0, tailGain(false, 0, 0))).toBe(true);
  expect(data.every((n) => n === 0)).toBe(true);
});

it("lights the exterior glass in both cabin passes and keeps the paint's oxidation slot untouched", () => {
  expect(["paint", "lamp", "tyre", "glass", "under"].filter(receivesTailLight)).toEqual(["lamp", "glass", "under"]);
  const lens = (occupied: boolean) => tailLampPlugin("glass", occupied).getCustomCode?.("fragment")?.CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION;
  expect(lens(true)).toContain("carGlassA = 1.0");
  expect(lens(false)).toContain("alpha = 1.0");
  expect(lens(false)).not.toContain("carGlassA");
});
