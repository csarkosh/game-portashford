import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { TITLE_SEED } from "../../src/film/titlePath.js";
import { TITLE_WINDOWS } from "../../src/titleLook.js";
import { COLD_WINDOWS } from "../../src/game/coldOpen/coldWindows.js";
import { redWindows, sceneRedFor } from "../../src/game/coldOpen/coldWorld.js";
import { homeFor } from "../../src/game/coldOpen/home.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { flankPoolSites, poolSites } from "../../src/game/town/poolLight.js";
import { hoursShare } from "../../src/game/town/hours.js";
import { AIR_WINDOW_OUT, AIR_WINDOW_RADIUS, redWindowLights, townOpenings } from "../../src/game/town/airWindows.js";
import { DOCK_RED_FAR } from "../../src/game/coldOpen/redLook.js";
import { FORCED_GLOW, keptSteps, type SceneKeep } from "../../src/game/town/townMaterial.js";
import { darkGlow, darkShareAt, onStepOf, redInScene } from "../../src/game/town/windowNight.js";

/** A cold-open town: the first seed near the title's that has a dock start (any: `sceneRedFor` is made for every town). */
function barSeed(): number {
  for (let s = TITLE_SEED; s < TITLE_SEED + 40; s++) if (sceneRedFor(s) !== null) return s;
  throw new Error("no seed with a bar");
}

/** The title's window light with no room light: the lit and never-lit windows alone, before the storefronts (`rooms`) add theirs. */
const TITLE_WINDOWS_ONLY = { ...TITLE_WINDOWS, rooms: 0 };
const PIN_TITLE = 3039;
const PIN_TITLE_WINDOWS_ONLY = 2971;
const PIN_COLD = 643;

