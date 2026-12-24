import { describe, expect, it } from "vitest";
import { nightSvg } from "../../src/ascent/nightSvg";
import { makeNight } from "../../src/sim/ascent/night";
import { grid } from "./nightGrid";

describe("nightSvg", () => {
  const inp = grid(7, 7, 50);
  const night = makeNight(inp, 1234);
  if (!night) throw new Error("no night");
  const svg = nightSvg(inp, night, "night15 · run 1");

  it("is an svg with the three lantern numbers and no NaN", () => {
    expect(svg.startsWith("<svg")).toBe(true);
    for (const n of ["1", "2", "3"]) expect(svg).toContain(`>${n}</text>`);
    expect(svg).not.toContain("NaN");
    expect(svg).not.toContain("undefined");
  });

  it("draws one element per search ground", () => {
    const grounds = night.legs.filter((l) => l.ground).length;
    expect(svg.split('class="ground"').length - 1).toBe(grounds);
  });

  it("marks lanterns under a real street lamp with an extra ring", () => {
    const under = night.lanterns.filter((l) => l.lamp >= 0).length;
    expect(svg.split('class="lamp-ring"').length - 1).toBe(under);
  });
});
