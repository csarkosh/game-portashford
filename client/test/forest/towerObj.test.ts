/**
 * Writes the tower's mesh as OBJ files to look at, when `FOREST_OBJ_DIR` is set: `tower-<variant>.obj` for one tower of each variant and `tower-far-<variant>.obj` for its far form, each centred on the tower, with
 * `v x y z r g b` (the flat colour), normals and faces. A variant the worlds scanned did not hold is built from another tower's plan with that variant's details (`towerDetails`). Without the variable it only checks that the
 * writer runs on one plan in memory.
 */
import "../../src/terrain.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { towerArrays, type MeshArrays, type TowerLod } from "../../src/game/forest/towerGeometry.js";
import { towerDetails, type TowerPlan } from "../../src/sim/forest/tower.js";
import { sixteenTowers } from "./towers.js";

/** The OBJ text of a mesh, moved so that the tower's centre is at the origin in x and z. */
function objOf(a: MeshArrays, p: TowerPlan): string {
  const out: string[] = [];
  const n = a.positions.length / 3;
  for (let i = 0; i < n; i++) {
    out.push(`v ${((a.positions[i * 3] as number) - p.x).toFixed(4)} ${((a.positions[i * 3 + 1] as number) - p.base).toFixed(4)} ${((a.positions[i * 3 + 2] as number) - p.z).toFixed(4)} ${(a.colors[i * 4] as number).toFixed(3)} ${(a.colors[i * 4 + 1] as number).toFixed(3)} ${(a.colors[i * 4 + 2] as number).toFixed(3)}`);
  }
  for (let i = 0; i < n; i++) out.push(`vn ${(a.normals[i * 3] as number).toFixed(4)} ${(a.normals[i * 3 + 1] as number).toFixed(4)} ${(a.normals[i * 3 + 2] as number).toFixed(4)}`);
  for (let t = 0; t < a.indices.length; t += 3) {
    const f = [0, 1, 2].map((k) => (a.indices[t + k] as number) + 1);
    out.push(`f ${f.map((i) => `${i}//${i}`).join(" ")}`);
  }
  return out.join("\n") + "\n";
}

function oneOfEach(): TowerPlan[] {
  const found = sixteenTowers().found;
  const out: TowerPlan[] = [];
  for (let v = 0; v < 4; v++) {
    const t = found.find((f) => f.plan.variant === v);
    if (t !== undefined) out.push(t.plan);
    else {
      const p = (found[0] as (typeof found)[number]).plan;
      out.push({ ...p, variant: v, ...towerDetails(v, p.hash) });
    }
  }
  return out;
}

describe("the tower's OBJ files", () => {
  const dir = process.env["FOREST_OBJ_DIR"];
  it(dir === undefined ? "writes the near and far forms in memory" : `writes the near and far forms to ${dir}`, () => {
    const plans = oneOfEach();
    expect(plans.length).toBe(4);
    for (const p of plans) {
      for (const lod of [0, 1] as TowerLod[]) {
        const text = objOf(towerArrays(p, lod).solid as MeshArrays, p);
        expect(text.startsWith("v ")).toBe(true);
        if (dir !== undefined) {
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, lod === 0 ? `tower-${p.variant}.obj` : `tower-far-${p.variant}.obj`), text);
        }
      }
    }
  }, 120_000);
});
