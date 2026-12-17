import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { CORRIDOR_DEGREES, dockFor, withinCorridor } from "../../src/game/coldOpen/dock.js";
import {
  DOCK_CORRIDOR, DOCK_CORRIDOR_WIDE, DOCK_HOME_LEAST, FLAT_KINDS, HOME_RULES, ROUTE_STRETCH, dockCandidate, dockCandidates, homeFor, homesPassedOver, pickCorridor, pickDock,
  type DockCandidate, type HomeRule,
} from "../../src/game/coldOpen/home.js";
import { routeLengths } from "../../src/game/map/mapRoute.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { ALL_SEEDS } from "../inside/seeds.js";
import { gridGraph } from "./fixtureTown.js";

/**
 * Home straight up from the dock: she wakes at the end of the pier and home is the furthest dwelling in the corridor inland from it. Over
 * the 26 worlds the tests name (`ALL_SEEDS`), and on a made town.
 */

describe("the corridor rules", () => {
  it("name their numbers and come first", () => {
    expect(HOME_RULES).toEqual(["dock", "dockWide", "flat", "within", "beyond", "hidden"]);
    expect([DOCK_CORRIDOR, DOCK_CORRIDOR_WIDE, DOCK_HOME_LEAST]).toEqual([18, 30, 250]);
    // One number and one list of kinds, shared with the dock.
    expect(DOCK_CORRIDOR).toBe(CORRIDOR_DEGREES);
    expect(FLAT_KINDS).toEqual(["apartment", "boarding house", "hotel"]);
  });

  it("choose a home in every world; where a corridor rule did, its door is in the corridor, far enough, honestly reached, and no qualifying dwelling in it is further", () => {
    const counts: Record<string, number> = {};
    for (const seed of ALL_SEEDS) {
      const home = homeFor(seed);
      expect(home, `seed ${seed}`).not.toBeNull();
      const h = home!;
      counts[h.rule] = (counts[h.rule] ?? 0) + 1;
      const dock = dockFor(seed);
      // The start is the dock's.
      expect(h.start, `seed ${seed}`).toEqual({ x: dock.x, z: dock.z, yaw: dock.yaw });
      expect(h.route.pts[0], `seed ${seed}`).toBeCloseTo(dock.x, 6);
      expect(h.route.pts[1], `seed ${seed}`).toBeCloseTo(dock.z, 6);
      if (h.rule !== "dock" && h.rule !== "dockWide") continue;
      const degrees = h.rule === "dock" ? DOCK_CORRIDOR : DOCK_CORRIDOR_WIDE;
      const straight = Math.hypot(h.porch.x - dock.x, h.porch.z - dock.z);
      expect(withinCorridor(dock.root, dock.inland, h.porch, degrees), `seed ${seed}`).toBe(true);
      expect(straight, `seed ${seed}`).toBeGreaterThanOrEqual(DOCK_HOME_LEAST);
      expect(h.route.length, `seed ${seed}`).toBeLessThanOrEqual(ROUTE_STRETCH * straight);
      // A house or a flat, and none of the places every town has.
      const b = planFor(seed).buildings[h.building]!;
      expect([b.kind === "house" ? "house" : "flat", b.state], `seed ${seed}`).toEqual([h.kind, "open"]);
      const p = planFor(seed).places;
      expect([p.office, p.lodging, p.bar, p.cafe, p.restaurant].map((q) => q.building), `seed ${seed}`).not.toContain(h.building);
      // Nothing that qualifies in the corridor is further, but a dwelling passed over because no way comes to its light (seed 20's first).
      const passed = homesPassedOver(seed);
      for (const c of dockCandidates(seed)!) {
        if (!(h.rule === "dock" ? c.narrow : c.wide) || c.straight < DOCK_HOME_LEAST || c.length > ROUTE_STRETCH * c.straight || passed.includes(c.building)) continue;
        expect(c.straight, `seed ${seed}, #${c.building}`).toBeLessThanOrEqual(straight + 1e-6);
      }
      // The narrow rule did not pass over a qualifying dwelling: where the wide one chose, none qualified in the narrow corridor.
      if (h.rule === "dockWide") expect(pickDock(dockCandidates(seed)!, false), `seed ${seed}`).toBe(-1);
    }
    console.info(`homeDock rule counts over ${ALL_SEEDS.length} seeds: ${JSON.stringify(Object.fromEntries((HOME_RULES as readonly HomeRule[]).map((r) => [r, counts[r] ?? 0])))}`);
  }, timeLimit(900_000));
});

