import { describe, expect, it } from "vitest";
import { samplePath } from "@csarkosh/engine/game/film/cameraPath";
import { FILM_ASPECT, PHONE_APART, PHONE_HEIGHT, PHONE_RED, PHONE_STRIP, frameAt, phoneChosen, phoneKeep, phoneKeepOf, phoneWindows } from "../../src/film/phoneRed.js";
import { DEFAULT_SHOT, FOV, streetPath } from "../../src/film/streetPath.js";
import { TITLE_SEED, TITLE_SHAPE, titlePath } from "../../src/film/titlePath.js";
import { MAX_FORCED } from "../../src/game/town/townMaterial.js";
import { TITLE_WINDOWS } from "../../src/titleLook.js";

describe("the red light a phone held upright sees", () => {
  it("places a point in a view's frame: dead ahead is the middle, to the right is positive, behind is not ahead", () => {
    const view = { x: 0, y: 2, z: 0, yaw: 0, pitch: 0 };
    const mid = frameAt(view, 0.9, FILM_ASPECT, { x: 0, y: 2, z: 10 });
    expect(mid.ahead).toBe(true);
    expect(Math.abs(mid.x)).toBeLessThan(1e-9);
    expect(Math.abs(mid.y)).toBeLessThan(1e-9);
    expect(frameAt(view, 0.9, FILM_ASPECT, { x: 2, y: 2, z: 10 }).x).toBeGreaterThan(0);
    expect(frameAt(view, 0.9, FILM_ASPECT, { x: 0, y: 4, z: 10 }).y).toBeGreaterThan(0);
    expect(frameAt(view, 0.9, FILM_ASPECT, { x: 0, y: 2, z: -10 }).ahead).toBe(false);
    // The frame's right edge is at tan(fov / 2) times the aspect.
    expect(frameAt(view, 0.9, FILM_ASPECT, { x: 10 * Math.tan(0.45) * FILM_ASPECT, y: 2, z: 10 }).x).toBeCloseTo(1, 9);
  });

  it("is chosen by what the films' digests read", () => {
    expect(PHONE_RED).toEqual({ strip: 0.2, height: 0.85, samples: 9, shaft: [2, 4, 6, 9, 12], far: 90, apart: 5, most: MAX_FORCED });
  });

  const films = [
    { name: "the title film", path: titlePath(TITLE_SEED, TITLE_SHAPE), fov: TITLE_SHAPE.fov },
    { name: "the loading shot", path: streetPath(DEFAULT_SHOT, TITLE_SEED), fov: FOV },
  ];
  for (const film of films) {
    it(`lights windows whose shafts cross the strip all through ${film.name}, without moving its camera`, () => {
      const before = JSON.stringify(film.path);
      const list = phoneWindows(TITLE_SEED, film.path, TITLE_WINDOWS, film.fov);
      const chosen = phoneChosen(list);
      expect(chosen.length).toBeGreaterThan(0);
      expect(chosen.length).toBeLessThanOrEqual(MAX_FORCED);
      // The most seen first, and no two close together.
      for (let i = 1; i < list.length; i++) expect(list[i - 1]!.seen).toBeGreaterThanOrEqual(list[i]!.seen);
      for (let i = 0; i < chosen.length; i++) {
        for (let j = 0; j < i; j++) expect(Math.hypot(chosen[i]!.x - chosen[j]!.x, chosen[i]!.y - chosen[j]!.y, chosen[i]!.z - chosen[j]!.z)).toBeGreaterThanOrEqual(PHONE_APART);
      }
      // At the film's start and at its end, some point of each chosen window's shaft stands in the strip.
      const first = film.path.keys[0]!.t;
      const last = film.path.keys[film.path.keys.length - 1]!.t;
      for (const t of [first, last]) {
        const view = samplePath(film.path, t);
        for (const w of chosen) {
          const inStrip = [2, 4, 6, 9, 12].some((d) => {
            const at = frameAt(view, film.fov, FILM_ASPECT, { x: w.x + w.box.nx * d, y: w.y, z: w.z + w.box.nz * d });
            return at.ahead && Math.abs(at.x) <= PHONE_STRIP && Math.abs(at.y) <= PHONE_HEIGHT;
          });
          expect(inStrip).toBe(true);
        }
      }
      // The keep changes nothing else of the scene's light: no circle, and the film's own share of never-lit windows.
      const keep = phoneKeep(TITLE_SEED, film.path, TITLE_WINDOWS, film.fov)!;
      expect(keep.radius).toBe(0);
      expect(keep.darkInside).toBe(TITLE_WINDOWS.darkWindows);
      expect(keep.darkOutside).toBe(TITLE_WINDOWS.darkWindows);
      expect(keep.forced).toEqual(chosen.map((w) => w.box));
      expect(JSON.stringify(film.path)).toBe(before);
      // The same keep each time it is asked for, as the air's lights find theirs by its identity.
      const of = phoneKeepOf(film.path, TITLE_WINDOWS, film.fov);
      expect(of(TITLE_SEED)).toBe(of(TITLE_SEED));
    });
  }
});
