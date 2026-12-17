import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { dockFor } from "../../src/game/coldOpen/dock.js";
import { HALO, ROUTE_STRETCH, SIGHT_REACH, homeFor } from "../../src/game/coldOpen/home.js";
import { sightBlocked, townSkyline } from "../../src/game/coldOpen/skyline.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { graphFor, routeLengths, snapTo } from "../../src/game/map/mapRoute.js";
import { walkGround } from "../../src/sim/car/start.js";
import { footGround } from "../../src/sim/footGround.js";

/**
 * Whether home is in sight from the dock, counted over the first 24 world seeds (a Play draws a new town each time). Home is the furthest
 * dwelling straight inland from the dock (`homeDock.test.ts`), seen or not: the sight tests are the fallback rules'. What is held here is
 * that `Home.seen` says what the skyline says from the dock's start, its root and the street beside the root, for a house by its light and
 * for a flat by its building (`homeFlat.test.ts` checks that point by point), and that a light the rule says is in sight has an honest way;
 * `HOME_SIGHT_TABLE=1` prints each town's line (the rule that chose it, in sight or not, how far in a straight line and along the streets,
 * where the light stands). The skyline's test knows the buildings only, not the trees, the ground or the fog.
 */

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);

describe("home's light from the dock", () => {
  it(`has a \`seen\` that is the skyline's word from the dock, and a way no longer than ${ROUTE_STRETCH} times the straight line where the rule needs it in sight`, () => {
    const lines: string[] = [];
    let inSight = 0;
    let within = 0;
    for (const seed of SEEDS) {
      const home = homeFor(seed);
      if (home === null) {
        lines.push(`| ${seed} | no home | | | | |`);
        continue;
      }
      const ground = walkGround(seed);
      // The eye stands on what the player stands on (a step at the bar's door); the skyline's buildings on the walk's ground.
      const foot = footGround(seed);
      const sky = townSkyline(seed, ground);
      const g = graphFor(mapDataFor(seed));
      const s = home.start;
      const dock = dockFor(seed);
      // A house checked here by the skyline itself, from the door or the street's middle beside it, to the light or its glow over it; a
      // flat is in sight by its building (`homeFlat.test.ts` checks it point by point).
      const mid = snapTo(g, "foot", dock.root.x, dock.root.z);
      const clear = home.kind === "flat" ? home.seen : [s, dock.root, ...(mid === null ? [] : [mid])].some((e) => [0, HALO].some((up) => !sightBlocked(sky, e.x, foot.heightAt(e.x, e.z) + 1.6, e.z, home.porch.x, home.porch.y + up, home.porch.z)));
      expect(home.seen, `seed ${seed}`).toBe(clear);
      const straight = Math.hypot(home.porch.x - s.x, home.porch.z - s.z);
      if (clear) inSight++;
      if (clear && straight <= SIGHT_REACH) within++;
      const [along] = routeLengths(g, "foot", s.x, s.z, [home.porch]);
      // The corridor rules take no account of sight; the rules after them take a light in sight only with an honest way to it.
      if (home.rule === "within" || home.rule === "beyond" || home.rule === "flat") expect(clear, `seed ${seed}`).toBe(true);
      if (home.rule === "dock" || home.rule === "dockWide") expect(along!, `seed ${seed}`).toBeLessThanOrEqual(ROUTE_STRETCH * straight);
      lines.push(`| ${seed} | ${home.rule} | ${clear ? "in sight" : "hidden"} | ${Math.round(straight)} m | ${Math.round(along!)} m | ${home.light} of ${home.kind} #${home.building}, ${(home.porch.y - foot.heightAt(home.porch.x, home.porch.z)).toFixed(1)} m up |`);
    }
    if (process.env.HOME_SIGHT_TABLE) {
      console.info(`home in sight from the start within ${SIGHT_REACH} m: ${within} of ${SEEDS.length}; in sight at all: ${inSight}\n| Seed | Rule | Light | Straight | Along the streets | Where |\n|---|---|---|---|---|---|\n${lines.join("\n")}`);
    }
  }, timeLimit(600_000));
});
