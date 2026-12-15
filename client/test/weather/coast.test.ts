import { describe, expect, it, vi } from "vitest";
import { WEATHER_PRESETS, type WeatherParams } from "@csarkosh/engine/game/weather";
import { TICK_DT } from "@csarkosh/engine/sim/constants";
import type { WalkSessionHost } from "../../src/game.js";
import { DAMP } from "../../src/look.js";
import { skyBreak } from "../../src/pearl/light.js";
import { createIndoorWeather } from "../../src/game/insideWeather.js";
import { INSIDE, OUTSIDE } from "../../src/sim/inside/rooms.js";
import { coastalWeather, DRIVE_SKY } from "../../src/game/weather/coast.js";
import { forecast, front, previewOf, type Forecast } from "../../src/game/weather/forecast.js";
import { weatherTicks, resumeWeather } from "../../src/game/weather/clock.js";

const town = { x: 0, z: 0 };

describe("weather fronts", () => {
  it("keeps marine fog on the same clock for walking and stationary players", () => {
    for (const t of [0, 1.5, 6, 16, 60, 120]) {
      const walking = { x: -t * 1.35, z: t * 0.9 };
      expect(forecast(17, t, walking, "fog")).toEqual(forecast(17, t, town, "fog"));
    }
    expect(forecast(17, 0, town, "fog").mist).not.toBe(forecast(17, 60, town, "fog").mist);
  });

  it("keeps all ordinary values bounded through days and nights, with no supernatural weather", () => {
    let worst = 0, smallest = 1, largest = 0;
    for (const seed of [0, 17, 0x7fffffff, -1]) {
      const at = { x: 300, z: -12000 };
      let prev = forecast(seed, 0, at);
      for (let t=1; t<=18000; t++) {
        const w = forecast(seed, t, at);
        if (w.dread !== 0) throw Error("dread");
        for (const key of Object.keys(w) as (keyof Forecast)[]) {
          smallest = Math.min(smallest, w[key]);
          largest = Math.max(largest, w[key]);
          worst = Math.max(worst, Math.abs(prev[key] - w[key]));
        }
        prev = w;
      }
    }
    expect(smallest).toBeGreaterThanOrEqual(0);
    expect(largest).toBeLessThanOrEqual(1);
    expect(worst).toBeLessThan(0.032);
    expect(previewOf("eerie")).toBeNull();
    expect(previewOf("constructor")).toBeNull();
  });
  it("cycles through the playable tour and joins the end back to Pearl", () => {
    const sample = (t: number) => forecast(17, t, town, "tour");
    expect(sample(0).pearl).toBe(1);
    expect(sample(16).bank).toBeCloseTo(0.5);
    expect(sample(22).bank).toBe(1);
    expect(sample(44).rain).toBeGreaterThan(0);
    expect(sample(66).rain).toBeGreaterThan(0.85);
    expect(sample(88)).toMatchObject({ rain: 0, wetness: 0.98 });
    expect(sample(110).opening).toBe(1);
    expect(sample(132).cloudCover).toBeLessThan(0.1);
    expect(sample(153.999).pearl).toBeCloseTo(1, 6);
    expect(sample(154).pearl).toBe(1);
  });
  it("carries a shower inland and is independent of frame count and sample order", () => {
    const off = { x: -1400, z: 45 };
    const inland = { x: 1400, z: 45 };
    const steps = Array.from({length: 1800}, (_, i) => i * 10);
    const first = (location: typeof town) => steps.findIndex(t => forecast(17,t,location).rain > 0.1);
    expect(first(off)).toBeGreaterThan(0);
    expect(first(off)).toBeLessThan(first(inland));
    const sky = forecast(17, 7000, town);
    forecast(55, 2000, inland);
    expect(forecast(17, 7000, town)).toEqual(sky);
  });
  it("keeps the road wet after a storm, and Pearl fades out before heavy rain", () => {
    const after = front("downpour", "clearing", 0.8);
    expect(after.rain).toBe(0);
    expect(after.wetness).toBeGreaterThan(0.97);
    expect(after.opening).toBeGreaterThan(0.4);
    const sky = (p: number) => skyBreak(front("pearl", "downpour", p), 16, true);
    expect(Math.abs(sky(0.251).cloudCover - sky(0.249).cloudCover)).toBeLessThan(0.005);
    expect(sky(1).cloudCover).toBeCloseTo(0.99);
  });
  it("keeps the front through a resume, advances during sleep and leaves another world alone", () => {
    const world = {}, state = { tick: 29, clockShift: 0 };
    resumeWeather(world, state, 75000);
    expect(weatherTicks(world, state)).toBe(75000);
    state.clockShift += 57600;
    state.tick += 2;
    expect(weatherTicks(world, state)).toBe(132602);
    expect(weatherTicks({}, state)).toBe(57631);
  });
});

