import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { SPRINT_SPEED, WALK_SPEED } from "@csarkosh/engine/sim/constants";
import { dockFor } from "../../src/game/coldOpen/dock.js";
import {
  FLAT_KINDS, FLAT_LEAST, FLAT_LENS_MOST, PLAIN_SHARE, ROUTE_STRETCH, SIGHT_OUT, SIGHT_REACH, ZOOM, chooseFrom, flatCandidates, homeFor, pickFlat, zoomLens,
  type FlatCandidate, type HomeCandidate,
} from "../../src/game/coldOpen/home.js";
import { eaveOf, sightBlocked, townSkyline } from "../../src/game/coldOpen/skyline.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor, snapTo } from "../../src/game/map/mapRoute.js";
import { walkGround } from "../../src/sim/car/start.js";
import { footGround } from "../../src/sim/footGround.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { stepGround } from "../../src/sim/town/steps/field.js";
import { buildingLevels, wallsOf } from "../../src/sim/town/steps/levels.js";
import { VISITS } from "../../src/game/coldOpen/visits.js";
import { ALL_SEEDS } from "../inside/seeds.js";

/**
 * The flat rule, now the third of home's rules (`homeDock.test.ts` has the two before it: the corridor straight inland from the dock, which
 * chooses home in every world the tests name). Of the apartment buildings, boarding houses and hotels (not the places every town has) that
 * qualify (the building in plain sight from the dock's start, its root or the street beside the root, within `SIGHT_REACH` of the root, with
 * an honest way along the streets from the start, and far enough off that the opening's zoom on it is a push in), the nearest at least
 * `FLAT_LEAST` (150 m) from the root; where none stands that far, the farthest. Checked on the flats as weighed (`flatCandidates`) over the
 * worlds the tests name (`ALL_SEEDS`: the four game seeds and 1 to 24), and on made candidates.
 */

/** The dock's start and root, the eyes the sight test looks from (those, and the street's middle beside the root), and the town's skyline. */
function eyesOf(seed: number) {
  const dock = dockFor(seed);
  const foot = footGround(seed);
  const g = graphFor(mapDataFor(seed));
  const mid = snapTo(g, "foot", dock.root.x, dock.root.z);
  const eyes = [dock, dock.root, ...(mid === null ? [] : [mid])].map((e) => ({ x: e.x, y: foot.heightAt(e.x, e.z) + 1.6, z: e.z }));
  return { dock, eyes, g, sky: townSkyline(seed, walkGround(seed)) };
}

/** Whether a building is in plain sight from the eyes, checked here point by point: half or more of the points over a wall turned to an eye, `SIGHT_OUT` out of it, between its floor and its eave, are clear. */
function plainlySeen(seed: number, id: number): boolean {
  const { eyes, sky } = eyesOf(seed);
  const g = stepGround(seed);
  const b = g.plan.buildings[id]!;
  const lv = buildingLevels(g, b);
  const eave = eaveOf(b, siteFor(seed).anchor, walkGround(seed));
  for (const w of wallsOf(lv)) {
    const mx = w.ax + w.tx * (w.length / 2);
    const mz = w.az + w.tz * (w.length / 2);
    const facing = eyes.filter((e) => (e.x - mx) * w.nx + (e.z - mz) * w.nz > 0);
    if (facing.length === 0) continue;
    let n = 0;
    let clear = 0;
    for (const s of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      for (const h of [0.25, 0.5, 0.75, 0.95]) {
        n++;
        const x = w.ax + w.tx * w.length * s + w.nx * SIGHT_OUT;
        const z = w.az + w.tz * w.length * s + w.nz * SIGHT_OUT;
        const y = lv.floorY + (eave - lv.floorY) * h;
        if (facing.some((e) => !sightBlocked(sky, e.x, e.y, e.z, x, y, z))) clear++;
      }
    }
    if (clear >= PLAIN_SHARE * n) return true;
  }
  return false;
}

