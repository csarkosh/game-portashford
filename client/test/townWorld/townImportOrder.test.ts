// The town's people modules load in any order, as the dev server loads them: a module reached first through `openDoors.ts` (by way of the
// room visits) must not meet `walkers.ts` half made (a constant read before it is set throws "Cannot access … before initialization").
import { describe, expect, it } from "vitest";
import * as openDoors from "../../src/game/town/openDoors.js";
import * as walkers from "../../src/game/town/walkers.js";

describe("the town's people modules", () => {
  it("load when the doors come first, and the walkers' door depth is the doors' least", () => {
    expect(openDoors.MIN_IN).toBeGreaterThan(0);
    expect(walkers.DOOR_IN).toBe(openDoors.MIN_IN);
    expect(walkers.walkCeilingAt(12, 46)).toBe(13);
  });
});
