import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { SEA_LEVEL } from "@csarkosh/engine/sim/olympic";
import { DOCK_END_IN, DOCK_ROOT_REACH, TOWN_CLEAR, apronDockIn, dockFor, floatDockIn, onDock, pierDockIn, withinCorridor, type DockWorld } from "../../src/game/coldOpen/dock.js";
import { baseGround, deckTopAt } from "../../src/sim/town/decks.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import type { Deck } from "../../src/sim/town/types.js";
import { ALL_SEEDS } from "../inside/seeds.js";

/** The dock the cold open starts on, over the 26 worlds the tests name. */
describe("the dock", () => {
  it("starts on walkable deck with open water ahead", () => {
    for (const seed of ALL_SEEDS) {
      const d = dockFor(seed);
      if (d.kind === "bar") continue;
      expect(deckTopAt(seed, d.x, d.z), `seed ${seed} start on a deck`).not.toBeNull();
      const ax = d.x + Math.sin(d.yaw) * (DOCK_END_IN + 0.05);
      const az = d.z + Math.cos(d.yaw) * (DOCK_END_IN + 0.05);
      expect(deckTopAt(seed, ax, az), `seed ${seed} ahead off the deck`).toBeNull();
      expect(baseGround(seed).heightAt(ax, az), `seed ${seed} ahead over water`).toBeLessThan(SEA_LEVEL);
    }
  });

  it("is a pier wherever an open pier deck stands, never a ruin's", () => {
    for (const seed of ALL_SEEDS) {
      const plan = planFor(seed);
      const open = plan.decks.filter((k) => k.kind === "pier" && k.building !== null && plan.buildings[k.building]!.state !== "ruin");
      const d = dockFor(seed);
      if (open.length > 0) expect(d.kind, `seed ${seed}`).toBe("pier");
      if (d.kind === "pier") {
        const b = plan.buildings[plan.decks[d.deck!]!.building!]!;
        expect(b.kind).toBe("pier");
        expect(b.state).not.toBe("ruin");
      }
    }
  });

  it("is on the dock at its start, and not 20 m inland of the root", () => {
    for (const seed of ALL_SEEDS) {
      const d = dockFor(seed);
      if (d.kind === "bar") continue;
      expect(onDock(d, d.x, d.z), `seed ${seed}`).toBe(true);
      expect(onDock(d, d.root.x + d.inland.x * 20, d.root.z + d.inland.z * 20), `seed ${seed}`).toBe(false);
      expect(Math.hypot(d.inland.x, d.inland.z)).toBeCloseTo(1, 6);
    }
  });

  it("stands on the chosen pier's deck and on no other (not a shed's platform), with DOCK_END_IN of deck behind", () => {
    for (const seed of ALL_SEEDS) {
      const d = dockFor(seed);
      if (d.kind === "bar") continue;
      const p = planFor(seed);
      const { anchor } = siteFor(seed);
      const over = (x: number, z: number): number[] =>
        p.decks.filter((k) => Math.abs((x - anchor.x - k.centre.x) * k.axis.x + (z - anchor.z - k.centre.z) * k.axis.z) <= k.halfAlong && Math.abs((x - anchor.x - k.centre.x) * k.axis.z - (z - anchor.z - k.centre.z) * k.axis.x) <= k.halfAcross).map((k) => k.id);
      expect(over(d.x, d.z), `seed ${seed} start is over the chosen deck only`).toEqual([d.deck]);
      if (d.kind === "pier") expect(p.decks[d.deck!]!.kind).toBe("pier");
      const bx = d.x - Math.sin(d.yaw) * (DOCK_END_IN + 0.05);
      const bz = d.z - Math.cos(d.yaw) * (DOCK_END_IN + 0.05);
      expect(deckTopAt(seed, bx, bz), `seed ${seed}`).not.toBeNull();
    }
  });

  it("caches per seed", () => {
    expect(dockFor(ALL_SEEDS[0]!)).toBe(dockFor(ALL_SEEDS[0]!));
  });

  it("withinCorridor measures the angle from the inland line", () => {
    const root = { x: 0, z: 0 };
    const inland = { x: 0, z: 1 };
    expect(withinCorridor(root, inland, { x: 0, z: 100 }, 18)).toBe(true);
    expect(withinCorridor(root, inland, { x: 30, z: 100 }, 18)).toBe(true);
    expect(withinCorridor(root, inland, { x: 40, z: 100 }, 18)).toBe(false);
    expect(withinCorridor(root, inland, { x: 0, z: -100 }, 18)).toBe(false);
    expect(DOCK_ROOT_REACH).toBe(6);
  });
});

