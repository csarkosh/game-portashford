import { writeFileSync } from "node:fs";
import { describe, it } from "vitest";
import { makeTurnoutIgnoringVillages } from "../../src/sim/valleyStops/record.js";
import { census, KS, SEEDS } from "./census.js";

describe("the census", () => {
  it("prints which valleys have a village, where, and what it costs the turnouts", () => {
    const lines: string[] = [];
    for (const seed of SEEDS) {
      census(seed).forEach((v, i) => {
        const k = KS[i] as number;
        if (v === null) {
          lines.push(`${seed} k=${k}: none`);
          return;
        }
        let dropped = 0;
        for (let c = v.cellLo; c <= v.cellHi; c++) if (makeTurnoutIgnoringVillages(seed, k, c) !== null) dropped++;
        lines.push(`${seed} k=${k}: ${v.name} x=${v.cx} z=${Math.round(v.cz[200] as number)} buildings=${v.buildingCount} [house ${v.kinds[0]}, store ${v.kinds[1]}, cafe ${v.kinds[2]}, hall ${v.kinds[3]}] lots=${v.lotCount} worst=${v.worst.toFixed(2)} cut=${v.cut.toFixed(2)} fill=${v.fill.toFixed(2)} cells=${v.cellLo}-${v.cellHi} dropped=${dropped} km=${v.junctionKm}.${v.junctionTenth}`);
      });
    }
    if (process.env.CENSUS_OUT !== undefined) writeFileSync(process.env.CENSUS_OUT, lines.join("\n") + "\n");
  }, 600_000);
});
