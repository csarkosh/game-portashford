#!/usr/bin/env node
// Fixed camera views of the rebuilt Red Hunt, a picture of each, their colour statistics, and each beside the live game's picture.
//
// Usage: node tools/redhunt/stills.mjs --base http://localhost:5190/redhunt/ --out <dir> [--seed 17] [--tier high|low] [--hunt]
//        [--hour <h>] [--near <m>] [--only <name,name>] [--live /Volumes/CyrusExtSSD/dayhike-lab/redhunt-shell/live-reference]
//
// The page is the dev server's (the handle `window.__redHunt` is development only). The views are asked of the page (`__redHunt.views()`,
// computed from the run's world, `client/src/game/redhunt/views.ts`) and the walker is stood at each with `__redHunt.place`, which uses the
// wake's own way of standing it. `--tier` is the page's `?tier=` (the engine's quality override); `--hour` sets the hour of day through `__redHunt.setHour` before the pictures (the handle is development only); `--only` limits
// which views are pictured and compared (a view left out is not a failure); `--hunt` also tolls a hunt and takes
// `hunt-start` and `hunt-8s` from the `path-mid` view.
//
// Writes to `--out` (outside the repository): `<view>.png` (1280x720), `stats.json`, `beside/<view>.png`, `console.txt`. Then runs
// `python3 -I tools/redhunt/stills.py <dir> <live-dir>`. Exit 0 only when every picture was taken, none is black (mean luma under 3) and the page
// threw nothing. The headless Chrome it starts is stopped on every way out.

import { execSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

const ROOT = new URL("../../", import.meta.url).pathname;
const LIB = ROOT + "node_modules/@csarkosh/engine/tools/memory/lib/";
const { findChrome, launchChrome } = await import(LIB + "chrome.mjs");
const { connect, within } = await import(LIB + "cdp.mjs");

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf("--" + name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : fallback;
};
const BASE = arg("base", "http://localhost:5190/redhunt/");
const OUT = arg("out", "");
const SEED = Number(arg("seed", "17"));
const TIER = arg("tier", "high");
const LIVE = arg("live", "/Volumes/CyrusExtSSD/dayhike-lab/redhunt-shell/live-reference");
const HUNT = argv.includes("--hunt");
// How far from the first risen Sexton `sexton-near` stands (metres): 4, or `--near <m>` to see more of it.
const NEAR = Number(arg("near", "4"));
const HOUR = arg("hour", null) === null ? null : Number(arg("hour", null));
const ONLY = arg("only", null) === null ? null : arg("only", "").split(",").filter((n) => n !== "");
if (HOUR !== null && !Number.isFinite(HOUR)) {
  console.error("--hour wants a number of hours");
  process.exit(2);
}
if (OUT === "" || !["high", "low"].includes(TIER) || !Number.isInteger(SEED)) {
  console.error("usage: node tools/redhunt/stills.mjs --base <url> --out <dir> [--seed 17] [--tier high|low] [--hunt] [--hour <h>] [--only <name,name>]");
  process.exit(2);
}
// The output never belongs in the repository.
{
  const roots = [ROOT];
  try {
    roots.push(dirname(execSync("git rev-parse --path-format=absolute --git-common-dir", { cwd: ROOT, encoding: "utf8" }).trim()));
  } catch { /* not a git checkout */ }
  const out = resolve(OUT);
  for (const root of roots) {
    const rel = relative(resolve(root), out);
    if (rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))) {
      console.error("--out " + out + " is inside the repository (" + root + "); name a folder outside it, such as one on the external disk");
      process.exit(2);
    }
  }
}
mkdirSync(OUT, { recursive: true });
// The pictures this tool writes, named once in `stills.py` (which also measures and pairs only these): what an earlier run left of them is deleted
// first, so a picture in the folder is always this run's. Nothing else in the folder is touched.
const NAMES = spawnSync("python3", ["-I", ROOT + "tools/redhunt/stills.py", "--names"], { encoding: "utf8" }).stdout.split("\n").filter((n) => n !== "");
if (NAMES.length === 0) {
  console.error("could not read the picture names from tools/redhunt/stills.py");
  process.exit(2);
}
for (const n of NAMES) {
  rmSync(join(OUT, n + ".png"), { force: true });
  rmSync(join(OUT, "beside", n + ".png"), { force: true });
}
rmSync(join(OUT, "stats.json"), { force: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (...a) => console.log(...a);

const chrome = await launchChrome({ chrome: findChrome(), width: 1280, height: 720 });
// The Chrome started here is the only one this tool may stop: every process of it carries its own profile folder.
const killChrome = () => {
  try { execSync("pkill -f -- " + JSON.stringify(chrome.profileDir), { stdio: "ignore" }); } catch { /* none left */ }
};
process.on("exit", killChrome);
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sig, () => {
    console.error("[" + sig + "] stopping the browser this run started");
    killChrome();
    try { rmSync(chrome.profileDir, { recursive: true, force: true }); } catch { /* a temp dir */ }
    process.exit(130);
  });
}

