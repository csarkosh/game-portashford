/**
 * The pin on what the trailheads read of the roadside table (stage 14a): the exact fields, by name and typed array, so that a change to the table's shape fails here and not in a quiet misread; the index's origin and size; the window's fields; and the
 * source of `sim/forest/trail*.ts`, which reads the roadside's held calls only and never one that makes a table or a window.
 */
import "./trails.js"; // opens the parked trailheads for the tests
import "../../src/terrain.js";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { heldWindows } from "../../src/sim/roadside/lookup.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { SLOT } from "../../src/sim/roadside/tunables.js";
import { walked } from "../roadside/worlds.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const SEED = ALL_SEEDS[0]!;
installStops(SEED, walked(SEED).table);
const w = heldWindows(SEED)[0]!;
const t = w.table;

describe("the table fields the trailheads read", () => {
  it("are present, of the typed arrays expected", () => {
    const arrays: [string, unknown, unknown][] = [
      ["kind", t.kind, Uint8Array],
      ["side", t.side, Int8Array],
      ["cut", t.cut, Float64Array],
      ["z", t.z, Float64Array],
      ["near", t.near, Float64Array],
      ["depth", t.depth, Float64Array],
      ["length", t.length, Float64Array],
      ["hash", t.hash, Uint32Array],
      ["index", t.index, Int32Array],
      ["cx", t.cx, Float64Array],
    ];
    for (const [name, v, type] of arrays) {
      expect(v, name).toBeInstanceOf(type as new () => unknown);
      if (name !== "index" && name !== "cx") expect((v as ArrayLike<number>).length, name).toBe(t.n);
    }
    expect(typeof t.firstSlot).toBe("number");
    expect(typeof t.slotCount).toBe("number");
    expect(typeof t.cxFirst).toBe("number");
    expect(typeof t.n).toBe("number");
  });

  it("the index runs from slot firstSlot - 1, slotCount + 2 entries, each a stop standing in its slot", () => {
    expect(t.index.length).toBe(t.slotCount + 2);
    let seen = 0;
    for (let k = 0; k < t.index.length; k++) {
      const i = t.index[k] as number;
      if (i < 0) continue;
      seen++;
      expect(Math.floor((t.z[i] as number) / SLOT)).toBe(k + t.firstSlot - 1);
    }
    expect(seen).toBe(t.n);
  });

  it("the window's fields are the ones used", () => {
    expect(typeof w.key).toBe("number");
    expect(typeof w.zLo).toBe("number");
    expect(typeof w.zHi).toBe("number");
    expect(w.zLo).toBeLessThan(w.zHi);
    expect(w.table).toBe(t);
    expect(typeof w.firstNumber).toBe("number");
  });
});

describe("the trailheads' sources", () => {
  const dir = new URL("../../src/sim/forest/", import.meta.url);
  const files = readdirSync(dir).filter((f) => /^trail.*\.ts$/.test(f));
  const code = (f: string): string => readFileSync(new URL(f, dir), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

  it("never import a tower's or mine's site, the places' records, or the engine's vegetation, features or clutter (all read the feature mask, which reads trailheads)", () => {
    for (const f of files) {
      for (const m of code(f).matchAll(/from\s+"([^"]+)"/g)) {
        const spec = m[1]!;
        expect(spec, `${f} imports ${spec}`).not.toMatch(/mineSite|towerSite|\/record\.js|sim\/vegetation|sim\/features|sim\/clutter|gladeMask|pathMask|placeMask/);
      }
      expect(code(f), `${f}: forestDensity`).not.toMatch(/forestDensity|towerSite|mineSite|treeInCell|clutterInCell/);
    }
  });

  it("read the roadside table only through held calls", () => {
    expect(files).toContain("trailhead.ts");
    expect(files).toContain("trailSearch.ts");
    for (const f of files) {
      const text = code(f);
      for (const bad of ["roadsideAt", "roadsideAtU", "stopsFor", "loadPad", "stopKind", "padAtU", "keep(", "prepareHeld", "ensureStops", "buildStops", "walkWorld", "addWindow", "dropWindow"]) {
        expect(text, `${f}: ${bad}`).not.toContain(bad);
      }
      expect(text, `${f}: use(`).not.toMatch(/\buse\(/);
      for (const m of text.matchAll(/from\s+"(\.\.\/roadside\/[^"]+)"/g)) expect(["../roadside/frame.js", "../roadside/lookup.js", "../roadside/stops.js", "../roadside/tunables.js", "../roadside/windows.js"], `${f} imports ${m[1]}`).toContain(m[1]);
      for (const m of text.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*"\.\.\/roadside\/lookup\.js"/g)) expect(m[1]!.trim(), `${f}`).toBe("padAt");
    }
  });
});
