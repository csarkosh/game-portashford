import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { COLD_WINDOWS } from "../../src/game/coldOpen/coldWindows.js";
import { dockFor } from "../../src/game/coldOpen/dock.js";
import { DOCK_RED_FAR, lookedAsAPerson } from "../../src/game/coldOpen/redLook.js";
import { dockEyeY } from "../../src/game/coldOpen/wake.js";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { RED_REACH, redWindows, sceneRedFor, openingFor } from "../../src/game/coldOpen/coldWorld.js";
import { homeFor } from "../../src/game/coldOpen/home.js";
import { buildingGeometry, buildingLitWindows } from "../../src/game/town/buildingGeometry.js";
import { isClear, ledgerAside, noteFace, noteStanding, resetLedger, standClear } from "../../src/game/town/faceLedger.js";
import { isNightCode, nightShare } from "../../src/game/town/hours.js";
import { MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { townOpenings } from "../../src/game/town/airWindows.js";
import { keptSteps } from "../../src/game/town/townMaterial.js";
import { drawnBuildings, townGround } from "../../src/game/town/townGeometry.js";
import { WINDOW_GLOW_MAX, darkGlow, darkRankOf, darkShareAt, onStepOf } from "../../src/game/town/windowNight.js";
import { walkGround } from "../../src/sim/car/start.js";

/**
 * The cold open's red windows near the dock's start (where she wakes) are the town's own: what its model counts red within `RED_REACH` of her stop (where the circle
 * kept whole keeps every lit window red) is what the drawing's geometry lights red there, and her first look turns to one the drawing lights
 * red (or to a place the scene lights red). The drawing's are read off its meshes as the town's material reads them (`townWindowLight.wgsl`): a
 * textured surface whose hours code is a night code and whose glow is above 0 and at most `WINDOW_GLOW_MAX` is a lit window, red where the
 * code is lit at the film's hour and its on-step is under the keep's at its distance (`keptSteps`). Home's own building is washed white, not red.
 */

/** The game's seed, and three worlds where the scene once lit windows red for itself while the flats over the shops about the bar were drawn red. */
const SEEDS = [20261121, 1, 7, 17];
/** How near two corners of one night code must be to be of one window, metres (a window's backing, curtain and blind are drawn as separate polygons). */
const JOIN = 0.35;

/** The windows a mesh draws lit by night: each a set of corners of one night code joined by their triangles and by nearness, with its middle. */
function drawnLit(m: MeshArrays): { x: number; y: number; z: number; code: number }[] {
  const n = m.positions.length / 3;
  const lit: number[] = [];
  const codeOf = (v: number): number => Math.floor((m.surface[v * 12 + 10] as number) + 0.5);
  for (let v = 0; v < n; v++) {
    const layer = Math.floor((m.surface[v * 12] as number) + 0.5);
    const glow = m.surface[v * 12 + 3] as number;
    if (layer >= 0 && isNightCode(codeOf(v)) && glow > 0.001 && glow <= WINDOW_GLOW_MAX) lit.push(v);
  }
  const root = new Map<number, number>(lit.map((v) => [v, v]));
  const find = (v: number): number => {
    let r = v;
    while (root.get(r) !== r) r = root.get(r) as number;
    root.set(v, r);
    return r;
  };
  const join = (a: number, b: number): void => {
    if (root.has(a) && root.has(b) && codeOf(a) === codeOf(b)) root.set(find(a), find(b));
  };
  for (let t = 0; t < m.indices.length; t += 3) {
    join(m.indices[t] as number, m.indices[t + 1] as number);
    join(m.indices[t + 1] as number, m.indices[t + 2] as number);
  }
  const p = (v: number, k: number): number => m.positions[v * 3 + k] as number;
  for (let i = 0; i < lit.length; i++) {
    for (let j = i + 1; j < lit.length; j++) {
      const a = lit[i] as number;
      const b = lit[j] as number;
      if (codeOf(a) === codeOf(b) && Math.hypot(p(a, 0) - p(b, 0), p(a, 1) - p(b, 1), p(a, 2) - p(b, 2)) < JOIN) join(a, b);
    }
  }
  const sets = new Map<number, number[]>();
  for (const v of lit) {
    const r = find(v);
    const list = sets.get(r);
    if (list === undefined) sets.set(r, [v]);
    else list.push(v);
  }
  return [...sets.values()].map((vs) => {
    const xs = vs.map((v) => p(v, 0));
    const ys = vs.map((v) => p(v, 1));
    const zs = vs.map((v) => p(v, 2));
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, code: codeOf(vs[0] as number) };
  });
}