const consoleLog = [];
const exceptions = [];
const missing = [];
const failed = []; // things the run could not do, each a line for the exit report
let code = 1;
let targetId = null;
let send = null;
try {
  send = await connect(chrome.wsUrl);
  send.on("Runtime.consoleAPICalled", (p) => consoleLog.push("console." + p.type + ": " + p.args.map((a) => a.value ?? a.description).join(" ")));
  send.on("Runtime.exceptionThrown", (p) => {
    const text = p.exceptionDetails.exception?.description ?? p.exceptionDetails.text;
    exceptions.push(text);
    consoleLog.push("EXC: " + text);
  });
  ({ targetId } = await send("Target.createTarget", { url: "about:blank" }));
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  await S("Page.enable");
  await S("Runtime.enable");
  // The picture is the page at exactly 1280x720 (the headless window is shorter than its flags say).
  await S("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  const ev = async (expression) => {
    const r = await within(S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }), 30000, null);
    if (r === null) throw new Error("page: no answer in 30 s to " + expression.slice(0, 60));
    if (r.exceptionDetails) throw new Error("page: " + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text));
    return r.result.value;
  };
  const MID = { x: 640, y: 360 };
  const text = () => ev("document.body.innerText.slice(0,500)").catch(() => "");

  // The title, a new game, the "click to start" screen, the click: as drive.mjs gets a game going.
  await S("Page.navigate", { url: BASE + "?run=" + SEED + "&tier=" + TIER });
  const NEWGAME = /new game|neues spiel|play/i;
  const STARTWORDS = /click to start|click to play|tap to start|zum starten klicken/i;
  for (let i = 0; i < 60 && !NEWGAME.test(await text()); i++) await sleep(500);
  await sleep(1500);
  for (let i = 0; i < 20; i++) {
    if (await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>${NEWGAME}.test(b.textContent));b?.click();return !!b})()`)) break;
    await sleep(1000);
  }
  for (let i = 0; i < 30; i++) {
    await sleep(1500);
    if (STARTWORDS.test(await text()) && i > 1) break;
  }
  // The start button is clicked where the page has it (the middle if it cannot be found), until the start words are gone.
  for (let i = 0; i < 10; i++) {
    const at = await ev(`(()=>{const e=[...document.querySelectorAll('button,div,span')].filter(e=>/click to start|click to play|tap to start|zum starten klicken/i.test(e.textContent)&&e.children.length===0)[0];if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    if (at === null && i > 0) break;
    await S("Input.dispatchMouseEvent", { type: "mouseMoved", ...(at ?? MID) });
    for (const type of ["mousePressed", "mouseReleased"]) await S("Input.dispatchMouseEvent", { type, ...(at ?? MID), button: "left", clickCount: 1 });
    await sleep(1500);
  }
  let handle = false;
  for (let i = 0; i < 60 && !handle; i++) {
    handle = await ev("!!(globalThis.__redHunt&&globalThis.__redHunt.run&&globalThis.__redHunt.views)").catch(() => false);
    if (!handle) await sleep(500);
  }
  if (!handle) throw new Error("no development handle (is this the dev server's page?)");
  await sleep(2500);
  const seed = await ev("globalThis.__redHunt.run.world.seed");
  say("seed", seed, "tier", TIER, "(page url ?tier=" + TIER + ")");

  if (HOUR !== null) {
    await ev(`globalThis.__redHunt.setHour(${HOUR})`);
    await sleep(2000);
  }
  const allViews = await ev("JSON.stringify(globalThis.__redHunt.views())").then(JSON.parse);
  const unknown = (ONLY ?? []).filter((n) => !["sexton-near", "hunt-start", "hunt-8s"].includes(n) && !allViews.some((v) => v.name === n));
  if (unknown.length > 0) throw new Error("--only names no view: " + unknown.join(", "));
  const views = ONLY === null ? allViews : allViews.filter((v) => ONLY.includes(v.name));
  // Every picture this run could write must be one stills.py clears, measures and pairs: a name it does not list fails the run before any picture.
  const unlisted = [...allViews.map((v) => v.name), "hunt-start", "hunt-8s", "sexton-near"].filter((n) => !NAMES.includes(n));
  if (unlisted.length > 0) throw new Error("not in the list of tools/redhunt/stills.py (NAMES): " + unlisted.join(", "));
  const place = (v) => ev(`globalThis.__redHunt.place(${v.x},${v.z},${v.yaw})`);
  const reading = () => ev("(()=>{const h=globalThis.__redHunt;return {x:h.x,z:h.z,yaw:h.yaw}})()");
  // Stood by the handle, then a few frames for the camera, the sky and the ground's streaming to catch up. Returns the page's own reading
  // after the last try, and whether it is within half a metre of the view.
  const stand = async (v) => {
    await place(v);
    await sleep(3000);
    let at = await reading();
    if (Math.hypot(at.x - v.x, at.z - v.z) > 0.5) {
      await place(v);
      await sleep(2000);
      at = await reading();
    }
    return { at, ok: Math.hypot(at.x - v.x, at.z - v.z) <= 0.5 };
  };
  const shot = async (name) => {
    const r = await S("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(OUT, name + ".png"), Buffer.from(r.data, "base64"));
  };
  for (const v of views) {
    const { at, ok } = await stand(v);
    if (!ok) {
      failed.push(v.name + " not taken: the walker is at " + at.x.toFixed(1) + "," + at.z.toFixed(1) + ", not within 0.5 m of " + v.x.toFixed(1) + "," + v.z.toFixed(1));
      say(failed[failed.length - 1]);
      continue;
    }
    await shot(v.name);
    say("took", v.name, "at", v.x.toFixed(1), v.z.toFixed(1), "yaw", v.yaw.toFixed(2), "(page reading", at.x.toFixed(1), at.z.toFixed(1), "yaw", at.yaw.toFixed(2) + ")");
  }
  if (HUNT) {
    let hunt8 = true;
    const mid = allViews.find((v) => v.name === "path-mid");
    const first = await stand(mid);
    if (!first.ok) failed.push("hunt: the walker is not at path-mid (" + first.at.x.toFixed(1) + "," + first.at.z.toFixed(1) + ")");
    const tolled = Date.now();
    await ev("globalThis.__redHunt.toll(1)");
    let out = false;
    for (let i = 0; i < 60 && !out; i++) {
      await sleep(500);
      out = await ev("globalThis.__redHunt.run.crowd.length>0").catch(() => false);
    }
    say("hunt out", out);
    await place(mid);
    await sleep(500);
    // With `--only`, the hunt's pictures are taken only if they are named (`sexton-near` is the hunt's own, never a view of the world).
    const wants = (name) => ONLY === null || ONLY.includes(name);
    if (wants("hunt-start")) await shot("hunt-start");
    if (wants("sexton-near")) {
      // The walker stands 4 m from the first risen Sexton, facing it (`nearSexton`, the handle's), a moment after, and the picture is taken at once: the Sexton walks.
      let near = null;
      for (let i = 0; i < 80 && near === null; i++) {
        near = await ev(`JSON.stringify(globalThis.__redHunt.nearSexton(${NEAR}))`).then(JSON.parse).catch(() => null);
        if (near === null) await sleep(250);
      }
      if (near === null) {
        failed.push("sexton-near not taken: no Sexton came up in 20 s");
        say(failed[failed.length - 1]);
      } else {
        await place(near);
        await sleep(450);
        await shot("sexton-near");
        say("took sexton-near at", near.x.toFixed(1), near.z.toFixed(1), "yaw", near.yaw.toFixed(2));
      }
    }
    if (!wants("hunt-8s")) hunt8 = false;
    // Eight seconds on: a walker standing still in the open is usually caught by then, and a catch is black. A picture is taken only if the walker is
    // still walking at 8 s (a way to keep it alive is a later task); otherwise `hunt-8s` is not written and the run fails.
    let caughtAt = null;
    for (let i = 0; i < 16 && hunt8 && caughtAt === null; i++) {
      await sleep(500);
      if ((await ev("globalThis.__redHunt.run.phase")) === "caught") caughtAt = (Date.now() - tolled) / 1000;
    }
    if (!hunt8) {
      // not asked for
    } else if (caughtAt !== null) {
      const line = "hunt-8s not taken: caught at " + caughtAt.toFixed(1) + " s";
      failed.push(line);
      say(line);
    } else {
      await shot("hunt-8s");
      say("hunt-8s state", await ev("(()=>{const r=globalThis.__redHunt.run;return JSON.stringify({phase:r.phase,crowd:r.crowd.length})})()"));
    }
  }
  for (const name of [...views.map((v) => v.name), ...(HUNT && (ONLY === null || ONLY.includes("hunt-start")) ? ["hunt-start"] : []), ...(HUNT && (ONLY === null || ONLY.includes("sexton-near")) ? ["sexton-near"] : [])]) {
    if (failed.some((f) => f.startsWith(name + " "))) continue;
    try { readFileSync(join(OUT, name + ".png")); } catch { missing.push(name); }
  }
} catch (error) {
  exceptions.push("tool: " + (error?.stack ?? error));
} finally {
  if (send !== null && targetId !== null) await send("Target.closeTarget", { targetId }).catch(() => undefined);
  await chrome.close().catch(() => undefined);
  killChrome();
  writeFileSync(join(OUT, "console.txt"), consoleLog.join("\n") + "\n" + exceptions.join("\n") + "\n");
}

let dark = [];
{
  // The pictures that were taken are measured and paired even when another failed (the exit code says so).
  const py = spawnSync("python3", ["-I", ROOT + "tools/redhunt/stills.py", resolve(OUT), LIVE], { stdio: "inherit" });
  if (py.status === 0) {
    const stats = JSON.parse(readFileSync(join(OUT, "stats.json"), "utf8"));
    dark = Object.entries(stats).filter(([, s]) => s.luma < 3).map(([n]) => n);
    for (const [n, s] of Object.entries(stats)) say(n.padEnd(11), "luma", s.luma, "rgb", s.r, s.g, s.b);
  } else exceptions.push("stills.py exited " + py.status);
}
if (failed.length) console.error("failed:\n" + failed.join("\n"));
if (missing.length) console.error("not taken: " + missing.join(", "));
if (exceptions.length) console.error("exceptions:\n" + exceptions.join("\n"));
if (dark.length) console.error("black pictures: " + dark.join(", "));
code = missing.length === 0 && exceptions.length === 0 && failed.length === 0 && dark.length === 0 ? 0 : 1;
process.exit(code);
