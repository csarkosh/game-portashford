/** Prints, for a seed, how many cells of the first 20 km of valleys -2..2 get a turnout, and at what cut and fill: `npx tsx test/valleyStops/census.ts [seed ...]`. */
import "../../src/terrain.js";
import { turnoutAt } from "../../src/sim/valleyStops/lookup.js";

const seeds = process.argv.slice(2).map(Number);
for (const seed of seeds.length > 0 ? seeds : [20261121]) {
  let cells = 0;
  let found = 0;
  const t0 = performance.now();
  for (let k = -2; k <= 2; k++) {
    const rows: string[] = [];
    let n = 0;
    for (let c = 0; c * 2048 < 20000; c++) {
      const t = turnoutAt(seed, k, c);
      cells++;
      if (t === null) continue;
      n++;
      found++;
      rows.push(`  c${c} x0=${t.x0} z=${t.corners[1]!.toFixed(0)} side=${t.side} cut=${t.cut.toFixed(2)} fill=${t.fill.toFixed(2)} ${t.name}`);
    }
    console.log(`seed ${seed} k=${k}: ${n} turnouts in 10 cells`);
    for (const r of rows) console.log(r);
  }
  console.log(`seed ${seed}: ${found} of ${cells} cells, ${((performance.now() - t0) / cells).toFixed(2)} ms a cell`);
}
