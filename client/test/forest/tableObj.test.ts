/**
 * Writes the table's mesh as OBJ files to look at, when `FOREST_OBJ_DIR` is set: `table-<state>.obj` for one table of each state (laid, interrupted, old) and `table-far-<state>.obj` for its far form, each centred on the table's glade
 * with `v x y z r g b` (the flat colour), normals and faces. Without the variable it only checks that the writer runs on a plan of each state in memory.
 */
import "../../src/terrain.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { tableArrays, type MeshArrays, type TableLod } from "../../src/game/forest/tableGeometry.js";
import { tablePlan, type TablePlan } from "../../src/sim/forest/table.js";

const SEED = 20261121;

/** The OBJ text of a mesh, moved so that the glade's centre is at the origin in x and z. */
function objOf(a: MeshArrays, p: TablePlan): string {
  const out: string[] = [];
  const n = a.positions.length / 3;
  for (let i = 0; i < n; i++) {
    out.push(`v ${((a.positions[i * 3] as number) - p.x).toFixed(4)} ${(a.positions[i * 3 + 1] as number).toFixed(4)} ${((a.positions[i * 3 + 2] as number) - p.z).toFixed(4)} ${(a.colors[i * 4] as number).toFixed(3)} ${(a.colors[i * 4 + 1] as number).toFixed(3)} ${(a.colors[i * 4 + 2] as number).toFixed(3)}`);
  }
  for (let i = 0; i < n; i++) out.push(`vn ${(a.normals[i * 3] as number).toFixed(4)} ${(a.normals[i * 3 + 1] as number).toFixed(4)} ${(a.normals[i * 3 + 2] as number).toFixed(4)}`);
  for (let t = 0; t < a.indices.length; t += 3) {
    const f = [0, 1, 2].map((k) => (a.indices[t + k] as number) + 1);
    out.push(`f ${f.map((i) => `${i}//${i}`).join(" ")}`);
  }
  return out.join("\n") + "\n";
}

/** The first table of each state, preferring one with a cloth where the state has several. */
function oneOfEach(): TablePlan[] {
  const found: (TablePlan | undefined)[] = [undefined, undefined, undefined];
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      const p = tablePlan(SEED, i, j);
      if (p !== null && found[p.state] === undefined) found[p.state] = p;
    }
  }
  return found.filter((p): p is TablePlan => p !== undefined);
}

describe("the table's OBJ files", () => {
  const dir = process.env["FOREST_OBJ_DIR"];
  it(dir === undefined ? "writes the near and far forms in memory" : `writes the near and far forms to ${dir}`, () => {
    const plans = oneOfEach();
    expect(plans.length).toBe(3);
    for (const p of plans) {
      for (const lod of [0, 1] as TableLod[]) {
        const text = objOf(tableArrays(p, lod).solid as MeshArrays, p);
        expect(text.startsWith("v ")).toBe(true);
        if (dir !== undefined) {
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, lod === 0 ? `table-${p.state}.obj` : `table-far-${p.state}.obj`), text);
        }
      }
    }
  }, 120_000);
});