describe("a scene's red windows as lights", () => {
  it("lights the title's red windows: lit ones red in the scene and the never-lit ones the share lights", () => {
    const open = townOpenings(TITLE_SEED);
    const lights = redWindowLights(TITLE_SEED, TITLE_WINDOWS_ONLY, null);
    const share = TITLE_WINDOWS.darkWindows ?? 0;
    const lit = open.filter((w) => w.dark !== true && redInScene(w.code, TITLE_WINDOWS)).length;
    const dark = open.filter((w) => w.dark === true && darkGlow(w.code, share) > 0).length;
    expect(lit).toBeGreaterThan(0);
    expect(dark).toBeGreaterThan(0);
    expect(lights.length).toBe(lit + dark);
    for (const l of lights) for (const v of [l.x, l.y, l.z, l.nx, l.ny, l.nz, l.radius, l.r, l.g, l.b, l.strength]) expect(Number.isFinite(v)).toBe(true);
    for (const l of lights) expect(l.radius).toBe(AIR_WINDOW_RADIUS);
    // each is a shaft the size of its window's opening
    for (const l of lights) { expect(l.width).toBeGreaterThan(0.2); expect(l.height).toBeGreaterThan(0.2); expect(l.width).toBeLessThan(6); expect(l.height).toBeLessThan(6); }
    // the colour's largest part is 1
    for (const l of lights) expect(Math.max(l.r, l.g, l.b)).toBeCloseTo(1, 9);
  });

  it("stands each light out of its wall along its facing, a unit vector", () => {
    const open = townOpenings(TITLE_SEED).filter((w) => w.dark !== true && redInScene(w.code, TITLE_WINDOWS));
    const lights = redWindowLights(TITLE_SEED, TITLE_WINDOWS_ONLY, null);
    const lit = lights.filter((l) => l.strength === 1);
    expect(lit.length).toBe(open.length);
    lit.forEach((l, i) => {
      const w = open[i]!;
      expect(Math.hypot(l.nx, l.ny, l.nz)).toBeCloseTo(1, 6);
      expect(l.ny).toBe(0);
      expect(l.x - w.x).toBeCloseTo(l.nx * AIR_WINDOW_OUT, 9);
      expect(l.z - w.z).toBeCloseTo(l.nz * AIR_WINDOW_OUT, 9);
      expect(l.y).toBe(w.y);
      expect(l.width).toBe(w.wide);
      expect(l.height).toBe(w.tall);
    });
  });

  it("under the cold open's keep keeps the lit windows redWindows keeps, and none of home's", () => {
    const seed = barSeed();
    const keep = sceneRedFor(seed)!.keep;
    const home = homeFor(seed)?.building;
    const all = redWindowLights(seed, COLD_WINDOWS, keep);
    const lit = townOpenings(seed).filter((w) => w.dark !== true && redInScene(w.code, { ...COLD_WINDOWS, litSteps: undefined }) && onStepOf(w.code) < keptSteps(Math.hypot(w.x - keep.x, w.z - keep.z), keep.radius, keep.litSteps));
    const without = redWindowLights(seed, COLD_WINDOWS, keep, home);
    const homes = townOpenings(seed).filter((w) => w.building === home && w.dark !== true && redInScene(w.code, { ...COLD_WINDOWS, litSteps: undefined }) && onStepOf(w.code) < keptSteps(Math.hypot(w.x - keep.x, w.z - keep.z), keep.radius, keep.litSteps));
    const homeDark = townOpenings(seed).filter((w) => w.building === home && w.dark === true && darkGlow(w.code, darkShareAt(w.x, w.z, keep.darkOutside, keep)) > 0);
    expect(all.filter((l) => l.strength === 1).length).toBe(lit.length);
    expect(all.length - without.length).toBe(homes.length + homeDark.length);
    // every street window redWindows reports red has a light at it
    const at = (x: number, z: number) => all.some((l) => Math.hypot(l.x - x, l.z - z) < 1e-6);
    const reported = redWindows(seed, { x: keep.x, y: 0, z: keep.z }, { blocked: () => false, groundAt: () => 0 }, DOCK_RED_FAR);
    expect(reported.length).toBeGreaterThan(0);
    for (const p of reported) expect(all.some((l) => Math.hypot(l.x - p.x, l.z - p.z) < 1) || at(p.x, p.z)).toBe(true);
    expect(all.filter((l) => l.strength === FORCED_GLOW).length).toBe(keep.forced.length);
  });

  it("gives a forced place that coincides with a never-lit window one light, the forced one", () => {
    const dark = townOpenings(TITLE_SEED).find((w) => w.dark === true && darkGlow(w.code, 0.99) > 0)!;
    const box = { ox: dark.x, oz: dark.z, tx: -dark.nz, tz: dark.nx, nx: dark.nx, nz: dark.nz, s0: -0.5, s1: 0.5, y0: dark.y - 0.5, y1: dark.y + 0.5, depth: 1, room: false };
    const keep: SceneKeep = { x: dark.x, z: dark.z, radius: 100, litSteps: 30, darkInside: 0.99, darkOutside: 0.99, forced: [box] };
    const lights = redWindowLights(TITLE_SEED, TITLE_WINDOWS, keep);
    const here = lights.filter((l) => Math.hypot(l.x - dark.x, l.z - dark.z) < AIR_WINDOW_OUT + 0.05 && Math.abs(l.y - dark.y) < 0.01);
    expect(here.length).toBe(1);
    expect(here[0]!.strength).toBe(FORCED_GLOW);
  });

  it("gives a lit window inside a window box one light, the forced one", () => {
    const lit = townOpenings(TITLE_SEED).find((w) => w.dark !== true && redInScene(w.code, TITLE_WINDOWS))!;
    const box = { ox: lit.x, oz: lit.z, tx: -lit.nz, tz: lit.nx, nx: lit.nx, nz: lit.nz, s0: -0.5, s1: 0.5, y0: lit.y - 0.5, y1: lit.y + 0.5, depth: 1, room: false };
    const keep: SceneKeep = { x: lit.x, z: lit.z, radius: 1000, litSteps: 30, darkInside: 0, darkOutside: 0, forced: [box] };
    const near = (l: { x: number; y: number; z: number }) => Math.hypot(l.x - lit.x, l.z - lit.z) < AIR_WINDOW_OUT + 0.05 && Math.abs(l.y - lit.y) < 0.01;
    const here = redWindowLights(TITLE_SEED, TITLE_WINDOWS, keep).filter(near);
    expect(here.length).toBe(1);
    expect(here[0]!.strength).toBe(FORCED_GLOW);
  });

  it("keeps a lit window's own light inside a room box, and the room box adds its own", () => {
    const lit = townOpenings(TITLE_SEED).find((w) => w.dark !== true && redInScene(w.code, TITLE_WINDOWS))!;
    const box = { ox: lit.x, oz: lit.z, tx: -lit.nz, tz: lit.nx, nx: lit.nx, nz: lit.nz, s0: -0.5, s1: 0.5, y0: lit.y - 0.5, y1: lit.y + 0.5, depth: 1, room: true };
    const keep: SceneKeep = { x: lit.x, z: lit.z, radius: 1000, litSteps: 30, darkInside: 0, darkOutside: 0, forced: [box] };
    const near = (l: { x: number; y: number; z: number }) => Math.hypot(l.x - lit.x, l.z - lit.z) < AIR_WINDOW_OUT + 0.05 && Math.abs(l.y - lit.y) < 0.01;
    const here = redWindowLights(TITLE_SEED, TITLE_WINDOWS, keep).filter(near);
    expect(here.filter((l) => l.strength === 1).length).toBeGreaterThanOrEqual(1);
    expect(here.filter((l) => l.strength === FORCED_GLOW).length).toBe(1);
  });

  it("returns lights with no bar's keep, and the same array for the same arguments", () => {
    const a = redWindowLights(TITLE_SEED, COLD_WINDOWS, null);
    expect(a.length).toBeGreaterThan(0);
    expect(redWindowLights(TITLE_SEED, COLD_WINDOWS, null)).toBe(a);
    expect(redWindowLights(TITLE_SEED, COLD_WINDOWS, null, 3)).not.toBe(a);
    expect(townOpenings(TITLE_SEED)).toBe(townOpenings(TITLE_SEED));
  });

  describe("open storefronts", () => {
    const hour = TITLE_WINDOWS.lightsHour as number;
    // The films keep their storefronts dark (`shops` 0); the storefronts' lights are told on the same windows with them lit.
    const OPEN = { ...TITLE_WINDOWS, shops: 1 };
    const sites = () => [...poolSites(townGround(TITLE_SEED)), ...flankPoolSites(townGround(TITLE_SEED))];
    const front = (l: { strength: number }) => l.strength === (OPEN.rooms ?? 0) * OPEN.shops;
    // The storefront lights are the ones standing at a pool site's glass; lit windows are strength 1 and dark ones darkGlow's, so tell them by place.
    const at = <L extends { x: number; y: number; z: number }>(lights: L[], p: { x: number; z: number; nx: number; nz: number; floorY: number; windowHeight: number; halfAlong: number }) =>
      lights.filter((l) => Math.abs(l.x - (p.x + p.nx * AIR_WINDOW_OUT)) < 1e-9 && Math.abs(l.z - (p.z + p.nz * AIR_WINDOW_OUT)) < 1e-9 && Math.abs(l.y - (p.floorY + p.windowHeight / 2)) < 1e-9);

    it("gives a film seed one light per unit open at the lights hour, at its front glass", () => {
      const open = sites().filter((p) => hoursShare(p.code, hour) >= 0.5);
      expect(open.length).toBeGreaterThan(0);
      const lights = redWindowLights(TITLE_SEED, OPEN, null);
      for (const p of open) {
        const here = at(lights, p);
        expect(here.length).toBeGreaterThanOrEqual(1);
        expect(here.some(front)).toBe(true);
      }
      const without = redWindowLights(TITLE_SEED, { ...OPEN, rooms: 0 }, null);
      expect(lights.length - without.length).toBe(open.length);
      // a storefront's light is a shaft the size of its glass
      for (const p of open) for (const l of at(lights, p).filter(front)) { expect(l.width).toBe(p.halfAlong * 2); expect(l.height).toBe(p.windowHeight); }
    });

    it("gives a unit closed at the hour none", () => {
      const shut = sites().filter((p) => hoursShare(p.code, hour) < 0.5);
      expect(shut.length).toBeGreaterThan(0);
      const lights = redWindowLights(TITLE_SEED, OPEN, null);
      for (const p of shut) expect(at(lights, p).filter(front).length).toBe(0);
    });

    it("gives the cold open's windows none, and the same count as without rooms", () => {
      expect(COLD_WINDOWS.shops).toBe(0);
      expect(redWindowLights(TITLE_SEED, COLD_WINDOWS, null).length).toBe(redWindowLights(TITLE_SEED, { ...COLD_WINDOWS, rooms: 0 }, null).length);
    });

    it("pins the light count of the title's windows at the title seed", () => {
      // TITLE_SEED is -1611845083 here (not 20261121): the film's own seed, which both films use.
      expect(redWindowLights(TITLE_SEED, TITLE_WINDOWS_ONLY, null).length).toBe(PIN_TITLE_WINDOWS_ONLY);
      expect(redWindowLights(TITLE_SEED, OPEN, null).length).toBe(PIN_TITLE);
      // the films' storefronts are dark, so the title's own lights are its windows'
      expect(redWindowLights(TITLE_SEED, TITLE_WINDOWS, null).length).toBe(PIN_TITLE_WINDOWS_ONLY);
      expect(redWindowLights(TITLE_SEED, COLD_WINDOWS, null).length).toBe(PIN_COLD);
    });
  });
});
