import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { sceneRedFor } from "../../src/game/coldOpen/coldWorld.js";
import { dockFor } from "../../src/game/coldOpen/dock.js";
import { MAX_FORCED, inForced, writeSceneKeep, type TownReady } from "../../src/game/town/townMaterial.js";
import { redWindowLights } from "../../src/game/town/airWindows.js";
import { COLD_WINDOWS } from "../../src/game/coldOpen/coldWindows.js";
import { homeFor } from "../../src/game/coldOpen/home.js";
import { ALL_SEEDS } from "../inside/seeds.js";

/**
 * The places the scene lights red by name reach the shader whatever their distance from the dock: `writeSceneKeep` writes each box into the
 * `townForce*` uniforms (`shaders/townForcedRed.wgsl`) with no distance or radius cut and `FORCED_MOST` under the `MAX_FORCED` it holds, and
 * the box holds the point her look lands on. Windows 100 to 260 m out are the case: the circle kept whole is about 60 m.
 */

function ready(): TownReady {
  const r: Record<string, number[]> = { townKeep: [1, 0, 0, 0], townKeepAt: [0, 0, 0, 0], townOtherLight: [1, 0, 0, 0] };
  for (let i = 0; i < MAX_FORCED; i++) for (const k of ["A", "B", "C"]) r[`townForce${k}${i}`] = [0, 0, 0, 0];
  return r as TownReady;
}

describe("the forced red windows from the dock", () => {
  it("reach the shader's uniforms and light the window her look lands on, at any distance up to 260 m", () => {
    const far: string[] = [];
    let forcedSeeds = 0;
    let farthest = 0;
    for (const seed of ALL_SEEDS) {
      const scene = sceneRedFor(seed)!;
      expect(scene.forcedAt.length, `seed ${seed}`).toBe(scene.keep.forced.length);
      expect(scene.keep.forced.length, `seed ${seed}`).toBeLessThanOrEqual(MAX_FORCED);
      if (scene.keep.forced.length === 0) continue;
      forcedSeeds++;
      const r = ready();
      writeSceneKeep(r, scene.keep);
      const dock = dockFor(seed);
      scene.keep.forced.forEach((box, i) => {
        const at = scene.forcedAt[i]!;
        // The glass behind the point her look lands on (it stands 0.4 m out of the wall, the box reaches 0.3 out) is in the box the shader tests, and the uniforms hold that box as given, unscaled by any distance.
        expect(inForced(box, at.x - box.nx * 0.4, at.y, at.z - box.nz * 0.4), `seed ${seed} #${i}`).toBe(true);
        expect([r[`townForceA${i}`], r[`townForceB${i}`], r[`townForceC${i}`]], `seed ${seed} #${i}`).toEqual([
          [box.ox, box.oz, box.tx, box.tz], [box.s0, box.s1, box.y0, box.y1], [box.nx, box.nz, box.depth, box.room ? 2 : 1],
        ]);
        const d = Math.hypot(at.x - dock.x, at.z - dock.z);
        farthest = Math.max(farthest, d);
        far.push(`${seed}: ${d.toFixed(0)}`);
      });
      for (let i = scene.keep.forced.length; i < MAX_FORCED; i++) expect(r[`townForceC${i}`]![3], `seed ${seed} #${i}`).toBe(0);
      // And the same boxes are lights in the air.
      const lights = redWindowLights(seed, COLD_WINDOWS, scene.keep, homeFor(seed)?.building);
      for (const f of scene.keep.forced) {
        const s = (f.s0 + f.s1) / 2;
        const x = f.ox + f.tx * s + f.nx * 0.05;
        const z = f.oz + f.tz * s + f.nz * 0.05;
        expect(lights.some((l) => Math.hypot(l.x - x, l.z - z) < 0.5 && Math.abs(l.y - (f.y0 + f.y1) / 2) < 0.5), `seed ${seed}`).toBe(true);
      }
    }
    if (process.env.WAKE_TABLE) process.stdout.write(`forced seeds ${forcedSeeds}; ${far.join("; ")}\n`);
    expect(forcedSeeds).toBeGreaterThan(0);
  }, 300000);
});
