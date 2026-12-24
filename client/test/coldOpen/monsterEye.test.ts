import { describe, expect, it } from "vitest";
import { ease, markTarget, monsterEyeSvg, MARK_EASE } from "../../src/game/coldOpen/monsterEye.js";

describe("the creature's eye mark", () => {
  it("is shut when it cannot see the player, opening with the spotting while it can, wide and red once aggressive", () => {
    expect(markTarget("calm", false, 0.8)).toEqual({ open: 0, red: 0 });
    expect(markTarget("calm", true, 0).open).toBeCloseTo(0.45);
    expect(markTarget("calm", true, 1).open).toBeCloseTo(0.85);
    expect(markTarget("calm", true, 0.5).open).toBeGreaterThan(markTarget("calm", true, 0.2).open);
    expect(markTarget("aggressive", false, 1)).toEqual({ open: 1, red: 1 });
    expect(markTarget("absent", true, 1)).toEqual({ open: 0, red: 0 });
  });

  it("eases about a quarter of a second, smoothly, never past the target", () => {
    let o = 0;
    const seen: number[] = [];
    for (let t = 0; t < MARK_EASE + 1e-9; t += 1 / 60) { o = ease(o, 1, 1 / 60); seen.push(o); }
    expect(o).toBeGreaterThan(0.95);
    expect(Math.max(...seen)).toBeLessThanOrEqual(1);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]!);
    expect(ease(1, 1, 0.1)).toBe(1);
    expect(ease(0.5, 0, 0.1)).toBeLessThan(0.5);
  });

  it("is one hidden, flat-toned drawing about 28 to 32 px wide, driven by variables and never a gradient", () => {
    const svg = monsterEyeSvg();
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain("var(--o)");
    expect(svg).toContain("var(--r)");
    expect(svg).not.toMatch(/Gradient|<animate|<script/);
    const width = Number(/width="(\d+)"/.exec(svg)![1]);
    expect(width).toBeGreaterThanOrEqual(28);
    expect(width).toBeLessThanOrEqual(32);
    expect(monsterEyeSvg()).toBe(svg);
  });
});
