import { describe, expect, it } from "vitest";
import { createIndoorWeather, dry, indoors, INDOOR_HUSH } from "../../src/game/insideWeather.js";
import { GOING_IN, GOING_OUT, INSIDE, OUTSIDE, MINE_PLACE } from "../../src/sim/inside/rooms.js";

const RAIN = { cloudCover: 1, mist: 0.6, rain: 1, wetness: 1, dread: 0 };
const at = (phase: 0 | 1 | 2 | 3) => ({ place: 1, phase, ticks: 0, spot: 0 });

function host() {
  const calls: string[] = [];
  const h = {
    renderer: { setView: (hour: number, w: typeof RAIN) => void calls.push(`view ${hour} rain ${w.rain} wet ${w.wetness}`) },
    ambient: { setHush: (s: number) => void calls.push(`hush ${s}`) },
    appliedHour: 9,
    appliedWeather: RAIN,
  };
  return { h, calls };
}

describe("the weather of a player in a room", () => {
  it("is a room's from the hold at the street door until the way out", () => {
    expect(([OUTSIDE, GOING_IN, INSIDE, GOING_OUT] as const).map((p) => indoors(at(p)))).toEqual([false, true, true, false]);
    expect(indoors(undefined)).toBe(false);
  });
  it("holds only the mine at 22 through time, coastal weather and renderer changes, including direct office transitions", () => {
    const {h,calls}=host();
    const w=createIndoorWeather(h);
    const inside={...at(INSIDE),place:MINE_PLACE+42};
    w.step(inside);
    const air=w.weather();
    h.appliedHour=14;
    w.step(inside,true);
    h.appliedHour=4;
    h.appliedWeather={...RAIN,wetness:0.1};
    w.step(inside);
    h.renderer={...h.renderer};
    w.step(inside);
    expect(w.weather()).toBe(air);
    expect(calls.filter(c=>c.startsWith("view"))).toEqual(Array(4).fill("view 22 rain 0 wet 0.7"));
    w.step(at(INSIDE));
    expect(calls[1]).toBe("hush 1");
    expect(calls.slice(-2)).toEqual(["view 4 rain 0 wet 0.1","hush "+INDOOR_HUSH]);
    w.step(inside);
    w.step(at(GOING_OUT));
    expect(calls.slice(-2)).toEqual(["view 4 rain 1 wet 0.1","hush 0"]);
  });
  it("silences the outdoor mix after a late audio unlock and restores it on exit", () => {
    const { h, calls } = host();
    let unlock = () => {};
    const w = createIndoorWeather({ ...h, ambient: { ...h.ambient, onUnlock: fn => { unlock = fn; } } });
    w.step({ ...at(INSIDE), place: MINE_PLACE + 42 });
    calls.length = 0;
    unlock();
    expect(calls).toEqual(["hush 1"]);
    w.step(at(GOING_OUT));
    expect(calls.at(-1)).toBe("hush 0");
  });
  it("takes the rain out and nothing else", () => {
    expect(dry(RAIN)).toEqual({ ...RAIN, rain: 0 });
  });
  it("puts the view's rain out at once going in, hushes the sound, and puts both back going out", () => {
    const { h, calls } = host();
    const w = createIndoorWeather(h);
    w.step(at(OUTSIDE));
    expect(calls).toEqual([]);
    w.step(at(GOING_IN));
    w.step(at(INSIDE));
    expect(calls).toEqual(["view 9 rain 0 wet 1", `hush ${INDOOR_HUSH}`]);
    expect(w.weather().rain).toBe(0);
    w.step(at(GOING_OUT));
    expect(calls.slice(2)).toEqual(["view 9 rain 1 wet 1", "hush 0"]);
    expect(w.weather().rain).toBe(1);
  });
  it("puts the rain out again when the console changes the weather in a room", () => {
    const { h, calls } = host();
    const w = createIndoorWeather(h);
    w.step(at(INSIDE));
    h.appliedWeather = { ...RAIN, rain: 0.5 };
    w.step(at(INSIDE));
    expect(calls.filter((c) => c.startsWith("view"))).toEqual(["view 9 rain 0 wet 1", "view 9 rain 0 wet 1"]);
  });
});
