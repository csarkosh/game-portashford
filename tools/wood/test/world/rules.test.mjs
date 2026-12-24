import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

// The folder's rules (global constraints): two machines make the same world from the same seed, so the code in
// client/src/wood/world uses only + - * / and a short list of Math functions, no Set, no walked Map, no clock, no
// enumeration of an object's keys and no sort without a comparator.
const DIR = new URL("../../../../client/src/wood/world/", import.meta.url);
const FILES = readdirSync(DIR).filter((f) => f.endsWith(".ts")).sort();

// the source with its comments blanked (lines keep their numbers)
const code = (text) => {
  let out = "";
  let i = 0;
  let quote = "";
  while (i < text.length) {
    const c = text[i];
    const two = text.slice(i, i + 2);
    if (quote) {
      out += c;
      if (c === "\\") out += text[++i] ?? "";
      else if (c === quote) quote = "";
      i++;
    } else if (two === "//") {
      while (i < text.length && text[i] !== "\n") i++;
    } else if (two === "/*") {
      i += 2;
      while (i < text.length && text.slice(i, i + 2) !== "*/") out += text[i++] === "\n" ? "\n" : "";
      i += 2;
    } else {
      if (c === '"' || c === "'" || c === "`") quote = c;
      out += c;
      i++;
    }
  }
  return out;
};

const MATH_OK = ["floor", "round", "abs", "min", "max", "sqrt", "imul"];
// a Run's per-tick movement may use what hunt.ts uses
const MATH_RUN = ["atan2", "cos", "sin"];

const findings = (file, text) => {
  const out = [];
  const lines = code(text).split("\n");
  const maps = [];
  for (const l of lines) {
    for (const m of l.matchAll(/(\w+)\s*(?::[^=;(]+)?=\s*new Map\b/g)) maps.push(m[1]);
    for (const m of l.matchAll(/(\w+)\??:\s*Map</g)) maps.push(m[1]);
  }
  lines.forEach((l, k) => {
    const at = `${file}:${k + 1}: ${l.trim()}`;
    for (const m of l.matchAll(/\bMath\.(\w+)/g)) {
      const ok = MATH_OK.includes(m[1]) || ((file === "run.ts" || file === "step.ts") && MATH_RUN.includes(m[1]));
      if (!ok) out.push(`${at} (Math.${m[1]})`);
    }
    if (/\*\*/.test(l)) out.push(`${at} (**)`);
    if (/\bDate\b/.test(l)) out.push(`${at} (Date)`);
    if (/\bperformance\b/.test(l)) out.push(`${at} (performance)`);
    if (/\bnew\s+Set\b/.test(l)) out.push(`${at} (new Set)`);
    if (/\bObject\.(keys|values|entries)\b/.test(l)) out.push(`${at} (Object enumeration)`);
    if (/\bfor\s*\([^)]*\sin\s/.test(l)) out.push(`${at} (for in)`);
    if (/\.sort\(\s*\)/.test(l)) out.push(`${at} (sort with no comparator)`);
    for (const name of maps) {
      if (new RegExp(`\\b${name}\\.(keys|values|entries)\\(|\\b${name}\\.forEach\\(|\\bof\\s+${name}\\b`).test(l))
        out.push(`${at} (Map ${name} walked)`);
    }
  });
  return out;
};

it("the world folder keeps to its arithmetic and ordering rules", () => {
  expect(FILES.length).toBeGreaterThanOrEqual(15);
  const all = [];
  for (const f of FILES) all.push(...findings(f, readFileSync(new URL(f, DIR), "utf8")));
  expect(all).toEqual([]);
});

it("the scan finds what it is meant to find", () => {
  const bad = [
    "const a = Math.hypot(1, 2);",
    "const b = 2 ** 3;",
    "const c = Date.now();",
    "const d = performance.now();",
    "const e = new Set<number>();",
    "const f = Object.keys(x);",
    "for (const k in x) {}",
    "xs.sort();",
    "const m = new Map<number, number>();\nfor (const [k] of m) {}",
    "const m2: Map<number, number> = new Map();\nm2.forEach(() => 0);",
    "const g = Math.cos(1);",
  ];
  for (const b of bad) expect(findings("x.ts", b).length, b).toBeGreaterThan(0);
  expect(findings("run.ts", "const g = Math.cos(1) + Math.atan2(1, 1);")).toEqual([]);
  const fine = [
    "// Math.hypot ** Date new Set Object.keys",
    "/* xs.sort() */ const a = Math.floor(1) + Math.imul(2, 3);",
    "xs.sort((a, b) => a - b);",
    "const m = new Map<number, number>();\nm.get(1);",
  ];
  for (const f of fine) expect(findings("x.ts", f), f).toEqual([]);
});
