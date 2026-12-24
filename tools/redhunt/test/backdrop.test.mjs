import { describe, expect, it } from "vitest";
import { backdropMatrix, backdropRadius } from "../../../client/src/game/redhunt/backdropPlace.ts";
import { FLOOR_CELL, FLOOR_SHOWN } from "../../../client/src/game/redhunt/floor.ts";
import { WOOD_SHOWN, WOOD_SHOWN_LOW } from "../../../client/src/game/redhunt/wood.ts";
import { NIGHT, nightFor } from "../../../client/src/game/redhunt/night.ts";

describe("the Low backdrop", () => {
  it("stands beyond the farthest floor cell and wood cell drawn, and inside the lens's far plane", () => {
    const reach = FLOOR_SHOWN + FLOOR_CELL * Math.SQRT1_2;
    expect(backdropRadius()).toBeGreaterThan(reach);
    expect(backdropRadius()).toBeGreaterThan(Math.max(WOOD_SHOWN, WOOD_SHOWN_LOW));
    expect(backdropRadius()).toBeLessThan(10000);
  });
  it("follows the player on the ground plane: a column-major translation at y 0, scaled by nothing but the radius", () => {
    const m = backdropMatrix({ x: 12, z: -7 });
    expect(m).toHaveLength(16);
    expect([m[12], m[13], m[14], m[15]]).toEqual([12, 0, -7, 1]);
    expect([m[0], m[5], m[10]]).toEqual([1, 1, 1]);
  });
  it("is on Low only, held by the record", () => {
    expect(NIGHT.low.backdrop).toBe(true);
    expect(NIGHT.high.backdrop).toBe(false);
    expect(nightFor("medium").backdrop).toBe(false);
  });
});
