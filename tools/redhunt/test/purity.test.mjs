import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// This one test reads source text: the import graph is what it is about. Only imports that load something count (`import type` loads nothing).
const folder = new URL("../../../client/src/game/redhunt/", import.meta.url).pathname;
const files = readdirSync(folder).filter((f) => f.endsWith(".ts"));

/** The module specifiers a file loads: `import ... from "x"`, `export ... from "x"` and `import "x"`, skipping `import type` and `export type`. */
function loads(name) {
  const text = readFileSync(resolve(folder, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const out = [];
  for (const m of text.matchAll(/^\s*(import|export)\s+(type\s+)?([^;"']*?\s+from\s+)?["']([^"']+)["']/gm)) {
    if (m[2] !== undefined) continue;
    // `import { type A, type B } from` loads nothing either.
    const names = m[3]?.match(/\{([^}]*)\}/)?.[1];
    if (names !== undefined && m[3].replace(/\{[^}]*\}/, "").trim() === "from" && names.split(",").every((n) => n.trim() === "" || n.trim().startsWith("type "))) continue;
    out.push(m[4]);
  }
  return out;
}

/** The files of this folder a file loads, by name. */
const localOf = (name) =>
  loads(name)
    .filter((s) => s.startsWith("./"))
    .map((s) => resolve(folder, s.replace(/\.js$/, ".ts")))
    .filter((p) => dirname(p) === resolve(folder))
    .map((p) => p.slice(folder.length));

/** Every module a file loads that is in `client/src`, by path from this folder (relative imports out of the folder too: a pure module that reaches the GPU library through `../town/` or `../../wood/` fails). */
const src = resolve(folder, "../..");
const reach = (name) =>
  loads(name)
    .filter((s) => s.startsWith("."))
    .map((s) => resolve(dirname(resolve(folder, name)), s.replace(/\.js$/, ".ts")))
    .filter((p) => p.startsWith(src + "/") && p.endsWith(".ts") && existsSync(p));

const PURE = ["floor.ts", "wood.ts", "edge.ts", "edgeGeo.ts", "yard.ts", "moon.ts", "trails.ts", "backdropPlace.ts", "mistPlace.ts", "mistCode.ts", "night.ts", "churchFrame.ts", "church.ts", "joinery.ts", "phone.ts", "lamps.ts", "cones.ts", "glowCode.ts", "clearance.ts", "siteFrame.ts", "line.ts", "lantern.ts", "marks.ts", "fence.ts", "gates.ts", "form.ts", "sexton.ts", "shade.ts", "hell.ts", "look.ts", "sextonPose.ts", "creatures.ts", "press.ts", "handset.ts", "scoreFeed.ts"];
// The sound's pure modules: the effects' recipes.
PURE.push("redInstruments.ts");
const FORBIDDEN = [/^@babylonjs\/lite/, /forestModels$/, /\/game\/lite\//];

describe("the wood's pure modules", () => {
  it("exist", () => {
    for (const f of PURE) expect(files, f).toContain(f);
  });

  it("never load the GPU library or the engine's model loader, through any chain of files under client/src (this folder's and the town's, the wood's and the sim's)", () => {
    for (const root of PURE) {
      const seen = new Set();
      const walk = (path, via) => {
        if (seen.has(path)) return;
        seen.add(path);
        const here = [...via, path.slice(src.length + 1)].join(" -> ");
        for (const spec of loads(path)) {
          const bad = FORBIDDEN.find((re) => re.test(spec));
          expect(bad, `${root} loads ${spec} through ${here}`).toBeUndefined();
        }
        for (const next of reach(path)) walk(next, [...via, path.slice(src.length + 1)]);
      };
      walk(resolve(folder, root), []);
    }
  });

  it("follows relative imports out of this folder (the control: church.ts reaches the town's mesh builder and the rules' walk)", () => {
    const seen = new Set();
    const walk = (path) => {
      if (seen.has(path)) return;
      seen.add(path);
      for (const next of reach(path)) walk(next);
    };
    walk(resolve(folder, "church.ts"));
    const names = [...seen].map((p) => p.slice(src.length + 1));
    expect(names).toContain("game/town/meshBuilder.ts");
    expect(names).toContain("wood/world/walk.ts");
  });

  it("has no import cycle among the files of the folder", () => {
    const state = new Map();
    const stack = [];
    const found = [];
    const visit = (name) => {
      if (state.get(name) === 2) return;
      if (state.get(name) === 1) {
        found.push([...stack.slice(stack.indexOf(name)), name].join(" -> "));
        return;
      }
      state.set(name, 1);
      stack.push(name);
      for (const next of localOf(name)) visit(next);
      stack.pop();
      state.set(name, 2);
    };
    for (const f of files) visit(f);
    expect(found).toEqual([]);
  });
});
