import { describe, expect, it } from "vitest";
import { hellColours, makeHellColours } from "../../../client/src/game/redhunt/hell.ts";
import { HELL, HELL_CAST, MIST } from "../../../client/src/game/redhunt/night.ts";
import { MOON_COLOUR } from "../../../client/src/game/redhunt/moon.ts";
import { linearOf } from "../../../client/src/game/redhunt/colour.ts";

const TIERS = ["high", "low"];
const rgb = (c) => [c.r, c.g, c.b];
const close = (a, b) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 12));

describe("hellColours at no hunt", () => {
  for (const tier of TIERS) {
    it(tier + ": the night's present values (the mist's colour is the float of its hex, within 1e-5 of the old five-digit literal)", () => {
      const out = makeHellColours();
      hellColours(tier, 0, out);
      expect(rgb(out.moon)).toEqual(linearOf(MOON_COLOUR));
      expect(out.moonGain).toBe(1);
      expect(rgb(out.floor)).toEqual([1, 1, 1]);
      expect(rgb(out.mist)).toEqual(linearOf(MIST.colour));
      expect(rgb(out.backdrop)).toEqual([0, 0, 0]);
    });
  }
});

describe("hellColours at full hell", () => {
  for (const tier of TIERS) {
    it(tier + ": the live targets", () => {
      const out = makeHellColours();
      const h = HELL[tier];
      hellColours(tier, 1, out);
      close(rgb(out.moon), linearOf(0xf95028));
      expect(out.moonGain).toBeCloseTo(1 + h.moonGain, 9);
      expect(rgb(out.floor)).toEqual(h.soot.map((v) => 1 + (v - 1) * h.sootShare));
      close(rgb(out.mist), linearOf(h.cinder));
      expect(rgb(out.backdrop)).toEqual([...h.backdrop]);
    });
  }
  it("a hell outside 0 to 1 is clamped", () => {
    const a = makeHellColours(), b = makeHellColours();
    hellColours("high", 2, a);
    hellColours("high", 1, b);
    expect(a).toEqual(b);
    hellColours("high", -1, a);
    hellColours("high", 0, b);
    expect(a).toEqual(b);
  });
});

describe("hellColours between", () => {
  for (const tier of TIERS) {
    it(tier + ": linear in hell, channel by channel", () => {
      const lo = makeHellColours(), hi = makeHellColours(), mid = makeHellColours();
      hellColours(tier, 0, lo);
      hellColours(tier, 1, hi);
      hellColours(tier, 0.25, mid);
      for (const k of ["moon", "floor", "mist", "backdrop"]) {
        for (const c of ["r", "g", "b"]) expect(mid[k][c], k + c).toBeCloseTo(lo[k][c] + (hi[k][c] - lo[k][c]) * 0.25, 9);
      }
      expect(mid.moonGain).toBeCloseTo(1 + HELL[tier].moonGain * 0.25, 9);
    });
  }
});

describe("the hell cast", () => {
  it("has the live game's red and black on both tiers, with room in the ramp", () => {
    const bad = [];
    for (const tier of TIERS) {
      const c = HELL_CAST[tier];
      if (!(c.ramp.length <= 4)) bad.push(tier + " ramp too long");
      if (c.ramp[0].at !== 0) bad.push(tier + " ramp does not start at 0");
      if (JSON.stringify(rgb(c.ramp[0].colour)) !== "[0,0,0]") bad.push(tier + " ramp does not start black");
      if (!(c.tint.r > c.tint.g * 1.5)) bad.push(tier + " tint is not red");
    }
    expect(bad).toEqual([]);
  });
  it("Low's tint does not brighten the frame (its exposure is multiplied by the tint's luma)", () => {
    const t = HELL_CAST.low.tint;
    expect(0.2126 * t.r + 0.7152 * t.g + 0.0722 * t.b).toBeLessThanOrEqual(1);
  });
});

describe("hellColours allocates nothing", () => {
  it("no array or object made in a thousand frames, and the output's parts stay the same ones", () => {
    const out = makeHellColours();
    const held = [out.moon, out.floor, out.mist, out.backdrop];
    for (let i = 0; i < 20; i++) hellColours("high", i / 20, out);
    const calls = {};
    const saved = [];
    const wrap = (owner, name, label) => {
      const original = owner[name];
      saved.push([owner, name, original]);
      owner[name] = function (...args) { calls[label] = (calls[label] ?? 0) + 1; return original.apply(this, args); };
    };
    try {
      for (const name of ["map", "filter", "slice", "sort", "concat", "forEach", "push", "find", "indexOf"]) wrap(Array.prototype, name, name);
      wrap(Array, "from", "Array.from");
      wrap(Object, "assign", "assign");
      wrap(Object, "entries", "entries");
      wrap(Object, "keys", "keys");
      for (const k of Object.keys(calls)) delete calls[k];
      for (let i = 0; i < 1000; i++) {
        const back = hellColours(i & 1 ? "low" : "high", (i % 101) / 100, out);
        if (back !== out || out.moon !== held[0] || out.floor !== held[1] || out.mist !== held[2] || out.backdrop !== held[3]) throw new Error("out's parts changed at call " + i);
      }
    } finally {
      for (const [owner, name, original] of saved) owner[name] = original;
    }
    expect(calls).toEqual({});
  });
});
