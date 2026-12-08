/**
 * The lit places' sounds (`game/forest/placeSound.ts`): which lights are heard (each kind's range, the nearest three, nothing by day) and the emitters that follow (started and stopped only as the set changes, a light that is out is
 * silent, a null emitter is asked for again, dispose stops all). The lights `forestLightsNear` names are replaced by a list the test sets, so the slots are tested alone; the lights and their trip are tested in `lights.test.ts` and `lightTrip.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ForestLight } from "../../src/game/forest/lights.js";

const LIT: { lights: ForestLight[] } = { lights: [] };

vi.mock("../../src/game/forest/placeParts.js", () => ({
  distanceToLight: (l: ForestLight, x: number, z: number): number => Math.hypot(x - l.x, z - l.z),
  // The lights are the list's where `lit`; a mine's voice (kind 5, not a light) is the list's at any hour.
  forestVoicesAround: (_seed: number, _at: unknown, _reach: number, lit: boolean, _items: unknown, _towers: unknown, out: ForestLight[]): void => {
    out.length = 0;
    for (const l of LIT.lights) if (l.kind === 5 || lit) out.push(l);
  },
}));

import { EDGE_SHARE, EDGE_STEPS, EMITTER_GAIN, EMITTER_MAX, EMITTER_REF, HEARD_MOST, HEARD_RANGE, createPlaceSound, heardLights, lightsLit } from "../../src/game/forest/placeSound.js";

let nextKey = 1;
function light(kind: 1 | 2 | 3 | 4 | 5, x: number, z = 0): ForestLight {
  return { key: nextKey++, kind, x, y: 5, z, trip: 30, back: 200, cabin: null, camp: null, tower: null, table: null };
}

type Made = { build: unknown; x: number; y: number; z: number; gain: number; ref: number; max: number; gains: number[]; stopped: number; moved: number };
function fakeAudio(): { made: Made[]; ready: { on: boolean }; asked: { n: number }; loopEmitter: (build: unknown, x: number, y: number, z: number, gain: number, ref: number, max: number) => unknown } {
  const made: Made[] = [];
  const ready = { on: true };
  const asked = { n: 0 };
  return {
    made,
    ready,
    asked,
    loopEmitter(build: unknown, x: number, y: number, z: number, gain: number, ref: number, max: number) {
      asked.n++;
      if (!ready.on) return null;
      const m: Made = { build, x, y, z, gain, ref, max, gains: [], stopped: 0, moved: 0 };
      made.push(m);
      return { move: () => { m.moved++; }, setGain: (g: number) => { m.gains.push(g); }, stop: () => { m.stopped++; } };
    },
  };
}

const NIGHT = 22;
const DAY = 12;

beforeEach(() => {
  LIT.lights = [];
  nextKey = 1;
});

describe("when the lights are lit", () => {
  it("is from half an hour before dusk until dawn", () => {
    expect(lightsLit(22)).toBe(true);
    expect(lightsLit(2)).toBe(true);
    expect(lightsLit(5)).toBe(true);
    expect(lightsLit(12)).toBe(false);
    expect(lightsLit(8)).toBe(false);
    expect(lightsLit(16)).toBe(false);
  });
});

describe("which lights are heard", () => {
  const out: (ForestLight | null)[] = [null, null, null];

  it("takes each kind within its own range and no further", () => {
    for (const kind of [1, 2, 3] as const) {
      const r = HEARD_RANGE[kind] as number;
      const inside = light(kind, r - 1);
      expect(heardLights([inside], 1, 0, 0, true, out)).toBe(1);
      expect(out[0]).toBe(inside);
      expect(heardLights([light(kind, r + 1)], 1, 0, 0, true, out)).toBe(0);
    }
    expect(HEARD_RANGE[1]).toBe(110);
    expect(HEARD_RANGE[2]).toBe(55);
    expect(HEARD_RANGE[3]).toBe(220);
  });

  it("never takes a table's lamp, at any distance, with the eye on it, in the nearest three or alone", () => {
    expect(HEARD_RANGE[4]).toBe(0);
    expect(EMITTER_GAIN[4]).toBe(0);
    for (const d of [0, 0.5, 5, 30, 100, 300]) expect(heardLights([light(4, d)], 1, 0, 0, true, out), `at ${d} m`).toBe(0);
    // Among the others it takes none of its own and leaves their order and number.
    const all = [light(4, 1), light(1, 90), light(4, 2), light(2, 20), light(3, 40)];
    expect(heardLights(all, all.length, 0, 0, true, out)).toBe(3);
    expect(out.map((l) => (l as ForestLight).kind)).toEqual([2, 3, 1]);
  });

  it("takes the nearest three, nearest first", () => {
    const all = [light(3, 150), light(1, 90), light(2, 20), light(1, 60), light(3, 40), light(1, 105)];
    expect(heardLights(all, all.length, 0, 0, true, out)).toBe(HEARD_MOST);
    expect(out.map((l) => (l as ForestLight).x)).toEqual([20, 40, 60]);
  });

  it("takes none by day", () => {
    expect(heardLights([light(1, 5)], 1, 0, 0, false, out)).toBe(0);
  });

  it("reads the plan distance, not the height", () => {
    const l = light(2, 30, 40);
    expect(heardLights([l], 1, 0, 0, true, out)).toBe(1);
  });
});

describe("a mine's entrance", () => {
  const out: (ForestLight | null)[] = [null, null, null];

  it("is heard from 35 m, quietly, at any hour: by day and by night, with its own levels", () => {
    expect(HEARD_RANGE[5]).toBe(35);
    expect(EMITTER_MAX[5]).toBe(35);
    expect(EMITTER_GAIN[5]).toBeGreaterThan(0);
    expect(EMITTER_GAIN[5]).toBeLessThanOrEqual(EMITTER_GAIN[1] as number);
    expect(heardLights([light(5, 34)], 1, 0, 0, true, out)).toBe(1);
    expect(heardLights([light(5, 36)], 1, 0, 0, true, out)).toBe(0);
    for (const hour of [DAY, 8, 16, NIGHT, 2, 5]) {
      const audio = fakeAudio();
      const s = createPlaceSound(audio as never);
      LIT.lights = [light(5, 20)];
      s.hear(1, 0, 0, 0, hour);
      expect(audio.made.length, `at ${hour} h`).toBe(1);
      s.dispose();
    }
  });

  it("is chosen among the nearest three with the lit lights, and never goes out: a lit cabin's light is heard only by night, the mine's all day", () => {
    const audio = fakeAudio();
    const s = createPlaceSound(audio as never);
    const mine = light(5, 30);
    LIT.lights = [light(1, 40), light(2, 20), light(3, 100), mine];
    // By day: the mine alone.
    s.hear(1, 0, 0, 0, DAY);
    expect(audio.made.length).toBe(1);
    expect(audio.made[0]?.x).toBe(30);
    // By night: the nearest three of the four, the mine's among them (20, 30, 40), the tower's 100 m is not.
    s.hear(1, 0, 0, 0, NIGHT);
    expect(audio.made.length).toBe(3);
    expect(audio.made.map((m) => m.x).sort((a, b) => a - b)).toEqual([20, 30, 40]);
    // The light's trip puts the cabin and the camp out: the mine is still heard, and is not stopped or begun again.
    LIT.lights = [mine];
    s.hear(1, 0, 0, 0, NIGHT);
    expect(audio.made.length).toBe(3);
    expect(audio.made.find((m) => m.x === 30)?.stopped).toBe(0);
    expect(audio.made.filter((m) => m.x !== 30).every((m) => m.stopped === 1)).toBe(true);
    s.dispose();
  });

  it("fades in over the last stretch of its range, as the lights do, from silent at the edge to its gain inside 70 percent of it", () => {
    const audio = fakeAudio();
    const s = createPlaceSound(audio as never);
    LIT.lights = [light(5, 0)];
    s.hear(1, 34.5, 0, 0, DAY);
    const m = audio.made[0] as Made;
    expect(m.gain).toBe(0);
    s.hear(1, 28, 0, 0, DAY);
    s.hear(1, 20, 0, 0, DAY);
    expect(m.gains.length).toBeGreaterThanOrEqual(2);
    expect(m.gains[m.gains.length - 1]).toBeCloseTo(EMITTER_GAIN[5] as number, 9);
    // At the mine's own place (z mirrored), with its levels.
    const a2 = fakeAudio();
    const s2 = createPlaceSound(a2 as never);
    LIT.lights = [light(5, 10, 4)];
    s2.hear(1, 0, 0, 0, DAY);
    const made = a2.made[0] as Made;
    expect([made.x, made.z, made.ref, made.max]).toEqual([10, -4, EMITTER_REF[5], EMITTER_MAX[5]]);
  });
});

describe("the emitters", () => {
  it("starts no emitter for a table's lamp, lit at night with the eye anywhere about it, and asks the bus for nothing", () => {
    const audio = fakeAudio();
    const s = createPlaceSound(audio as never);
    LIT.lights = [light(4, 0), light(4, 3), light(4, 60, 20), light(4, 150)];
    for (const x of [0, 10, 70, 200]) s.hear(1, x, 0, 0, NIGHT);
    s.hear(1, 5, 0, 0, 2);
    expect(audio.made.length).toBe(0);
    expect(audio.asked.n).toBe(0);
    // With a camp's light beside them, only the camp's sounds.
    LIT.lights = [light(4, 10), light(2, 20), light(4, 15)];
    s.hear(1, 0, 0, 0, NIGHT);
    expect(audio.made.length).toBe(1);
    expect(audio.made[0]?.x).toBe(20);
    s.dispose();
  });

  it("starts one at each heard light's place (z mirrored) with its kind's levels", () => {
    const audio = fakeAudio();
    const s = createPlaceSound(audio as never);
    LIT.lights = [light(1, 40, 10), light(2, 20, -5), light(3, 100, 0)];
    s.hear(1, 0, 0, 0, NIGHT);
    expect(audio.made.length).toBe(3);
    const cabin = audio.made.find((m) => m.x === 40) as Made;
    expect([cabin.y, cabin.z, cabin.gain, cabin.ref, cabin.max]).toEqual([5, -10, EMITTER_GAIN[1], EMITTER_REF[1], EMITTER_MAX[1]]);
    const camp = audio.made.find((m) => m.x === 20) as Made;
    expect(camp.z).toBe(5);
    expect(camp.max).toBe(EMITTER_MAX[2]);
  });

  it("starts and stops only when the set changes", () => {
    const audio = fakeAudio();
    const s = createPlaceSound(audio as never);
    const a = light(1, 40);
    const b = light(2, 20);
    LIT.lights = [a, b];
    for (let i = 0; i < 5; i++) s.hear(1, 0, 0, 0, NIGHT);
    expect(audio.made.length).toBe(2);
    expect(audio.made.every((m) => m.stopped === 0)).toBe(true);
    // One comes into hearing: one more starts, none restarts.
    const c = light(3, 150);
    LIT.lights = [a, b, c];
    s.hear(1, 0, 0, 0, NIGHT);
    s.hear(1, 0, 0, 0, NIGHT);
    expect(audio.made.length).toBe(3);
    expect(audio.made.every((m) => m.stopped === 0)).toBe(true);
    // One leaves: only it stops.
    LIT.lights = [a, c];
    s.hear(1, 0, 0, 0, NIGHT);
    expect(audio.made.map((m) => m.stopped)).toEqual([1, 0, 0]);
  });

  it("falls silent at once, then stops, for a light that goes out, and is by day silent", () => {
    const audio = fakeAudio();
    const s = createPlaceSound(audio as never);
    const a = light(1, 40);
    LIT.lights = [a];
    s.hear(1, 0, 0, 0, NIGHT);
    LIT.lights = [];
    s.hear(1, 0, 0, 0, NIGHT);
    const m = audio.made[0] as Made;
    expect(m.gains).toEqual([0]);
    expect(m.stopped).toBe(1);
    // It comes back with the light.
    LIT.lights = [a];
    s.hear(1, 0, 0, 0, NIGHT);
    expect(audio.made.length).toBe(2);
    // Day: stopped, and nothing starts.
    s.hear(1, 0, 0, 0, DAY);
    expect((audio.made[1] as Made).stopped).toBe(1);
    s.hear(1, 0, 0, 0, DAY);
    expect(audio.made.length).toBe(2);
  });

  it("holds at most three, the nearest, and gives a slot to a nearer light that arrives", () => {
    const audio = fakeAudio();
    const s = createPlaceSound(audio as never);
    const far = [light(1, 100), light(1, 90), light(1, 80)];
    LIT.lights = far;
    s.hear(1, 0, 0, 0, NIGHT);
    expect(audio.made.length).toBe(3);
    const near = light(2, 10);
    LIT.lights = [...far, near];
    s.hear(1, 0, 0, 0, NIGHT);
    expect(audio.made.length).toBe(4);
    expect(audio.made.filter((m) => m.stopped === 0).length).toBe(3);
    expect((audio.made[2] as Made).stopped).toBe(1);
  });

  it("asks again on a later frame while the bus gives null, and makes one emitter once it does", () => {
    const audio = fakeAudio();
    audio.ready.on = false;
    const s = createPlaceSound(audio as never);
    LIT.lights = [light(1, 40)];
    s.hear(1, 0, 0, 0, NIGHT);
    s.hear(1, 0, 0, 0, NIGHT);
    expect(audio.asked.n).toBe(2);
    expect(audio.made.length).toBe(0);
    audio.ready.on = true;
    s.hear(1, 0, 0, 0, NIGHT);
    s.hear(1, 0, 0, 0, NIGHT);
    expect(audio.made.length).toBe(1);
    expect(audio.asked.n).toBe(3);
  });

  it("fades in over the last stretch of hearing, in steps, setting the gain only when the step changes", () => {
    const audio = fakeAudio();
    const s = createPlaceSound(audio as never);
    LIT.lights = [light(1, 0, 0)];
    const gain = EMITTER_GAIN[1] as number;
    const range = HEARD_RANGE[1] as number;
    // 100 m out: 10 m into a fade 33 m long.
    s.hear(1, 100, 0, 0, NIGHT);
    const m = audio.made[0] as Made;
    expect(m.gain).toBeCloseTo((gain * Math.floor((10 / (range * (1 - EDGE_SHARE))) * EDGE_STEPS)) / EDGE_STEPS, 6);
    expect(m.gain).toBeGreaterThan(0);
    expect(m.gain).toBeLessThan(gain);
    // The same step a little nearer: no call.
    s.hear(1, 99.9, 0, 0, NIGHT);
    s.hear(1, 100, 0, 0, NIGHT);
    expect(m.gains).toEqual([]);
    // Nearer by several steps: one call each time the step changes, rising.
    s.hear(1, 90, 0, 0, NIGHT);
    s.hear(1, 80, 0, 0, NIGHT);
    expect(m.gains.length).toBe(2);
    expect(m.gains[1] as number).toBeGreaterThan(m.gains[0] as number);
    // Inside EDGE_SHARE of the range it is full.
    s.hear(1, range * EDGE_SHARE - 1, 0, 0, NIGHT);
    expect(m.gains[m.gains.length - 1]).toBe(gain);
    const n = m.gains.length;
    s.hear(1, 10, 0, 0, NIGHT);
    expect(m.gains.length).toBe(n);
    // Just inside the range it starts silent.
    const edge = createPlaceSound(audio as never);
    edge.hear(1, range - 0.5, 0, 0, NIGHT);
    expect((audio.made[1] as Made).gain).toBe(0);
  });

  it("stops every emitter on dispose", () => {
    const audio = fakeAudio();
    const s = createPlaceSound(audio as never);
    LIT.lights = [light(1, 40), light(2, 20)];
    s.hear(1, 0, 0, 0, NIGHT);
    s.dispose();
    expect(audio.made.map((m) => m.stopped)).toEqual([1, 1]);
    s.dispose();
    expect(audio.made.map((m) => m.stopped)).toEqual([1, 1]);
  });
});

describe("the side", () => {
  function host() {
    const nodes: { kind: string; stopped: number; disconnected: number }[] = [];
    const param = () => ({ value: 0, setTargetAtTime() {} });
    const node = (kind: string) => {
      const n: Record<string, unknown> = { kind, stopped: 0, disconnected: 0, gain: param(), frequency: param(), Q: param(), positionX: param(), positionY: param(), positionZ: param(), connect() {}, disconnect() { n.disconnected = (n.disconnected as number) + 1; }, start() {}, stop() { n.stopped = (n.stopped as number) + 1; } };
      nodes.push(n as never);
      return n;
    };
    const ctx = { currentTime: 0, sampleRate: 8000, createGain: () => node("gain"), createPanner: () => node("panner"), createOscillator: () => node("osc"), createBiquadFilter: () => node("filter"), createBufferSource: () => node("source"), createBuffer: (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }) };
    const ear = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0 };
    return { h: { ctx, world: {}, ear } as never, ear, nodes };
  }

  it("does nothing before audio is unlocked, hears by the listener (z mirrored back) after, and lets go on disposed", async () => {
    const { placeSound } = await import("../../src/game/forest/placeSound.js");
    const { h, ear, nodes } = host();
    const g = placeSound();
    LIT.lights = [light(1, 0, -50)];
    g.api.places(1, NIGHT);
    expect(nodes.length).toBe(0);
    g.side.unlocked(h);
    // The eye is at game z -100 (Web Audio z 100): 50 m from the light at game z -50.
    ear.z = 100;
    g.api.places(1, NIGHT);
    const panners = nodes.filter((n) => n.kind === "panner");
    expect(panners.length).toBe(1);
    expect((panners[0] as unknown as { positionZ: { value: number } }).positionZ.value).toBe(50);
    // Moved to game z 0 (audio z 0), the light is 50 m off still; at game z -400 it is out of range.
    ear.z = 400;
    g.api.places(1, NIGHT);
    expect(nodes.filter((n) => n.kind === "source").every((n) => n.stopped === 1)).toBe(true);
    ear.z = 100;
    g.api.places(1, NIGHT);
    g.side.disposed();
    expect(nodes.filter((n) => n.kind === "panner").every((n) => n.disconnected >= 1)).toBe(true);
    g.api.places(1, NIGHT);
    expect(nodes.filter((n) => n.kind === "panner").length).toBe(2);
  });
});
