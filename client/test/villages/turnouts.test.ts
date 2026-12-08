/** The turnouts, with villages: a cell a village covers has none (`VALLEY_STOP_GEN` 3); every other cell's is bit for bit what it was before villages (digests taken from the code before the change: `turnoutPins.json`, seeds 20261121, 1 and 7, valleys -6 to 6, cells 0 to 16). */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { VALLEY_STOP_GEN } from "../../src/sim/town/valleyStopTuning.js";
import { dropTurnouts, turnoutAt } from "../../src/sim/valleyStops/lookup.js";
import { makeTurnoutIgnoringVillages } from "../../src/sim/valleyStops/record.js";
import { digestTurnout } from "./digest.js";
import { KS, SEEDS, villagesOf } from "./census.js";
import pins from "./turnoutPins.json" with { type: "json" };

const PINS = pins as Record<string, string>;

describe("the turnouts beside villages", () => {
  it("are versioned: VALLEY_STOP_GEN 3", () => {
    expect(VALLEY_STOP_GEN).toBe(3);
  });

  it("are as they were before villages in every cell no village covers, and none in a cell one covers", () => {
    dropTurnouts();
    let same = 0;
    let dropped = 0;
    let kept = 0;
    for (const seed of SEEDS) {
      const covered = new Map<string, boolean>();
      for (const v of villagesOf(seed)) for (let c = v.cellLo; c <= v.cellHi; c++) covered.set(`${v.k}:${c}`, true);
      for (const k of KS) for (let c = 0; c < 17; c++) {
        const t = turnoutAt(seed, k, c);
        const pin = PINS[`${seed}:${k}:${c}`] as string;
        expect(pin, `${seed}:${k}:${c} has a pin`).toBeDefined();
        if (covered.get(`${k}:${c}`) === true) {
          expect(t, `${seed} valley ${k} cell ${c} is covered by a village`).toBeNull();
          // What the cell would have had is the pin: the covered cell's turnout is the one dropped.
          if (pin !== "-") dropped++;
          const before = makeTurnoutIgnoringVillages(seed, k, c);
          expect(before === null || before === undefined ? "-" : digestTurnout(before)).toBe(pin);
        } else {
          expect(t === null ? "-" : digestTurnout(t), `${seed} valley ${k} cell ${c}`).toBe(pin);
          same++;
          if (pin !== "-") kept++;
        }
      }
    }
    expect(same).toBeGreaterThan(600);
    expect(kept).toBeGreaterThan(500);
    expect(dropped).toBeGreaterThan(5);
  }, 120_000);
});
