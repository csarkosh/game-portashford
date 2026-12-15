import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { CHUNK_SIZE } from "@csarkosh/engine/sim/forestConstants";
import { CLIFF_MATERIAL } from "@csarkosh/engine/sim/passes/cliffs";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { keptIn, checkTrunks, checkBoxes } from "./clearingKit.js";

// Split from clearing.test.ts by seed, so each file's chunks are generated once and each test runs well under its limit.
describe("the forest by the lot: the trunks and the boxes, seeds 20261121, 1", () => {
  it("keeps every trunk clear of every building and every street, in every chunk of the town, and stands trunks in yards and vacant lots and in the old rectangle's empty corners (seed 20261121)", () => {
    checkTrunks(20261121);
  });
  it("keeps every trunk clear of every building and every street, in every chunk of the town, and stands trunks in yards and vacant lots and in the old rectangle's empty corners (seed 1)", () => {
    checkTrunks(1);
  });
  it("keeps cliff and boulder boxes off the old rectangle, with boxes standing outside it, and finds them up the coast where the coast has them (seeds 20261121, 1)", () => {
    checkBoxes(20261121);
    checkBoxes(1);
    const seed = 20261121;
    // (z 6,900, in a wall stretch of the mixed coast: in a foothill stretch the ground behind the highway is cut to a slope and holds no cliff.)
    const road = roadCenterX(seed, 6900);
    let found = 0;
    for (let cx = Math.floor((road - 100) / CHUNK_SIZE); cx <= Math.floor((road + 700) / CHUNK_SIZE); cx++) {
      for (let cz = Math.floor(6800 / CHUNK_SIZE); cz <= Math.floor(7000 / CHUNK_SIZE); cz++) {
        for (const prop of keptIn(seed, cx, cz)) if (prop.material === CLIFF_MATERIAL || prop.material === "rock") found++;
      }
    }
    expect(found).toBeGreaterThan(0);
  });
});
