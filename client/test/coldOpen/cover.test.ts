import "../../src/terrain.js";
import { beforeAll, describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { WalkHome } from "../../src/game/coldOpen/walkHome.js";
import { emptyStage } from "../../src/game/coldOpen/director.js";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { walkGround } from "../../src/sim/car/start.js";
import { along } from "../../src/game/coldOpen/passage.js";
import { standsClear } from "../../src/game/coldOpen/home.js";
import { LAMP_RADIUS } from "../../src/game/town/watchLights.js";
import { towns } from "../../src/ascent/night.js";
import {
  coverClear, crosses, insideCover, NEAREST, reachOf, rectDistance, SHARE, SIZES, SPOT_CLEAR, LOW, TALL, type Cover,
} from "../../src/game/coldOpen/cover.js";
import { constrainCover, setSolids } from "../../src/game/solidBoxes.js";

const piece = (over: Partial<Cover> = {}): Cover => ({ kind: "car", x: 0, z: 0, ux: 1, uz: 0, halfLong: 2, halfWide: 1, height: 1.45, low: false, ground: 0, group: 0, from: 0, to: 4, ...over });

describe("the segment test", () => {
  const c = piece();
  it("is blocked by a segment through the box and clear of one beside it", () => {
    expect(crosses(c, -5, 0, 5, 0)).toBe(true);
    expect(crosses(c, -5, 3, 5, 3)).toBe(false);
    expect(crosses(c, 0, -5, 0, 5)).toBe(true);
    expect(crosses(c, -5, -5, -3, 5)).toBe(false);
  });
  it("counts a touch of a corner or an edge, and stops at the segment's ends", () => {
    expect(crosses(c, 2, 1, 5, 4)).toBe(true);
    expect(crosses(c, 2.01, 1.01, 5, 4)).toBe(false);
    expect(crosses(c, -5, 1, 5, 1)).toBe(true);
    expect(crosses(c, 3, 0, 8, 0)).toBe(false);
  });
  it("treats a zero-length segment as a point", () => {
    expect(crosses(c, 1, 0.5, 1, 0.5)).toBe(true);
    expect(crosses(c, 3, 0, 3, 0)).toBe(false);
  });
  it("follows a turned box", () => {
    const t = piece({ ux: Math.SQRT1_2, uz: Math.SQRT1_2 });
    expect(crosses(t, 2.2, -2.2, 2.2, 2.2)).toBe(false);
    expect(crosses(t, 0, -3, 0, 3)).toBe(true);
  });
});

describe("sight over cover", () => {
  const a = { x: -6, z: 0 }, b = { x: 6, z: 0 };
  it("is blocked by a tall piece standing and crouched", () => {
    expect(coverClear([piece()], a, b, false)).toBe(false);
    expect(coverClear([piece()], a, b, true)).toBe(false);
  });
  it("is blocked by a low piece only when low", () => {
    const low = piece({ kind: "hedge", low: true, height: 1 });
    expect(coverClear([low], a, b, false)).toBe(true);
    expect(coverClear([low], a, b, true)).toBe(false);
  });
});

describe("collision", () => {
  const solid = piece();
  it("pushes a hull out of a piece and takes the velocity into it", () => {
    setSolids([solid]);
    const pos = { x: 0.5, z: 1.3 }, vel = { x: 0, z: -2 };
    constrainCover(pos, vel);
    expect(rectDistance(solid, pos.x, pos.z)).toBeGreaterThanOrEqual(0.4 - 1e-6);
    expect(vel.z).toBeCloseTo(0);
    const inside = { x: 0, z: 0.2 };
    constrainCover(inside, { x: 0, z: 0 });
    expect(rectDistance(solid, inside.x, inside.z)).toBeGreaterThanOrEqual(0.4 - 1e-6);
    setSolids([]);
    const free = { x: 0.5, z: 1.3 };
    constrainCover(free, { x: 0, z: 0 });
    expect(free).toEqual({ x: 0.5, z: 1.3 });
  });
});

type Night = { token: string; layout: number; walk: WalkHome; seed: number };
const nights: Night[] = [];
const build = (index: number, layout: number): Night => {
  const token = towns[index]!, seed = seedFromToken(token);
  const walk = new WalkHome(seed, directorTown(seed, walkGround(seed)), emptyStage(), false, 0);
  walk.planNight(layout);
  return { token, layout, walk, seed };
};

describe("the cover over the 20 nights", () => {
  beforeAll(() => {
    for (let i = 0; i < towns.length; i++) for (const layout of [i, i + 3761 * towns.length]) nights.push(build(i, layout));
  }, timeLimit(600_000));

  it("is the same for the same night and differs between nights", () => {
    const again = build(0, 0), other = build(0, towns.length);
    expect(again.walk.cover).toEqual(nights[0]!.walk.cover);
    expect(other.walk.cover).not.toEqual(nights[0]!.walk.cover);
    expect(nights[0]!.walk.cover).toBe(nights[0]!.walk.cover);
  }, timeLimit(120_000));

  it("keeps every rule on every night, and lists the gaps with numbers", () => {
    const gaps: string[] = [], figures: string[] = [];
    for (const { token, layout, walk, seed } of nights) {
      const label = token + " " + layout;
      const pieces = walk.cover;
      figures.push(label + ": " + pieces.length + " parts, " + new Set(pieces.map(c => c.kind)).size + " kinds; " + walk.grounds.map(g => { const r = reachOf(pieces, g); return "g" + g.index + " " + (r.share * 100).toFixed(1) + "% longest " + r.longest.toFixed(1) + " m"; }).join(", "));
      expect(pieces.length, label).toBeGreaterThan(0);
      expect(new Set(pieces.map(c => c.kind)).size, label + " kinds").toBeGreaterThanOrEqual(5);
      for (const g of walk.grounds) {
        const mine = pieces.filter(c => c.ground === g.index);
        expect(new Set(mine.filter(c => !c.low).map(c => c.kind)).size, label + " tall kinds in ground " + g.index).toBeGreaterThanOrEqual(2);
        expect(mine.some(c => c.low), label + " low in ground " + g.index).toBe(true);
        expect(TALL.length + LOW.length).toBe(9);
        // A car's roof (1.45 m) is under a standing eye: it is low cover, and only the van, dumpster, crates, fence and shelter hide a standing player.
        expect(LOW).toContain("car");
        expect(TALL).not.toContain("car");
        expect(SIZES.car.low).toBe(true);
        for (const c of mine) {
          for (const s of g.spots) expect(rectDistance(c, s.x, s.z), label + " spot").toBeGreaterThanOrEqual(SPOT_CLEAR - 1e-6);
          for (const l of walk.refuges) expect(rectDistance(c, l.x, l.z), label + " lamp").toBeGreaterThanOrEqual(LAMP_RADIUS);
          for (const m of walk.spots) if (m) expect(rectDistance(c, m.x, m.z), label + " memory").toBeGreaterThan(2);
          for (const [i, j] of [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
            const x = c.x + c.ux * c.halfLong * i - c.uz * c.halfWide * j, z = c.z + c.uz * c.halfLong * i + c.ux * c.halfWide * j;
            expect(standsClear(seed, x, z), label + " stands " + c.kind).toBe(true);
          }
          // The road stays walkable down its middle.
          for (let q = c.from - 6; q <= c.to + 6; q += 0.5) {
            const r = along(walk.route, q);
            expect(rectDistance(c, r.x, r.z), label + " " + c.kind + " near the line at " + q).toBeGreaterThanOrEqual(NEAREST - 1e-6);
          }
          expect(insideCover(pieces.filter(o => o !== c && o.group !== c.group), c.x, c.z), label + " overlap").toBe(false);
        }
        const { share, longest } = reachOf(pieces, g);
        expect(share, label + " ground " + g.index + " share").toBeGreaterThanOrEqual(SHARE);
        if (longest > 8) gaps.push(label + " ground " + g.index + ": " + longest.toFixed(1) + " m, " + (share * 100).toFixed(1) + " % near");
      }
    }
    console.log("COVER FIGURES\n" + figures.join("\n"));
    console.log("COVER GAPS over 8 m:", gaps.length ? gaps.join("; ") : "none");
  }, timeLimit(300_000));

  it("refuses the monster a standing place inside a piece and sets the walk's solids", () => {
    const { walk } = nights[0]!;
    const c = walk.cover[0]!;
    expect(insideCover(walk.cover, c.x, c.z, .3)).toBe(true);
    const behind = { x: c.x + c.ux * 0, z: c.z };
    expect(walk.sightClear({ x: behind.x - c.uz * 8, z: behind.z + c.ux * 8 }, { x: behind.x + c.uz * 8, z: behind.z - c.ux * 8 }, true)).toBe(c.low && !c.low);
    const free = { x: c.x + 60, z: c.z + 60 };
    const mid = { x: c.x, z: c.z };
    expect(coverClear(walk.cover, mid, free, false)).toBe(c.low);
  }, timeLimit(120_000));
});