/** The drawing's red windows about her stop (the circle's middle): every building that reaches the circle, drawn as the town draws it, but home's. */
function drawnRed(seed: number): { x: number; y: number; z: number; d: number }[] {
  const hour = COLD_WINDOWS.lightsHour ?? 18;
  const keep = sceneRedFor(seed)!.keep;
  const g = townGround(seed);
  const home = homeFor(seed)?.building ?? -1;
  resetLedger();
  const red: { x: number; y: number; z: number; d: number }[] = [];
  for (const { b, role } of drawnBuildings(g.plan)) {
    if (b.id === home) continue;
    const far = Math.hypot(g.anchor.x + b.centre.x - keep.x, g.anchor.z + b.centre.z - keep.z) - Math.hypot(b.halfAlong, b.halfAcross);
    if (far > keep.radius + 1) continue;
    const out = new MeshBuilder();
    buildingGeometry(g, b, role, () => out, "full");
    for (const w of drawnLit(out.finish())) {
      const d = Math.hypot(w.x - keep.x, w.z - keep.z);
      if (d < keep.radius && nightShare(w.code, hour) >= 0.5 && onStepOf(w.code) < keptSteps(d, keep.radius, keep.litSteps)) red.push({ ...w, d });
    }
  }
  return red;
}

/**
 * Her first look on a seed (the town look of `openingFor`): the red window a person at the dock's start looks at, the pitch of the
 * script's last key (radians, up negative), and her stop. Null where no window is one a person looks at (she then looks inland).
 */
function firstLook(seed: number) {
  const town = directorTown(seed, walkGround(seed));
  const dock = dockFor(seed);
  const eye = dockEyeY(seed, dock);
  const reds = redWindows(seed, { x: dock.x, y: eye, z: dock.z }, town, DOCK_RED_FAR).filter((r) => lookedAsAPerson(dock, eye, r, DOCK_RED_FAR));
  const look = reds.length === 0 ? null : reds.reduce((a, c) => (Math.hypot(a.x - dock.x, a.z - dock.z) <= Math.hypot(c.x - dock.x, c.z - dock.z) ? a : c));
  const pitch = openingFor(seed, false, town).keys.at(-1)!.look.pitch;
  return { look, pitch, stop: { x: dock.x, z: dock.z } };
}

/**
 * Whether the model keeps a window red, read off the plan and not the drawing: a place the scene lights red (`forcedAt`), or a lit opening
 * (the one within 0.6 m of it, its glass `RED_OUT` out of the wall) whose on-step is under the keep's at its distance from the keep's middle.
 * For a window past the circle kept whole, where the drawing is not read.
 */
function modelKeeps(seed: number, w: { x: number; y: number; z: number }): boolean {
  const scene = sceneRedFor(seed)!;
  if (scene.forcedAt.some((p) => Math.hypot(p.x - w.x, p.y - w.y, p.z - w.z) < 1e-9)) return true;
  const keep = scene.keep;
  const open = townOpenings(seed).find((o) => o.dark !== true && Math.hypot(o.x - w.x, o.z - w.z) < 0.6 && Math.abs(o.y - w.y) < 0.6);
  return open !== undefined && onStepOf(open.code) < keptSteps(Math.hypot(open.x - keep.x, open.z - keep.z), keep.radius, keep.litSteps);
}

