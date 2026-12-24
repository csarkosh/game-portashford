import { describe, expect, it } from "vitest";
import { Run } from "../../../client/src/wood/world/run.ts";
import { castFor, huntLook } from "../../../client/src/game/redhunt/hunt.ts";
import { hellColours, makeHellColours } from "../../../client/src/game/redhunt/hell.ts";
import { CALM_CAST, hunt, writeHellLook } from "../../../client/src/game/redhunt/look.ts";

// A run stood in for the pieces the hunt's look reads.
const fake = (over = {}) => ({ bell: { hell: 0 }, crowd: [], monsters: [], ...over });

describe("the hunt as shown", () => {
  it("huntLook is 0 while no hunt is on and follows bell.hell", () => {
    const run = new Run({ seed: 7 });
    expect(huntLook(run, false).cast).toBe(0);
    expect(huntLook(fake({ bell: { hell: 0.5 } }), false).cast).toBe(0.5);
    expect(huntLook(fake({ bell: { hell: 1 } }), false).cast).toBe(1);
    expect(huntLook(fake({ bell: { hell: 1 } }), true).cast).toBe(CALM_CAST);
  });

  it("castFor is the one strength of a frame: 0 with no run and once the call is answered, the calm cap under calm", () => {
    const hot = fake({ phase: "walk", bell: { hell: 1 } });
    expect(castFor(null, false)).toBe(0);
    expect(castFor(fake({ phase: "won", bell: { hell: 1 } }), false)).toBe(0);
    expect(castFor(hot, false)).toBe(1);
    expect(castFor(hot, true)).toBe(CALM_CAST);
    expect(castFor(fake({ phase: "caught", bell: { hell: 0.5 } }), false)).toBe(0.5);
  });

  it("a run replaced between two frames gives the new run's strength in the very frame it is read, and a death, a win and a new game each clear every hell-driven value", () => {
    const hot = fake({ phase: "walk", bell: { hell: 1 } });
    const cold = fake({ phase: "walk", bell: { hell: 0 } });
    const holder = { current: hot };
    const bad = [];
    const night = hellColours("high", 0, makeHellColours());
    const look = { cast: -1, castShape: null };
    // What a frame writes from the holder, as the side's `beforeSync` and the renderer's `begin` do.
    const frame = (tier, run) => {
      holder.current = run;
      hunt.cast = castFor(holder.current, false);
      writeHellLook(look, tier, hunt.cast);
      return hellColours(tier, hunt.cast, makeHellColours());
    };
    for (const tier of ["high", "low"]) {
      if (frame(tier, hot).moonGain === night.moonGain) bad.push(tier + " the hunt does not show");
      // A respawn: the dead run is replaced, and this frame already shows the new one.
      for (const [label, run] of [["a death", cold], ["a win", fake({ phase: "won", bell: { hell: 1 } })], ["a new game", null]]) {
        frame(tier, hot);
        const got = frame(tier, run);
        if (hunt.cast !== 0 || look.cast !== 0) bad.push(tier + " " + label + " cast " + hunt.cast + "/" + look.cast);
        if (JSON.stringify(got) !== JSON.stringify(hellColours(tier, 0, makeHellColours()))) bad.push(tier + " " + label + " colours stay red");
      }
    }
    expect(bad).toEqual([]);
  });
});
