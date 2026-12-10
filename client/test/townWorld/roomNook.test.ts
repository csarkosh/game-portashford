import { describe, expect, it } from "vitest";
import { NOOK_RETURN, nookStretch } from "../../src/game/town/roomDressing.js";

describe("the party wall's stretch a recessed entry's nook takes", () => {
  // A unit 5 m wide: its room's party walls stand 4 cm in from its edges, at 0.04 and 4.96.
  const left = 0.04;
  const right = 4.96;

  it("is the nook's depth on the wall a door at the end of the frontage meets, its return lying in that wall's plane", () => {
    const door = { s: 0.6, width: 1.0, recess: 1.2 };
    expect(nookStretch(door, left)).toEqual([-1, 1.2 + NOOK_RETURN]);
    expect(nookStretch(door, right)).toBeNull();
    const atRight = { s: 4.4, width: 1.0, recess: 0.9 };
    expect(nookStretch(atRight, right)).toEqual([-1, 0.9 + NOOK_RETURN]);
    expect(nookStretch(atRight, left)).toBeNull();
  });

  it("is nothing for a flush door, or for a recessed door in the middle of the frontage, whose returns stand clear of both walls", () => {
    expect(nookStretch({ s: 0.6, width: 1.0 }, left)).toBeNull();
    expect(nookStretch({ s: 0.6, width: 1.0, recess: 0 }, left)).toBeNull();
    const middle = { s: 2.5, width: 1.0, recess: 1.2 };
    expect(nookStretch(middle, left)).toBeNull();
    expect(nookStretch(middle, right)).toBeNull();
  });
});