/** How far from the town look the drawing's buildings are read where the dock's own circle holds too few (metres), and the face-ledger sample's radius. */
const READ_REACH = 200;
const LEDGER_REACH = 60;

describe("the cold open's red windows near the dock", () => {
  it("are the drawing's: as many as its geometry lights within reach of her stop, and her first look turns to one of them", () => {
    const rows: string[] = [];
    let wrong = 0;
    for (const seed of SEEDS) {
      const scene = sceneRedFor(seed)!;
      const red = drawnRed(seed);
      // Within `RED_REACH` the circle keeps every lit window red: the model's count there is the drawing's.
      const drawn = red.filter((w) => w.d <= RED_REACH).length;
      // Her first look: to a window the drawing lights red (its glass 0.4 m out of the wall, the lit cloth behind it), or to a place the scene lights red.
      const { look } = firstLook(seed);
      const forced = look !== null && scene.forcedAt.some((p) => Math.hypot(p.x - look.x, p.y - look.y, p.z - look.z) < 1e-9);
      const lit = look !== null && red.some((w) => Math.hypot(w.x - look.x, w.y - look.y, w.z - look.z) < 1.2);
      rows.push(`seed ${seed}: the model's ${scene.counts.near}, the drawing's ${drawn}; first look ${look === null ? "inland" : forced ? "a place lit red" : lit ? "a drawn red window" : "nothing drawn red"}`);
      // Where no window is one a person looks at (most docks stand away from the town's lit fronts), she looks inland and there is none to find.
      // A window past the circle kept whole is the model's (thinned by its on-step); the drawn count is read inside the circle only.
      const past = look !== null && Math.hypot(look.x - scene.keep.x, look.z - scene.keep.z) > scene.keep.radius && modelKeeps(seed, look);
      if (scene.counts.near !== drawn || (look !== null && !(forced || lit || past))) wrong++;
    }
    expect(wrong, rows.join("; ")).toBe(0);
  }, timeLimit(600_000));

  it("light the never-lit windows the shader draws red as the CPU counts them: every ranked window is a listed dark opening, and the red ones are the share darkGlow gives", () => {
    const seed = 20261121;
    const g = townGround(seed);
    const keep = sceneRedFor(seed)!.keep;
    const share = COLD_WINDOWS.darkWindows ?? 0;
    let listedRed = 0;
    let drawnRed = 0;
    let listed = 0;
    for (const { b, role } of drawnBuildings(g.plan)) {
      const far = Math.hypot(g.anchor.x + b.centre.x - keep.x, g.anchor.z + b.centre.z - keep.z) - Math.hypot(b.halfAlong, b.halfAcross);
      if (far > READ_REACH) continue;
      resetLedger();
      const opens = buildingLitWindows(g, b, role).filter((w) => w.dark === true);
      resetLedger();
      const out = new MeshBuilder();
      buildingGeometry(g, b, role, () => out, "full");
      const m = out.finish();
      // The windows drawn with a rank: each a listed opening (its code the opening's), found by nearness; one window counted once.
      const seen = new Set<number>();
      for (let v = 0; v < m.positions.length / 3; v++) {
        const code = Math.floor((m.surface[v * 12 + 10] as number) + 0.5);
        if (darkRankOf(code) < 0) continue;
        let best = -1;
        let bd = 1e9;
        opens.forEach((o, i) => {
          const d = Math.hypot((m.positions[v * 3] as number) - o.x, (m.positions[v * 3 + 1] as number) - o.y, (m.positions[v * 3 + 2] as number) - o.z);
          if (d < bd) { bd = d; best = i; }
        });
        expect(bd).toBeLessThan(1.6);
        expect(code).toBe((opens[best] as { code: number }).code);
        seen.add(best);
      }
      opens.forEach((o, i) => {
        const glow = darkGlow(o.code, darkShareAt(o.x, o.z, share, keep));
        listed++;
        if (glow > 0) listedRed++;
        if (glow > 0 && seen.has(i)) drawnRed++;
      });
    }
    expect(listed, `listed ${listed}, red ${listedRed}`).toBeGreaterThan(50);
    expect(listedRed).toBeGreaterThan(0);
    // Every never-lit window the CPU counts red is one the drawing carries its rank on, so the shader lights it.
    expect(drawnRed).toBe(listedRed);
  }, timeLimit(600_000));

  it("are looked at as a person looks: on the worlds where a red window is in sight of the dock, her first look lifts at most 0.35 rad, 12 m or more off, to a window drawn red", () => {
    const rows: string[] = [];
    let wrong = 0;
    for (const seed of [8, 11, 21, 1, 12, 13]) {
      const red = drawnRed(seed);
      const { look, pitch, stop } = firstLook(seed);
      const d = look === null ? 0 : Math.hypot(look.x - stop.x, look.z - stop.z);
      // A window the drawing lights red, a place the scene lights red, or one past the circle (read off the model, not the drawing).
      const keep = sceneRedFor(seed)!.keep;
      const past = look !== null && Math.hypot(look.x - keep.x, look.z - keep.z) > keep.radius && modelKeeps(seed, look);
      const lit = look !== null && (past || red.some((w) => Math.hypot(w.x - look.x, w.y - look.y, w.z - look.z) < 1.2) || sceneRedFor(seed)!.forcedAt.some((p) => Math.hypot(p.x - look.x, p.y - look.y, p.z - look.z) < 1e-9));
      rows.push(`seed ${seed}: ${d.toFixed(1)} m, pitch ${pitch.toFixed(2)}${lit ? "" : ", nothing drawn red"}`);
      if (look === null || Math.abs(pitch) > 0.35 + 1e-9 || d < 12 || !lit) wrong++;
    }
    expect(wrong, rows.join("; ")).toBe(0);
  }, timeLimit(600_000));

  it("are read from the walls' plan without changing what is drawn: the face ledger is as it was", () => {
    const seed = 20261121;
    const g = townGround(seed);
    const scene = sceneRedFor(seed)!;
    // About the window her look lands on (the dock's own surroundings are sparse).
    const at = firstLook(seed).look ?? scene.keep;
    const near = drawnBuildings(g.plan).filter(({ b }) => Math.hypot(g.anchor.x + b.centre.x - at.x, g.anchor.z + b.centre.z - at.z) < LEDGER_REACH);
    expect(near.length).toBeGreaterThan(10);
    const drawn = (plan: boolean): number => {
      resetLedger();
      const out = new MeshBuilder();
      for (const { b, role } of near) {
        if (plan) for (const o of near) buildingLitWindows(g, o.b, o.role);
        buildingGeometry(g, b, role, () => out, "full");
      }
      return out.hashFrom(0);
    };
    expect(drawn(true)).toBe(drawn(false));
  }, timeLimit(300_000));

  it("are planned on a ledger of their own: what the pass notes is gone after it, and what was noted before is back", () => {
    resetLedger();
    noteFace(1, 0, 5, 0, 5, 2, 0, 2);
    noteStanding(10, 10, 1);
    ledgerAside(() => {
      expect(isClear(1, 0, 5, 0, 5, 2, 0, 2)).toBe(true);
      expect(standClear(10, 10, 1)).toBe(true);
      noteFace(1, 0, 7, 0, 7, 2, 0, 2);
      noteStanding(20, 20, 1);
    });
    expect(isClear(1, 0, 5, 0, 5, 2, 0, 2)).toBe(false);
    expect(standClear(10, 10, 1)).toBe(false);
    expect(isClear(1, 0, 7, 0, 7, 2, 0, 2)).toBe(true);
    expect(standClear(20, 20, 1)).toBe(true);
    resetLedger();
  });
});
