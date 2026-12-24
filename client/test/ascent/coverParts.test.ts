import { describe, expect, it } from "vitest";
import { SIZES, type Cover, type CoverKind } from "../../src/game/coldOpen/cover.js";
import { SHOW_REACH, cover, type CoverDeps } from "../../src/ascent/coverParts.js";
import type { RailDraw } from "../../src/game/town/railParts.js";
import type { TownGround } from "../../src/game/town/townTypes.js";

const ground: TownGround = { seed: 1, plan: {} as TownGround["plan"], anchor: { x: 0, z: 0 }, heightAt: () => 0, roadX: () => 0, deckAt: () => -Infinity, rails: [] };
const piece = (kind: CoverKind, x: number, z: number, g: number, group: number): Cover => {
  const s = SIZES[kind];
  return { kind, x, z, ux: 1, uz: 0, halfLong: s.long, halfWide: s.wide, height: s.height, low: s.low, ground: g, group, from: 0, to: 4 };
};
const night = (): Cover[] => [piece("car", 0, 5, 0, 0), piece("hedge", 8, -5, 0, 1), piece("crates", 300, 5, 1, 2), piece("wall", 310, -5, 1, 3)];

function harness() {
  const calls = { create: 0, add: 0, remove: 0, show: [] as boolean[], lean: 0 };
  const deps: CoverDeps = {
    create: () => { calls.create++; return {} as never; },
    add: () => { calls.add++; },
    remove: () => { calls.remove++; },
    show: (_m, on) => { calls.show.push(on); },
    lean: () => { calls.lean++; return true; },
  };
  const counted = { count: 0, made: 0, dropped: 0 };
  const uploads = { count: () => { counted.count++; }, made: () => { counted.made++; }, dropped: () => { counted.dropped++; } } as never;
  const draw = { engine: {}, scene: {}, materials: {}, orders: { flat: 0, solid: 1 }, textured: false } as unknown as RailDraw;
  return { calls, counted, made: () => cover(draw, { uploads }, ground, deps) };
}

describe("the cover's drawing", () => {
  it("makes one mesh for each ground, once, hidden, and counts its memory", () => {
    const h = harness();
    const c = h.made();
    const list = night();
    c.frame(list, { x: 1e9, z: 1e9 });
    expect(h.calls.create).toBe(2);
    expect(h.calls.add).toBe(2);
    expect(h.counted.count).toBe(2);
    expect(h.calls.show.every((on) => !on)).toBe(true);
    const s = c.stats();
    expect(s.meshes).toBe(2);
    expect(s.pieces).toBe(4);
    expect(s.triangles).toBeGreaterThan(500);
    expect(s.bytes).toBeGreaterThan(0);
  });

  it("builds nothing on a frame, however many, and shows and hides a ground as the eye comes and goes", () => {
    const h = harness();
    const c = h.made();
    const list = night();
    c.frame(list, { x: 1e9, z: 1e9 });
    for (let i = 0; i < 600; i++) c.frame(list, { x: i, z: 0 });
    expect(h.calls.create).toBe(2);
    expect(h.calls.add).toBe(2);
    expect(h.counted.made).toBe(2);
    // Walked from x = 0 to 599 past both: each ground shown and hidden once.
    expect(h.calls.show.filter((on) => on).length).toBe(2);
    expect(h.calls.show.filter((on) => !on).length).toBe(2 + 2);
    c.frame(list, { x: 0, z: SHOW_REACH + 50 });
    expect(h.calls.create).toBe(2);
  });

  it("makes a night's pieces when the list first arrives, and again only for another list", () => {
    const h = harness();
    const c = h.made();
    c.frame(undefined, { x: 0, z: 0 });
    c.frame([], { x: 0, z: 0 });
    expect(h.calls.create).toBe(0);
    const list = night();
    c.frame(list, { x: 0, z: 0 });
    c.frame(list, { x: 1, z: 0 });
    expect(h.calls.create).toBe(2);
    c.frame(night(), { x: 1, z: 0 });
    expect(h.calls.create).toBe(4);
    expect(h.calls.remove).toBe(2);
  });

  it("lets everything go on dispose, and does nothing after", () => {
    const h = harness();
    const c = h.made();
    const list = night();
    c.frame(list, { x: 0, z: 0 });
    c.dispose();
    expect(h.calls.remove).toBe(2);
    expect(h.counted.dropped).toBe(2);
    c.frame(list, { x: 0, z: 0 });
    expect(h.calls.create).toBe(2);
    expect(c.stats().meshes).toBe(0);
  });
});
