/** What the clearing tests share: the seeds, the distances to a plan's streets and buildings, and the chunks' kept props, cached per file. */
import "../../src/terrain.js";
import { generateChunk } from "@csarkosh/engine/sim/chunk";
import { CHUNK_SIZE } from "@csarkosh/engine/sim/forestConstants";
import { CLIFF_MATERIAL } from "@csarkosh/engine/sim/passes/cliffs";
import { COVE_Z, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { bearingU, bearingV } from "../../src/sim/town/bearings.js";
import { TREE_BUILDING_CLEAR, TREE_STREET_CLEAR, isPaved } from "../../src/sim/town/clearing.js";
import { TOWN_INLAND, TOWN_Z_HALF } from "../../src/sim/town/ground.js";
import { contains, segDist } from "../../src/sim/town/geom.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import type { TownPlan } from "../../src/sim/town/types.js";
import { expect } from "vitest";

export const SEEDS = [20261121, 1, 424242];
/** A seed whose town leaves a few hectares of the old rectangle unbuilt. */
export const CORNER_SEED = 777;

/** The distance from a point of the plan's frame to a building's footprint (0 inside it). */
export function toFootprint(plan: TownPlan, id: number, x: number, z: number): number {
  const b = plan.buildings[id] as (typeof plan.buildings)[number];
  const u = bearingU(b.bearing);
  const v = bearingV(b.bearing);
  const lu = Math.max(0, Math.abs((x - b.centre.x) * u.x + (z - b.centre.z) * u.z) - b.halfAlong);
  const lv = Math.max(0, Math.abs((x - b.centre.x) * v.x + (z - b.centre.z) * v.z) - b.halfAcross);
  return Math.sqrt(lu * lu + lv * lv);
}

/** The distance from a point of the plan's frame to the nearest street's right of way (0 on it), the highway left to the engine. */
export function toStreet(plan: TownPlan, x: number, z: number): number {
  let d = Infinity;
  for (const st of plan.streets) {
    if (st.kind === "highway" || st.kind === "wharf") continue;
    d = Math.min(d, Math.max(0, segDist({ x, z }, st.a, st.b) - st.width / 2));
  }
  return d;
}

/** The distance from a point to the nearest street's pavement: beyond the roadway of a street of the grid, or the right of way of any other kind but an alley (whose wheel tracks leave the grass between them, and whose ground cover is for the mask's own test). The verge and the yard behind it grow grass now (`gridFactor`). */
export function toPavement(plan: TownPlan, x: number, z: number): number {
  let d = Infinity;
  for (const st of plan.streets) {
    if (st.kind === "highway" || st.kind === "wharf" || st.kind === "alley") continue;
    const grid = st.kind === "street" || st.kind === "main" || st.kind === "avenue";
    d = Math.min(d, Math.max(0, segDist({ x, z }, st.a, st.b) - (grid ? st.roadway / 2 : st.width / 2)));
  }
  return d;
}

/** The distance from a point of the plan's frame to the nearest block. */
export function distanceToBlocks(plan: TownPlan, p: { x: number; z: number }): number {
  let d = Infinity;
  for (const b of plan.blocks) for (let k = 0; k < b.polygon.length; k++) d = Math.min(d, segDist(p, b.polygon[k] as { x: number; z: number }, b.polygon[(k + 1) % b.polygon.length] as { x: number; z: number }));
  return d;
}

/** The props of a chunk this file looks at (a tree's trunk, a cliff's box, a rock), by the middle of their box, in the world's frame. */
export type Kept = { material: string; x: number; z: number };
export const KEPT_MATERIALS: readonly string[] = ["trunk", CLIFF_MATERIAL, "rock"];
export const CHUNKS = new Map<string, Kept[]>();
/**
 * What a chunk holds of those, made once for the file: generating a chunk is the engine's whole forest pass, which the trunks' test and the cliffs' test both ran over the
 * same chunks of the same worlds (about 1,400 for each world, of which the cliffs' test asks for about half).
 */
export function keptIn(seed: number, cx: number, cz: number): Kept[] {
  const key = `${seed},${cx},${cz}`;
  let kept = CHUNKS.get(key);
  if (kept === undefined) {
    kept = [];
    for (const prop of generateChunk(seed, cx, cz).props) {
      if (KEPT_MATERIALS.includes(prop.material)) kept.push({ material: prop.material, x: (prop.box.min.x + prop.box.max.x) / 2, z: (prop.box.min.z + prop.box.max.z) / 2 });
    }
    CHUNKS.set(key, kept);
  }
  return kept;
}

/** Every tree trunk of every chunk of the town and a margin round it, in the plan's frame. */
export function trunksOf(seed: number): { x: number; z: number }[] {
  const site = siteFor(seed);
  const plan = planFor(seed);
  const margin = 96;
  const cx0 = Math.floor((site.anchor.x + plan.bounds.x0 - margin) / CHUNK_SIZE);
  const cx1 = Math.floor((site.anchor.x + plan.bounds.x1 + 330 + margin) / CHUNK_SIZE);
  const cz0 = Math.floor((site.anchor.z + plan.bounds.z0 - margin) / CHUNK_SIZE);
  const cz1 = Math.floor((site.anchor.z + plan.bounds.z1 + margin) / CHUNK_SIZE);
  const out: { x: number; z: number }[] = [];
  for (let cx = cx0; cx <= cx1; cx++) {
    for (let cz = cz0; cz <= cz1; cz++) {
      for (const prop of keptIn(seed, cx, cz)) {
        if (prop.material !== "trunk") continue;
        out.push({ x: prop.x - site.anchor.x, z: prop.z - site.anchor.z });
      }
    }
  }
  return out;
}


/** One seed of "keeps every trunk clear of every building and every street": no trunk near a building, on a street or on a paved block; trunks in yards, or in the old rectangle's empty corners for the corner seed. */
export function checkTrunks(seed: number): void {
    const plan = planFor(seed);
    const trunks = trunksOf(seed);
    const circles = plan.buildings.filter((b) => b.lot !== -1).map((b) => ({ id: b.id, x: b.centre.x, z: b.centre.z, r: Math.sqrt(b.halfAlong * b.halfAlong + b.halfAcross * b.halfAcross) }));
    const lotHasBuilding = new Set<number>();
    for (const b of plan.buildings) if (b.lot !== -1) lotHasBuilding.add(b.lot);
    let nearBuilding = 0;
    let onStreet = 0;
    let inYards = 0;
    let inVacant = 0;
    let inPaved = 0;
    let inTown = 0;
    let corners = 0;
    let closest = Infinity;
    for (const t of trunks) {
      for (const b of circles) {
        // (A building whose circle is farther off than the nearest so far and than the clearance has a footprint that is too.)
        if (Math.hypot(t.x - b.x, t.z - b.z) - b.r - 1e-6 >= Math.max(closest, TREE_BUILDING_CLEAR)) continue;
        const d = toFootprint(plan, b.id, t.x, t.z);
        closest = Math.min(closest, d);
        if (d < TREE_BUILDING_CLEAR) nearBuilding++;
      }
      if (toStreet(plan, t.x, t.z) < TREE_STREET_CLEAR) onStreet++;
      const block = plan.blocks.find((bl) => contains(bl.polygon, t, 0));
      if (block !== undefined) {
        inTown++;
        if (isPaved(block.district)) inPaved++;
        else inYards++;
        const lot = plan.lots.find((l) => l.block === block.id && contains(l.polygon, t, 0));
        if (lot !== undefined && !lotHasBuilding.has(lot.id)) inVacant++;
      }
      // The old rectangle's far corners: inland of the last block, within the footprint's reach.
      if (Math.abs(t.z) < TOWN_Z_HALF && t.x + siteFor(seed).anchor.x - roadCenterX(seed, t.z + COVE_Z) < TOWN_INLAND && t.x > 0 && distanceToBlocks(plan, t) > 30) corners++;
    }
    const row = (`seed ${seed}: ${trunks.length} trunks, ${inTown} inside blocks (${inYards} in yards, ${inVacant} on vacant lots, ${inPaved} on paved blocks), ${corners} where the old rectangle's corners were; nearest a building ${closest.toFixed(1)} m`);
    process.stderr.write(`${row}\n`);
    expect(nearBuilding, `seed ${seed} trunks within ${TREE_BUILDING_CLEAR} m of a building`).toBe(0);
    expect(onStreet, `seed ${seed} trunks on a street`).toBe(0);
    expect(inPaved, `seed ${seed} trunks on paved blocks`).toBe(0);
    if (seed !== CORNER_SEED) expect(inYards, `seed ${seed} trunks in yards`).toBeGreaterThan(0);
    if (seed === CORNER_SEED) expect(corners, `seed ${seed} trunks in the unbuilt corners`).toBeGreaterThan(20);
}

/** One seed of "keeps cliff and boulder boxes off the old rectangle, with boxes standing outside it". */
export function checkBoxes(seed: number): void {
    const site = siteFor(seed);
    let cliffsIn = 0;
    let outside = 0;
    for (let cx = Math.floor((site.anchor.x - 150) / CHUNK_SIZE); cx <= Math.floor((site.anchor.x + 700) / CHUNK_SIZE); cx++) {
      for (let cz = Math.floor((COVE_Z - TOWN_Z_HALF - 96) / CHUNK_SIZE); cz <= Math.floor((COVE_Z + TOWN_Z_HALF + 96) / CHUNK_SIZE); cz++) {
        for (const prop of keptIn(seed, cx, cz)) {
          const x = prop.x;
          const z = prop.z;
          const inside = Math.abs(z - COVE_Z) < TOWN_Z_HALF && x - roadCenterX(seed, z) < TOWN_INLAND && x - roadCenterX(seed, z) > -150;
          if (prop.material === CLIFF_MATERIAL && inside) cliffsIn++;
          if (prop.material === "trunk" && !inside) outside++;
        }
      }
    }
    expect(cliffsIn).toBe(0);
    expect(outside).toBeGreaterThan(200);
}
