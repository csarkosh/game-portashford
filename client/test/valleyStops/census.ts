/**
 * Prints, for seeds, the stops of valleys -2..2 over cells 1 to 9 (`npx tsx test/valleyStops/census.ts [seed ...]`): the kind, place, side, name and (a river trail's) path length, then the counts of each kind, the paths'
 * lengths (least, median, most) and how many asked draws fell through and why.
 */
import "../../src/terrain.js";
import { turnoutAt, dropTurnouts } from "../../src/sim/valleyStops/lookup.js";
import { DRAWN, FALL, type Turnout } from "../../src/sim/valleyStops/record.js";

const seeds = process.argv.slice(2).map(Number);
const KIND = ["turnout", "picnic ", "trail  "];
const CAUSE = ["", "no river", "lot does not fit by the river", "in the town", "path too short", "path too long / no water", "path too steep", "path off the strip or in the bed", "no dry bench place", "apron does not fit"];
for (const seed of seeds.length > 0 ? seeds : [20261121]) {
  dropTurnouts();
  DRAWN.fill(0);
  FALL.fill(0);
  const counts = [0, 0, 0];
  const lens: number[] = [];
  let cells = 0;
  const t0 = performance.now();
  for (let k = -2; k <= 2; k++) {
    for (let c = 1; c <= 9; c++) {
      cells++;
      const t = turnoutAt(seed, k, c) as Turnout | null;
      if (t === null) continue;
      counts[t.kind] = (counts[t.kind] as number) + 1;
      if (t.kind === 2) lens.push(t.pathLen);
      console.log(`  k${k} c${c} ${KIND[t.kind]} x0=${t.x0} z=${(t.corners[1] as number).toFixed(0)} side=${t.side} ${t.name}${t.kind === 2 ? ` path ${t.pathLen.toFixed(1)} m, ${t.pathN} nodes` : ""}`);
    }
  }
  lens.sort((a, b) => a - b);
  console.log(`seed ${seed}: ${cells} cells; turnout ${counts[0]}, picnic ${counts[1]}, trail ${counts[2]}; asked picnic ${DRAWN[1]}, trail ${DRAWN[2]}`);
  if (lens.length > 0) console.log(`  trail paths: min ${lens[0]?.toFixed(1)}, median ${lens[lens.length >> 1]?.toFixed(1)}, max ${lens[lens.length - 1]?.toFixed(1)}`);
  for (let i = 1; i < CAUSE.length; i++) if ((FALL[i] as number) > 0) console.log(`  fell through: ${CAUSE[i]}: ${FALL[i]}`);
  console.log(`  ${((performance.now() - t0) / cells).toFixed(2)} ms a cell`);
}
