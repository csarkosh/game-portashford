import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { it, expect } from "vitest";

const root = new URL("../../../", import.meta.url).pathname;
const text = (path) => readFileSync(join(root, path), "utf8");

function walk(dir) {
  const out = [];
  for (const name of readdirSync(join(root, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) out.push(...walk(rel));
    else out.push(rel);
  }
  return out;
}

const episodeFolders = ["client/src/redhunt", "client/src/game/redhunt"];
const episodeFiles = episodeFolders.flatMap(walk);
const episodeSources = episodeFiles.filter((f) => /\.(ts|css)$/.test(f));

it("production builds Red Hunt with the shared shell and keeps the legacy build separate", () => {
  const pkg = text("package.json");
  expect(pkg).toContain('"build:wood": "npm run build -w client -- --config vite.wood.config.ts"');
  expect(pkg).toContain('"build:redhunt": "PORTASHTON_BASE=/redhunt/ npm run build"');
  expect(pkg).toContain('"deploy:redhunt": "node tools/deploy/client.mjs --redhunt"');
  expect(pkg).toContain('"verify:redhunt": "node tools/deploy/verify.mjs --redhunt"');
});

it("vite.wood.config.ts and client/wood/index.html exist", () => {
  expect(text("client/vite.wood.config.ts").length).toBeGreaterThan(0);
  expect(text("client/wood/index.html").length).toBeGreaterThan(0);
});

it("no client/src/wood file imports from client/src/redhunt or client/src/game/redhunt", () => {
  for (const file of walk("client/src/wood").filter((f) => f.endsWith(".ts"))) {
    expect(text(file), file).not.toMatch(/from\s+["'][^"']*\/(redhunt|game\/redhunt)\//);
  }
});

it("no file in client/src/redhunt or client/src/game/redhunt imports three", () => {
  for (const file of episodeSources.filter((f) => f.endsWith(".ts"))) {
    expect(text(file), file).not.toMatch(/(from|import)\s*\(?\s*["']three(\/[^"']*)?["']/);
  }
});

it("no new .html file and no new vite config", () => {
  const base = [
    "client/admin/index.html",
    "client/ascent-film.html",
    "client/highway-town.html",
    "client/index.html",
    "client/pearl.html",
    "client/street.html",
    "client/title.html",
    "client/town.html",
    "client/vite.admin.config.ts",
    "client/vite.config.ts",
    "client/vite.wood.config.ts",
    "client/wood/index.html",
    "tools/deploy/former-path/page/index.html",
    "tools/vitest.config.mjs",
  ];
  const now = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" })
    .split("\n")
    .filter((f) => /\.html$|vite.*config/.test(f))
    .sort();
  expect(now).toEqual([...base].sort());
});

it("episode code never calls createPauseMenu, createInputSampler or createTouchModel", () => {
  for (const file of episodeSources.filter((f) => f.endsWith(".ts"))) {
    expect(text(file), file).not.toMatch(/\b(createPauseMenu|createInputSampler|createTouchModel)\s*\(/);
  }
});

it("no hud.css or controls.ts in the episode folders", () => {
  for (const file of episodeFiles) expect(file).not.toMatch(/(^|\/)(hud\.css|controls\.ts)$/);
});

it("screens.css touches shared HUD, pause, lobby and pointer pieces only for colour and lettering", () => {
  const css = text("client/src/redhunt/screens.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const shared = /\.db-|hud|pause|lobby|pointer|party|touch|reticle|crosshair/i;
  const allowed = /^(color|background(-[a-z]+)?|-webkit-background-clip|font(-[a-z]+)?|letter-spacing|text-(transform|shadow|decoration-color)|--[a-z-]+)$/;
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!shared.test(selector)) continue;
    for (const decl of body.split(";").map((d) => d.trim()).filter(Boolean)) {
      const prop = decl.slice(0, decl.indexOf(":")).trim();
      expect(prop, `${selector.trim()} { ${decl} }`).toMatch(allowed);
    }
  }
});
