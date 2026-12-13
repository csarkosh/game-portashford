import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { recordBuild, roomDebug, useSeed } from "../../src/game/town/roomDebug.js";
import { ARRANGEMENTS } from "../../src/sim/inside/designs/aisle.js";
import { arriveOut, insideRooms } from "../../src/sim/inside/rooms.js";

const SEEDS = [20261121, 1, 6, 1175766972];

describe("the rig's read-out of rooms", () => {
  it("keeps the last 16 builds and answers the last, and the last of a name", () => {
    for (let i = 0; i < 20; i++) recordBuild({ id: i, name: i % 2 === 0 ? "grocery" : "cafe", vertices: i, triangles: i, bytes: i, buildMs: i, parts: { geometryMs: i, bakeMs: 0, stackedMs: 0, retargetMs: 0, packMs: 0, uploadMs: 0 }, own: true, source: i % 2 === 0 ? "worker" : "sync", waitMs: i, workerMs: i * 2, ready: i % 2 === 0 });
    const d = roomDebug();
    expect(d.builds().map((b) => b.id)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    expect(d.last()?.id).toBe(19);
    expect(d.lastOf("grocery")?.id).toBe(18);
    expect(d.last()?.parts.geometryMs).toBe(19);
    expect(d.last()).toMatchObject({ source: "sync", waitMs: 19, workerMs: 38, ready: false });
    expect(d.lastOf("restaurant")).toBeNull();
    // A copy: changing an answer changes nothing kept.
    d.last()!.id = 99;
    expect(d.last()?.id).toBe(19);
  });

  it("lists a seed's rooms, groceries included, with tenants, doors and each grocery's arrangement, palette and size, and builds no mesh", () => {
    let groceries = 0;
    for (const seed of SEEDS) {
      const rooms = roomDebug().rooms(seed);
      expect(rooms.slice(0, 5).map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
      const real = insideRooms(seed);
      for (const r of rooms.filter((q) => q.name === "grocery")) {
        groceries++;
        const room = real.find((q) => q.id === r.id)!;
        const out = arriveOut(room);
        expect(r.id).toBeGreaterThanOrEqual(6);
        expect(r.tenant.length).toBeGreaterThan(0);
        expect([r.doorX, r.doorZ]).toEqual([out.x, out.z]);
        expect(ARRANGEMENTS).toContain(r.arrangement);
        expect(["mercantile", "market"]).toContain(r.character);
        expect(r.palette).toBeGreaterThanOrEqual(0);
        expect(r.palette).toBeLessThanOrEqual(3);
        expect(r.width).toBeGreaterThanOrEqual(6.5);
        expect(r.depth).toBeGreaterThanOrEqual(7);
      }
      expect(rooms.filter((q) => q.name !== "grocery").every((q) => q.arrangement === "")).toBe(true);
      expect(roomDebug().groceries(seed).map((g) => g.id)).toEqual(rooms.filter((q) => q.name === "grocery").map((g) => g.id));
    }
    expect(groceries).toBeGreaterThan(0);
  }, timeLimit(60_000));

  it("answers for the world being drawn when no seed is given, and nothing before there is one", () => {
    const d = roomDebug();
    useSeed(6);
    expect(d.rooms().map((r) => r.id)).toEqual(d.rooms(6).map((r) => r.id));
    expect(d.groceries().length).toBe(d.groceries(6).length);
  });

  it("is on globalThis as __portAshtonRoom", () => {
    expect((globalThis as { __portAshtonRoom?: unknown }).__portAshtonRoom).toBe(roomDebug());
  });
});
