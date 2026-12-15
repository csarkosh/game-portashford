import { describe, it } from "vitest";
import "../../src/terrain.js";
import { checkTrunks, checkBoxes } from "./clearingKit.js";

// Split from clearing.test.ts by seed, so each file's chunks are generated once and each test runs well under its limit.
describe("the forest by the lot: the trunks and the boxes, seeds 424242, 777", () => {
  it("keeps every trunk clear of every building and every street, in every chunk of the town, and stands trunks in yards and vacant lots and in the old rectangle's empty corners (seed 424242)", () => {
    checkTrunks(424242);
  });
  it("keeps every trunk clear of every building and every street, in every chunk of the town, and stands trunks in yards and vacant lots and in the old rectangle's empty corners (seed 777)", () => {
    checkTrunks(777);
  });
  it("keeps cliff and boulder boxes off the old rectangle, with boxes standing outside it, and finds them up the coast where the coast has them (seeds 424242)", () => {
    checkBoxes(424242);
  });
});