function session(weather: WeatherParams = DAMP) {
  const setWeather = vi.fn(), setHush = vi.fn(), setView = vi.fn(), setWeatherName = vi.fn();
  const host = { base: { weather }, seed: 17, weatherName: "overcast", appliedHour: 12,
    appliedWeather: weather, ambient: { setWeather, setHush }, renderer: { setView, setWeatherName } };
  const coast = coastalWeather(host as unknown as WalkSessionHost, "downpour");
  const rain = createIndoorWeather(host);
  const world = {};
  const step = (tick: number, phase: typeof INSIDE | typeof OUTSIDE, hourMoved = false) => {
    const refresh = coast(world, {tick, clockShift:0}, town, hourMoved);
    rain.step({ phase, place: 1, ticks: 0, spot: 0 }, refresh || hourMoved);
  };
  return { step, host, setView, setWeather, setHush, setWeatherName };
}

describe("the player's sky", () => {
  it("coalesces refreshes and keeps audio, water and the outdoor sky in sync under a roof", () => {
    const s = session();
    for (let tick=0;tick<72;tick++) s.step(tick, OUTSIDE);
    expect(s.setView).toHaveBeenCalledTimes(1);
    expect(s.setWeather).toHaveBeenCalledTimes(1);
    expect(s.setWeatherName).toHaveBeenCalledWith("rain",6);
    s.step(73, INSIDE, true);
    expect(s.setView).toHaveBeenCalledTimes(2);
    expect(s.setView.mock.lastCall![1]).toMatchObject({rain:0, wetness:1, bank:0, opening:0});
    expect(s.host.appliedWeather.rain).toBeGreaterThan(0.88);
    expect(s.setWeather.mock.lastCall![0]).toBe(s.host.appliedWeather);
    s.step(146, INSIDE, true);
    expect(s.setHush).toHaveBeenCalledTimes(1);
    s.step(147, OUTSIDE);
    expect(s.setView.mock.lastCall![1]).toBe(s.host.appliedWeather);
    expect(s.setHush).toHaveBeenLastCalledWith(0);
  });
  it("lets a scripted or manually selected sky keep control", () => {
    for (const weather of Object.values(WEATHER_PRESETS)) {
      const s = session(weather);
      s.step(50, OUTSIDE, true);
      expect(s.host.appliedWeather).toBe(weather);
      expect(s.setWeather).not.toHaveBeenCalled();
    }
    const s = session();
    s.host.appliedWeather = WEATHER_PRESETS.eerie;
    s.step(90, OUTSIDE, true);
    expect(s.host.appliedWeather).toBe(WEATHER_PRESETS.eerie);
  });
  it("keeps the drive clear until handover, then eases in over 100 seconds", () => {
    const s = session(DRIVE_SKY);
    s.step(0, OUTSIDE);
    expect(s.setWeather).not.toHaveBeenCalled();
    s.step(50/TICK_DT, OUTSIDE);
    expect(s.host.appliedWeather.rain).toBeLessThan(0.5);
    s.step(100/TICK_DT, OUTSIDE);
    expect(s.host.appliedWeather.rain).toBeGreaterThan(0.88);
  });
});