/** The places every town has: none of them is home. */
function placeIds(seed: number): number[] {
  const p = planFor(seed).places;
  return [p.office.building, p.lodging.building, p.bar.building, p.cafe.building, p.restaurant.building];
}

describe("the flats as weighed from the dock", () => {
  it("are all open flats with a front, none of them a place every town has, in plain sight where they say so, and the nearest at least 150 m off (else the farthest) that qualifies is the one `pickFlat` takes", () => {
    for (const seed of ALL_SEEDS) {
      const flats = flatCandidates(seed)!;
      expect(flats, `seed ${seed}`).not.toBeNull();
      const { dock } = eyesOf(seed);
      for (const f of flats) {
        const b = planFor(seed).buildings[f.building]!;
        expect(FLAT_KINDS, `seed ${seed}`).toContain(b.kind);
        expect(b.state, `seed ${seed}`).toBe("open");
        expect(placeIds(seed), `seed ${seed}`).not.toContain(b.id);
        // Measured from the dock's root, with the zoom's lens from its start.
        expect(f.straight, `seed ${seed}, #${f.building}`).toBeCloseTo(Math.hypot(f.door.x - dock.root.x, f.door.z - dock.root.z), 6);
        expect(f.seen, `seed ${seed}, #${f.building}`).toBe(plainlySeen(seed, f.building));
      }
      const ok = flats.map((f, i) => ({ f, i })).filter(({ f }) => f.seen && f.straight <= SIGHT_REACH && f.length <= ROUTE_STRETCH * f.straight && f.lens <= FLAT_LENS_MOST);
      const band = ok.filter(({ f }) => f.straight >= FLAT_LEAST);
      const pick = pickFlat(flats);
      if (ok.length === 0) {
        expect(pick, `seed ${seed}`).toBe(-1);
        continue;
      }
      const mine = flats[pick]!;
      if (band.length > 0) {
        expect(mine.straight, `seed ${seed}`).toBeGreaterThanOrEqual(FLAT_LEAST);
        for (const { f } of band) expect(f.straight, `seed ${seed}: #${f.building} is nearer`).toBeGreaterThanOrEqual(mine.straight);
      } else {
        for (const { f } of ok) expect(f.straight, `seed ${seed}: #${f.building} is farther`).toBeLessThanOrEqual(mine.straight);
      }
    }
  }, timeLimit(900_000));

  it("each stand at a street door on their front, out of its wall, inside its ends", () => {
    for (const seed of ALL_SEEDS) {
      for (const f of flatCandidates(seed)!) {
        const g = stepGround(seed);
        const b = g.plan.buildings[f.building]!;
        const lv = buildingLevels(g, b);
        const w = wallsOf(lv)[lv.frontAt]!;
        const s = (f.door.x - w.ax) * w.tx + (f.door.z - w.az) * w.tz;
        const o = (f.door.x - w.ax) * w.nx + (f.door.z - w.az) * w.nz;
        expect(s, `seed ${seed}, #${f.building}`).toBeGreaterThan(0);
        expect(s, `seed ${seed}, #${f.building}`).toBeLessThan(w.length);
        expect(o, `seed ${seed}, #${f.building}`).toBeGreaterThan(0);
        expect(o, `seed ${seed}, #${f.building}`).toBeLessThan(3.5);
      }
    }
  }, timeLimit(900_000));

  it("are zoomed on from the dock's start: the lens frames the building's middle at its distance, never wider than the game's own nor narrower than the zoom's", () => {
    for (const seed of ALL_SEEDS) {
      const { dock } = eyesOf(seed);
      for (const f of flatCandidates(seed)!) {
        expect(f.lens, `seed ${seed}, #${f.building}`).toBeCloseTo(zoomLens(dock, f.aim), 12);
        expect(f.lens, `seed ${seed}, #${f.building}`).toBeGreaterThanOrEqual(ZOOM.lens);
        expect(f.lens, `seed ${seed}, #${f.building}`).toBeLessThanOrEqual(GAME_FOV);
      }
    }
  }, timeLimit(900_000));

  it("keep home's walk long: home's way from the dock is no sooner walked than the first visit comes, at a walk and at a sprint", () => {
    for (const seed of ALL_SEEDS) {
      const home = homeFor(seed)!;
      expect(home.route.length / WALK_SPEED, `seed ${seed}`).toBeGreaterThan(VISITS[0]!.at);
      expect(home.route.length / SPRINT_SPEED, `seed ${seed}`).toBeGreaterThan(VISITS[0]!.at);
    }
  }, timeLimit(600_000));
});