describe("pickDock on a made town", () => {
  // The dock's root at the grid's corner (0, 0), the way inland along +x: a dwelling in the corridor, and a farther one outside it.
  const root = { x: 0, z: 0 };
  const inland = { x: 1, z: 0 };
  const g = gridGraph();
  const weigh = (pts: { x: number; z: number }[]): DockCandidate[] => {
    const lengths = routeLengths(g, "foot", 0, 0, pts);
    return pts.map((p, i) => ({
      length: lengths[i]!,
      straight: Math.hypot(p.x, p.z),
      off: Math.abs(p.z),
      narrow: withinCorridor(root, inland, p, DOCK_CORRIDOR),
      wide: withinCorridor(root, inland, p, DOCK_CORRIDOR_WIDE),
    }));
  };

  it("takes the one in the corridor over a farther one outside it", () => {
    const c = weigh([{ x: 400, z: 40 }, { x: 480, z: 400 }, { x: 160, z: 0 }]);
    expect(c.map((d) => d.narrow)).toEqual([true, false, true]);
    expect(c[1]!.straight).toBeGreaterThan(c[0]!.straight);
    // The far one is outside both corridors; the near one (160 m) is too near; so the one at 400 m wins.
    expect(c[1]!.wide).toBe(false);
    expect(pickDock(c, false)).toBe(0);
    expect(pickDock(c, true)).toBe(0);
  });

  it("falls to the wide corridor where the narrow holds none, and takes the nearer the line of two equally far", () => {
    const wideOnly = weigh([{ x: 400, z: 160 }]);
    expect([wideOnly[0]!.narrow, wideOnly[0]!.wide]).toEqual([false, true]);
    expect(pickDock(wideOnly, false)).toBe(-1);
    expect(pickDock(wideOnly, true)).toBe(0);
    const tie: DockCandidate[] = [
      { length: 400, straight: 400, off: 60, narrow: true, wide: true },
      { length: 400, straight: 400, off: 20, narrow: true, wide: true },
    ];
    expect(pickDock(tie, false)).toBe(1);
  });

  it("passes over a dwelling too near, or reached the long way round", () => {
    const near: DockCandidate = { length: 240, straight: 240, off: 0, narrow: true, wide: true };
    const round: DockCandidate = { length: 700, straight: 400, off: 0, narrow: true, wide: true };
    expect(pickDock([near, round], false)).toBe(-1);
    expect(pickDock([near, { ...round, length: 640 }], false)).toBe(1);
  });
});

describe("a dock measured against dwellings at known angles", () => {
  // A dock whose inland line is no axis: 3/5, 4/5. Its start is 50 m seaward of its root, as a pier's is.
  const inland = { x: 0.6, z: 0.8 };
  const perp = { x: -0.8, z: 0.6 };
  const root = { x: 120, z: -40 };
  const dock = { x: root.x - 50 * inland.x, z: root.z - 50 * inland.z, root, inland };
  /** A door `r` metres from the root, `degrees` off the inland line to the left (negative: to the right). */
  const door = (r: number, degrees: number): { x: number; z: number } => {
    const a = (degrees * Math.PI) / 180;
    return { x: root.x + r * (Math.cos(a) * inland.x + Math.sin(a) * perp.x), z: root.z + r * (Math.cos(a) * inland.z + Math.sin(a) * perp.z) };
  };

  it("says its straight distance from the start, how far off the line it lies, and which corridor holds it", () => {
    const rows: [number, boolean, boolean][] = [[0, true, true], [10, true, true], [-17, true, true], [-24, false, true], [29, false, true], [40, false, false], [-90, false, false]];
    for (const [deg, narrow, wide] of rows) {
      const at = door(300, deg);
      const c = dockCandidate(dock, at, 321);
      expect([c.narrow, c.wide], `${deg} deg`).toEqual([narrow, wide]);
      expect(c.off, `${deg} deg`).toBeCloseTo(Math.abs(300 * Math.sin((deg * Math.PI) / 180)), 6);
      expect(c.straight, `${deg} deg`).toBeCloseTo(Math.hypot(at.x - dock.x, at.z - dock.z), 6);
      expect(c.length).toBe(321);
    }
    // Straight on from the start, 50 m longer than from the root.
    expect(dockCandidate(dock, door(300, 0), 1).straight).toBeCloseTo(350, 6);
  });

  it("takes the wide corridor where the narrow holds nothing that qualifies: rule dockWide, through homeFor's own pick", () => {
    const at = [
      door(150, 10), // in the narrow corridor, but 200 m from the start: too near
      door(320, 24), // between 18 and 30 degrees: qualifies in the wide
      door(600, 40), // beyond 30: in neither
    ].map((p) => dockCandidate(dock, p, Math.hypot(p.x - dock.x, p.z - dock.z)));
    expect(at.map((c) => c.narrow)).toEqual([true, false, false]);
    expect(at.map((c) => c.wide)).toEqual([true, true, false]);
    expect(pickDock(at, false)).toBe(-1);
    expect(pickCorridor(at)).toEqual({ index: 1, rule: "dockWide" });
    // With a dwelling in the narrow corridor far enough, the narrow rule takes it over a farther one in the wide.
    const near = dockCandidate(dock, door(300, -8), 310);
    const far = dockCandidate(dock, door(500, 27), 520);
    expect(pickCorridor([far, near])).toEqual({ index: 1, rule: "dock" });
    expect(pickCorridor([at[2]!])).toBeNull();
  });
});
