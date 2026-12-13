/**
 * What the rooms' build worker loads (`insideBuild.worker.ts`): the arithmetic of a room's arrays and nothing of the town's plan, the building shell, the signs' atlas, the villages or the terrain. A static walk over the
 * source's imports (type-only imports leave no code behind), so a heavy module that creeps back into the worker's graph fails here, not as a slower page.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../../src");
const ENTRY = resolve(SRC, "game/town/insideBuild.worker.ts");

/** The files an entry reaches by static imports and re-exports that are not type-only, and the bare specifiers it names. */
function reach(entry: string): { files: Set<string>; bare: Set<string>; via: Map<string, string> } {
  const via = new Map<string, string>();
  const files = new Set<string>();
  const bare = new Set<string>();
  const todo = [entry];
  const re = /\b(import|export)\s+(type\s+)?(?:[\w*${}\s,]+?\s+from\s+)?["']([^"']+)["']/g;
  while (todo.length > 0) {
    const file = todo.pop() as string;
    if (files.has(file)) continue;
    files.add(file);
    const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const m of text.matchAll(re)) {
      if (m[2] !== undefined) continue;
      const spec = m[3] as string;
      if (!spec.startsWith(".")) {
        bare.add(spec);
        continue;
      }
      const to = resolve(dirname(file), spec.replace(/\.js$/, ".ts"));
      if (existsSync(to)) {
        if (!files.has(to) && !via.has(to)) via.set(to, file);
        todo.push(to);
      }
    }
  }
  return { files, bare, via };
}

const BANNED = [
  "game/town/buildingGeometry.ts", "game/town/shopSigns.ts", "game/town/signAtlas.ts", "game/town/signPaint.ts", "game/town/villageBuildings.ts", "game/town/townGeometry.ts", "game/town/townParts.ts",
  "sim/town/plan.ts", "sim/town/planFor.ts", "sim/inside/villageRooms.ts", "sim/villages/record.ts", "terrain.ts", "coast.ts",
];

describe("the rooms' build worker's imports", () => {
  it("reach none of the town's plan, the building shell, the signs, the villages or the terrain, nor the renderer", () => {
    const { files, bare, via } = reach(ENTRY);
    /** The chain of imports from the worker to a file, for a failure to say. */
    const chain = (f: string): string => {
      const out = [relative(SRC, f)];
      for (let at = via.get(f); at !== undefined; at = via.get(at)) out.push(relative(SRC, at));
      return out.join(" <- ");
    };
    const reached = [...files].map((f) => relative(SRC, f));
    console.log(`the build worker reaches ${reached.length} source files`);
    expect([...files].filter((f) => BANNED.includes(relative(SRC, f))).map(chain)).toEqual([]);
    expect([...bare].filter((b) => b.startsWith("@babylonjs"))).toEqual([]);
    expect(reached).toContain("game/town/designGeometry.ts");
    expect(reached.length, `reached ${reached.length}`).toBeLessThan(150);
  });
});
