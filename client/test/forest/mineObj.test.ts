/**
 * Writes the mine's mesh as OBJ files to look at, when `FOREST_OBJ_DIR` is set: `mine-<variant>.obj` for one mine of each variant (the boards `mine-boards-<variant>.obj` beside it, the group of their own) and
 * `mine-far-<variant>.obj` for its far form, each centred on the sill with its height over the sill, `v x y z r g b` (the flat colour), normals and faces. Without the variable it only checks that the writer runs in memory.
 */
import "../../src/terrain.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mineGroups, type MeshArrays } from "../../src/game/forest/mineGeometry.js";
import type { MinePlan } from "../../src/sim/forest/mine.js";
import { manyMines } from "./mines.js";

/** The OBJ text of a mesh, moved so that the sill point is the origin in x and z and the sill's height is 0. */
function objOf(a: MeshArrays, p: MinePlan): string {
  const out: string[] = [];
  const n = a.positions.length / 3;
  for (let i = 0; i < n; i++) {
    out.push(`v ${((a.positions[i * 3] as number) - p.x).toFixed(4)} ${((a.positions[i * 3 + 1] as number) - p.sill).toFixed(4)} ${((a.positions[i * 3 + 2] as number) - p.z).toFixed(4)} ${(a.colors[i * 4] as number).toFixed(3)} ${(a.colors[i * 4 + 1] as number).toFixed(3)} ${(a.colors[i * 4 + 2] as number).toFixed(3)}`);
  }
  for (let i = 0; i < n; i++) out.push(`vn ${(a.normals[i * 3] as number).toFixed(4)} ${(a.normals[i * 3 + 1] as number).toFixed(4)} ${(a.normals[i * 3 + 2] as number).toFixed(4)}`);
  for (let t = 0; t < a.indices.length; t += 3) {
    const f = [0, 1, 2].map((k) => (a.indices[t + k] as number) + 1);
    out.push(`f ${f.map((i) => `${i}//${i}`).join(" ")}`);
  }
  return out.join("\n") + "\n";
}

describe("the mine's OBJ files", () => {
  const dir = process.env["FOREST_OBJ_DIR"];
  it(dir === undefined ? "writes the near, far and boards forms in memory" : `writes the near, far and boards forms to ${dir}`, () => {
    const found = manyMines();
    for (let v = 0; v < 4; v++) {
      const p = (found.find((m) => m.plan.variant === v) ?? (found[0] as (typeof found)[number])).plan;
      const near = mineGroups(p, 0);
      const far = mineGroups(p, 1);
      for (const [name, a] of [[`mine-${v}.obj`, near.body], [`mine-boards-${v}.obj`, near.boards], [`mine-far-${v}.obj`, far.body]] as const) {
        const text = objOf(a as MeshArrays, p);
        expect(text.startsWith("v ")).toBe(true);
        if (dir !== undefined) {
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, name), text);
        }
      }
    }
  }, 120_000);
});
