import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { CLUTTER_BUSH, CLUTTER_DRIFTWOOD, CLUTTER_FERN, CLUTTER_FLOWER, CLUTTER_GRASS, CLUTTER_MEADOW, CLUTTER_ROCK, CLUTTER_SHRUB, clutterInRect, groundCover } from "@csarkosh/engine/sim/clutter";
import { CLUTTER_CLASS_COUNT } from "@csarkosh/engine/sim/clutter";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { COVE_Z, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { shoreStrip } from "@csarkosh/engine/sim/terrain";
import { bearingU } from "../../src/sim/town/bearings.js";
import { CLUTTER_BUILDING_CLEAR, CLUTTER_STREET_CLEAR, STOOP_OUT, WALL_CLEAR, WALL_RAMP, YARD_LIFT, YARD_MASK, YARD_TREE, clearAt, isPaved, standClear, standsInYard, townCover, townFeatureMask, townKeepD, townYardWeight } from "../../src/sim/town/clearing.js";
import { contains, orient } from "../../src/sim/town/geom.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { APRON_BEHIND, APRON_FRONT, APRON_SIDE, pavedGround } from "../../src/sim/town/pavedGround.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { END_BULB_EXTRA, endStripLength } from "../../src/sim/town/endShapes.js";
import { hasPavement } from "../../src/sim/town/junctions.js";
import { cornerPolygon, pavementPolygon } from "../../src/sim/town/junctionShape.js";
import type { TownPlan, Vec } from "../../src/sim/town/types.js";
import { SEEDS, toFootprint, toPavement } from "./clearingKit.js";

describe("the forest by the lot", () => {
  it("keeps the ground cover and the scrub off every street, off every building (a few metres round one on pavement, its own half width from a wall in a yard), and off paved blocks; no loose rock or driftwood on the town", () => {
    const rows: string[] = [];
    for (const seed of SEEDS) {
      const site = siteFor(seed);
      const plan = planFor(seed);
      const found = { grass: 0, bush: 0, shrub: 0, rock: 0, wood: 0, onStreet: 0, nearBuilding: 0, paved: 0, yardGrass: 0 };
      // Each building's circle, which holds its footprint: a point farther from the circle than a limit is farther from the footprint than that, and is not looked at again for this building.
      const circles = plan.buildings.filter((b) => b.lot !== -1).map((b) => ({ id: b.id, x: b.centre.x, z: b.centre.z, r: Math.sqrt(b.halfAlong * b.halfAlong + b.halfAcross * b.halfAcross), yard: standsInYard(plan, b) }));
      for (const [cls, key] of [[CLUTTER_GRASS, "grass"], [CLUTTER_BUSH, "bush"], [CLUTTER_SHRUB, "shrub"], [CLUTTER_ROCK, "rock"], [CLUTTER_DRIFTWOOD, "wood"]] as const) {
        for (let z = plan.bounds.z0 + 60; z < plan.bounds.z1 - 60; z += 128) {
          const lo = site.anchor.x + plan.bounds.x0;
          const hi = site.anchor.x + plan.bounds.x1;
          for (const c of clutterInRect(seed, cls, lo, site.anchor.z + z, hi, site.anchor.z + z + 128)) {
            const p = { x: c.x - site.anchor.x, z: c.z - site.anchor.z };
            if (key === "rock" || key === "wood") {
              if (townCover(seed, c.x, c.z) >= 0.999) found[key]++;
              continue;
            }
            found[key]++;
            if (toPavement(plan, p.x, p.z) < CLUTTER_STREET_CLEAR) found.onStreet++;
            for (const b of circles) {
              const limit = b.yard ? standClear(cls) : CLUTTER_BUILDING_CLEAR;
              if (Math.hypot(p.x - b.x, p.z - b.z) - b.r - 1e-6 >= limit) continue;
              if (toFootprint(plan, b.id, p.x, p.z) < limit) found.nearBuilding++;
            }
            const block = plan.blocks.find((bl) => contains(bl.polygon, p, 0));
            if (block !== undefined) {
              if (isPaved(block.district)) found.paved++;
              else if (key === "grass") found.yardGrass++;
            }
          }
        }
      }
      rows.push(`seed ${seed}: grass ${found.grass} (${found.yardGrass} in yards), bushes ${found.bush}, shrubs ${found.shrub}; on streets ${found.onStreet}, near buildings ${found.nearBuilding}, on paved blocks ${found.paved}; loose rock ${found.rock}, driftwood ${found.wood} on the town`);
      process.stderr.write(`${rows[rows.length - 1]}\n`);
      // The verge and the yard behind it grow grass now (and the mask keeps the roadway and its curb, to a metre, clear): an instance is placed by its cell's middle and may stand up to 2 m (a bush's cell) off it, so a few overhang a roadway's edge; fewer than 2 in a thousand.
      expect(found.onStreet / (found.grass + found.bush + found.shrub)).toBeLessThan(0.002);
      expect(found.nearBuilding).toBe(0);
      expect(found.paved).toBe(0);
      expect(found.rock).toBe(0);
      expect(found.wood).toBe(0);
      expect(found.yardGrass, `seed ${seed} grass in yards`).toBeGreaterThan(50);
    }
  });

  it("brings the grass to the wall of a building in a yard, and keeps each piece of cover its own half width off it and off the ground before the front door", () => {
    const CLASSES = [CLUTTER_GRASS, CLUTTER_MEADOW, CLUTTER_FLOWER, CLUTTER_FERN, CLUTTER_BUSH, CLUTTER_SHRUB];
    for (const seed of SEEDS) {
      const site = siteFor(seed);
      const plan = planFor(seed);
      const houses = plan.buildings.filter((b) => standsInYard(plan, b));
      expect(houses.length, `seed ${seed} buildings in yards`).toBeGreaterThan(30);
      let atWall = 0;
      let shutAtWall = 0;
      let openBehind = 0;
      for (const b of houses.slice(0, 40)) {
        const r = Math.sqrt(b.halfAlong * b.halfAlong + b.halfAcross * b.halfAcross) + 2;
        for (const cls of CLASSES) {
          for (const c of clutterInRect(seed, cls, site.anchor.x + b.centre.x - r, site.anchor.z + b.centre.z - r, site.anchor.x + b.centre.x + r, site.anchor.z + b.centre.z + r)) {
            const d = toFootprint(plan, b.id, c.x - site.anchor.x, c.z - site.anchor.z);
            expect(d, `seed ${seed} building ${b.id} class ${cls} at ${d.toFixed(2)} m`).toBeGreaterThanOrEqual(standClear(cls));
            if (d < CLUTTER_BUILDING_CLEAR && (cls === CLUTTER_GRASS || cls === CLUTTER_MEADOW)) atWall++;
          }
        }
        // By the mask: shut at the wall's foot all the way round; behind the house, a metre out, the yard's own grass (where no other building, drive or walk is).
        const f = b.front ?? { x: 0, z: 1 };
        const u = bearingU(b.bearing);
        const reach = Math.abs(u.x * f.x + u.z * f.z) > 0.5 ? b.halfAlong : b.halfAcross;
        const at = (d: number) => townFeatureMask(seed, site.anchor.x + b.centre.x - f.x * (reach + d), site.anchor.z + b.centre.z - f.z * (reach + d));
        if (at(WALL_CLEAR * 0.5).clutter === 0) shutAtWall++;
        const kind = plan.yards[b.lot]?.kind;
        if (kind !== undefined && kind !== "paved" && Math.abs(at(WALL_CLEAR + WALL_RAMP + 0.3).clutter - YARD_MASK[kind].clutter) < 1e-9) openBehind++;
        // Before the front door nothing grows: the steps or the porch stand there.
        const use = plan.uses.find((us) => us.building === b.id);
        if (use !== undefined && use.frame !== null && use.door !== null) {
          const fr = use.frame;
          for (const out of [0.2, STOOP_OUT * 0.5, STOOP_OUT - 0.05]) expect(townFeatureMask(seed, site.anchor.x + fr.origin.x + fr.t.x * use.door.s + fr.n.x * out, site.anchor.z + fr.origin.z + fr.t.z * use.door.s + fr.n.z * out).clutter).toBe(0);
        }
      }
      process.stderr.write(`seed ${seed}: ${atWall} clumps and carpet pieces within ${CLUTTER_BUILDING_CLEAR} m of 40 yard buildings' walls; the mask shut at the wall of ${shutAtWall}, the yard's own a metre behind ${openBehind}\n`);
      expect(atWall, `seed ${seed} grass at the walls`).toBeGreaterThan(200);
      expect(shutAtWall).toBe(40);
      // (More than 24 of the 40, not 25: the played town's forty yard houses are other houses since the downtown, and 25 of them are open behind.)
      expect(openBehind, `seed ${seed} yards open behind the house`).toBeGreaterThan(24);
    }
  });

  it("says by the mask: shut on the street, on a paved block and beside a building, grass and a share of trees in a yard, the forest whole beyond the blocks", () => {
    for (const seed of SEEDS) {
      const plan = planFor(seed);
      const site = siteFor(seed);
      const at = (p: { x: number; z: number }) => townFeatureMask(seed, site.anchor.x + p.x, site.anchor.z + p.z);
      // The middle of a street: no tree, no cover.
      const street = plan.streets.find((s) => s.kind === "street") as (typeof plan.streets)[number];
      const mid = { x: (street.a.x + street.b.x) / 2, z: (street.a.z + street.b.z) / 2 };
      expect(at(mid).tree).toBe(0);
      expect(at(mid).clutter).toBe(0);
      expect(at(mid).loose).toBe(0);
      // A paved block's middle, and a yard block's.
      const centre = (b: (typeof plan.blocks)[number]) => b.polygon.reduce((acc, p) => ({ x: acc.x + p.x / b.polygon.length, z: acc.z + p.z / b.polygon.length }), { x: 0, z: 0 });
      const paved = plan.blocks.find((b) => isPaved(b.district)) as (typeof plan.blocks)[number];
      expect(at(centre(paved)).tree).toBe(0);
      expect(at(centre(paved)).clutter).toBe(0);
      const yard = plan.blocks.filter((b) => !isPaved(b.district));
      expect(yard.length).toBeGreaterThan(5);
      // Some yard has ground that takes grass and a share of trees, and a building's own wall is shut.
      let grassy = 0;
      let treeShare = 0;
      for (const b of yard) {
        for (const lot of plan.lots.filter((l) => l.block === b.id)) {
          const c = lot.polygon.reduce((acc, p) => ({ x: acc.x + p.x / lot.polygon.length, z: acc.z + p.z / lot.polygon.length }), { x: 0, z: 0 });
          const m = at(c);
          if (m.clutter > 0.9) grassy++;
          if (m.tree > 0 && m.tree <= YARD_TREE + 1e-9) treeShare++;
          expect(m.meadow).toBeGreaterThanOrEqual(0);
        }
      }
      expect(grassy).toBeGreaterThan(20);
      expect(treeShare).toBeGreaterThan(0);
      // Beyond the blocks, far inland: the whole forest, nothing loose held back.
      const far = { x: plan.bounds.x1 + 200, z: 0 };
      expect(at(far)).toEqual({ tree: 1, clutter: 1, meadow: 0, bare: 0 });
    }
  });

  it("lifts what the shore's rules read on a yard, a paved block and a street's right of way and a little past them, and nowhere else", () => {
    for (const seed of SEEDS) {
      const plan = planFor(seed);
      const site = siteFor(seed);
      const yard = plan.blocks.find((b) => !isPaved(b.district)) as (typeof plan.blocks)[number];
      const c = yard.polygon.reduce((acc, p) => ({ x: acc.x + p.x / yard.polygon.length, z: acc.z + p.z / yard.polygon.length }), { x: 0, z: 0 });
      expect(townYardWeight(seed, site.anchor.x + c.x, site.anchor.z + c.z)).toBe(1);
      expect(shoreStrip(seed, site.anchor.x + c.x, site.anchor.z + c.z)).toBe(1);
      const paved = plan.blocks.find((b) => isPaved(b.district)) as (typeof plan.blocks)[number];
      const p = paved.polygon.reduce((acc, q) => ({ x: acc.x + q.x / paved.polygon.length, z: acc.z + q.z / paved.polygon.length }), { x: 0, z: 0 });
      // A paved block reads as soil too (its pavement is laid over it, and its margin shows), and so does every street's way: the beach is not under the town.
      expect(shoreStrip(seed, site.anchor.x + p.x, site.anchor.z + p.z)).toBe(1);
      const street = plan.streets.find((st) => st.kind === "street") as (typeof plan.streets)[number];
      const mid = { x: (street.a.x + street.b.x) / 2, z: (street.a.z + street.b.z) / 2 };
      expect(shoreStrip(seed, site.anchor.x + mid.x, site.anchor.z + mid.z)).toBe(1);
      expect(shoreStrip(seed, site.anchor.x + plan.bounds.x1 + 300, site.anchor.z)).toBe(0);
      expect(clearAt(plan, plan.bounds.x1 + 300, 0)).toEqual({ tree: 1, clutter: 1, yard: 0, meadow: 0 });
      expect(YARD_LIFT).toBeGreaterThan(8);
    }
  });

  it("keeps the cliff bands off where the town covers and returns them as the cover falls away, with an exact slope", () => {
    for (const seed of SEEDS) {
      const plan = planFor(seed);
      const site = siteFor(seed);
      const road = (z: number): number => roadCenterX(seed, z);
      const block = plan.blocks[0] as (typeof plan.blocks)[number];
      const c = block.polygon.reduce((acc, p) => ({ x: acc.x + p.x / block.polygon.length, z: acc.z + p.z / block.polygon.length }), { x: 0, z: 0 });
      const z = c.z + COVE_Z;
      const u = site.anchor.x + c.x - road(z);
      // On a block the bands are all gone; far from the town they are all kept.
      expect(townKeepD(u, 0.1, z, seed).v).toBe(0);
      expect(townKeepD(u + 3000, 0, z, seed).v).toBe(1);
      expect(townKeepD(0, 0, z + 5000, seed).v).toBe(1);
      // In between the keep is a smooth fall: its slope in x and in z (at a fixed x) is the derivative of its value. The road's frame: u = x - the road's x at z, so uDz = -(the road's slope).
      const H = 0.0005;
      const keepAtX = (x: number, zz: number): number => townKeepD(x - road(zz), -(road(zz + 0.01) - road(zz - 0.01)) / 0.02, zz, seed).v;
      let tested = 0;
      // Points ringed about the town's blocks, 30 to 140 m off their centres: some lie on the cover's fall.
      for (let k = 0; k < 600 && tested < 12; k++) {
        const bl = plan.blocks[(k * 7) % plan.blocks.length] as (typeof plan.blocks)[number];
        const cc = bl.polygon.reduce((acc, p) => ({ x: acc.x + p.x / bl.polygon.length, z: acc.z + p.z / bl.polygon.length }), { x: 0, z: 0 });
        const dir = k % 4;
        const reach = 30 + ((k * 13) % 110);
        const x = site.anchor.x + cc.x + (dir === 0 ? reach : dir === 1 ? -reach : 0);
        const zz = COVE_Z + cc.z + (dir === 2 ? reach : dir === 3 ? -reach : 0);
        const uu = x - road(zz);
        const uDz = -(road(zz + 0.01) - road(zz - 0.01)) / 0.02;
        const kp = townKeepD(uu, uDz, zz, seed);
        if (kp.v <= 0.02 || kp.v >= 0.98) continue;
        tested++;
        expect(kp.dx).toBeCloseTo((keepAtX(x + H, zz) - keepAtX(x - H, zz)) / (2 * H), 5);
        expect(kp.dz).toBeCloseTo((keepAtX(x, zz + H) - keepAtX(x, zz - H)) / (2 * H), 5);
      }
      expect(tested, `seed ${seed}: a point on the cover's fall`).toBeGreaterThan(3);
    }
  });

  it("keeps every kind of ground cover and every tree off every paved polygon the town lays that is not a street: a paved district's block and a lone business's apron (ten seeds)", () => {
    // The margin: a polygon's own edge. An instance stands off its cell's middle by its jitter, so the mask is shut that much beyond the polygon (`clearing.ts`) and the
    // count here is of instances whose centre is inside it. Weeds at the edge of a lot are the apron's `APRON_SIDE` of unpaved lot inside the lot's own edge, outside it.
    const rows: string[] = [];
    let aprons = 0;
    for (let k = 0; k < 10; k++) {
      const seed = [20261121, 1, 7, 2, 3, 4, 5, 6, 8, 9][k] as number;
      const plan = planFor(seed);
      const site = siteFor(seed);
      let instances = 0;
      let gated = 0;
      let trees = 0;
      let lattice = 0;
      for (const g of pavedGround(plan)) {
        if (g.kind === "apron") aprons++;
        const xs = g.polygon.map((q) => q.x);
        const zs = g.polygon.map((q) => q.z);
        const x0 = Math.min(...xs);
        const x1 = Math.max(...xs);
        const z0 = Math.min(...zs);
        const z1 = Math.max(...zs);
        // Every class of the engine's ground cover (grass, rock, driftwood, fungus, bush, meadow, flowers, litter, ferns, shrubs, wet and high plants), counted where it stands.
        for (let cls = 0; cls < CLUTTER_CLASS_COUNT; cls++) {
          for (const c of clutterInRect(seed, cls, site.anchor.x + x0, site.anchor.z + z0, site.anchor.x + x1, site.anchor.z + z1)) {
            if (contains(g.polygon, { x: c.x - site.anchor.x, z: c.z - site.anchor.z }, 0)) instances++;
          }
        }
        // The near-field blades and the meadow carpet stand on a lattice of 0.5 m by the ground-cover gate (`groundCover`); the gate is under the blades' floor (0.05) everywhere on the polygon, and no tree stands.
        for (let x = x0; x < x1; x += 0.75) {
          for (let z = z0; z < z1; z += 0.75) {
            if (!contains(g.polygon, { x, z }, 0)) continue;
            lattice++;
            const wx = site.anchor.x + x;
            const wz = site.anchor.z + z;
            if (groundCover(seed, wx, wz, elevationSampleAt(seed, wx, wz)).grass > 0.05) gated++;
            if (townFeatureMask(seed, wx, wz).tree > 0) trees++;
          }
        }
      }
      rows.push(`seed ${seed}: ${pavedGround(plan).length} paved polygons, ${lattice} lattice points, ${instances} ground-cover instances, ${gated} over the blade gate, ${trees} with trees`);
      process.stderr.write(`${rows[rows.length - 1]}\n`);
      expect(instances, `seed ${seed} ground cover on paved ground`).toBe(0);
      expect(gated, `seed ${seed} blade gate on paved ground`).toBe(0);
      expect(trees, `seed ${seed} trees on paved ground`).toBe(0);
    }
    // The aprons exist (the fire halls standing alone: the town has no gas station or motel out past its last blocks) and the margin constants are what the header says.
    expect(aprons).toBeGreaterThan(0);
        expect(APRON_FRONT).toBeLessThan(APRON_SIDE);
    expect(APRON_BEHIND).toBeGreaterThan(0);
  }, 600_000);

  it("keeps every kind of ground cover and every tree off what is laid over the ground: the decks (the quay's apron a hand over the made ground), the gravel beyond each street's end, and each junction's pavement and corners", () => {
    // What is laid, each as a polygon of the plan's frame: a deck's rectangle, an end's strip or bulb (a 32-gon inside the circle), a junction's pavement and its corners' sidewalks.
    const laidOf = (plan: TownPlan): { kind: string; poly: Vec[] }[] => {
      const out: { kind: string; poly: Vec[] }[] = [];
      const rect = (cx: number, cz: number, ux: number, uz: number, hu: number, hv: number): Vec[] => [
        { x: cx - ux * hu + uz * hv, z: cz - uz * hu - ux * hv },
        { x: cx + ux * hu + uz * hv, z: cz + uz * hu - ux * hv },
        { x: cx + ux * hu - uz * hv, z: cz + uz * hu + ux * hv },
        { x: cx - ux * hu - uz * hv, z: cz - uz * hu + ux * hv },
      ];
      for (const d of plan.decks) out.push({ kind: `deck:${d.kind}`, poly: rect(d.centre.x, d.centre.z, d.axis.x, d.axis.z, d.halfAlong, d.halfAcross) });
      for (const e of plan.ends) {
        const st = plan.streets[e.street];
        if (st === undefined) continue;
        const cw = st.roadway / 2;
        if (e.kind === "turnaround") {
          const r = cw + END_BULB_EXTRA;
          const poly: Vec[] = [];
          for (let i = 0; i < 32; i++) poly.push({ x: e.x + e.dx * r + Math.cos((i * Math.PI) / 16) * r, z: e.z + e.dz * r + Math.sin((i * Math.PI) / 16) * r });
          out.push({ kind: "end:bulb", poly });
        } else {
          const len = endStripLength(e.kind);
          out.push({ kind: `end:${e.kind}`, poly: rect(e.x + e.dx * len * 0.5, e.z + e.dz * len * 0.5, e.dx, e.dz, len * 0.5, cw) });
        }
      }
      for (const j of plan.junctions) {
        if (!hasPavement(j) || j.legs.length < 2) continue;
        out.push({ kind: "junction", poly: pavementPolygon(j.legs, j.corners) });
        j.corners.forEach((k, i) => {
          const a = j.legs[i];
          const b = j.legs[(i + 1) % j.legs.length];
          if (a !== undefined && b !== undefined && k.walk && k.lot !== null) out.push({ kind: "corner", poly: orient(cornerPolygon(a, b, k)) });
        });
      }
      return out.filter((l) => l.poly.length >= 3);
    };
    for (const seed of [20261121, 1, 153173845]) {
      const plan = planFor(seed);
      const site = siteFor(seed);
      const counts = new Map<string, { laid: number; lattice: number; gated: number; instances: number; trees: number }>();
      for (const l of laidOf(plan)) {
        const c = counts.get(l.kind) ?? { laid: 0, lattice: 0, gated: 0, instances: 0, trees: 0 };
        c.laid++;
        const xs = l.poly.map((q) => q.x);
        const zs = l.poly.map((q) => q.z);
        const x0 = Math.min(...xs);
        const x1 = Math.max(...xs);
        const z0 = Math.min(...zs);
        const z1 = Math.max(...zs);
        for (let cls = 0; cls < CLUTTER_CLASS_COUNT; cls++) {
          for (const p of clutterInRect(seed, cls, site.anchor.x + x0, site.anchor.z + z0, site.anchor.x + x1, site.anchor.z + z1)) {
            if (contains(l.poly, { x: p.x - site.anchor.x, z: p.z - site.anchor.z }, 0)) c.instances++;
          }
        }
        for (let x = x0; x < x1; x += 0.5) {
          for (let z = z0; z < z1; z += 0.5) {
            if (!contains(l.poly, { x, z }, 0)) continue;
            const wx = site.anchor.x + x;
            const wz = site.anchor.z + z;
            c.lattice++;
            const sample = elevationSampleAt(seed, wx, wz);
            if (groundCover(seed, wx, wz, sample).grass > 0.05) c.gated++;
            // A pier's head over open water may lie past the clearing's grid, where the mask is open: no tree stands in the sea.
            if (sample.h > 0 && townFeatureMask(seed, wx, wz).tree > 0) c.trees++;
          }
        }
        counts.set(l.kind, c);
      }
      for (const [kind, c] of counts) {
        process.stderr.write(`seed ${seed} ${kind}: ${c.laid} laid, ${c.lattice} lattice points, ${c.gated} over the blade gate, ${c.instances} instances, ${c.trees} with trees\n`);
        expect(c.gated, `seed ${seed} ${kind}: blade gate`).toBe(0);
        expect(c.instances, `seed ${seed} ${kind}: ground cover`).toBe(0);
        expect(c.trees, `seed ${seed} ${kind}: trees`).toBe(0);
      }
      // The quay's apron and the street ends are there to be looked at.
      expect([...counts.keys()].some((k) => k === "deck:apron")).toBe(true);
      expect([...counts.keys()].some((k) => k.startsWith("end:"))).toBe(true);
    }
  }, 600_000);
});