describe("the flat's choice, on made candidates", () => {
  const flat = (o: Partial<FlatCandidate>): FlatCandidate => ({ straight: 120, length: 140, seen: true, lens: ZOOM.lens, ...o });
  const house = (o: Partial<HomeCandidate>): HomeCandidate => ({ straight: 200, length: 230, seen: true, ...o });

  it("chooses the nearest that qualifies at least 150 m off: in sight, within the reach, an honest way, a push in; ties to the shorter way, then the first", () => {
    expect(pickFlat([flat({ straight: 200 }), flat({ straight: 90 }), flat({ straight: 160 })])).toBe(2);
    expect(pickFlat([flat({ straight: 90 }), flat({ straight: FLAT_LEAST }), flat({ straight: 151 })])).toBe(1);
    // Hidden; beyond the reach; the long way about; too near for a push in: none of them.
    expect(pickFlat([flat({ straight: 160, seen: false }), flat({ straight: 270, length: 280 }), flat({ straight: 170, length: 170 * ROUTE_STRETCH + 1 }), flat({ straight: 30, length: 40, lens: FLAT_LENS_MOST + 0.01 }), flat({ straight: 200 })])).toBe(4);
    expect(pickFlat([flat({ straight: 180, length: 200 }), flat({ straight: 180, length: 190 }), flat({ straight: 180, length: 190 })])).toBe(1);
    expect(pickFlat([])).toBe(-1);
  });

  it("where none qualifies at 150 m or more, chooses the farthest that qualifies nearer; ties to the shorter way, then the first", () => {
    expect(pickFlat([flat({ straight: 90 }), flat({ straight: 140 }), flat({ straight: 60 })])).toBe(1);
    // One in the band that does not qualify (hidden, the long way about, beyond the reach) does not count.
    expect(pickFlat([flat({ straight: 90 }), flat({ straight: 200, seen: false }), flat({ straight: 180, length: 180 * ROUTE_STRETCH + 1 }), flat({ straight: 270, length: 280 }), flat({ straight: 120 })])).toBe(4);
    expect(pickFlat([flat({ straight: 120, length: 140 }), flat({ straight: 120, length: 130 }), flat({ straight: 120, length: 130 })])).toBe(1);
  });

  it("falls back to the house rules where no flat qualifies, and chooses the flat over any house where one does", () => {
    const houses = [house({ straight: 300, length: 320 }), house({ straight: 240, length: 260 })];
    const none = [flat({ seen: false }), flat({ straight: 30, length: 40, lens: 0.9 }), flat({ straight: 300, length: 310 })];
    expect(chooseFrom(none, houses)).toEqual({ kind: "house", index: 1, rule: "within" });
    expect(chooseFrom([], houses)).toEqual({ kind: "house", index: 1, rule: "within" });
    expect(chooseFrom([...none, flat({ straight: 110 })], houses)).toEqual({ kind: "flat", index: 3, rule: "flat" });
    expect(chooseFrom([...none, flat({ straight: 110 }), flat({ straight: 190 })], houses)).toEqual({ kind: "flat", index: 4, rule: "flat" });
    expect(chooseFrom(none, [])).toBeNull();
  });
});
