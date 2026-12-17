import "../../src/terrain.js";
import { describe, expect, it, vi } from "vitest";
import { barStart, dockIn, type DockWorld } from "../../src/game/coldOpen/dock.js";
import { arriveOut, insideRooms } from "../../src/sim/inside/rooms.js";

// Home and the cold open's world are what the bar fallback must not read: any call into them fails the test.
vi.mock("../../src/game/coldOpen/home.js", () => new Proxy({}, { get: () => { throw new Error("the dock read home"); } }));
vi.mock("../../src/game/coldOpen/coldWorld.js", () => new Proxy({}, { get: () => { throw new Error("the dock read the cold open's world"); } }));

describe("the bar fallback", () => {
  it("is chosen where a town has no pier, apron or float, from the bar's door alone and facing out of it", () => {
    const empty: DockWorld = { decks: [], anchor: { x: 0, z: 0 }, height: () => 5, town: { x: 0, z: 0 }, ruins: new Set() };
    const seed = 1;
    const d = dockIn(empty, [], () => barStart(seed));
    const bar = insideRooms(seed).find((r) => r.name === "bar")!;
    const door = arriveOut(bar);
    expect(d.kind).toBe("bar");
    expect(d.deck).toBeNull();
    expect([d.x, d.z]).toEqual([door.x, door.z]);
    expect(d.yaw).toBeCloseTo(Math.atan2(bar.nx, bar.nz), 12);
    expect(d.root).toEqual({ x: door.x, z: door.z });
    expect(d.inland.x).toBeCloseTo(bar.nx, 9);
    expect(d.inland.z).toBeCloseTo(bar.nz, 9);
  });
});
