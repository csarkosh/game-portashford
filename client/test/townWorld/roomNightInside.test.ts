import { describe, it, expect } from "vitest";
import { HOURS_CODE, INTERIOR_SET, ROOM_AMBER, ROOM_CONTRAST, ROOM_FILL, ROOM_MOTTLE, ROOM_NIGHT_GAIN, SHUT_LIGHT, TOWN_SET, emptyTownReady, townSurfaceCode, townSurfacePlugin } from "../../src/game/town/townMaterial.js";

/**
 * A room's night lift (the gain, the contrast, the amber, the fill and its mottle) is what makes an open room read from the street through its glass at night. The room a player stands in is
 * the second build of it, on materials of its own (`night`: `townParts.ts`, `insideParts.ts`), and is lit by its own bake: with the lift on top, it was a tan wash with black blotches.
 */
const wgsl = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const LIFT = [
  `vec3<f32>(${ROOM_AMBER.map(wgsl).join(",")})`,
  "townValue(input.worldPos.xyz*vec3<f32>(0.75,1.1,0.75))",
  "pow(max(hown",
];

const surfaceOf = (plugin: ReturnType<typeof townSurfacePlugin>): string => (plugin.getCustomCode?.("fragment") as Record<string, string>).CUSTOM_FRAGMENT_UPDATE_DIFFUSE ?? "";
const plugin = (night: boolean | undefined, set = TOWN_SET): string => surfaceOf(townSurfacePlugin({ color: {} as never, data: {} as never }, emptyTownReady(), false, undefined, false, set, night));

describe("a room's night lift is the street's alone", () => {
  it("is on the room seen from the street through its glass", () => {
    const street = plugin(undefined);
    for (const part of LIFT) expect(street).toContain(part);
    expect(HOURS_CODE).toContain(`${wgsl(ROOM_NIGHT_GAIN)}*(1.0-material.townDay)`);
    // The numbers the street's glow was set by.
    expect([ROOM_NIGHT_GAIN, ROOM_CONTRAST, [...ROOM_AMBER], [...ROOM_FILL], [...ROOM_MOTTLE]]).toEqual([5, 3.6, [2, 0.72, 0.16], [0.28, 0.112, 0.028], [0.05, 1.9]]);
  });

  it("is on neither material of the room a player walks into", () => {
    for (const inside of [plugin(true), plugin(undefined, INTERIOR_SET)]) {
      for (const part of LIFT) expect(inside).not.toContain(part);
    }
  });

  it("keeps a unit's hours inside: a shut room's glow is handed back to the scene's light", () => {
    const inside = townSurfaceCode(false, false, false, INTERIOR_SET);
    expect(inside).toContain("townGlowC=hown*hsh;");
    expect(inside).toContain(`baseColor=baseColor+hown*vec3<f32>(${SHUT_LIGHT.join(",")})*(1.0-hsh);`);
  });
});
