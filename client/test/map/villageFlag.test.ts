import { beforeEach, describe, expect, it } from "vitest";
import { VILLAGE_FLAG_NEAR, nav, placeVillageFlag, placeWaypoint, resetNav } from "../../src/game/map/mapNav.js";

// Two villages' centres; a point is "at a village" within `VILLAGE_FLAG_NEAR` of either.
const A = { x: 1000, z: 200 }, B = { x: -3000, z: 4000 };
const atVillage = (x: number, z: number): boolean => [A, B].some((v) => Math.hypot(v.x - x, v.z - z) <= VILLAGE_FLAG_NEAR);

describe("a village's flag", () => {
  beforeEach(() => resetNav(1));

  it("is replaced by the next village's flag", () => {
    placeVillageFlag(A.x, A.z, atVillage);
    const b = placeVillageFlag(B.x, B.z, atVillage);
    expect(nav.waypoints).toEqual([b]);
    expect(nav.dest).toEqual({ kind: "waypoint", id: b.id });
  });

  it("leaves a flag the player put by hand", () => {
    const hand = placeWaypoint(50, 50);
    placeVillageFlag(A.x, A.z, atVillage);
    const b = placeVillageFlag(B.x, B.z, atVillage);
    expect(nav.waypoints).toEqual([hand, b]);
  });

  it("is one flag when the same village is chosen twice", () => {
    placeVillageFlag(A.x, A.z, atVillage);
    const again = placeVillageFlag(A.x, A.z, atVillage);
    expect(nav.waypoints).toEqual([again]);
    expect(nav.dest).toEqual({ kind: "waypoint", id: again.id });
  });
});
