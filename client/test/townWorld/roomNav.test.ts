// The room's walkable grid and its routes: every mark of every grocery reaches the door and the counter and each other, by routes that keep off the furniture.
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { fitsDesign } from "../../src/sim/inside/designWalk.js";
import { fitsInRoom, inRoom, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { NAV_CELL, NAV_CLEAR, navOf } from "../../src/game/town/room/roomNav.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

function groceries(): InsideRoom[] {
  const out: InsideRoom[] = [];
  for (const seed of HEAVY_SEEDS) for (const room of insideRooms(seed)) if (room.name === "grocery") out.push(room);
  return out;
}

describe("the room's nav", () => {
  it("has the grid's cell and the margin it keeps off the furniture", () => {
    expect(NAV_CELL).toBe(0.25);
    expect(NAV_CLEAR).toBe(0.1);
  });

  it("takes the first call's time to build for the largest grocery, and is the same object after", () => {
    const rooms = groceries();
    let biggest = rooms[0]!;
    for (const r of rooms) if (r.design.width * r.design.depth > biggest.design.width * biggest.design.depth) biggest = r;
    const t0 = performance.now();
    const nav = navOf(biggest);
    const ms = performance.now() - t0;
    // 15 ms is the rig's number (measured there); the cloud's scale is far looser.
    expect(ms, `built in ${ms.toFixed(1)} ms`).toBeLessThan(150);
    expect(navOf(biggest)).toBe(nav);
  }, timeLimit(60_000));

  it("names the door and the counter and every mark as a node, with a place and a way it faces", () => {
    for (const room of groceries()) {
      const nav = navOf(room);
      expect(nav.nodeAt("door"), `room ${room.id}`).toBeDefined();
      expect(nav.nodeAt("counter"), `room ${room.id}`).toBeDefined();
      expect(nav.nodes.length).toBe((room.design.marks ?? []).length + 1);
      nav.nodes.forEach((n, i) => {
        expect(n.id).toBe(i);
        expect(Number.isFinite(n.x + n.z + n.fx + n.fz)).toBe(true);
        expect(Math.hypot(n.fx, n.fz)).toBeCloseTo(1, 6);
        expect(nav.free(n.x, n.z), `room ${room.id} ${n.name} is free`).toBe(true);
      });
    }
  }, timeLimit(300_000));

  it("routes every node to every other, by free floor, no shorter than the straight line and no longer than three times it, the same object twice", () => {
    let routes = 0;
    for (const room of groceries()) {
      const nav = navOf(room);
      const door = nav.nodeAt("door")!;
      const counter = nav.nodeAt("counter")!;
      for (const a of nav.nodes) {
        for (const b of nav.nodes) {
          const r = nav.route(a, b);
          expect(r, `room ${room.id}: ${a.name} to ${b.name}`).not.toBeNull();
          if (a === b) continue;
          routes++;
          const straight = Math.hypot(a.x - b.x, a.z - b.z);
          expect(r!.len, `room ${room.id}: ${a.name} to ${b.name}`).toBeGreaterThanOrEqual(straight - 1e-4);
          // Where the straight line is clear the route is that line (the pulling straightens it, though the margin may bend it a little); where furniture is between, the way round is no more than three times the line and a run of shelving's length.
          const direct = nav.clearAlong(a.x, a.z, b.x, b.z);
          expect(r!.len, `room ${room.id}: ${a.name} to ${b.name}${direct ? " (direct)" : ""}`).toBeLessThanOrEqual(direct ? 1.3 * straight + 0.6 : 3 * straight + 6);
          if ((a === door || a === counter || b === door || b === counter) || routes % 7 === 0) expect(nav.route(a, b)).toBe(r);
        }
      }
    }
    expect(routes).toBeGreaterThan(1000);
  }, timeLimit(300_000));

  it("keeps every point and every segment of a route in clear floor, and its inside off the furniture by the margin", () => {
    for (const room of groceries()) {
      const nav = navOf(room);
      const margin = HULL_RADIUS + NAV_CLEAR - 0.02;
      for (const a of nav.nodes) {
        for (const b of nav.nodes) {
          if (a === b) continue;
          const r = nav.route(a, b)!;
          const n = r.pts.length / 2;
          expect(r.pts[0]).toBeCloseTo(a.x, 4);
          expect(r.pts[1]).toBeCloseTo(a.z, 4);
          expect(r.pts[2 * n - 2]).toBeCloseTo(b.x, 4);
          expect(r.pts[2 * n - 1]).toBeCloseTo(b.z, 4);
          let len = 0;
          for (let i = 0; i < n; i++) {
            const x = r.pts[2 * i]!;
            const z = r.pts[2 * i + 1]!;
            expect(nav.free(x, z), `room ${room.id}: ${a.name} to ${b.name}, point ${i}`).toBe(true);
            if (i > 0) {
              expect(nav.clearAlong(r.pts[2 * i - 2]!, r.pts[2 * i - 1]!, x, z), `room ${room.id}: ${a.name} to ${b.name}, segment ${i}`).toBe(true);
              len += Math.hypot(x - r.pts[2 * i - 2]!, z - r.pts[2 * i - 1]!);
            }
            // Away from either end, a point keeps the margin from every block.
            if (Math.hypot(x - a.x, z - a.z) > 1.2 && Math.hypot(x - b.x, z - b.z) > 1.2) {
              const at = inRoom(room, x, z);
              expect(fitsDesign(room.design, at.s - room.s0, at.d, 0, margin, 0.001), `room ${room.id}: ${a.name} to ${b.name}, point ${i} keeps the margin`).toBe(true);
            }
          }
          expect(len).toBeCloseTo(r.len, 3);
        }
      }
    }
  }, timeLimit(300_000));

  it("says a place is free only where a hull fits", () => {
    for (const room of groceries().slice(0, 4)) {
      const nav = navOf(room);
      const door = nav.nodeAt("door")!;
      expect(nav.free(door.x, door.z)).toBe(fitsInRoom(room, door));
      expect(nav.free(room.ox + 500, room.oz + 500)).toBe(false);
    }
  });

  it("makes a detour from a place that is not a node, round bodies in the way, by free floor", () => {
    let made = 0;
    for (const room of groceries().slice(0, 6)) {
      const nav = navOf(room);
      const door = nav.nodeAt("door")!;
      const counter = nav.nodeAt("counter")!;
      const direct = nav.route(door, counter)!;
      // A body half way along the direct way.
      const mx = (door.x + counter.x) / 2;
      const mz = (door.z + counter.z) / 2;
      const r = nav.detour(door.x, door.z, counter, [mx, mz, 0.75]);
      if (r === null) continue;
      made++;
      expect(r.len).toBeGreaterThanOrEqual(direct.len - 1e-3);
      for (let i = 0; i < r.pts.length; i += 2) {
        expect(nav.free(r.pts[i]!, r.pts[i + 1]!), `room ${room.id}`).toBe(true);
        expect(Math.hypot(r.pts[i]! - mx, r.pts[i + 1]! - mz), `room ${room.id} keeps off the body`).toBeGreaterThanOrEqual(0.7);
      }
      for (let i = 0; i + 3 < r.pts.length; i += 2) expect(nav.clearAlong(r.pts[i]!, r.pts[i + 1]!, r.pts[i + 2]!, r.pts[i + 3]!)).toBe(true);
      expect(Math.hypot(r.pts[0]! - door.x, r.pts[1]! - door.z)).toBeLessThan(1e-3);
      expect(Math.hypot(r.pts[r.pts.length - 2]! - counter.x, r.pts[r.pts.length - 1]! - counter.z)).toBeLessThan(1e-3);
    }
    expect(made).toBeGreaterThan(0);
    // With no body in the way it is a way of the same length as the cached route (the grid's own, pulled straight).
    const room = groceries()[0]!;
    const nav = navOf(room);
    const a = nav.nodeAt("door")!;
    const b = nav.nodeAt("counter")!;
    const free = nav.detour(a.x, a.z, b, [])!;
    expect(free.len).toBeLessThan(nav.route(a, b)!.len * 1.1 + 0.2);
  }, timeLimit(120_000));
});