/** Small worlds for the fallbacks no test seed reaches. Ids are the decks' indexes. */
function deck(id: number, kind: Deck["kind"], cx: number, cz: number, ax: number, az: number, halfAlong: number, halfAcross: number): Deck {
  return { id, kind, centre: { x: cx, z: cz }, axis: { x: ax, z: az }, halfAlong, halfAcross, top: 2, topEnd: 2, building: null };
}
function world(decks: Deck[], height: (x: number, z: number) => number, town = { x: 0, z: 0 }, buildings: DockWorld["buildings"] = []): DockWorld {
  return { decks, anchor: { x: 0, z: 0 }, height, town, ruins: new Set(), buildings };
}

describe("a pier run to a shed", () => {
  // The working waterfront's way: a pier 6 m wide from the shore (z under 2 is land) out along +z to `len`, an ice house 10 m wide and 14 m long
  // on its platform beyond it, the sea all round.
  const shedded = (len: number): DockWorld => {
    const pier = { ...deck(0, "pier", 0, len / 2, 0, 1, len / 2, 3), building: 5 };
    const platform = { ...deck(1, "shed", 0, len + 7, 0, 1, 8, 6), building: 6 };
    return world([pier, platform], (_x, z) => (z > 2 ? -5 : 5), { x: 0, z: 0 }, [{ cx: 0, cz: len + 7, ux: 0, uz: 1, hu: 7, hv: 5 }]);
  };
  const fromShed = (d: { x: number; z: number }, len: number): number => Math.hypot(Math.max(0, Math.abs(d.x) - 5), Math.max(0, len - d.z));

  it("stands on the pier's side edge clear of the shed (TOWN_CLEAR), facing the water across", () => {
    const d = pierDockIn(shedded(40), [])!;
    expect([d.kind, d.deck]).toEqual(["pier", 0]);
    expect(Math.abs(d.x)).toBeCloseTo(3 - DOCK_END_IN, 6);
    expect(Math.abs(Math.sin(d.yaw))).toBeCloseTo(1, 6);
    expect(fromShed(d, 40)).toBeGreaterThanOrEqual(TOWN_CLEAR);
    // As near the pier's seaward end as that allows: a metre further out is too near the shed, or has it in the frame.
    expect(d.z).toBeGreaterThan(40 - TOWN_CLEAR - 8);
    // The root and the inland line are the pier's end's, so the way home is the pier's.
    expect(d.root.z).toBeCloseTo(0, 6);
    expect(d.inland.z).toBeCloseTo(-1, 6);
  });

  it("still starts on the pier where it is too short to stand clear of the shed (the start before the looks were judged)", () => {
    const d = pierDockIn(shedded(10), [])!;
    expect([d.kind, d.deck]).toEqual(["pier", 0]);
    expect(fromShed(d, 10)).toBeLessThan(TOWN_CLEAR);
  });

  it("takes the pier with a clear place over one without, before the home's corridor", () => {
    const short = { ...deck(0, "pier", 0, 5, 0, 1, 5, 3), building: 5 };
    const platform = { ...deck(1, "shed", 0, 17, 0, 1, 8, 6), building: 6 };
    const open = { ...deck(2, "pier", 200, 20, 0, 1, 20, 3), building: 7 };
    const w = world([short, platform, open], (_x, z) => (z > 2 ? -5 : 5), { x: 0, z: 0 }, [{ cx: 0, cz: 17, ux: 0, uz: 1, hu: 7, hv: 5 }]);
    // A dwelling straight inland of the short pier only.
    const d = pierDockIn(w, [{ x: 0, z: -300 }])!;
    expect(d.deck).toBe(2);
    expect(d.z).toBeCloseTo(40 - DOCK_END_IN, 6);
  });
});

