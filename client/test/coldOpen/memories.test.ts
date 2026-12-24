import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MEMORIES, MEMORY_FADE, memoryAt, memorySpot, toWorld } from "../../src/game/coldOpen/memories.js";
import { LAMP_RADIUS } from "../../src/game/town/watchLights.js";

const clips: string[] = JSON.parse(readFileSync(new URL("../../assets/models/people.json", import.meta.url), "utf8")).clips;
const route = [{ x: -50, z: 0, path: 0 }, { x: 50, z: 0, path: 100 }];
const refuge = { x: 0, z: 0, path: 50 };

describe("memories", () => {
  it("has three memories whose figures use clips the models carry", () => {
    expect(MEMORIES).toHaveLength(3);
    for (const m of MEMORIES) {
      for (const f of m.figures) expect(clips).toContain(f.clip);
      expect(m.figures.filter(f => f.model === "f").length).toBeLessThanOrEqual(3);
      expect(m.figures.filter(f => f.model === "m").length).toBeLessThanOrEqual(2);
      for (const o of [...m.figures, ...m.props]) expect(Math.hypot(o.x, o.z)).toBeLessThanOrEqual(2);
    }
  });

  it("brings each figure in and stills the scene at its end", () => {
    const m = MEMORIES[2];
    expect(memoryAt(m, 0.5 + MEMORY_FADE / 2).figures[1]!.shown).toBeCloseTo(0.5);
    expect(memoryAt(m, 4 + MEMORY_FADE).figures[1]!.shown).toBe(0);
    expect(memoryAt(m, 4.6 + MEMORY_FADE).figures[2]!.shown).toBe(1);
    expect(memoryAt(m, 50)).toEqual(memoryAt(m, m.seconds + MEMORY_FADE));
    const before = memoryAt(m, -1);
    expect(before.figures.every(f => f.shown === 0 && f.clipTime === 0)).toBe(true);
    expect(before.props.every(p => p === 0)).toBe(true);
    expect(memoryAt(m, 2).figures[0]!.clipTime).toBe(2);
    expect(memoryAt(m, 50).figures[0]!.clipTime).toBe(m.seconds);
  });

  it("lays the fourth place last", () => {
    const m = MEMORIES[1];
    const plate = m.props.find(p => p.kind === "plate")!;
    for (const f of m.figures) expect(plate.from).toBeGreaterThan(f.from);
    expect(m.props.filter(p => p.kind === "chair")).toHaveLength(4);
  });

  it("maps the scene frame to the world", () => {
    const at = (yaw: number, sx: number, sz: number) => toWorld({ x: 10, z: 20, yaw }, sx, sz);
    expect(at(0, 0, 1).x).toBeCloseTo(10); expect(at(0, 0, 1).z).toBeCloseTo(21);
    expect(at(Math.PI / 2, 0, 1).x).toBeCloseTo(11); expect(at(Math.PI / 2, 0, 1).z).toBeCloseTo(20);
    expect(at(Math.PI / 2, 1, 0).x).toBeCloseTo(10); expect(at(Math.PI / 2, 1, 0).z).toBeCloseTo(19);
  });

  it("stands the scene beside the road in the light", () => {
    const s = memorySpot(1, route, refuge, () => true)!;
    expect(Math.hypot(s.x, s.z)).toBeCloseTo(3.4);
    expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(LAMP_RADIUS - 1);
    expect(Math.abs(s.z)).toBeCloseTo(3.4);
    expect(s.x).toBeCloseTo(0);
    // facing vector (sin yaw, cos yaw) points from the centre to the road
    expect(Math.sin(s.yaw) * (0 - s.x) + Math.cos(s.yaw) * (0 - s.z)).toBeCloseTo(3.4);
    const other = memorySpot(1, route, refuge, (_x, z) => Math.sign(z) !== Math.sign(s.z))!;
    expect(other.z).toBeCloseTo(-s.z);
    expect(memorySpot(1, route, refuge, () => false)).toBeNull();
  });
});
