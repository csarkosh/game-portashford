import { expect, it } from "vitest";
import { EyeDepth } from "../../src/game/forest/mineInside/eyeShadow.js";
import { idleTwitch } from "../../src/game/forest/mineScare/twitch.js";
import { caveDarkPlugin } from "../../src/game/forest/caveMaterial.js";
import type { Texture2D } from "@babylonjs/lite";

it("blocks air and ground behind a wall across eye height, but sees over low cover and around its ends", () => {
  const map = new EyeDepth();
  const wall = (top: number) => ({
    positions: new Float32Array([-2,0,3, 2,0,3, 2,top,3, -2,top,3]),
    indices: new Uint32Array([0,1,2, 0,2,3]),
  });
  const lit = (x: number, y: number, z: number) => {
    const project = (a: number) => Math.floor(512*(.5+a/(9*(6-y))));
    return map.pixels[4*(512*project(z)+project(x))]! / 25 >= 6-y-.03;
  };
  map.draw(wall(9),0,6,0);
  expect(lit(0,0,2)).toBe(true);
  expect(lit(0,0,7)).toBe(false);
  expect(lit(0,3,7)).toBe(false);
  expect(lit(6,0,7)).toBe(true);
  map.draw(wall(2),0,6,0);
  expect(lit(0,0,4)).toBe(false);
  expect(lit(0,0,7)).toBe(true);
  expect(lit(0,3,4)).toBe(true);
  map.draw(wall(9),0,6,4);
  expect(lit(0,0,4)).toBe(true);
});

it("uses the same eye map for the beam and soft rim, fading past the true reach", () => {
  const plugin = caveDarkPlugin({} as Texture2D);
  const code = plugin.getCustomCode?.("fragment")?.CUSTOM_FRAGMENT_UPDATE_DIFFUSE ?? "";
  expect(code).toContain("textureLoad(watcherDepth");
  expect(code).toContain("csFloorLight=csVisible");
  expect(code).toContain("csLit=csLit+csVisible*csFade");
  expect(code).toContain("csReach=csRange+csFeather");
});

it("doubles idle bursts in the halls without shortening each pose", () => {
  function count(watching: boolean) {
    const turn = [0,0];
    let bursts = 0, last = -100;
    for (let i=0; i<11*120; i++) {
      idleTwitch(turn, i/120, watching);
      if (!turn[1]) continue;
      if (i-last > 11) bursts++;
      last=i;
    }
    return bursts;
  }
  expect(count(false)).toBe(10);
  expect(count(true)).toBe(20);
});