describe("the apron fallback", () => {
  // Sea on the side given by `sea` (-1: z below 0, +1: above), the apron along x (or reversed along -x).
  for (const sea of [-1, 1]) {
    for (const ax of [1, -1]) {
      it(`stands at the water side nearest the downtown (sea ${sea}, axis ${ax})`, () => {
        const w = world([deck(0, "apron", 0, 0, ax, 0, 20, 3)], (_x, z) => (z * sea > 0 ? -5 : 5), { x: 100, z: 0 });
        const d = apronDockIn(w)!;
        expect(d.kind).toBe("apron");
        expect(d.x).toBeCloseTo(18.5, 6);
        expect(d.z).toBeCloseTo(sea * 1.5, 6);
        expect(Math.sin(d.yaw)).toBeCloseTo(0, 6);
        expect(Math.cos(d.yaw)).toBeCloseTo(sea, 6);
        expect(d.root.z).toBeCloseTo(-sea * 3, 6);
        expect(d.inland.z).toBeCloseTo(-sea, 6);
        // The apron is the chosen deck: all of it is the dock, and nothing off it (the root-reach branch is the pier's, below).
        expect(onDock(d, d.x, d.z)).toBe(true);
        expect(onDock(d, d.root.x, d.root.z + sea * 1)).toBe(true);
        expect(onDock(d, d.root.x, d.root.z - sea * 2)).toBe(false);
      });
    }
  }
  it("is null where the apron's both sides are land", () => {
    expect(apronDockIn(world([deck(0, "apron", 0, 0, 1, 0, 20, 3)], () => 5))).toBeNull();
  });
});

describe("onDock's root reach", () => {
  it("counts the quay's apron within DOCK_ROOT_REACH of a pier's root, and the pier itself", () => {
    const pier = { ...deck(1, "pier", 0, 10, 0, 1, 10, 2), building: 5 };
    const w = world([deck(0, "apron", 0, 0, 1, 0, 20, 3), pier], (_x, z) => (z > 12 ? -5 : 5));
    const d = pierDockIn(w, [])!;
    expect(d.kind).toBe("pier");
    expect(d.root.z).toBeCloseTo(0, 6);
    expect(onDock(d, 0, 15)).toBe(true);
    expect(onDock(d, 4, 0)).toBe(true);
    expect(onDock(d, DOCK_ROOT_REACH + 2, 0)).toBe(false);
    expect(onDock(d, 4, 4)).toBe(false);
  });
  it("is false for a DockStart not made by a chooser", () => {
    expect(onDock({ x: 0, z: 0, yaw: 0, root: { x: 0, z: 0 }, inland: { x: 0, z: 1 }, deck: 0, kind: "pier" }, 0, 0)).toBe(false);
  });
});

describe("the float fallback", () => {
  for (const side of [-1, 1]) {
    it(`stands at the float's far end from its gangway (gangway at ${side * 8})`, () => {
      const w = world([deck(0, "float", 0, 0, 1, 0, 5, 2), deck(1, "gangway", side * 8, 0, 1, 0, 3, 1)], () => -5);
      const d = floatDockIn(w)!;
      expect(d.kind).toBe("float");
      expect(d.deck).toBe(0);
      expect(d.x).toBeCloseTo(-side * 3.5, 6);
      expect(Math.sin(d.yaw)).toBeCloseTo(-side, 6);
      expect(d.root.x).toBeCloseTo(side * 5, 6);
      expect(d.inland.x).toBeCloseTo(side, 6);
      expect(onDock(d, d.x, d.z)).toBe(true);
      expect(onDock(d, side * 20, 0)).toBe(false);
    });
  }
  it("is null with no gangway to the float", () => {
    expect(floatDockIn(world([deck(0, "float", 0, 0, 1, 0, 5, 2)], () => -5))).toBeNull();
  });
});
