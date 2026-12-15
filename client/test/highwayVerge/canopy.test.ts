import { expect, it } from "vitest";
import { coastalBoughs, coastalCrown } from "../../src/highwayVerge/canopy.js";

it("keeps the stem rooted and the crown aligned with its distant picture", () => {
  const tree = new Float32Array([0.4,0,0, 0,6,0, 2,5,1]);
  const live = coastalBoughs(tree,"forest_giant_1_0_lod0_crown1");
  expect(live).toEqual(coastalBoughs(tree,"forest_giant_1_0_bake1"));
  expect(live.slice(0,6)).toEqual(tree.slice(0,6));
  expect(live[7]).toBeLessThan(5);
  expect(tree[7]).toBe(5);
});

it("distinguishes alder leaves from needles in the shader and silhouette", () => {
  const tip = new Float32Array([2,5,1]);
  expect(coastalBoughs(tip,"forest_sapling_2")[1]).toBeGreaterThan(coastalBoughs(tip,"forest_sapling_1")[1]!);
  const source = (tree: string) => coastalCrown(tree).getCustomCode("fragment")?.CUSTOM_FRAGMENT_BEFORE_LIGHTS;
  expect(source("tree.alder.material0")).toContain("let alder=true;");
  expect(source("tree.giant_fir.material1")).toContain("let alder=false;");
});
